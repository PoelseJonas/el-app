// What the "Forbrug" page shows: the week from the chosen source, or demo data when the token
// has expired. Whether to fall back is decided here, so no page can get it wrong.

import { AuthExpiredError } from "@/lib/domain/errors";
import type { ConsumptionSource } from "@/lib/domain/sources";
import {
  getConsumptionWeek,
  type ConsumptionWeek,
} from "./get-consumption-week";

/** Why the numbers are made up: demo is the source in use, or the real one refused the token. */
export type DemoReason = "demoSource" | "tokenExpired";

export interface UsageOverview {
  week: ConsumptionWeek;
  /** Left out when the numbers are real. Otherwise the page must say that they are not. */
  demoReason?: DemoReason;
}

/**
 * Only an expired token gives demo data. Every other error is passed on: made-up numbers must
 * never quietly replace real ones just because the network or the API fails.
 */
export async function getUsageOverview(
  source: ConsumptionSource,
  demoSource: ConsumptionSource,
  now: Date,
): Promise<UsageOverview> {
  try {
    const week = await getConsumptionWeek(source, now);
    return source.id === demoSource.id
      ? { week, demoReason: "demoSource" }
      : { week };
  } catch (error) {
    if (!(error instanceof AuthExpiredError)) throw error;

    const week = await getConsumptionWeek(demoSource, now);
    return { week, demoReason: "tokenExpired" };
  }
}
