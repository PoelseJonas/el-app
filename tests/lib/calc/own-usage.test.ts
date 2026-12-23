import { describe, expect, it } from "vitest";
import { ownUsage } from "@/lib/calc/own-usage";
import type { DateRange, HourlyUsage } from "@/lib/domain/types";
import {
  dayRange,
  hourStartsIn,
  monthRange,
  weekRange,
} from "@/lib/utils/time";

// #region Test data

/** A Wednesday, so yesterday is Tuesday 22 December. */
const now = new Date("2026-12-23T08:00:00Z");
const yesterday = dayRange(now, -1);
const historyStart = new Date("2026-10-31T23:00:00Z");

const upToToday = (start: Date): DateRange => ({
  start,
  end: dayRange(now).start,
});

/** `kwh` in every hour, at 2 DKK/kWh. */
function hoursUsing(range: DateRange, kwh: number): HourlyUsage[] {
  return hourStartsIn(range).map((start) => ({
    start,
    consumptionKwh: kwh,
    priceDkkPerKwh: 2,
    costDkk: 2 * kwh,
  }));
}

/** The same hours, but with `kwh` in the hours of `range`. */
function withUse(hours: HourlyUsage[], range: DateRange, kwh: number) {
  const changed = new Map(
    hoursUsing(range, kwh).map((hour) => [hour.start.getTime(), hour]),
  );
  return hours.map((hour) => changed.get(hour.start.getTime()) ?? hour);
}

/** The same hours, but nothing is known about the first hour of each range. */
function withGaps(hours: HourlyUsage[], ...ranges: DateRange[]) {
  const missing = ranges.map((range) => range.start.getTime());
  return hours.map((hour) =>
    missing.includes(hour.start.getTime()) ? { start: hour.start } : hour,
  );
}

const weeksBeforeYesterday = (weeks: number) => dayRange(now, -1 - 7 * weeks);

// #endregion

