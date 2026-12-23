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

  it("gives each view its own scale, so small steps also fill the height", () => {
    // Arrange: the hours only differ a little from normal, and the days a lot.
    const hours = [step(2.1, 2), step(0.9, 1)];
    const days = [step(30, 10), step(5, 10)];

    // Act
    const result = staircases(usage({ hours, days }));

    // Assert
    expect(result.hours.baseline).toBeCloseTo(0.5);
    expect(result.hours.levels[0]).toBeCloseTo(0);
    expect(result.hours.levels[1]).toBeCloseTo(1);
  });

  it("compares the hours in kWh, also when nothing is normally used", () => {
    // Arrange: +1 kWh where 0 is normal, and -1 kWh of the 8 that are normal.
    const hours = [step(1, 0), step(7, 8)];

    // Act
    const { hours: staircase } = staircases(usage({ hours }));

    // Assert
    expect(staircase).toEqual({
      hasNormal: true,
      baseline: 0.5,
      levels: [0, 1],
    });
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

  it("has no height for a normal of 0 kWh", () => {
    // Arrange: a share of 0 does not exist.
    const days = [step(5, 0), step(0, 0)];

    // Act
    const { days: staircase } = staircases(usage({ days }));

    // Assert
    expect(staircase.levels).toEqual([undefined, undefined]);
  });
});
