// What the "Forbrug" page shows: the week from the chosen source, or demo data when the token
// has expired. Whether to fall back is decided here, so no page can get it wrong.
//
// Errors the page has its own text for become a status: in production Next.js hides the error
// type from error.tsx, so it could not tell them apart.

import { AuthExpiredError, MeterAccessError } from "@/lib/domain/errors";
import type { ConsumptionSource } from "@/lib/domain/sources";
import {
  getConsumptionWeek,
  getElectricityMeters,
  type ConsumptionWeek,
} from "./get-consumption-week";

/** Why the numbers are made up: demo is the source in use, or the real one refused the token. */
export type DemoReason = "demoSource" | "tokenExpired";

export type UsageOverview =
  | {
      status: "ready";
      week: ConsumptionWeek;
      /** Left out when the numbers are real. Otherwise the page must say that they are not. */
      demoReason?: DemoReason;
    }
  /** Waiting does not help: the customer has to link an electricity meter first. */
  | { status: "noMeter" }
  /** Waiting does not help: the customer has to give access to the meter again. */
  | {
      status: "noMeterAccess";
      /** The app only tries the first meter, so the page must say so when there are more. */
      electricityMeterCount: number;
    };

/**
 * Only an expired token gives demo data: made-up numbers must never quietly replace real ones
 * just because the network or the API fails. Errors without a status are passed on.
 */
export async function getUsageOverview(
  source: ConsumptionSource,
  demoSource: ConsumptionSource,
  now: Date,
): Promise<UsageOverview> {
  try {
    const week = await getConsumptionWeek(source, now);
    if (week.electricityMeterCount === 0) return { status: "noMeter" };

    return source.id === demoSource.id
      ? { status: "ready", week, demoReason: "demoSource" }
      : { status: "ready", week };
  } catch (error) {
    if (error instanceof MeterAccessError) return noMeterAccess(source);
    if (!(error instanceof AuthExpiredError)) throw error;

    const week = await getConsumptionWeek(demoSource, now);
    return { status: "ready", week, demoReason: "tokenExpired" };
  }
}

/**
 * Does not try the next meter: it can belong to another home, and the user must not see that
 * home's consumption without knowing it. The Eloverblik source remembers its list of meters, so
 * asking again is normally not a new call.
 */
async function noMeterAccess(
  source: ConsumptionSource,
): Promise<UsageOverview> {
  const electricityMeters = await getElectricityMeters(source);
  return {
    status: "noMeterAccess",
    electricityMeterCount: electricityMeters.length,
  };
}
