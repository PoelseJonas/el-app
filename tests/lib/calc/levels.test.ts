import { describe, expect, it } from "vitest";
import { levelsWithinDay } from "@/lib/calc/levels";

describe("levelsWithinDay", () => {
  it("splits the day into a cheap, a middle and an expensive third", () => {
    // Arrange
    const prices = [5, 1, 6, 2, 4, 3];

    // Act
    const levels = levelsWithinDay(prices);

    // Assert
    expect(levels).toEqual(["high", "low", "high", "low", "mid", "mid"]);
  });

  it("gives equal values the same level", () => {
    // Arrange: a strict third would only fit one of the two 1s and one of the two 9s.
    const prices = [1, 1, 9, 9];

    // Act
    const levels = levelsWithinDay(prices);

    // Assert
    expect(levels).toEqual(["low", "low", "high", "high"]);
  });

  it("calls every hour middle when they all cost the same", () => {
    // Arrange
    const prices = [2, 2, 2];

    // Act
    const levels = levelsWithinDay(prices);

    // Assert
    expect(levels).toEqual(["mid", "mid", "mid"]);
  });

  it("calls every hour middle when there are too few to compare", () => {
    // Arrange
    const prices = [1, 9];

    // Act
    const levels = levelsWithinDay(prices);

    // Assert
    expect(levels).toEqual(["mid", "mid"]);
  });

  it("handles negative prices", () => {
    // Arrange
    const prices = [-2, 0, 1];

    // Act
    const levels = levelsWithinDay(prices);

    // Assert
    expect(levels).toEqual(["low", "mid", "high"]);
  });

  it("returns nothing for a day without values", () => {
    // Arrange
    const noPrices: number[] = [];

    // Act
    const levels = levelsWithinDay(noPrices);

    // Assert
    expect(levels).toEqual([]);
  });
});
