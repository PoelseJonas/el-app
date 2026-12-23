// Turns usage steps into the heights of the staircase on the front page.

import type { OwnUsage, UsageStep } from "@/lib/calc/own-usage";

// #region Types

/** Places are fractions of the drawing's height, measured from the top: 0 to 1. */
export interface Staircase {
  /** False without enough history: then the steps stand on 0 kWh, and nothing is compared. */
  hasNormal: boolean;
  /** Where the "normal" line is, or 0 kWh when there is no such line. */
  baseline: number;
  /** One per step. Undefined where the height is not known. */
  levels: (number | undefined)[];
}

// #endregion

// #region Public API

/**
 * The four staircases, each with its own scale: 3 hours differ much less from normal than a whole
 * day, so with a shared scale their steps would be too small to see.
 */
export function staircases(usage: OwnUsage): Record<keyof OwnUsage, Staircase> {
  return {
    // In kWh: they are all part of the same day.
    hours: toStaircase(usage.hours, differenceInKwh),
    days: toStaircase(usage.days, differenceAsShare),
    weeks: toStaircase(usage.weeks, differenceAsShare),
    months: toStaircase(usage.months, differenceAsShare),
  };
}

// #endregion

// #region Helpers

type Difference = number | undefined;

function toStaircase(
  steps: UsageStep[],
  differenceOf: (step: UsageStep) => Difference,
): Staircase {
  return hasEnoughNormals(steps)
    ? aroundNormal(steps.map(differenceOf))
    : fromZero(steps);
}

/** Otherwise most of the staircase would be holes, although the use itself is known. */
function hasEnoughNormals(steps: UsageStep[]): boolean {
  const known = steps.filter((step) => step.consumptionKwh !== undefined);
  const withNormal = known.filter((step) => step.normalKwh !== undefined);
  return withNormal.length * 2 > known.length;
}

function differenceInKwh({ consumptionKwh, normalKwh }: UsageStep): Difference {
  if (consumptionKwh === undefined || normalKwh === undefined) return undefined;
  return consumptionKwh - normalKwh;
}

/** The difference from normal as a share of the step's own normal: 0.1 is 10 % more. */
function differenceAsShare(step: UsageStep): Difference {
  const difference = differenceInKwh(step);
  // A share of 0 kWh does not exist.
  if (difference === undefined || !step.normalKwh) return undefined;
  return difference / step.normalKwh;
}

/** The step furthest over normal reaches the top, and the one furthest under the bottom. */
function aroundNormal(differences: Difference[]): Staircase {
  const known = differences.filter((difference) => difference !== undefined);
  const most = Math.max(0, ...known);
  const least = Math.min(0, ...known);
  // Every step is exactly normal: a flat line in the middle.
  const span = most - least;
  const placeOf = (difference: number) =>
    span === 0 ? 0.5 : (most - difference) / span;

  return {
    hasNormal: true,
    baseline: placeOf(0),
    levels: differences.map((difference) =>
      difference === undefined ? undefined : placeOf(difference),
    ),
  };
}

function fromZero(steps: UsageStep[]): Staircase {
  const mostKwh = Math.max(0, ...steps.map((step) => step.consumptionKwh ?? 0));
  const placeOf = (kwh: number) => (mostKwh === 0 ? 1 : 1 - kwh / mostKwh);

  return {
    hasNormal: false,
    baseline: 1,
    levels: steps.map(({ consumptionKwh }) =>
      consumptionKwh === undefined ? undefined : placeOf(consumptionKwh),
    ),
  };
}

// #endregion
