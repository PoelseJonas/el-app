// What the use card on the front page shows: the user's own use in kWh and DKK, compared with what
// is normal for them. Sources are passed in, so the service does not know what is real or cached.

import { consumptionByDay } from "@/lib/calc/consumption";
import { hourlyUsage } from "@/lib/calc/hourly-usage";
import { MONTH_COUNT, ownUsage, type OwnUsage } from "@/lib/calc/own-usage";
import type { ConsumptionSource, PriceSource } from "@/lib/domain/sources";
import type {
  ConsumptionPoint,
  DateRange,
  MeteringPoint,
  PriceArea,
  PricePoint,
} from "@/lib/domain/types";
import { dayRange, monthRange } from "@/lib/utils/time";
import { getElectricityMeters } from "./get-consumption-week";
import { loadUsage, type LoadedUsage } from "./load-usage";

// #region Types

export interface OwnUsageSources {
  consumptionSource: ConsumptionSource;
  demoSource: ConsumptionSource;
  priceSource: PriceSource;
}

/** Has no metering point ID on purpose: it is personal data the page does not need. */
export interface OwnUsageHistory {
  /** Left out when no day is complete. */
  usage?: OwnUsage;
  electricityMeterCount: number;
}

// #endregion

// #region Public API

/** `area` is used when the meter's own price area is not known. */
export function getOwnUsage(
  { consumptionSource, demoSource, priceSource }: OwnUsageSources,
  area: PriceArea,
  now: Date,
): Promise<LoadedUsage<OwnUsageHistory>> {
  return loadUsage(consumptionSource, demoSource, async (source) => {
    const electricityMeters = await getElectricityMeters(source);
    // Choosing between several meters is not built yet.
    const shownMeter = electricityMeters.at(0);

    return {
      usage: shownMeter
        ? await loadOwnUsage(source, shownMeter, priceSource, area, now)
        : undefined,
      electricityMeterCount: electricityMeters.length,
    };
  });
}

/**
 * The months the app shows, up to and including yesterday. One extra month, because the newest
 * month is not complete until its last day has arrived, and then the 12 months end a month earlier.
 */
export function shownPeriod(now: Date): DateRange {
  return {
    start: monthRange(now, -(MONTH_COUNT + 1)).start,
    end: dayRange(now).start,
  };
}

/**
 * The use in `shownPeriod`. The newest months are a call of their own, so the days and weeks can be
 * shown even if the rest of the year fails.
 */
export async function shownConsumption(
  source: ConsumptionSource,
  meteringPointId: string,
  now: Date,
): Promise<ConsumptionPoint[]> {
  const { start, end } = shownPeriod(now);
  const newestStart = monthRange(now, -NEWEST_MONTH_COUNT).start;

  const [older, newest] = await Promise.all([
    olderConsumption(source, { start, end: newestStart }, meteringPointId),
    source.getConsumption({ start: newestStart, end }, meteringPointId),
  ]);
  return [...older, ...newest];
}

/** Enough for the weeks shown and for what is normal for a day. */
const NEWEST_MONTH_COUNT = 3;

// #endregion

// #region Helpers

async function loadOwnUsage(
  source: ConsumptionSource,
  meter: MeteringPoint,
  priceSource: PriceSource,
  area: PriceArea,
  now: Date,
): Promise<OwnUsage | undefined> {
  const shown = shownPeriod(now);
  const yearBefore = monthsBefore(now, shown);

  const [shownPoints, olderPoints, prices] = await Promise.all([
    shownConsumption(source, meter.id, now),
    olderConsumption(source, yearBefore, meter.id),
    pricesOrNone(priceSource, shown, meter.priceArea ?? area),
  ]);
  const days = consumptionByDay(
    [...olderPoints, ...shownPoints],
    [...daysIn(yearBefore), ...daysIn(shown)],
  );
  return ownUsage(hourlyUsage(days, prices, []), now);
}

/**
 * What the shown months are compared with. A call of its own, because Eloverblik gives at most
 * 730 days at a time (docs/datakilder.md).
 */
function monthsBefore(now: Date, shown: DateRange): DateRange {
  return {
    start: monthRange(now, -(2 * MONTH_COUNT + 1)).start,
    end: shown.start,
  };
}

/**
 * The customer may not have had the meter then, so an error only leaves out the old months. If the
 * token has expired, the call for the newest months says so.
 */
async function olderConsumption(
  source: ConsumptionSource,
  range: DateRange,
  meteringPointId: string,
): Promise<ConsumptionPoint[]> {
  try {
    return await source.getConsumption(range, meteringPointId);
  } catch {
    return [];
  }
}

/** Without prices the kWh are still right, so they are shown without DKK. */
async function pricesOrNone(
  source: PriceSource,
  range: DateRange,
  area: PriceArea,
): Promise<PricePoint[]> {
  try {
    return await source.getPrices(range, area);
  } catch {
    return [];
  }
}

function daysIn(range: DateRange): DateRange[] {
  const days: DateRange[] = [];
  for (
    let day = dayRange(range.start);
    day.start < range.end;
    day = dayRange(day.end)
  ) {
    days.push(day);
  }
  return days;
}

// #endregion
