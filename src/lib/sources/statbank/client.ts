// Danmarks Statistik's open API (Statistikbanken), no key needed. Table BOL102 has the number of
// homes, which turns a municipality's total into kWh per home.

import type { DwellingCountSource } from "@/lib/domain/municipality";
import { callTimeout, readJson, sendRequest, type Fetch } from "../api-call";
import { rememberAnswer } from "../remember-answer";
import { HEATING_CODES, RESIDENT_CODES, USE_CODES } from "./categories";
import { mapDwellingCounts } from "./mapper";
import { dwellingsResponseSchema } from "./schemas";

const SOURCE = "statbank/BOL102";
const DEFAULT_BASE_URL = "https://api.statbank.dk/v1";

/** The first call took 8 seconds and the next ones under 1 (23.12.2026), so 10 is too close. */
const TIMEOUT_MS = 30_000;

const REQUEST = {
  table: "BOL102",
  format: "JSONSTAT",
  lang: "da",
  variables: [
    { code: "AMT", values: ["*"] },
    { code: "BEBO", values: RESIDENT_CODES },
    { code: "ANVENDELSE", values: Object.values(USE_CODES).flat() },
    { code: "OPVARMNING", values: Object.values(HEATING_CODES).flat() },
    // The newest year. It is published in the spring for 1 January the same year.
    { code: "Tid", values: ["(1)"] },
  ],
};

/** `fetch` and `baseUrl` can be swapped, so tests never call the real API. */
export interface StatbankOptions {
  fetch?: Fetch;
  /** Without a trailing slash. */
  baseUrl?: string;
}

export function createStatbankDwellingSource({
  fetch: fetchFn = fetch,
  baseUrl = DEFAULT_BASE_URL,
}: StatbankOptions = {}): DwellingCountSource {
  return {
    getDwellingCounts: rememberAnswer(async () => {
      const response = await sendRequest(fetchFn, `${baseUrl}/data`, SOURCE, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(REQUEST),
        signal: callTimeout(TIMEOUT_MS),
      });
      return mapDwellingCounts(
        await readJson(response, dwellingsResponseSchema, SOURCE),
      );
    }),
  };
}
