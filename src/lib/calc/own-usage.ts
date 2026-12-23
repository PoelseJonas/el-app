// The user's own electricity use in four views (a day's hours, days, weeks and months), each
// period with what the user normally uses in the same kind of period.
//
// Only complete periods get a number: a day with a missing hour would look like a day with low
// use. The same goes for the cost when an hour has no price.

import { mean } from "@/lib/calc/hourly";
import { sumUsage } from "@/lib/calc/hourly-usage";
import type { DateRange, HourlyUsage } from "@/lib/domain/types";
import {
  dayRange,
  hourStartsIn,
  localHour,
  monthRange,
  weekRange,
} from "@/lib/utils/time";

// #region Types

/** One period: 3 hours, a day, a week or a month. */
export interface UsageStep extends DateRange {
  /** Left out when an hour is missing. */
  consumptionKwh?: number;
  /** Spot price only, like HourlyUsage. Left out when an hour has no price. */
  costDkk?: number;
  /** What the user normally uses in such a period. Left out without enough history. */
  normalKwh?: number;
}

/** All lists are oldest first and end with the newest complete period. */
export interface OwnUsage {
  /** The newest complete day in 8 steps of 3 hours on the clock: 00-03, 03-06 ... */
  hours: UsageStep[];
  /** 7 days. The last one is the day shown in `hours`. */
  days: UsageStep[];
  /** 8 weeks. Empty when no week is complete. */
  weeks: UsageStep[];
  /** 12 months. Empty when no month is complete. */
  months: UsageStep[];
}

// #endregion

// #region Public API

const HOURS_PER_STEP = 3;
export const DAY_COUNT = 7;
export const WEEK_COUNT = 8;
export const MONTH_COUNT = 12;

/** "Normal" is the mean of the 4 weeks before. With fewer than 2 of them it is only a guess. */
const WEEKS_IN_NORMAL = 4;
const MIN_WEEKS_IN_NORMAL = 2;
const DAYS_PER_WEEK = 7;

/**
 * Undefined when no day before `now` is complete. Hours outside `hours` count as missing, so it
 * must reach as far back as "normal" does: two years for the months.
 */
export function ownUsage(
  hours: HourlyUsage[],
  now: Date,
): OwnUsage | undefined {
  const sumOf = createSum(hours);
  const isComplete = (range: DateRange) =>
    sumOf(hourStartsIn(range)).consumptionKwh !== undefined;
  const newestComplete = (rangeAt: RangeAt) =>
    newestOffset(rangeAt, isComplete, hours[0]?.start);

  const dayAt = (offset: number) => dayRange(now, offset);
  const weekAt = (offset: number) => weekRange(now, offset);
  const monthAt = (offset: number) => monthRange(now, offset);

  const newestDay = newestComplete(dayAt);
  if (newestDay === undefined) return undefined;

  return {
    hours: hourSteps(dayAt, newestDay, sumOf),
    days: periodSteps(dayAt, newestDay, DAY_COUNT, sumOf, {
      offsets: weeksBefore(DAYS_PER_WEEK),
      minimum: MIN_WEEKS_IN_NORMAL,
      isSameLength: true,
    }),
    weeks: periodSteps(weekAt, newestComplete(weekAt), WEEK_COUNT, sumOf, {
      offsets: weeksBefore(1),
      minimum: MIN_WEEKS_IN_NORMAL,
      isSameLength: true,
    }),
    // The same month last year.
    months: periodSteps(monthAt, newestComplete(monthAt), MONTH_COUNT, sumOf, {
      offsets: [-12],
      minimum: 1,
      isSameLength: false,
    }),
  };
}

// #endregion

// #region Steps

/** The period `offset` periods from the current one: -1 is yesterday, last week or last month. */
export type RangeAt = (offset: number) => DateRange;

type Sum = Pick<UsageStep, "consumptionKwh" | "costDkk">;
type SumOf = (hourStarts: Date[]) => Sum;

/** Which earlier periods "normal" is the mean of, and how many of them must be complete. */
interface NormalRule {
  /** Counted from the period itself, in periods of the same length. */
  offsets: number[];
  minimum: number;
  /**
   * Periods that are equally long except when summer time starts or ends, so "normal" is adjusted
   * to the hours of the period itself. Not months: "last year" is what was really used then.
   */
  isSameLength: boolean;
}

