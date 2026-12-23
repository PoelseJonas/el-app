import { describe, expect, it } from "vitest";
import { staircasePaths } from "@/components/charts/staircase-path";

// The drawing is 360 × 176 units, so 2 steps are 180 wide and level 0.5 is at 88.
describe("staircasePaths", () => {
  it("goes over the steps with rounded corners and down to the baseline", () => {
    // Arrange
    const levels = [0.5, 0];

    // Act
    const { line } = staircasePaths(levels, 1);

    // Assert: the corners start 8 units before and end 8 units after each turn.
    expect(line).toBe(
      "M0 88L172 88Q180 88 180 80L180 8Q180 0 188 0L352 0Q360 0 360 8L360 176",
    );
  });

  it("closes the filled area along the baseline", () => {
    // Arrange
    const levels = [0.25];

    // Act
    const { line, area } = staircasePaths(levels, 0.5);

    // Assert
    expect(area).toBe(`${line}L0 88Z`);
  });

  it("starts again after a step without a level", () => {
    // Arrange: three steps of 120, the middle one unknown.
    const levels = [0, undefined, 1];

    // Act
    const { line } = staircasePaths(levels, 0.5);

    // Assert
    const starts = line.match(/M[\d.]+ [\d.]+/g);
    expect(starts).toEqual(["M0 0", "M240 176"]);
    expect(line).toContain("L120 88M");
  });

  it("draws nothing when no level is known", () => {
    // Arrange
    const levels = [undefined, undefined];

    // Act
    const paths = staircasePaths(levels, 0.5);

    // Assert
    expect(paths).toEqual({ line: "", area: "" });
  });
});
