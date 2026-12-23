import { describe, expect, it } from "vitest";
import { savingsFromMoving } from "@/lib/calc/savings";
import type { DateRange, HourlyUsage } from "@/lib/domain/types";
import { dayRange, hourStartsIn } from "@/lib/utils/time";

// #region Test data

const normalDay = dayRange(new Date("2026-10-28T12:00:00Z"));
const summerTimeStarts = dayRange(new Date("2026-03-29T12:00:00Z"));
const summerTimeEnds = dayRange(new Date("2026-10-25T12:00:00Z"));

/** An hour with consumption and price; leave one out to make it missing. */
function usage(
  start: Date,
  consumptionKwh?: number,
  priceDkkPerKwh?: number,
): HourlyUsage {
  const isComplete =
    consumptionKwh !== undefined && priceDkkPerKwh !== undefined;
  const costDkk = isComplete ? consumptionKwh * priceDkkPerKwh : undefined;
  return { start, consumptionKwh, priceDkkPerKwh, costDkk };
}

/** The first hours of the day with these prices, using 2 kWh each. */
const hoursPriced = (day: DateRange, ...prices: number[]) =>
  prices.map((price, index) => usage(hourStartsIn(day)[index], 2, price));

// #endregion

describe("savingsFromMoving", () => {
  it("prices the moved share of every hour at the day's cheapest hour", () => {
    // Arrange
    const hours = hoursPriced(normalDay, 3, 1, 2);

    // Act
    const savings = savingsFromMoving(hours, 0.5);

    // Assert: 1 kWh is moved from each hour, saving 3-1, 1-1 and 2-1 DKK.
    expect(savings).toEqual({ savedDkk: 3, movedKwh: 3, skippedHourCount: 0 });
  });

  it("saves nothing when nothing is moved", () => {
    // Arrange
    const hours = hoursPriced(normalDay, 3, 1, 2);

    // Act
    const savings = savingsFromMoving(hours, 0);

    // Assert
    expect(savings).toEqual({ savedDkk: 0, movedKwh: 0, skippedHourCount: 0 });
  });

  it("moves all consumption when the share is 1", () => {
    // Arrange
    const hours = hoursPriced(normalDay, 3, 1, 2);

    // Act
    const savings = savingsFromMoving(hours, 1);

    // Assert
    expect(savings).toEqual({ savedDkk: 6, movedKwh: 6, skippedHourCount: 0 });
  });

  it("only moves consumption within its own Danish day", () => {
    // Arrange: the second day starts at 23:00 UTC and is cheaper all day.
    const nextDay = dayRange(normalDay.start, 1);
    const hours = [
      ...hoursPriced(normalDay, 4, 5),
      ...hoursPriced(nextDay, 1, 2),
    ];

    // Act
    const savings = savingsFromMoving(hours, 1);

    // Assert: 2 kWh × (5-4) and 2 kWh × (2-1). Grouped by UTC date it would be 2 kWh × (5-1).
    expect(savings.savedDkk).toBe(4);
  });

  it("saves more than the hour cost when the cheapest price is negative", () => {
    // Arrange
    const hours = hoursPriced(normalDay, 1, -0.5);

    // Act
    const savings = savingsFromMoving(hours, 1);

    // Assert: 2 kWh × (1 - -0.5).
    expect(savings.savedDkk).toBe(3);
  });

  it("skips and counts hours without a price", () => {
    // Arrange
    const [first, second, third] = hourStartsIn(normalDay);
    const hours = [usage(first, 2, 3), usage(second, 2), usage(third, 2, 1)];

    // Act
    const savings = savingsFromMoving(hours, 1);

    // Assert
    expect(savings).toEqual({ savedDkk: 4, movedKwh: 4, skippedHourCount: 1 });
  });

  it("can move to an hour with a price but no consumption data", () => {
    // Arrange
    const [first, second] = hourStartsIn(normalDay);
    const hours = [usage(first, 2, 3), usage(second, undefined, 1)];

    // Act
    const savings = savingsFromMoving(hours, 1);

    // Assert
    expect(savings).toEqual({ savedDkk: 4, movedKwh: 2, skippedHourCount: 1 });
  });

  it("has no saving, rather than 0, when no hour has a price", () => {
    // Arrange
    const hours = hourStartsIn(normalDay).map((start) => usage(start, 2));

    // Act
    const savings = savingsFromMoving(hours, 0.5);

    // Assert
    expect(savings).toEqual({
      savedDkk: undefined,
      movedKwh: undefined,
      skippedHourCount: 24,
    });
  });

  it.each([
    { name: "starts", day: summerTimeStarts, hourCount: 23 },
    { name: "ends", day: summerTimeEnds, hourCount: 25 },
  ])(
    "uses all $hourCount hours of the day summer time $name",
    ({ day, hourCount }) => {
      // Arrange: only the last hour is cheap, so it must belong to the same day as the first.
      const starts = hourStartsIn(day);
      const hours = starts.map((start, index) =>
        usage(start, 1, index === starts.length - 1 ? 1 : 2),
      );

      // Act
      const savings = savingsFromMoving(hours, 1);

      // Assert: every hour but the last saves 1 DKK.
      expect(savings.savedDkk).toBe(hourCount - 1);
      expect(savings.movedKwh).toBe(hourCount);
    },
  );

  it.each([-0.01, 1.01, 20, NaN])("throws when the share is %s", (share) => {
    // Arrange
    const hours = hoursPriced(normalDay, 3, 1);

    // Act
    const calculate = () => savingsFromMoving(hours, share);

    // Assert
    expect(calculate).toThrow(RangeError);
  });
});
