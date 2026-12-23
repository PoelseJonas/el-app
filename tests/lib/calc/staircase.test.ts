import { describe, expect, it } from "vitest";
import type { OwnUsage, UsageStep } from "@/lib/calc/own-usage";
import { staircases } from "@/lib/calc/staircase";

// #region Test data

/** Only the amounts matter here, not when it was. */
function step(consumptionKwh?: number, normalKwh?: number): UsageStep {
  const start = new Date("2026-12-22T23:00:00Z");
  return { start, end: start, consumptionKwh, normalKwh };
}

/** Views that are not given have no steps. */
const usage = (views: Partial<OwnUsage>): OwnUsage => ({
  hours: [],
  days: [],
  weeks: [],
  months: [],
  ...views,
});

// #endregion

describe("staircases", () => {
  it("puts steps above and below the normal line by how much they differ from it", () => {
    // Arrange: 30 % more, normal and 10 % less.
    const days = [step(13, 10), step(20, 20), step(9, 10)];

    // Act
    const { days: staircase } = staircases(usage({ days }));

    // Assert: the scale goes from +30 % at the top to -10 % at the bottom.
    expect(staircase.hasNormal).toBe(true);
    expect(staircase.baseline).toBeCloseTo(0.75);
    expect(staircase.levels[0]).toBeCloseTo(0);
    expect(staircase.levels[1]).toBeCloseTo(0.75);
    expect(staircase.levels[2]).toBeCloseTo(1);
  });

  it("uses one scale and one place for the line in all views", () => {
    // Arrange
    const days = [step(12, 10), step(10, 10)];
    const weeks = [step(120, 100), step(80, 100)];

    // Act
    const result = staircases(usage({ days, weeks }));

    // Assert: 20 % more is equally high in both.
    expect(result.days.baseline).toBeCloseTo(0.5);
    expect(result.weeks.baseline).toBeCloseTo(0.5);
    expect(result.days.levels[0]).toBeCloseTo(result.weeks.levels[0] ?? NaN);
  });

  it("measures the hours as a share of the whole day", () => {
    // Arrange: +1 and -1 kWh of a normal day of 10 kWh, and a day that is 10 % over.
    const hours = [step(3, 2), step(7, 8)];
    const days = [step(11, 10), step(9, 10)];

    // Act
    const result = staircases(usage({ hours, days }));

    // Assert
    expect(result.hours.levels[0]).toBeCloseTo(0);
    expect(result.hours.levels[1]).toBeCloseTo(1);
    expect(result.days.levels[0]).toBeCloseTo(0);
  });

  it("is a flat line in the middle when everything is normal", () => {
    // Arrange
    const days = [step(10, 10), step(8, 8)];

    // Act
    const { days: staircase } = staircases(usage({ days }));

    // Assert
    expect(staircase).toEqual({
      hasNormal: true,
      baseline: 0.5,
      levels: [0.5, 0.5],
    });
  });

  it("leaves a hole for a step without a number or without a normal", () => {
    // Arrange
    const days = [step(11, 10), step(undefined, 10), step(9, 10), step(5)];

    // Act
    const { days: staircase } = staircases(usage({ days }));

    // Assert
    expect(staircase.levels[1]).toBeUndefined();
    expect(staircase.levels[3]).toBeUndefined();
  });

  it("stands on 0 kWh without a line when most steps have no normal", () => {
    // Arrange: one of the two known months has last year's.
    const months = [step(100), step(undefined), step(400, 300)];

    // Act
    const { months: staircase } = staircases(usage({ months }));

    // Assert
    expect(staircase).toEqual({
      hasNormal: false,
      baseline: 1,
      levels: [0.75, undefined, 0],
    });
  });

  it("does not let a view without a line change the scale of the others", () => {
    // Arrange: the one month with a normal is 10 times over it.
    const days = [step(11, 10), step(9, 10)];
    const months = [step(100), step(100), step(1000, 100)];

    // Act
    const result = staircases(usage({ days, months }));

    // Assert
    expect(result.days.levels).toEqual([0, 1]);
  });

  it("has no height for a normal of 0 kWh", () => {
    // Arrange: a share of 0 does not exist.
    const days = [step(5, 0), step(0, 0)];

    // Act
    const { days: staircase } = staircases(usage({ days }));

    // Assert
    expect(staircase.levels).toEqual([undefined, undefined]);
  });
});
