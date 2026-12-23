import { describe, expect, it } from "vitest";
import { usagePeriods } from "@/lib/calc/usage-periods";
import type { DateRange, HourlyUsage } from "@/lib/domain/types";
import {
  dayRange,
  hourStartsIn,
  monthRange,
  weekRange,
} from "@/lib/utils/time";

// #region Test data

/** A Wednesday. */
const now = new Date("2026-12-23T08:00:00Z");
const yesterday = dayRange(now, -1);
const history = { start: monthRange(now, -13).start, end: dayRange(now).start };

/** 1 kWh, 2 DKK and 100 g CO2 in every hour. */
const hoursIn = (range: DateRange): HourlyUsage[] =>
  hourStartsIn(range).map((start) => ({
    start,
    consumptionKwh: 1,
    costDkk: 2,
    co2Gram: 100,
    isCo2Forecast: false,
  }));

// #endregion

describe("usagePeriods", () => {
  it("sums kWh, DKK and CO2 for the newest hours, days, weeks and months", () => {
    // Arrange
    const hours = hoursIn(history);

    // Act
    const periods = usagePeriods(hours, now);

    // Assert
    expect(periods?.hours).toHaveLength(24);
    expect(periods?.days).toHaveLength(7);
    expect(periods?.weeks).toHaveLength(8);
    expect(periods?.months).toHaveLength(12);
    expect(periods?.days.at(-1)).toMatchObject({
      start: yesterday.start,
      consumptionKwh: 24,
      costDkk: 48,
      co2Gram: 2400,
      hoursWithoutConsumption: 0,
    });
    expect(periods?.weeks.at(-1)).toMatchObject({
      start: weekRange(now, -1).start,
      consumptionKwh: 168,
    });
    expect(periods?.months.at(-1)).toMatchObject({
      start: monthRange(now, -1).start,
      consumptionKwh: 720,
    });
  });

  it("sums what is known of an incomplete day, and counts the rest", () => {
    // Arrange: the last 5 hours of yesterday have not arrived.
    const hours = hoursIn(history).slice(0, -5);

    // Act
    const periods = usagePeriods(hours, now);

    // Assert
    expect(periods?.days.at(-1)).toMatchObject({
      start: yesterday.start,
      consumptionKwh: 19,
      hoursWithoutConsumption: 5,
    });
    expect(periods?.hours.at(-1)?.consumptionKwh).toBeUndefined();
  });

  it("ends with the newest day that has any use, and never with today", () => {
    // Arrange: nothing from yesterday, but something from today.
    const hours = [
      ...hoursIn({ start: history.start, end: yesterday.start }),
      ...hoursIn(dayRange(now)),
    ];

    // Act
    const periods = usagePeriods(hours, now);

    // Assert
    expect(periods?.days.at(-1)?.start).toEqual(dayRange(now, -2).start);
    expect(periods?.hours[0].start).toEqual(dayRange(now, -2).start);
  });

  it("has no amount, rather than 0, for a period before the first use", () => {
    // Arrange: moved in on 1 November.
    const hours = hoursIn({
      start: monthRange(now, -1).start,
      end: history.end,
    });

    // Act
    const periods = usagePeriods(hours, now);

    // Assert
    expect(periods?.months.at(-1)?.consumptionKwh).toBe(720);
    expect(periods?.months.at(-2)?.consumptionKwh).toBeUndefined();
    expect(periods?.months.at(-2)?.costDkk).toBeUndefined();
  });

  it.each([
    { name: "starts", noon: "2026-03-29T12:00:00Z", hourCount: 23 },
    { name: "ends", noon: "2026-10-25T12:00:00Z", hourCount: 25 },
  ])(
    "has $hourCount hours the day summer time $name",
    ({ noon, hourCount }) => {
      // Arrange
      const day = dayRange(new Date(noon));
      const nextDay = new Date(day.end.getTime() + 3_600_000);

      // Act
      const periods = usagePeriods(hoursIn(day), nextDay);

      // Assert
      expect(periods?.hours).toHaveLength(hourCount);
      expect(periods?.days.at(-1)?.consumptionKwh).toBe(hourCount);
    },
  );

  it("is undefined when there is no use at all", () => {
    // Arrange
    const hours = hourStartsIn(history).map((start) => ({ start }));

    // Act
    const periods = usagePeriods(hours, now);

    // Assert
    expect(periods).toBeUndefined();
  });
});
