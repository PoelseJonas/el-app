// Sorts electricity consumption into Danish days and hours, and keeps track of what is missing.
// An hour without data is "missing", never 0: 0 kWh is a real measurement (e.g. a power cut),
// and counting a gap as 0 would make the total look lower than it was.

import type {
  ConsumptionPoint,
  DateRange,
  IntervalLength,
} from "@/lib/domain/types";
import {
  addHour,
  compareByStart,
  hourStartsIn,
  startOfHour,
} from "@/lib/utils/time";

// #region Types

export interface ConsumptionHour {
  start: Date;
  /** Left out when the hour is missing. */
  consumptionKwh?: number;
}

export interface ConsumptionDay {
  /** Danish midnight. */
  start: Date;
  /** Every hour of the day in time order, also the missing ones: 23, 24 or 25 hours. */
  hours: ConsumptionHour[];
  /** Sum of the hours that have data. Left out when none of them do. */
  totalKwh?: number;
  missingHourCount: number;
}

// #endregion

// #region Public API

/** Hourly consumption in kWh for each of `days`. Other units and days are ignored. */
export function consumptionByDay(
  points: ConsumptionPoint[],
  days: DateRange[],
): ConsumptionDay[] {
  const kwhPoints = points.filter((point) => point.unit === "kWh");
  const pointsByHour = groupByHour(kwhPoints);
  return days.map((day) => toConsumptionDay(day, pointsByHour));
}

/** Sum of the values that exist, in their own unit, or undefined when there are none. */
export function sumKnown(values: (number | undefined)[]): number | undefined {
  const measured = values.filter((value) => value !== undefined);
  if (measured.length === 0) return undefined;
  return measured.reduce((total, value) => total + value, 0);
}

const MS_PER_MINUTE = 60_000;

/** How much of an hour each interval covers. Days and months cannot be split into hours. */
const MINUTES_COVERED: Partial<Record<IntervalLength, number>> = {
  "5min": 5,
  "15min": 15,
  hour: 60,
};

/**
 * True if each point starts where the one before ended, from the start of the hour to its end.
 * Also used for prices and CO2, so all three follow the same rule for a complete hour.
 */
export function coversHourOnce(
  hourStart: Date,
  points: { start: Date; intervalLength: IntervalLength }[],
): boolean {
  let coveredUntil = hourStart.getTime();

  for (const point of points.toSorted(compareByStart)) {
    const minutes = MINUTES_COVERED[point.intervalLength];
    if (minutes === undefined) return false;
    if (point.start.getTime() !== coveredUntil) return false;
    coveredUntil += minutes * MS_PER_MINUTE;
  }

  return coveredUntil === addHour(hourStart).getTime();
}

// #endregion

// #region Helpers

/** Points keyed by the start time (ms) of the hour they begin in. */
type PointsByHour = Map<number, ConsumptionPoint[]>;

function groupByHour(points: ConsumptionPoint[]): PointsByHour {
  return Map.groupBy(points, (point) => startOfHour(point.start).getTime());
}

function toConsumptionDay(
  day: DateRange,
  pointsByHour: PointsByHour,
): ConsumptionDay {
  const hours = hourStartsIn(day).map((start) => ({
    start,
    consumptionKwh: hourConsumption(
      start,
      pointsByHour.get(start.getTime()) ?? [],
    ),
  }));

  return {
    start: day.start,
    hours,
    totalKwh: sumKnown(hours.map((hour) => hour.consumptionKwh)),
    missingHourCount: hours.filter(isMissing).length,
  };
}

function isMissing(hour: ConsumptionHour): boolean {
  return hour.consumptionKwh === undefined;
}

/**
 * The hour's consumption, or undefined unless its points cover the whole hour exactly once.
 * Three of four quarters would give a too low number, and a repeated one can hide a gap.
 */
function hourConsumption(
  hourStart: Date,
  points: ConsumptionPoint[],
): number | undefined {
  if (!coversHourOnce(hourStart, points)) return undefined;
  return sumKnown(points.map((point) => point.quantity));
}

// #endregion
