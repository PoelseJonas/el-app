import { describe, expect, it } from "vitest";
import { roundScale } from "@/components/charts/round-scale";

describe("roundScale", () => {
  it("goes from 0 to just above the highest value in two round steps", () => {
    // Arrange
    const values = [12.2, 17.49];

    // Act
    const { ticks, placeOf } = roundScale(values);

    // Assert
    expect(ticks).toEqual([0, 10, 20]);
    expect(placeOf(0)).toBe(1);
    expect(placeOf(10)).toBe(0.5);
    expect(placeOf(20)).toBe(0);
  });

  it("goes below 0 when a value does", () => {
    // Arrange: a negative price.
    const values = [1.8, -0.4];

    // Act
    const { ticks, placeOf } = roundScale(values);

    // Assert
    expect(ticks).toEqual([-1, 0, 1, 2]);
    expect(placeOf(0)).toBeCloseTo(2 / 3);
    expect(placeOf(-1)).toBe(1);
  });

  it("only has 0 when there is nothing to show", () => {
    // Arrange
    const values = [0, 0];

    // Act
    const { ticks, placeOf } = roundScale(values);

    // Assert
    expect(ticks).toEqual([0]);
    expect(placeOf(0)).toBe(1);
  });
});
