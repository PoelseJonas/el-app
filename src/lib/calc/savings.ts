// "You would have saved this much if you had moved X % of your consumption to the cheapest hours."
// Method: the same share of every hour is moved to the cheapest hour of the same Danish day.
// It ignores how much electricity one hour can realistically hold, so expect a lower real saving.

import { sumKnown } from "@/lib/calc/consumption";
import type { HourlyUsage } from "@/lib/domain/types";
import { dayRange } from "@/lib/utils/time";

// #region Types

export interface Savings {
  /** Left out when every hour is skipped. */
  savedDkk?: number;
  /** Includes what was already in the cheapest hour. Left out when every hour is skipped. */
  movedKwh?: number;
  /** Hours not included, because their consumption or price is missing. */
  skippedHourCount: number;
}

// #endregion

// #region Public API

/**
 * What it would have saved (DKK) to use `shareToMove` (0 to 1, so 0.2 is 20 %) of every hour's
 * consumption (kWh) in the cheapest hour of the same Danish day instead.
 * Throws a RangeError when `shareToMove` is outside 0 to 1.
 */
export function savingsFromMoving(
  hours: HourlyUsage[],
  shareToMove: number,
): Savings {
  assertShare(shareToMove);

  const hoursByDay = Map.groupBy(hours, (hour) =>
    dayRange(hour.start).start.getTime(),
  );
  const moves = [...hoursByDay.values()].flatMap((hoursOfDay) =>
    moveToCheapestHour(hoursOfDay, shareToMove),
  );

  return {
    savedDkk: sumKnown(moves.map((move) => move.savedDkk)),
    movedKwh: sumKnown(moves.map((move) => move.movedKwh)),
    skippedHourCount: hours.length - moves.length,
  };
}

// #endregion

// #region Helpers

/** What is moved away from one hour, and what that saves. */
interface Move {
  movedKwh: number;
  savedDkk: number;
}

/** Written so NaN is rejected too. */
function assertShare(shareToMove: number): void {
  const isShare = shareToMove >= 0 && shareToMove <= 1;
  if (!isShare) {
    throw new RangeError(`shareToMove must be 0 to 1, got ${shareToMove}`);
  }
}

/** One move for each hour of the day that has both consumption and price. */
function moveToCheapestHour(
  hoursOfDay: HourlyUsage[],
  shareToMove: number,
): Move[] {
  const cheapestPrice = lowestPrice(hoursOfDay);
  const moves: Move[] = [];

  for (const { consumptionKwh, priceDkkPerKwh } of hoursOfDay) {
    if (consumptionKwh === undefined || priceDkkPerKwh === undefined) continue;
    const movedKwh = consumptionKwh * shareToMove;
    const savedDkk = movedKwh * (priceDkkPerKwh - cheapestPrice);
    moves.push({ movedKwh, savedDkk });
  }
  return moves;
}

/** In DKK/kWh. Also looks at hours without consumption data: they could still be moved to. */
function lowestPrice(hours: HourlyUsage[]): number {
  const prices = hours
    .map((hour) => hour.priceDkkPerKwh)
    .filter((price) => price !== undefined);
  return Math.min(...prices);
}

// #endregion