/** The 4 weeks before, for a view with this many periods in a week. */
function weeksBefore(periodsPerWeek: number): number[] {
  return Array.from(
    { length: WEEKS_IN_NORMAL },
    (_, index) => -(index + 1) * periodsPerWeek,
  );
}

/** The `count` periods up to and including the one at `newest`. */
function periodSteps(
  rangeAt: RangeAt,
  newest: number | undefined,
  count: number,
  sumOf: SumOf,
  normal: NormalRule,
): UsageStep[] {
  if (newest === undefined) return [];

  const offsets = Array.from(
    { length: count },
    (_, index) => newest - (count - 1) + index,
  );
  return offsets.map((offset) => {
    const range = rangeAt(offset);
    const hourStarts = hourStartsIn(range);
    const earlierUse = normal.offsets.map((back) => {
      const earlier = hourStartsIn(rangeAt(offset + back));
      const { consumptionKwh } = sumOf(earlier);
      return normal.isSameLength
        ? perHours(hourStarts.length, consumptionKwh, earlier.length)
        : consumptionKwh;
    });
    return {
      ...range,
      ...sumOf(hourStarts),
      normalKwh: meanOfKnown(earlierUse, normal.minimum),
    };
  });
}

/** Compared with the same 3 hours on the same weekday. */
function hourSteps(
  dayAt: RangeAt,
  newestDay: number,
  sumOf: SumOf,
): UsageStep[] {
  const day = dayAt(newestDay);
  const steps = splitByClock(day);
  const earlierDays = weeksBefore(DAYS_PER_WEEK).map((back) =>
    splitByClock(dayAt(newestDay + back)),
  );

  return steps.map((hourStarts, index) => ({
    start: hourStarts[0],
    end: steps[index + 1]?.[0] ?? day.end,
    ...sumOf(hourStarts),
    normalKwh: meanOfKnown(
      earlierDays.map((earlier) =>
        perHours(
          hourStarts.length,
          sumOf(earlier[index]).consumptionKwh,
          earlier[index].length,
        ),
      ),
      MIN_WEEKS_IN_NORMAL,
    ),
  }));
}

/** By the clock, so 00-03 has 2 hours when summer time starts and 4 when it ends. */
function splitByClock(day: DateRange): Date[][] {
  const steps = Map.groupBy(hourStartsIn(day), (start) =>
    Math.floor(localHour(start) / HOURS_PER_STEP),
  );
  return [...steps.values()];
}

// #endregion

// #region Helpers

/** The newest period before the current one that `isUsable`, back to `firstHour`. */
export function newestOffset(
  rangeAt: RangeAt,
  isUsable: (range: DateRange) => boolean,
  firstHour: Date | undefined,
): number | undefined {
  if (!firstHour) return undefined;

  for (let offset = -1; rangeAt(offset).end > firstHour; offset--) {
    if (isUsable(rangeAt(offset))) return offset;
  }
  return undefined;
}

/** Sums hours by their start. A sum is left out when one of its hours is missing. */
function createSum(hours: HourlyUsage[]): SumOf {
  const hourByStart = new Map(
    hours.map((hour) => [hour.start.getTime(), hour]),
  );

  return (hourStarts) => {
    const found = hourStarts.map(
      (start) => hourByStart.get(start.getTime()) ?? { start },
    );
    const sum = sumUsage(hourStarts[0], found);
    return {
      consumptionKwh:
        sum.hoursWithoutConsumption === 0 ? sum.consumptionKwh : undefined,
      costDkk: sum.hoursWithoutCost === 0 ? sum.costDkk : undefined,
    };
  };
}

/** The same use per hour, but in `hours` hours instead of `usedInHours`. */
function perHours(
  hours: number,
  kwh: number | undefined,
  usedInHours: number,
): number | undefined {
  return kwh === undefined ? undefined : kwh * (hours / usedInHours);
}

function meanOfKnown(
  values: (number | undefined)[],
  minimum: number,
): number | undefined {
  const known = values.filter((value) => value !== undefined);
  return known.length >= minimum ? mean(known) : undefined;
}

// #endregion
