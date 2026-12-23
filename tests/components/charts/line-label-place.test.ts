import { describe, expect, it } from "vitest";
import { lineLabelPlace } from "@/components/charts/line-label-place";

describe("lineLabelPlace", () => {
  it("is above the line where the steps go down", () => {
    // Arrange: the last three steps are below the line.
    const levels = [0.2, 0.7, 0.8, 0.9];

    // Act
    const place = lineLabelPlace(levels, 0.5);

    // Assert
    expect(place).toEqual({ side: "above", right: 1, top: 0.5 });
  });

  it("is below the line where the steps go up, and ends before the next one down", () => {
    // Arrange
    const levels = [0.2, 0.3, 0.1, 0.9];

    // Act
    const place = lineLabelPlace(levels, 0.5);

    // Assert
    expect(place).toEqual({ side: "below", right: 0.75, top: 0.5 });
  });

  it("starts at the left edge when there is no room to end the text", () => {
    // Arrange: the free stretch is only the first 2 of 5 steps.
    const levels = [0.7, 0.7, 0.4, 0.7, 0.4];

    // Act
    const place = lineLabelPlace(levels, 0.5);

    // Assert: above the third step, which the text reaches in over.
    expect(place).toEqual({ side: "above", right: undefined, top: 0.4 });
  });

  it("treats a step without a level as free", () => {
    // Arrange
    const levels = [0.2, undefined, undefined, 0.7];

    // Act
    const place = lineLabelPlace(levels, 0.5);

    // Assert
    expect(place).toEqual({ side: "above", right: 1, top: 0.5 });
  });
});
