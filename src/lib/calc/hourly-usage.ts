// Combines consumption with prices and CO2, hour by hour.
// A value that is not known is left out and counted, never 0: a missing price counted as 0
// would make the electricity look cheaper than it was.

import {
  coversHourOnce,
  sumKnown,
  type ConsumptionDay,
  type ConsumptionHour,
} from "@/lib/calc/consumption";
import { averageCo2ByHour, averagePricesByHour } from "@/lib/calc/hourly";
import type {
  Co2Point,
  HourlyUsage,
  IntervalLength,
  PricePoint,
} from "@/lib/domain/types";
import {
  compareByStart,
  dayRange,
  startOfHour,
  startOfMonth,
} from "@/lib/utils/time";

// #region Types

/**
 * Sums for a Danish day or month. Each sum covers the hours where its own value is known and is
 * left out when there are none, so the sums can cover different hours: see the counts.
 */
export interface UsageSum {
  /** Danish midnight at the start of the day or month. */
  start: Date;
  consumptionKwh?: number;
  costDkk?: number;
  co2Gram?: number;
  hoursWithoutConsumption: number;
  /** Hours left out of `costDkk`, because the consumption or the price is missing. */
  hoursWithoutCost: number;
  /** Hours left out of `co2Gram`, because the consumption or the CO2 value is missing. */
  hoursWithoutCo2: number;
  /** Hours in `co2Gram` that use forecast CO2, so the sum is not fully measured. */
  hoursWithForecastCo2: number;
}

// #endregion

// #region Public API

/**
 * Consumption (kWh), spot price (DKK/kWh), cost (DKK) and CO2 (g) for every hour of `days`,
 * also the hours where something is missing. Prices and CO2 can be 15- and 5-minute values,
 * but must all be from the price area of the meter. An hour they do not cover fully has no price
 * or no CO2, because the mean of the values that did arrive could be far off.
 */
export function hourlyUsage(
  days: ConsumptionDay[],
  prices: PricePoint[],
  co2Points: Co2Point[],
): HourlyUsage[] {
  const priceByHour = byStart(averagePricesByHour(inCompleteHours(prices)));
  const co2ByHour = byStart(co2ByCompleteHour(co2Points));
  const hours = days.flatMap((day) => day.hours);

  return hours.map((hour) =>
    toHourlyUsage(
      hour,
      priceByHour.get(hour.start.getTime())?.priceDkkPerKwh,
      co2ByHour.get(hour.start.getTime()),
    ),
  );
}

/** Consumption (kWh), cost (DKK) and CO2 (g) per Danish day, in time order. */
export function usageByDay(hours: HourlyUsage[]): UsageSum[] {
  return sumByPeriod(hours, (hour) => dayRange(hour.start).start);
}

/**
 * Consumption (kWh), cost (DKK) and CO2 (g) per Danish month, in time order. Only `hours` are
 * counted, so a month they do not cover fully is a sum so far, without being marked as such.
 */
export function usageByMonth(hours: HourlyUsage[]): UsageSum[] {
  return sumByPeriod(hours, (hour) => startOfMonth(hour.start));
}

/**
 * The `count` hours with the highest cost (DKK), highest first. On a tie the earlier hour is
 * first. Hours without a cost cannot be ranked and are left out.
 */
export function mostExpensiveHours<T extends HourlyUsage>(
  hours: T[],
  count: number,
): T[] {
  return highestHours(hours, (hour) => hour.costDkk, count);
}

/**
 * The `count` hours with the highest CO2 emission (g), highest first. On a tie the earlier hour
 * is first. Hours without a CO2 value cannot be ranked and are left out.
 */
export function dirtiestHours(
  hours: HourlyUsage[],
  count: number,
): HourlyUsage[] {
  return highestHours(hours, (hour) => hour.co2Gram, count);
}

