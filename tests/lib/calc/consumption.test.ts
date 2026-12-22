import { describe, expect, it } from "vitest";
import { consumptionByDay } from "@/lib/calc/consumption";
import type { ConsumptionPoint, IntervalLength } from "@/lib/domain/types";
import { dayRange, hourStartsIn } from "@/lib/utils/time";

// #region Test data

const normalDay = dayRange(new Date("2026-10-28T12:00:00Z"));
const summerTimeStarts = dayRange(new Date("2026-03-29T12:00:00Z"));
const summerTimeEnds = dayRange(new Date("2026-10-25T12:00:00Z"));

function kwh(
  start: Date,
  quantity: number,
  intervalLength: IntervalLength = "hour",
): ConsumptionPoint {
  return {
    meteringPointId: "test-meter",
    start,
    intervalLength,
    quantity,
    unit: "kWh",
  };
}

/** 1 kWh in every hour of the day. */
const oneKwhPerHour = (day: { start: Date; end: Date }) =>
  hourStartsIn(day).map((start) => kwh(start, 1));

const minutesAfter = (start: Date, minutes: number) =>
  new Date(start.getTime() + minutes * 60_000);

// #endregion

describe("consumptionByDay", () => {
  it("sums the hours of a complete day", () => {
    // Arrange
    const points = oneKwhPerHour(normalDay);

    // Act
    const [day] = consumptionByDay(points, [normalDay]);

    // Assert
    expect(day.hours).toHaveLength(24);
    expect(day.totalKwh).toBe(24);
    expect(day.missingHourCount).toBe(0);
  });

  it("has 23 hours and none missing on the day summer time starts", () => {
    // Arrange
    const points = oneKwhPerHour(summerTimeStarts);

    // Act
    const [day] = consumptionByDay(points, [summerTimeStarts]);

    // Assert
    expect(day.hours).toHaveLength(23);
    expect(day.totalKwh).toBe(23);
    expect(day.missingHourCount).toBe(0);
  });

  it("keeps both 02 hours apart on the day summer time ends", () => {
    // Arrange: hours number 2 and 3 are both 02-03 in Danish time.
    const points = hourStartsIn(summerTimeEnds).map((start, index) =>
      kwh(start, index),
    );

    // Act
    const [day] = consumptionByDay(points, [summerTimeEnds]);

    // Assert
    expect(day.hours).toHaveLength(25);
    expect(day.missingHourCount).toBe(0);
    expect(day.hours[2].consumptionKwh).toBe(2);
    expect(day.hours[3].consumptionKwh).toBe(3);
  });

  it("marks an hour without data as missing, not as 0", () => {
    // Arrange
    const points = oneKwhPerHour(normalDay).slice(1);

    // Act
    const [day] = consumptionByDay(points, [normalDay]);

    // Assert
    expect(day.hours).toHaveLength(24);
    expect(day.hours[0].consumptionKwh).toBeUndefined();
    expect(day.missingHourCount).toBe(1);
    expect(day.totalKwh).toBe(23);
  });

  it("keeps a measured 0 as 0, not as missing", () => {
    // Arrange
    const points = hourStartsIn(normalDay).map((start) => kwh(start, 0));

    // Act
    const [day] = consumptionByDay(points, [normalDay]);

    // Assert
    expect(day.totalKwh).toBe(0);
    expect(day.missingHourCount).toBe(0);
  });

  it("has no total for a day without any data", () => {
    // Arrange
    const noPoints: ConsumptionPoint[] = [];

    // Act
    const [day] = consumptionByDay(noPoints, [normalDay]);

    // Assert
    expect(day.totalKwh).toBeUndefined();
    expect(day.missingHourCount).toBe(24);
  });

  it("puts each hour on its Danish day", () => {
    // Arrange: 23:00 UTC is midnight in Denmark, the first hour of the next day.
    const nextDay = dayRange(normalDay.start, 1);
    const points = [kwh(new Date("2026-10-28T23:00:00Z"), 5)];

    // Act
    const [first, second] = consumptionByDay(points, [normalDay, nextDay]);

    // Assert
    expect(first.totalKwh).toBeUndefined();
    expect(second.hours[0].consumptionKwh).toBe(5);
  });

  it("adds four quarters to one hour", () => {
    // Arrange
    const points = [0, 15, 30, 45].map((minutes) =>
      kwh(minutesAfter(normalDay.start, minutes), 0.25, "15min"),
    );

    // Act
    const [day] = consumptionByDay(points, [normalDay]);

    // Assert
    expect(day.hours[0].consumptionKwh).toBe(1);
  });

  it("counts an hour with a missing quarter as missing", () => {
    // Arrange
    const points = [0, 15, 30].map((minutes) =>
      kwh(minutesAfter(normalDay.start, minutes), 0.25, "15min"),
    );

    // Act
    const [day] = consumptionByDay(points, [normalDay]);

    // Assert
    expect(day.hours[0].consumptionKwh).toBeUndefined();
  });

  // Each list has four quarters, 60 minutes in all, but they do not cover the hour.
  it.each([
    { minutes: [0, 15, 15, 45], why: "one is sent twice and one is missing" },
    { minutes: [5, 20, 35, 50], why: "the last one runs into the next hour" },
  ])("counts an hour as missing when $why", ({ minutes }) => {
    // Arrange
    const points = minutes.map((minute) =>
      kwh(minutesAfter(normalDay.start, minute), 0.25, "15min"),
    );

    // Act
    const [day] = consumptionByDay(points, [normalDay]);

    // Assert
    expect(day.hours[0].consumptionKwh).toBeUndefined();
  });

  it("adds the quarters of an hour whatever order they come in", () => {
    // Arrange
    const points = [45, 0, 30, 15].map((minute) =>
      kwh(minutesAfter(normalDay.start, minute), 0.25, "15min"),
    );

    // Act
    const [day] = consumptionByDay(points, [normalDay]);

    // Assert
    expect(day.hours[0].consumptionKwh).toBe(1);
  });

  it("ignores points that are not in kWh", () => {
    // Arrange
    const points: ConsumptionPoint[] = [
      { ...kwh(normalDay.start, 3), unit: "m3" },
    ];

    // Act
    const [day] = consumptionByDay(points, [normalDay]);

    // Assert
    expect(day.totalKwh).toBeUndefined();
  });

  it("does not show a whole day's consumption as one hour", () => {
    // Arrange
    const points = [kwh(normalDay.start, 24, "day")];

    // Act
    const [day] = consumptionByDay(points, [normalDay]);

    // Assert
    expect(day.missingHourCount).toBe(24);
  });
});
