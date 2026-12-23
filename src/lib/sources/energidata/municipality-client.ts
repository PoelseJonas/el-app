// Electricity use per municipality from Energi Data Service (PrivateConsumptionHeatingMonth).
// Separate from client.ts, because it has no price area and must be asked for much less often.

import type { MunicipalityConsumptionSource } from "@/lib/domain/municipality";
import { readJson, sendRequest } from "../api-call";
import { rememberAnswer } from "../remember-answer";
import { DEFAULT_BASE_URL, type EnergiDataOptions } from "./client";
import { mapMunicipalityConsumption } from "./municipality-mapper";
import { municipalityConsumptionResponseSchema } from "./schemas";

const SOURCE = "energidata/PrivateConsumptionHeatingMonth";

/** Every municipality at once: one call per municipality would hit the limit at the second one. */
const QUERY = new URLSearchParams({
  start: "StartOfMonth",
  startOffset: "-P12M",
  columns:
    "Month,MunicipalityCode,Municipality,HousingCategory,HeatingCategory,ConsumptionkWh",
  sort: "Month asc",
  // 0 = all rows. The default is only 100.
  limit: "0",
});

export function createEnergiDataMunicipalitySource({
  fetch: fetchFn = fetch,
  baseUrl = DEFAULT_BASE_URL,
}: EnergiDataOptions = {}): MunicipalityConsumptionSource {
  return {
    getMunicipalityConsumption: rememberAnswer(async () => {
      const url = `${baseUrl}/dataset/PrivateConsumptionHeatingMonth?${QUERY}`;
      const response = await sendRequest(fetchFn, url, SOURCE);
      return mapMunicipalityConsumption(
        await readJson(response, municipalityConsumptionResponseSchema, SOURCE),
      );
    }),
  };
}
