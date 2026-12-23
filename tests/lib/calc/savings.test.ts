import { describe, expect, it } from "vitest";
import { savingsByDay } from "@/lib/calc/savings";
import type { DateRange, HourlyUsage } from "@/lib/domain/types";
import { dayRange, hourStartsIn } from "@/lib/utils/time";

// #region Test data

const normalDay = dayRange(new Date("2026-10-28T12:00:00Z"));
const summerTimeStarts = dayRange(new Date("2026-03-29T12:00:00Z"));
const summerTimeEnds = dayRange(new Date("2026-10-25T12:00:00Z"));

/** Consumption in kWh and price in DKK/kWh. Undefined means missing. */
type KwhAndPrice = [kwh: number | undefined, price: number | undefined];

/** The first hours of the day, one for each pair. */
function hoursOf(day: DateRange, ...pairs: KwhAndPrice[]): HourlyUsage[] {
  const starts = hourStartsIn(day);
  return pairs.map(([kwh, price], index) => usage(starts[index], kwh, price));
}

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

/** 1 kWh in every hour: the first three hours cost 5, the last three 1 and the rest 3. */
function dayWithDearStartAndCheapEnd(day: DateRange): HourlyUsage[] {
  const starts = hourStartsIn(day);
  return starts.map((start, index) => {
    if (index < 3) return usage(start, 1, 5);
    return usage(start, 1, index >= starts.length - 3 ? 1 : 3);
  });
}

// #endregion

describe("savingsByDay", () => {
  it("moves the 3 most expensive hours to the mean price of the 3 cheapest", () => {
    // Arrange: hour 3 has a high price but costs less than the first three hours.
    const hours = hoursOf(
      normalDay,
      [2, 5],
      [1, 8],
      [3, 4],
      [1, 7],
      [1, 3],
      [1, 1],
      [1, 2],
    );

    // Act
    const savings = savingsByDay(hours);

    // Assert: the target is (3+1+2)/3 = 2, so 2×(5-2) + 1×(8-2) + 3×(4-2).
    expect(savings).toEqual([
      {
        start: normalDay.start,
        savedDkk: 18,
        movedKwh: 6,
        expensiveHours: [hours[2], hours[0], hours[1]],
        cheapHours: [hours[4], hours[5], hours[6]],
        skippedHourCount: 0,
      },
    ]);
  });

  it("does not move an expensive hour that is already cheap, or move others to it", () => {
    // Arrange: the car charges 10 kWh at the day's lowest price, the day's highest cost.
    const hours = hoursOf(
      normalDay,
      [10, 1],
      [2, 4],
      [2, 3],
      [0.5, 2],
      [0.5, 2],
      [0.5, 2],
    );

    // Act
    const [savings] = savingsByDay(hours);

    // Assert: only 2×(4-2) + 2×(3-2). Moving the car would have cost 10 DKK more.
    expect(savings.savedDkk).toBe(6);
    expect(savings.movedKwh).toBe(4);
    expect(savings.expensiveHours).toContain(hours[0]);
    expect(savings.cheapHours).toEqual([hours[3], hours[4], hours[5]]);
  });

  it("moves and saves nothing when every hour has the same price", () => {
    // Arrange: 0.7 + 0.7 + 0.7 is not exactly 3 × 0.7 for a computer.
    const hours = hourStartsIn(normalDay).map((start) => usage(start, 1, 0.7));

    // Act
    const [savings] = savingsByDay(hours);

    // Assert
    expect(savings.savedDkk).toBe(0);
    expect(savings.movedKwh).toBe(0);
  });

  it("counts being paid to use electricity as part of the saving", () => {
    // Arrange
    const hours = hoursOf(
      normalDay,
      [1, 2],
      [1, 2],
      [1, 2],
      [1, -1],
      [1, -1],
      [1, -1],
    );

    // Act
    const [savings] = savingsByDay(hours);

    // Assert: 3 × (2 - -1).
    expect(savings.savedDkk).toBe(9);
  });

  it("has no amount, rather than 0, with fewer than 6 known hours", () => {
    // Arrange: 5 known hours, 1 without a price.
    const hours = hoursOf(
      normalDay,
      [1, 5],
      [1, 5],
      [1, 5],
      [1, 1],
      [1, 1],
      [1, undefined],
    );

    // Act
    const [savings] = savingsByDay(hours);

    // Assert
    expect(savings).toEqual({
      start: normalDay.start,
      savedDkk: undefined,
      movedKwh: undefined,
      expensiveHours: [],
      cheapHours: [],
      skippedHourCount: 1,
    });
  });

  it("has no amount when fewer than 3 hours have a known cost", () => {
    // Arrange: enough prices, but only 2 hours with consumption.
    const hours = hoursOf(
      normalDay,
      [1, 5],
      [1, 5],
      [undefined, 5],
      [undefined, 1],
      [undefined, 1],
      [undefined, 1],
    );

    // Act
    const [savings] = savingsByDay(hours);

    // Assert
    expect(savings.savedDkk).toBeUndefined();
    expect(savings.skippedHourCount).toBe(4);
  });

  it("can move to an hour with a price but no consumption data", () => {
    // Arrange
    const hours = hoursOf(
      normalDay,
      [1, 5],
      [1, 5],
      [1, 5],
      [1, 2],
      [1, 2],
      [1, 2],
      [undefined, -1],
    );

    // Act
    const [savings] = savingsByDay(hours);

    // Assert: the target is (2+2-1)/3 = 1.
    expect(savings.savedDkk).toBe(12);
    expect(savings.cheapHours).toContain(hours[6]);
    expect(savings.skippedHourCount).toBe(1);
  });

  it("only moves consumption within its own Danish day, days in time order", () => {
    // Arrange: the days meet at 23:00 UTC, which is midnight in Denmark.
    const nextDay = dayRange(normalDay.start, 1);
    const hours = [
      ...dayWithDearStartAndCheapEnd(nextDay),
      ...dayWithDearStartAndCheapEnd(normalDay),
    ];

    // Act
    const savings = savingsByDay(hours);

    // Assert: 3 × (5-1) on each day.
    expect(savings.map((day) => day.start)).toEqual([
      normalDay.start,
      nextDay.start,
    ]);
    expect(savings.map((day) => day.savedDkk)).toEqual([12, 12]);
  });

  it.each([
    { name: "starts", day: summerTimeStarts, hourCount: 23 },
    { name: "ends", day: summerTimeEnds, hourCount: 25 },
  ])(
    "uses all $hourCount hours of the day summer time $name",
    ({ day, hourCount }) => {
      // Arrange
      const hours = dayWithDearStartAndCheapEnd(day);

      // Act
      const savings = savingsByDay(hours);

      // Assert: the last three hours are the cheap ones.
      expect(hours).toHaveLength(hourCount);
      expect(savings).toHaveLength(1);
      expect(savings[0].savedDkk).toBe(12);
      expect(savings[0].cheapHours).toEqual(hours.slice(-3));
    },
  );
});
