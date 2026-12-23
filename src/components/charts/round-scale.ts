/** Round values for the lines behind a bar chart. */
export interface RoundScale {
  /** Lowest first. Always has 0. */
  ticks: number[];
  /** Where a value is, as a fraction of the height from the top: 0 to 1. */
  placeOf: (value: number) => number;
}

const ROUND_NUMBERS = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

/**
 * From 0 to just above the highest value in two round steps, so the bars fill the height. Goes
 * below 0 when a value does: with a negative price, electricity costs less than nothing.
 */
export function roundScale(values: number[]): RoundScale {
  const most = Math.max(0, ...values);
  const least = Math.min(0, ...values);
  const largest = Math.max(most, -least);
  if (largest === 0) return { ticks: [0], placeOf: () => 1 };

  const step = roundUp(largest / 2);
  const stepsAbove = Math.ceil(most / step);
  const stepsBelow = Math.ceil(-least / step);
  const stepCount = stepsAbove + stepsBelow;

  return {
    ticks: Array.from(
      { length: stepCount + 1 },
      (_, index) => (index - stepsBelow) * step,
    ),
    placeOf: (value) => (stepsAbove - value / step) / stepCount,
  };
}

function roundUp(value: number): number {
  const size = 10 ** Math.floor(Math.log10(value));
  const factor = ROUND_NUMBERS.find((round) => round * size >= value) ?? 10;
  return factor * size;
}
