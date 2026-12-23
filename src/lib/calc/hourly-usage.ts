// Combines consumption with prices and CO2, hour by hour.
// A value that is not known is left out and counted, never 0: a missing price counted as 0
// would make the electricity look cheaper than it was.

import type { ConsumptionDay, ConsumptionHour } from "@/lib/calc/consumption";
import { averageCo2ByHour, averagePricesByHour } from "@/lib/calc/hourly";
import type { Co2Point, HourlyUsage, PricePoint } from "@/lib/domain/types";

// #region Public API

/**
 * Consumption (kWh), spot price (DKK/kWh), cost (DKK) and CO2 (g) for every hour of `days`,
 * also the hours where something is missing. Prices and CO2 can be 15- and 5-minute values,
 * but must all be from the price area of the meter.
 */
export function hourlyUsage(
  days: ConsumptionDay[],
  prices: PricePoint[],
  co2Points: Co2Point[],
): HourlyUsage[] {
  const priceByHour = byStart(averagePricesByHour(prices));
  const co2ByHour = byStart(averageCo2ByHour(co2Points));
  const hours = days.flatMap((day) => day.hours);

  return hours.map((hour) =>
    toHourlyUsage(
      hour,
      priceByHour.get(hour.start.getTime())?.priceDkkPerKwh,
      co2ByHour.get(hour.start.getTime())?.co2GramPerKwh,
    ),
  );
}

// #endregion

// #region Helpers

/** Items keyed by their start time (ms), because two equal Dates are not the same Map key. */
function byStart<T extends { start: Date }>(items: T[]): Map<number, T> {
  return new Map(items.map((item) => [item.start.getTime(), item]));
}

function toHourlyUsage(
  { start, consumptionKwh }: ConsumptionHour,
  priceDkkPerKwh: number | undefined,
  co2GramPerKwh: number | undefined,
): HourlyUsage {
  return {
    start,
    consumptionKwh,
    priceDkkPerKwh,
    costDkk: multiplyKnown(consumptionKwh, priceDkkPerKwh),
    co2GramPerKwh,
    co2Gram: multiplyKnown(consumptionKwh, co2GramPerKwh),
  };
}

/** The product, or undefined when one of the values is not known. */
function multiplyKnown(
  a: number | undefined,
  b: number | undefined,
): number | undefined {
  if (a === undefined || b === undefined) return undefined;
  return a * b;
}

// #endregion
