/** How a price or CO2 value compares with the rest of its day. */
export type Level = "low" | "mid" | "high";

/**
 * Splits the values of one day into thirds: the lowest third is "low", the highest is "high".
 * Compared with the same day only, so "low" on an expensive day can still be a high price.
 * Equal values always get the same level, so a level can hold more than a third.
 */
export function levelsWithinDay(values: number[]): Level[] {
  const lowestFirst = values.toSorted((a, b) => a - b);
  const third = Math.floor(values.length / 3);

  // Too few values to compare.
  if (third === 0) return values.map(() => "mid");

  const highestLow = lowestFirst[third - 1];
  const lowestHigh = lowestFirst[values.length - third];
  if (highestLow === lowestHigh) return values.map(() => "mid");

  return values.map((value) => {
    if (value <= highestLow) return "low";
    if (value >= lowestHigh) return "high";
    return "mid";
  });
}
