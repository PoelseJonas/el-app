// Sorts electricity consumption into Danish days and hours, and keeps track of what is missing.
// An hour without data is "missing", never 0: 0 kWh is a real measurement (e.g. a power cut),
// and counting a gap as 0 would make the total look lower than it was.

import type {
  ConsumptionPoint,
  DateRange,
  IntervalLength,
} from "@/lib/domain/types";
import { hourStartsIn, startOfHour } from "@/lib/utils/time";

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

/** Sum in kWh of the values that exist, or undefined when there are none. */
export function sumKwh(values: (number | undefined)[]): number | undefined {
  const measured = values.filter((value) => value !== undefined);
  if (measured.length === 0) return undefined;
  return measured.reduce((total, value) => total + value, 0);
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
    consumptionKwh: hourConsumption(pointsByHour.get(start.getTime()) ?? []),
  }));

  return {
    start: day.start,
    hours,
    totalKwh: sumKwh(hours.map((hour) => hour.consumptionKwh)),
    missingHourCount: hours.filter(isMissing).length,
  };
}

function isMissing(hour: ConsumptionHour): boolean {
  return hour.consumptionKwh === undefined;
}

/** How much of an hour each interval covers. Days and months cannot be split into hours. */
const MINUTES_COVERED: Partial<Record<IntervalLength, number>> = {
  "5min": 5,
  "15min": 15,
  hour: 60,
};

/**
 * The hour's consumption, or undefined unless its points cover exactly 60 minutes. Three of four
 * quarters would give a too low number, and the same hour sent twice a too high one.
 */
function hourConsumption(points: ConsumptionPoint[]): number | undefined {
  const minutesCovered = points.reduce(
    (total, point) => total + (MINUTES_COVERED[point.intervalLength] ?? 0),
    0,
  );
  const hasOtherIntervals = points.some(
    (point) => MINUTES_COVERED[point.intervalLength] === undefined,
  );
  if (minutesCovered !== 60 || hasOtherIntervals) return undefined;

  return sumKwh(points.map((point) => point.quantity));
}

// #endregion
