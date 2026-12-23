// Turns usage steps into the heights of the staircase on the front page.

import { sumKnown } from "@/lib/calc/consumption";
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
 * The four staircases. The ones with a "normal" line share one scale and one place for the line,
 * so 10 % more is equally high in all of them, and the line does not jump between tabs.
 */
export function staircases(usage: OwnUsage): Record<keyof OwnUsage, Staircase> {
  const differences = {
    hours: hourDifferences(usage.hours),
    days: usage.days.map(ownDifference),
    weeks: usage.weeks.map(ownDifference),
    months: usage.months.map(ownDifference),
  };
  const compared = (view: keyof OwnUsage) =>
    hasEnoughNormals(usage[view]) ? differences[view] : [];
  const scale = sharedScale([
    ...compared("hours"),
    ...compared("days"),
    ...compared("weeks"),
    ...compared("months"),
  ]);

  const toStaircase = (view: keyof OwnUsage): Staircase =>
    hasEnoughNormals(usage[view])
      ? aroundNormal(differences[view], scale)
      : fromZero(usage[view]);
  return {
    hours: toStaircase("hours"),
    days: toStaircase("days"),
    weeks: toStaircase("weeks"),
    months: toStaircase("months"),
  };
}

// #endregion

// #region Helpers

type Difference = number | undefined;

/** Otherwise most of the staircase would be holes, although the use itself is known. */
function hasEnoughNormals(steps: UsageStep[]): boolean {
  const known = steps.filter((step) => step.consumptionKwh !== undefined);
  const withNormal = known.filter((step) => step.normalKwh !== undefined);
  return withNormal.length * 2 > known.length;
}

/** The difference from normal as a share of the step's own normal: 0.1 is 10 % more. */
function ownDifference(step: UsageStep): Difference {
  return differenceAsShareOf(step.normalKwh, step);
}

/** As a share of the whole day, so the 8 steps add up to the day's step. */
function hourDifferences(steps: UsageStep[]): Difference[] {
  const normalDay = sumKnown(steps.map((step) => step.normalKwh));
  return steps.map((step) => differenceAsShareOf(normalDay, step));
}

function differenceAsShareOf(
  whole: number | undefined,
  { consumptionKwh, normalKwh }: UsageStep,
): Difference {
  // A share of 0 kWh does not exist.
  if (!whole) return undefined;
  if (consumptionKwh === undefined || normalKwh === undefined) return undefined;
  return (consumptionKwh - normalKwh) / whole;
}

interface Scale {
  most: number;
  least: number;
}

function sharedScale(differences: Difference[]): Scale {
  const known = differences.filter((difference) => difference !== undefined);
  return { most: Math.max(0, ...known), least: Math.min(0, ...known) };
}

function aroundNormal(
  differences: Difference[],
  { most, least }: Scale,
): Staircase {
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
