import { describe, expect, it } from "vitest";
import { consumptionByDay, type ConsumptionDay } from "@/lib/calc/consumption";
import {
  dirtiestHours,
  hourlyUsage,
  mostExpensiveHours,
  usageByDay,
  usageByMonth,
} from "@/lib/calc/hourly-usage";
import type {
  Co2Point,
  ConsumptionPoint,
  DateRange,
  HourlyUsage,
  IntervalLength,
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

function price(
  start: Date,
  priceDkkPerKwh: number,
  intervalLength: IntervalLength = "hour",
): PricePoint {
  return { start, intervalLength, priceArea: "DK1", priceDkkPerKwh };
}

function co2(
  start: Date,
  co2GramPerKwh: number,
  intervalLength: IntervalLength = "hour",
): Co2Point {
  return {
    start,
    intervalLength,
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

/** Every hour of the day uses 2 kWh at 0.5 DKK/kWh and 100 g/kWh: 1 DKK and 200 g an hour. */
const completeHours = (day: DateRange): HourlyUsage[] =>
  hourStartsIn(day).map((start) => ({
    start,
    consumptionKwh: 2,
    priceDkkPerKwh: 0.5,
    costDkk: 1,
    co2GramPerKwh: 100,
    co2Gram: 200,
    isCo2Forecast: false,
  }));

const minutesAfter = (start: Date, minutes: number) =>
  new Date(start.getTime() + minutes * 60_000);

/** 15-minute prices from the start of the normal day. */
const quarterPrices = (...prices: number[]) =>
  prices.map((value, index) =>
    price(minutesAfter(normalDay.start, index * 15), value, "15min"),
  );

/** 5-minute CO2 values from the start of the normal day. */
const fiveMinuteCo2 = (...values: number[]) =>
  values.map((value, index) =>
    co2(minutesAfter(normalDay.start, index * 5), value, "5min"),
  );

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
      isCo2Forecast: false,
    });
  });

  it("marks the CO2 as a forecast when one of the hour's values is", () => {
    // Arrange: measured values reach 55 minutes into the hour.
    const days = [dayUsing(normalDay, 1)];
    const values = fiveMinuteCo2(
      60,
      60,
      60,
      60,
      60,
      60,
      60,
      60,
      60,
      60,
      60,
      60,
    );
    const co2Points = values.with(-1, { ...values[11], isForecast: true });

    // Act
    const [firstHour] = hourlyUsage(days, [], co2Points);

    // Assert
    expect(firstHour.co2Gram).toBe(60);
    expect(firstHour.isCo2Forecast).toBe(true);
  });

  it("does not say whether missing CO2 is a forecast", () => {
    // Arrange
    const days = [dayUsing(normalDay, 1)];

    // Act
    const [firstHour] = hourlyUsage(days, [], []);

    // Assert
    expect(firstHour.isCo2Forecast).toBeUndefined();
  });

  it("averages 15-minute prices and 5-minute CO2 values to the hour", () => {
    // Arrange
    const days = [dayUsing(normalDay, 1)];
    const prices = quarterPrices(1, 1, 1, 5);
    const co2Points = fiveMinuteCo2(
      60,
      60,
      60,
      60,
      60,
      60,
      80,
      80,
      80,
      80,
      80,
      80,
    );

    // Act
    const [firstHour] = hourlyUsage(days, prices, co2Points);

    // Assert
    expect(firstHour.priceDkkPerKwh).toBe(2);
    expect(firstHour.co2GramPerKwh).toBe(70);
  });

  it("has no price for an hour with a missing quarter", () => {
    // Arrange: the missing fourth price could be anything, so the mean of three is a guess.
    const days = [dayUsing(normalDay, 1)];
    const prices = quarterPrices(1, 1, 1);

    // Act
    const [firstHour] = hourlyUsage(days, prices, []);

    // Assert
    expect(firstHour.priceDkkPerKwh).toBeUndefined();
    expect(firstHour.costDkk).toBeUndefined();
  });

  it("has no CO2 for an hour with 11 of 12 values", () => {
    // Arrange
    const days = [dayUsing(normalDay, 1)];
    const co2Points = fiveMinuteCo2(60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60);

    // Act
    const [firstHour] = hourlyUsage(days, [], co2Points);

    // Assert
    expect(firstHour.co2GramPerKwh).toBeUndefined();
    expect(firstHour.co2Gram).toBeUndefined();
  });

  it("only leaves out the hour that is not covered", () => {
    // Arrange: three quarters of the first hour, and all of the second.
    const [first, second] = hourStartsIn(normalDay);
    const days = [dayUsing(normalDay, 1)];
    const prices = [...quarterPrices(1, 1, 1), price(second, 3)];

    // Act
    const hours = hourlyUsage(days, prices, []);

    // Assert
    expect(hours[0].start).toEqual(first);
    expect(hours[0].priceDkkPerKwh).toBeUndefined();
    expect(hours[1].priceDkkPerKwh).toBe(3);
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

  it("costs 0, not -0, when nothing is used at a negative price", () => {
    // Arrange
    const days = [dayUsing(normalDay, 0)];
    const prices = [price(normalDay.start, -0.25)];

    // Act
    const [firstHour] = hourlyUsage(days, prices, []);

    // Assert: toBe tells 0 and -0 apart.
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

describe("usageByDay", () => {
  it.each([
    { name: "a normal day", day: normalDay, hourCount: 24 },
    {
      name: "the day summer time starts",
      day: summerTimeStarts,
      hourCount: 23,
    },
    { name: "the day summer time ends", day: summerTimeEnds, hourCount: 25 },
  ])("sums the $hourCount hours of $name", ({ day, hourCount }) => {
    // Arrange
    const hours = completeHours(day);

    // Act
    const sums = usageByDay(hours);

    // Assert
    expect(sums).toEqual([
      {
        start: day.start,
        consumptionKwh: 2 * hourCount,
        costDkk: hourCount,
        co2Gram: 200 * hourCount,
        hoursWithoutConsumption: 0,
        hoursWithoutCost: 0,
        hoursWithoutCo2: 0,
        hoursWithForecastCo2: 0,
      },
    ]);
  });

  it("counts the forecast hours that are part of the CO2 sum", () => {
    // Arrange: the third hour has a forecast but no consumption, so it is not in the sum.
    const [measured, second, third] = completeHours(normalDay);
    const forecast = { ...second, isCo2Forecast: true };
    const notInSum = {
      start: third.start,
      co2GramPerKwh: 100,
      isCo2Forecast: true,
    };

    // Act
    const [day] = usageByDay([measured, forecast, notInSum]);

    // Assert
    expect(day.co2Gram).toBe(400);
    expect(day.hoursWithForecastCo2).toBe(1);
  });

  it("puts each hour on its Danish day, in time order", () => {
    // Arrange: the days meet at 23:00 UTC, which is midnight in Denmark.
    const nextDay = dayRange(normalDay.start, 1);
    const hours = [...completeHours(nextDay), ...completeHours(normalDay)];

    // Act
    const sums = usageByDay(hours);

    // Assert
    expect(sums.map((sum) => sum.start)).toEqual([
      normalDay.start,
      nextDay.start,
    ]);
    expect(sums.map((sum) => sum.costDkk)).toEqual([24, 24]);
  });

  it("subtracts hours with a negative cost", () => {
    // Arrange
    const [first, second] = completeHours(normalDay);
    const hours = [first, { ...second, priceDkkPerKwh: -2, costDkk: -4 }];

    // Act
    const [day] = usageByDay(hours);

    // Assert
    expect(day.costDkk).toBe(-3);
  });

  it("counts what is missing for each sum on its own", () => {
    // Arrange: one complete hour, one with only consumption, one with only price and CO2.
    const [complete, second, third] = completeHours(normalDay);
    const onlyConsumption = { start: second.start, consumptionKwh: 2 };
    const onlyPriceAndCo2 = {
      start: third.start,
      priceDkkPerKwh: 0.5,
      co2GramPerKwh: 100,
    };

    // Act
    const [day] = usageByDay([complete, onlyConsumption, onlyPriceAndCo2]);

    // Assert
    expect(day).toEqual({
      start: normalDay.start,
      consumptionKwh: 4,
      costDkk: 1,
      co2Gram: 200,
      hoursWithoutConsumption: 1,
      hoursWithoutCost: 2,
      hoursWithoutCo2: 2,
      hoursWithForecastCo2: 0,
    });
  });

  it("has no sums, rather than 0, for a day where everything is missing", () => {
    // Arrange
    const hours = hourStartsIn(normalDay).map((start) => ({ start }));

    // Act
    const [day] = usageByDay(hours);

    // Assert
    expect(day.consumptionKwh).toBeUndefined();
    expect(day.costDkk).toBeUndefined();
    expect(day.co2Gram).toBeUndefined();
    expect(day.hoursWithoutCost).toBe(24);
  });
});

describe("usageByMonth", () => {
  it("splits the hours at Danish midnight between two months", () => {
    // Arrange
    const lastOfOctober = dayRange(new Date("2026-10-31T12:00:00Z"));
    const firstOfNovember = dayRange(new Date("2026-11-01T12:00:00Z"));
    const hours = [
      ...completeHours(lastOfOctober),
      ...completeHours(firstOfNovember),
    ];

    // Act
    const months = usageByMonth(hours);

    // Assert: 1 October is in summer time (UTC+2), 1 November in winter time (UTC+1).
    expect(months.map((month) => month.start)).toEqual([
      new Date("2026-09-30T22:00:00Z"),
      new Date("2026-10-31T23:00:00Z"),
    ]);
    expect(months.map((month) => month.costDkk)).toEqual([24, 24]);
  });

  it("adds the days of a month and their missing hours", () => {
    // Arrange
    const missingHours = hourStartsIn(normalDay).map((start) => ({ start }));
    const hours = [...completeHours(summerTimeEnds), ...missingHours];

    // Act
    const months = usageByMonth(hours);

    // Assert
    expect(months).toHaveLength(1);
    expect(months[0].consumptionKwh).toBe(50);
    expect(months[0].hoursWithoutConsumption).toBe(24);
  });
});

describe("mostExpensiveHours", () => {
  /** The hours of a normal day with these costs, from midnight. */
  const hoursCosting = (...costs: (number | undefined)[]): HourlyUsage[] =>
    costs.map((costDkk, index) => ({
      start: hourStartsIn(normalDay)[index],
      costDkk,
    }));

  it("returns the hours with the highest cost, highest first", () => {
    // Arrange
    const hours = hoursCosting(1, 4, -2, 3);

    // Act
    const top = mostExpensiveHours(hours, 2);

    // Assert
    expect(top.map((hour) => hour.costDkk)).toEqual([4, 3]);
  });

  it("puts the earlier hour first when two cost the same", () => {
    // Arrange: not in time order, so the order of the input cannot decide.
    const [first, second, third] = hoursCosting(2, 2, 2);

    // Act
    const top = mostExpensiveHours([third, first, second], 2);

    // Assert
    expect(top).toEqual([first, second]);
  });

  it("leaves out hours without a cost, also when there are too few others", () => {
    // Arrange
    const hours = hoursCosting(undefined, -1, undefined);

    // Act
    const top = mostExpensiveHours(hours, 3);

    // Assert
    expect(top.map((hour) => hour.costDkk)).toEqual([-1]);
  });
});

describe("dirtiestHours", () => {
  it("ranks by the grams emitted, not by the cost or the grid's CO2 per kWh", () => {
    // Arrange
    const [first, second, third] = hourStartsIn(normalDay);
    const hours: HourlyUsage[] = [
      { start: first, costDkk: 1, co2GramPerKwh: 50, co2Gram: 300 },
      { start: second, costDkk: 9, co2GramPerKwh: 200, co2Gram: 100 },
      { start: third, costDkk: 5 },
    ];

    // Act
    const top = dirtiestHours(hours, 3);

    // Assert
    expect(top.map((hour) => hour.start)).toEqual([first, second]);
  });
});