/** CO2 per hour for the hours that are fully covered: what hourlyUsage uses, in fewer points. */
export function co2ByCompleteHour(co2Points: Co2Point[]): Co2Point[] {
  return averageCo2ByHour(inCompleteHours(co2Points));
}

// #endregion

// #region Helpers

/** The points of the hours that are covered from start to end. */
function inCompleteHours<
  T extends { start: Date; intervalLength: IntervalLength },
>(points: T[]): T[] {
  const pointsByHour = Map.groupBy(points, (point) =>
    startOfHour(point.start).getTime(),
  );
  return [...pointsByHour].flatMap(([hourStart, pointsOfHour]) =>
    coversHourOnce(new Date(hourStart), pointsOfHour) ? pointsOfHour : [],
  );
}

/** Items keyed by their start time (ms), because two equal Dates are not the same Map key. */
function byStart<T extends { start: Date }>(items: T[]): Map<number, T> {
  return new Map(items.map((item) => [item.start.getTime(), item]));
}

function toHourlyUsage(
  { start, consumptionKwh }: ConsumptionHour,
  priceDkkPerKwh: number | undefined,
  co2: Co2Point | undefined,
): HourlyUsage {
  const co2GramPerKwh = co2?.co2GramPerKwh;

  return {
    start,
    consumptionKwh,
    priceDkkPerKwh,
    costDkk: multiplyKnown(consumptionKwh, priceDkkPerKwh),
    co2GramPerKwh,
    co2Gram: multiplyKnown(consumptionKwh, co2GramPerKwh),
    isCo2Forecast: co2?.isForecast,
  };
}

function sumByPeriod(
  hours: HourlyUsage[],
  periodStart: (hour: HourlyUsage) => Date,
): UsageSum[] {
  // A Map keeps insertion order, so sorting the hours first gives sorted periods.
  const hoursByPeriod = Map.groupBy(hours.toSorted(compareByStart), (hour) =>
    periodStart(hour).getTime(),
  );
  return [...hoursByPeriod].map(([start, hoursInPeriod]) =>
    sumUsage(new Date(start), hoursInPeriod),
  );
}

/** Sums `hours` whatever period they cover. */
export function sumUsage(start: Date, hours: HourlyUsage[]): UsageSum {
  const consumption = hours.map((hour) => hour.consumptionKwh);
  const costs = hours.map((hour) => hour.costDkk);
  const co2 = hours.map((hour) => hour.co2Gram);

  return {
    start,
    consumptionKwh: sumKnown(consumption),
    costDkk: sumKnown(costs),
    co2Gram: sumKnown(co2),
    hoursWithoutConsumption: countMissing(consumption),
    hoursWithoutCost: countMissing(costs),
    hoursWithoutCo2: countMissing(co2),
    hoursWithForecastCo2: hours.filter(hasForecastEmission).length,
  };
}

function hasForecastEmission(hour: HourlyUsage): boolean {
  return hour.co2Gram !== undefined && hour.isCo2Forecast === true;
}

function countMissing(values: (number | undefined)[]): number {
  return values.filter((value) => value === undefined).length;
}

function highestHours<T extends HourlyUsage>(
  hours: T[],
  valueOf: (hour: T) => number | undefined,
  count: number,
): T[] {
  const ranked: { hour: T; value: number }[] = [];
  for (const hour of hours) {
    const value = valueOf(hour);
    if (value !== undefined) ranked.push({ hour, value });
  }

  ranked.sort((a, b) => b.value - a.value || compareByStart(a.hour, b.hour));
  return ranked.slice(0, count).map(({ hour }) => hour);
}

/** The product, or undefined when one of the values is not known. */
function multiplyKnown(
  a: number | undefined,
  b: number | undefined,
): number | undefined {
  if (a === undefined || b === undefined) return undefined;
  // 0 × a negative price is -0, which would be shown as "-0,00 kr.". Adding 0 makes it 0.
  return a * b + 0;
}

// #endregion
