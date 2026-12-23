import { describe, expect, it } from "vitest";
import { consumptionByDay, type ConsumptionDay } from "@/lib/calc/consumption";
import { hourlyUsage } from "@/lib/calc/hourly-usage";
import type {
  Co2Point,
  ConsumptionPoint,
  DateRange,
  PricePoint,
} from "@/lib/domain/types";
import { dayRange, hourStartsIn } from "@/lib/utils/time";

// #region Test data

const normalDay = dayRange(new Date("2026-10-28T12:00:00Z"));
const summerTimeStarts = dayRange(new Date("2026-03-29T12:00:00Z"));
const summerTimeEnds = dayRange(new Date("2026-10-25T12:00:00Z"));

function kwh(start: Date, quantity: number): ConsumptionPoint {
  return {
    meteringPointId: "test-meter",
    start,
    intervalLength: "hour",
    quantity,
    unit: "kWh",
  };
}

function price(start: Date, priceDkkPerKwh: number): PricePoint {
  return { start, intervalLength: "hour", priceArea: "DK1", priceDkkPerKwh };
}

function co2(start: Date, co2GramPerKwh: number): Co2Point {
  return {
    start,
    intervalLength: "hour",
    priceArea: "DK1",
    co2GramPerKwh,
    isForecast: false,
  };
}

/** A day where every hour has the same consumption. */
function dayUsing(day: DateRange, quantity: number): ConsumptionDay {
  const points = hourStartsIn(day).map((start) => kwh(start, quantity));
  return consumptionByDay(points, [day])[0];
}

/** Prices that tell the hours apart: 0 DKK/kWh in the day's first hour, 1 in the next ... */
const risingPrices = (day: DateRange) =>
  hourStartsIn(day).map((start, index) => price(start, index));

const minutesAfter = (start: Date, minutes: number) =>
  new Date(start.getTime() + minutes * 60_000);

// #endregion

describe("hourlyUsage", () => {
  it("multiplies the hour's consumption by its price and its CO2", () => {
    // Arrange
    const days = [dayUsing(normalDay, 2)];
    const prices = [price(normalDay.start, 1.5)];
    const co2Points = [co2(normalDay.start, 80)];

    // Act
    const [firstHour] = hourlyUsage(days, prices, co2Points);

    // Assert
    expect(firstHour).toEqual({
      start: normalDay.start,
      consumptionKwh: 2,
      priceDkkPerKwh: 1.5,
      costDkk: 3,
      co2GramPerKwh: 80,
      co2Gram: 160,
    });
  });

  it("averages 15-minute prices and 5-minute CO2 values to the hour", () => {
    // Arrange
    const days = [dayUsing(normalDay, 1)];
    const prices = [0, 15, 30, 45].map((minutes, index) =>
      price(minutesAfter(normalDay.start, minutes), index),
    );
    const co2Points = [0, 5, 10].map((minutes) =>
      co2(minutesAfter(normalDay.start, minutes), 60 + minutes),
    );

    // Act
    const [firstHour] = hourlyUsage(days, prices, co2Points);

    // Assert
    expect(firstHour.priceDkkPerKwh).toBe(1.5);
    expect(firstHour.co2GramPerKwh).toBe(65);
  });

  it("has a negative cost when the price is negative", () => {
    // Arrange
    const days = [dayUsing(normalDay, 2)];
    const prices = [price(normalDay.start, -0.25)];

    // Act
    const [firstHour] = hourlyUsage(days, prices, []);

    // Assert
    expect(firstHour.costDkk).toBe(-0.5);
  });

  it("has a cost of 0 when the price is 0", () => {
    // Arrange
    const days = [dayUsing(normalDay, 2)];
    const prices = [price(normalDay.start, 0)];

    // Act
    const [firstHour] = hourlyUsage(days, prices, []);

    // Assert
    expect(firstHour.costDkk).toBe(0);
  });

  it("leaves out only the cost when an hour has no price", () => {
    // Arrange
    const days = [dayUsing(normalDay, 2)];
    const co2Points = [co2(normalDay.start, 80)];

    // Act
    const [firstHour] = hourlyUsage(days, [], co2Points);

    // Assert
    expect(firstHour.consumptionKwh).toBe(2);
    expect(firstHour.priceDkkPerKwh).toBeUndefined();
    expect(firstHour.costDkk).toBeUndefined();
    expect(firstHour.co2Gram).toBe(160);
  });

  it("leaves out only the CO2 when an hour has no CO2 value", () => {
    // Arrange
    const days = [dayUsing(normalDay, 2)];
    const prices = [price(normalDay.start, 1.5)];

    // Act
    const [firstHour] = hourlyUsage(days, prices, []);

    // Assert
    expect(firstHour.costDkk).toBe(3);
    expect(firstHour.co2GramPerKwh).toBeUndefined();
    expect(firstHour.co2Gram).toBeUndefined();
  });

  it("keeps an hour without consumption, with its price but no cost", () => {
    // Arrange
    const days = consumptionByDay([], [normalDay]);
    const prices = [price(normalDay.start, 1.5)];

    // Act
    const hours = hourlyUsage(days, prices, []);

    // Assert
    expect(hours).toHaveLength(24);
    expect(hours[0].priceDkkPerKwh).toBe(1.5);
    expect(hours[0].costDkk).toBeUndefined();
  });

  it("gives all 23 hours their own price on the day summer time starts", () => {
    // Arrange
    const days = [dayUsing(summerTimeStarts, 1)];
    const prices = risingPrices(summerTimeStarts);

    // Act
    const hours = hourlyUsage(days, prices, []);

    // Assert
    expect(hours).toHaveLength(23);
    expect(hours.map((hour) => hour.costDkk)).toEqual([...Array(23).keys()]);
  });

  it("gives the two 02 hours their own price on the day summer time ends", () => {
    // Arrange: 00:00 and 01:00 UTC are both 02:00 in Denmark.
    const days = [dayUsing(summerTimeEnds, 1)];
    const prices = [
      price(new Date("2026-10-25T00:00:00Z"), 1),
      price(new Date("2026-10-25T01:00:00Z"), 3),
    ];

    // Act
    const hours = hourlyUsage(days, prices, []);

    // Assert
    expect(hours).toHaveLength(25);
    expect(hours[2].costDkk).toBe(1);
    expect(hours[3].costDkk).toBe(3);
  });
});