describe("ownUsage", () => {
  it("compares a day with the mean of the same weekday the 4 weeks before", () => {
    // Arrange: 1 kWh an hour, except on the last five Tuesdays.
    let hours = hoursUsing(upToToday(historyStart), 1);
    hours = withUse(hours, yesterday, 5);
    hours = withUse(hours, weeksBeforeYesterday(1), 2);
    hours = withUse(hours, weeksBeforeYesterday(2), 3);
    hours = withUse(hours, weeksBeforeYesterday(3), 2);
    hours = withUse(hours, weeksBeforeYesterday(4), 3);

    // Act
    const usage = ownUsage(hours, now);

    // Assert: 24 × (2+3+2+3)/4.
    expect(usage?.days).toHaveLength(7);
    expect(usage?.days[6]).toEqual({
      ...yesterday,
      consumptionKwh: 120,
      costDkk: 240,
      normalKwh: 60,
    });
    expect(usage?.days[5].normalKwh).toBe(24);
  });

  it("leaves incomplete days out of the normal", () => {
    // Arrange: two of the four Tuesdays miss an hour.
    let hours = hoursUsing(upToToday(historyStart), 1);
    hours = withUse(hours, weeksBeforeYesterday(1), 3);
    hours = withGaps(hours, weeksBeforeYesterday(2), weeksBeforeYesterday(3));

    // Act
    const usage = ownUsage(hours, now);

    // Assert: 24 × (3+1)/2.
    expect(usage?.days[6].normalKwh).toBe(48);
  });

  it("has no normal when only 1 of the 4 days is complete", () => {
    // Arrange
    const hours = withGaps(
      hoursUsing(upToToday(historyStart), 1),
      weeksBeforeYesterday(1),
      weeksBeforeYesterday(2),
      weeksBeforeYesterday(3),
    );

    // Act
    const usage = ownUsage(hours, now);

    // Assert
    expect(usage?.days[6].consumptionKwh).toBe(24);
    expect(usage?.days[6].normalKwh).toBeUndefined();
  });

  it("ends with the newest complete day when yesterday is late", () => {
    // Arrange
    const hours = withGaps(hoursUsing(upToToday(historyStart), 1), yesterday);

    // Act
    const usage = ownUsage(hours, now);

    // Assert
    const dayBefore = dayRange(now, -2);
    expect(usage?.days.at(-1)?.start).toEqual(dayBefore.start);
    expect(usage?.hours[0].start).toEqual(dayBefore.start);
  });

  it("never shows today, even if all its hours are known", () => {
    // Arrange: demo data also has the hours that are still to come.
    const hours = hoursUsing(
      { start: historyStart, end: dayRange(now).end },
      1,
    );

    // Act
    const usage = ownUsage(hours, now);

    // Assert
    expect(usage?.days.at(-1)?.start).toEqual(yesterday.start);
  });

  it("keeps an incomplete day between complete ones, without a number", () => {
    // Arrange
    const incomplete = dayRange(now, -3);
    const hours = withGaps(hoursUsing(upToToday(historyStart), 1), incomplete);

    // Act
    const usage = ownUsage(hours, now);

    // Assert
    expect(usage?.days[4].start).toEqual(incomplete.start);
    expect(usage?.days[4].consumptionKwh).toBeUndefined();
    expect(usage?.days[4].costDkk).toBeUndefined();
  });

  it("is undefined when no day is complete", () => {
    // Arrange
    const hours = hourStartsIn(upToToday(historyStart)).map((start) => ({
      start,
    }));

    // Act
    const usage = ownUsage(hours, now);

    // Assert
    expect(usage).toBeUndefined();
  });

  it("splits the day in 8 steps, each compared with the same hours a week before", () => {
    // Arrange: 21-24 yesterday uses 4 kWh an hour, and 2 the four Tuesdays before.
    const lateEvening = ({ end }: DateRange) => ({
      start: new Date(end.getTime() - 3 * 3_600_000),
      end,
    });
    let hours = hoursUsing(upToToday(historyStart), 1);
    hours = withUse(hours, lateEvening(yesterday), 4);
    for (const weeks of [1, 2, 3, 4]) {
      hours = withUse(hours, lateEvening(weeksBeforeYesterday(weeks)), 2);
    }

    // Act
    const usage = ownUsage(hours, now);

    // Assert
    expect(usage?.hours).toHaveLength(8);
    expect(usage?.hours[7]).toEqual({
      ...lateEvening(yesterday),
      consumptionKwh: 12,
      costDkk: 24,
      normalKwh: 6,
    });
    expect(usage?.hours[6]).toMatchObject({ consumptionKwh: 3, normalKwh: 3 });
  });

  it.each([
    { name: "starts", noon: "2026-03-29T12:00:00Z", firstStepHours: 2 },
    { name: "ends", noon: "2026-10-25T12:00:00Z", firstStepHours: 4 },
  ])(
    "has $firstStepHours hours from 00 to 03 the day summer time $name",
    ({ noon, firstStepHours }) => {
      // Arrange
      const day = dayRange(new Date(noon));
      const dayAfter = new Date(day.end.getTime() + 8 * 3_600_000);
      const hours = hoursUsing(
        { start: dayRange(day.start, -30).start, end: day.end },
        1,
      );

      // Act
      const usage = ownUsage(hours, dayAfter);

      // Assert: 1 kWh in every hour is always normal, also when there are more or fewer hours.
      expect(usage?.hours).toHaveLength(8);
      expect(usage?.hours[0].consumptionKwh).toBe(firstStepHours);
      expect(usage?.hours[0].normalKwh).toBe(firstStepHours);
      expect(usage?.hours[1].consumptionKwh).toBe(3);
      const dayHours = 24 + firstStepHours - 3;
      expect(usage?.days[6].consumptionKwh).toBe(dayHours);
      expect(usage?.days[6].normalKwh).toBe(dayHours);
    },
  );

  it("has no cost, rather than too low a cost, when an hour has no price", () => {
    // Arrange
    const [first, ...rest] = hoursUsing(yesterday, 1);
    const withoutPrice = { start: first.start, consumptionKwh: 1 };
    const earlier = hoursUsing(
      { start: historyStart, end: yesterday.start },
      1,
    );

    // Act
    const usage = ownUsage([...earlier, withoutPrice, ...rest], now);

    // Assert
    expect(usage?.days[6].consumptionKwh).toBe(24);
    expect(usage?.days[6].costDkk).toBeUndefined();
    expect(usage?.hours[0].costDkk).toBeUndefined();
    expect(usage?.hours[1].costDkk).toBe(6);
  });

  it("compares a week with the mean of the 4 weeks before it", () => {
    // Arrange
    const lastWeek = weekRange(now, -1);
    let hours = hoursUsing(upToToday(new Date("2026-08-31T22:00:00Z")), 1);
    hours = withUse(hours, lastWeek, 4);
    hours = withUse(hours, weekRange(now, -2), 3);

    // Act
    const usage = ownUsage(hours, now);

    // Assert: 168 × (3+1+1+1)/4.
    expect(usage?.weeks).toHaveLength(8);
    expect(usage?.weeks[7]).toEqual({
      ...lastWeek,
      consumptionKwh: 672,
      costDkk: 1344,
      normalKwh: 252,
    });
  });

  it("ends with the newest complete week when last week is late", () => {
    // Arrange
    const lastWeek = weekRange(now, -1);
    const hours = withGaps(hoursUsing(upToToday(historyStart), 1), lastWeek);

    // Act
    const usage = ownUsage(hours, now);

    // Assert
    expect(usage?.weeks.at(-1)?.start).toEqual(weekRange(now, -2).start);
  });

  it("compares a month with the same month last year", () => {
    // Arrange: November has 720 hours.
    const november = monthRange(now, -1);
    let hours = hoursUsing(upToToday(monthRange(now, -24).start), 1);
    hours = withUse(hours, november, 3);
    hours = withUse(hours, monthRange(now, -13), 2);

    // Act
    const usage = ownUsage(hours, now);

    // Assert
    expect(usage?.months).toHaveLength(12);
    expect(usage?.months[0].start).toEqual(monthRange(now, -12).start);
    expect(usage?.months[11]).toEqual({
      ...november,
      consumptionKwh: 2160,
      costDkk: 4320,
      normalKwh: 1440,
    });
  });

  it("has no normal month without last year, and no months when none is complete", () => {
    // Arrange: from 10 November, so November is not complete.
    const hours = hoursUsing(upToToday(new Date("2026-11-09T23:00:00Z")), 1);

    // Act
    const usage = ownUsage(hours, now);

    // Assert
    expect(usage?.days).toHaveLength(7);
    expect(usage?.months).toEqual([]);
  });
});
