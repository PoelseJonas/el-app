// "Had you used the electricity from your 3 most expensive hours in the 3 cheapest instead, you
// would have saved this much." Calculated for each Danish day on its own (docs/decisions.md).

import { lowestHours } from "@/lib/calc/best-hours";
import { sumKnown } from "@/lib/calc/consumption";
import { mean } from "@/lib/calc/hourly";
import { mostExpensiveHours } from "@/lib/calc/hourly-usage";
import type { HourlyUsage } from "@/lib/domain/types";
import { compareByStart, dayRange } from "@/lib/utils/time";

// #region Types

export interface DaySavings {
  /** Danish midnight. */
  start: Date;
  /** Never negative. Left out when too few hours are known to pick the hours below. */
  savedDkk?: number;
  /** Only what is cheaper to move, so it can be less than `expensiveHours` used. */
  movedKwh?: number;
  /** The hours with the highest cost, highest first. Empty when too few hours are known. */
  expensiveHours: HourlyUsage[];
  /** The hours with the lowest price, in time order. Empty when too few hours are known. */
  cheapHours: HourlyUsage[];
  /** Hours whose cost is not known, because the consumption or the price is missing. */
  skippedHourCount: number;
}

// #endregion

// #region Public API

/** How many expensive hours are moved, and how many cheap hours they are split equally between. */
const HOURS_TO_MOVE = 3;

/** What moving the most expensive hours would have saved (DKK), per Danish day in time order. */
export function savingsByDay(hours: HourlyUsage[]): DaySavings[] {
  // A Map keeps insertion order, so sorting the hours first gives sorted days.
  const hoursByDay = Map.groupBy(hours.toSorted(compareByStart), (hour) =>
    dayRange(hour.start).start.getTime(),
  );
  return [...hoursByDay].map(([start, hoursOfDay]) =>
    toDaySavings(new Date(start), hoursOfDay),
  );
}

// #endregion

// #region Helpers

type PricedHour = HourlyUsage & { priceDkkPerKwh: number };
type CompleteHour = PricedHour & { consumptionKwh: number };

function hasPrice(hour: HourlyUsage): hour is PricedHour {
  return hour.priceDkkPerKwh !== undefined;
}

function isComplete(hour: HourlyUsage): hour is CompleteHour {
  return hasPrice(hour) && hour.consumptionKwh !== undefined;
}

function toDaySavings(start: Date, hoursOfDay: HourlyUsage[]): DaySavings {
  const completeHours = hoursOfDay.filter(isComplete);
  const skippedHourCount = hoursOfDay.length - completeHours.length;

  const expensiveHours = mostExpensiveHours(completeHours, HOURS_TO_MOVE);
  const cheapHours = cheapestHoursExcept(expensiveHours, hoursOfDay);

  const hasEnoughHours =
    expensiveHours.length === HOURS_TO_MOVE &&
    cheapHours.length === HOURS_TO_MOVE;
  if (!hasEnoughHours) {
    return { start, expensiveHours: [], cheapHours: [], skippedHourCount };
  }

  const moves = movesThatSave(expensiveHours, cheapHours);
  return {
    start,
    savedDkk: sumKnown(moves.map((move) => move.savedDkk)) ?? 0,
    movedKwh: sumKnown(moves.map((move) => move.movedKwh)) ?? 0,
    expensiveHours,
    cheapHours,
    skippedHourCount,
  };
}

/** Also hours without consumption data: electricity could still have been used in them. */
function cheapestHoursExcept(
  expensiveHours: HourlyUsage[],
  hoursOfDay: HourlyUsage[],
): PricedHour[] {
  const otherHours = hoursOfDay
    .filter(hasPrice)
    .filter((hour) => !expensiveHours.includes(hour));
  return lowestHours(otherHours, (hour) => hour.priceDkkPerKwh, HOURS_TO_MOVE);
}

/** What is moved away from one hour, and what that saves. */
interface Move {
  movedKwh: number;
  savedDkk: number;
}

/** An expensive hour can have a low price (a car charging at night). Then it stays. */
function movesThatSave(
  expensiveHours: CompleteHour[],
  cheapHours: PricedHour[],
): Move[] {
  const moves: Move[] = [];

  for (const { consumptionKwh, priceDkkPerKwh } of expensiveHours) {
    // The mean of the differences, not the difference from the mean: that one can be a tiny
    // rounding error instead of 0 when the prices are equal.
    const savedDkkPerKwh = mean(
      cheapHours.map((cheap) => priceDkkPerKwh - cheap.priceDkkPerKwh),
    );
    if (savedDkkPerKwh <= 0) continue;
    moves.push({
      movedKwh: consumptionKwh,
      savedDkk: consumptionKwh * savedDkkPerKwh,
    });
  }
  return moves;
}

// #endregion
