// The user's electricity use in kWh, DKK and g CO2 per hour, day, week and month, for "Forbrug".
//
// Unlike own-usage.ts, nothing is compared here, so a period with missing hours still gets the sum
// of the hours that are known. The counts in UsageSum say what is missing.

import { sumUsage, type UsageSum } from "@/lib/calc/hourly-usage";
import {
  DAY_COUNT,
  MONTH_COUNT,
  newestOffset,
  WEEK_COUNT,
  type RangeAt,
} from "@/lib/calc/own-usage";
import type { DateRange, HourlyUsage } from "@/lib/domain/types";
import {
  dayRange,
  hourStartsIn,
  monthRange,
  weekRange,
} from "@/lib/utils/time";

/** All lists are oldest first and end with the newest period that is over and has any use. */
export interface UsagePeriods {
  /** Every hour of the newest day: 24, or 23 or 25 when summer time starts or ends. */
  hours: UsageSum[];
  /** 7 days. The last one is the day in `hours`. */
  days: UsageSum[];
  /** 8 weeks. Empty when no whole week is over since the first use. */
  weeks: UsageSum[];
  /** 12 months. Empty in the same way. */
  months: UsageSum[];
}

/** Undefined when there is no use before today. Hours outside `hours` count as missing. */
export function usagePeriods(
  hours: HourlyUsage[],
  now: Date,
): UsagePeriods | undefined {
  const hourByStart = new Map(
    hours.map((hour) => [hour.start.getTime(), hour]),
  );
  const hoursIn = (range: DateRange) =>
    hourStartsIn(range).map(
      (start) => hourByStart.get(start.getTime()) ?? { start },
    );
  const hasUse = (range: DateRange) =>
    hoursIn(range).some((hour) => hour.consumptionKwh !== undefined);

  /** The `count` periods up to and including the newest one with any use. */
  const newestPeriods = (rangeAt: RangeAt, count: number): DateRange[] => {
    const newest = newestOffset(rangeAt, hasUse, hours[0]?.start);
    if (newest === undefined) return [];
    return Array.from({ length: count }, (_, index) =>
      rangeAt(newest - (count - 1) + index),
    );
  };
  const sumOf = (range: DateRange) => sumUsage(range.start, hoursIn(range));

  const days = newestPeriods((offset) => dayRange(now, offset), DAY_COUNT);
  const newestDay = days.at(-1);
  if (!newestDay) return undefined;

  return {
    hours: hoursIn(newestDay).map((hour) => sumUsage(hour.start, [hour])),
    days: days.map(sumOf),
    weeks: newestPeriods((offset) => weekRange(now, offset), WEEK_COUNT).map(
      sumOf,
    ),
    months: newestPeriods((offset) => monthRange(now, offset), MONTH_COUNT).map(
      sumOf,
    ),
  };
}
