// What the "Forbrug" page shows: the user's own use in kWh, DKK and CO2 per hour, day, week and
// month. Asks for the same period as the front page, so the answers can be reused.

import { consumptionByDay } from "@/lib/calc/consumption";
import { hourlyUsage } from "@/lib/calc/hourly-usage";
import { usagePeriods, type UsagePeriods } from "@/lib/calc/usage-periods";
import type { Co2Source } from "@/lib/domain/sources";
import type { PriceArea } from "@/lib/domain/types";
import { getElectricityMeters } from "./electricity-meters";
import {
  daysIn,
  emptyOnError,
  shownConsumption,
  shownPeriod,
  type OwnUsageSources,
} from "./get-own-usage";
import { loadUsage, type LoadedUsage } from "./load-usage";

export interface UsagePeriodsSources extends OwnUsageSources {
  co2Source: Co2Source;
}

/** Has no metering point ID on purpose: it is personal data the page does not need. */
export interface UsageHistory {
  /** Left out when the meter has no use yet. */
  periods?: UsagePeriods;
  /** Only the first meter's data is shown, so the page must say so when there are more. */
  electricityMeterCount: number;
}

/**
 * `area` is used when the meter's own price area is not known. Without prices or CO2 the rest is
 * still right, so an error there only leaves those values out.
 */
export function getUsagePeriods(
  {
    consumptionSource,
    demoSource,
    priceSource,
    co2Source,
  }: UsagePeriodsSources,
  area: PriceArea,
  now: Date,
): Promise<LoadedUsage<UsageHistory>> {
  return loadUsage(consumptionSource, demoSource, async (source) => {
    const electricityMeters = await getElectricityMeters(source);
    const electricityMeterCount = electricityMeters.length;
    const shownMeter = electricityMeters.at(0);
    if (!shownMeter) return { electricityMeterCount };

    const period = shownPeriod(now);
    const meterArea = shownMeter.priceArea ?? area;
    const [points, prices, co2] = await Promise.all([
      shownConsumption(source, shownMeter.id, now),
      emptyOnError(priceSource.getPrices(period, meterArea)),
      emptyOnError(co2Source.getCo2(period, meterArea)),
    ]);
    const days = consumptionByDay(points, daysIn(period));

    return {
      periods: usagePeriods(hourlyUsage(days, prices, co2), now),
      electricityMeterCount,
    };
  });
}
