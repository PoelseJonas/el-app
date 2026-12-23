import { describe, expect, it } from "vitest";
import {
  addHour,
  compareByStart,
  dayRange,
  hourStartsIn,
  lastFullDays,
  localHour,
  startOfHour,
  startOfMonth,
  instantsAt,
} from "@/lib/utils/time";

const MS_PER_HOUR = 3_600_000;

function hoursIn(range: { start: Date; end: Date }): number {
  return (range.end.getTime() - range.start.getTime()) / MS_PER_HOUR;
}

describe("dayRange (Europe/Copenhagen)", () => {
  it("starts at Danish midnight in winter time (UTC+1)", () => {
    // Arrange
    const afternoon = new Date("2026-10-28T17:00:00Z");

    // Act
    const range = dayRange(afternoon);

    // Assert
    expect(range.start.toISOString()).toBe("2026-10-27T23:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-10-28T23:00:00.000Z");
  });

  it("starts at Danish midnight in summer time (UTC+2)", () => {
    // Arrange
    const noon = new Date("2026-07-01T12:00:00Z");

    // Act
    const range = dayRange(noon);

    // Assert
    expect(range.start.toISOString()).toBe("2026-06-30T22:00:00.000Z");
  });

  it("has 24 hours on a normal day", () => {
    // Arrange
    const normalDay = new Date("2026-10-28T12:00:00Z");

    // Act
    const range = dayRange(normalDay);

    // Assert
    expect(hoursIn(range)).toBe(24);
  });

  it("has 23 hours on the day summer time starts", () => {
    // Arrange: on 29.03.2026 clocks go from 02:00 to 03:00.
    const summerTimeStarts = new Date("2026-03-29T12:00:00Z");

    // Act
    const range = dayRange(summerTimeStarts);

    // Assert
    expect(range.start.toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-03-29T22:00:00.000Z");
    expect(hoursIn(range)).toBe(23);
  });

  it("has 25 hours on the day summer time ends", () => {
    // Arrange: on 25.10.2026 clocks go from 03:00 back to 02:00.
    const summerTimeEnds = new Date("2026-10-25T12:00:00Z");

    // Act
    const range = dayRange(summerTimeEnds);

    // Assert
    expect(range.start.toISOString()).toBe("2026-10-24T22:00:00.000Z");
    expect(range.end.toISOString()).toBe("2026-10-25T23:00:00.000Z");
    expect(hoursIn(range)).toBe(25);
  });

  it("counts a late-evening UTC time as the next Danish day", () => {
    // Arrange: 23:30 UTC on 28.10 is 00:30 on 29.10 in Denmark.
    const halfPastMidnightInDenmark = new Date("2026-10-28T23:30:00Z");

    // Act
    const range = dayRange(halfPastMidnightInDenmark);

    // Assert
    expect(range.start.toISOString()).toBe("2026-10-28T23:00:00.000Z");
  });

  it("moves to the next day across a month end", () => {
    // Arrange
    const lastDayOfOctober = new Date("2026-10-31T12:00:00Z");

    // Act
    const tomorrow = dayRange(lastDayOfOctober, 1);

    // Assert
    expect(tomorrow.start.toISOString()).toBe("2026-10-31T23:00:00.000Z");
    expect(hoursIn(tomorrow)).toBe(24);
  });
});

describe("lastFullDays", () => {
  it("ends with yesterday, oldest day first", () => {
    // Arrange
    const now = new Date("2026-10-20T12:00:00Z");

    // Act
    const days = lastFullDays(now, 7);

    // Assert: 13-19 October, all in Danish summer time (UTC+2).
    expect(days).toHaveLength(7);
    expect(days[0].start.toISOString()).toBe("2026-10-12T22:00:00.000Z");
    expect(days[6].end.toISOString()).toBe("2026-10-19T22:00:00.000Z");
  });

  it("uses the Danish date just after Danish midnight", () => {
    // Arrange: 22:30 UTC on 19.10 is 00:30 on 20.10 in Denmark, so 19.10 is a full day.
    const halfPastMidnight = new Date("2026-10-19T22:30:00Z");

    // Act
    const [yesterday] = lastFullDays(halfPastMidnight, 1);

    // Assert
    expect(yesterday.end.toISOString()).toBe("2026-10-19T22:00:00.000Z");
  });

  it("has no gaps between days across a clock change", () => {
    // Arrange: 25.10.2026 has 25 hours.
    const now = new Date("2026-10-28T12:00:00Z");

    // Act
    const days = lastFullDays(now, 7);

    // Assert
    expect(days.map(hoursIn)).toEqual([24, 24, 24, 24, 25, 24, 24]);
    expect(days.slice(1).map((day) => day.start)).toEqual(
      days.slice(0, -1).map((day) => day.end),
    );
  });
});

describe("startOfHour", () => {
  it("rounds down to the whole hour", () => {
    // Arrange
    const time = new Date("2026-10-28T17:42:10Z");

    // Act
    const start = startOfHour(time);

    // Assert
    expect(start.toISOString()).toBe("2026-10-28T17:00:00.000Z");
  });
});

describe("addHour", () => {
  it("returns the start of the next hour", () => {
    // Arrange
    const start = new Date("2026-10-28T17:00:00Z");

    // Act
    const next = addHour(start);

    // Assert
    expect(next.toISOString()).toBe("2026-10-28T18:00:00.000Z");
  });
});

describe("compareByStart", () => {
  it("sorts the earliest start first", () => {
    // Arrange
    const items = [
      { start: new Date("2026-10-28T12:00:00Z") },
      { start: new Date("2026-10-28T10:00:00Z") },
    ];

    // Act
    const sorted = [...items].sort(compareByStart);

    // Assert
    expect(sorted.map((item) => item.start.getUTCHours())).toEqual([10, 12]);
  });
});

describe("localHour", () => {
  it("gives the Danish clock hour in winter time (UTC+1)", () => {
    // Arrange
    const halfPastFiveUtc = new Date("2026-10-28T17:30:00Z");

    // Act
    const hour = localHour(halfPastFiveUtc);

    // Assert
    expect(hour).toBe(18);
  });

  it("gives the Danish clock hour in summer time (UTC+2)", () => {
    // Arrange
    const halfPastFiveUtc = new Date("2026-07-01T17:30:00Z");

    // Act
    const hour = localHour(halfPastFiveUtc);

    // Assert
    expect(hour).toBe(19);
  });

  it("gives 0, not 24, just after midnight", () => {
    // Arrange
    const justAfterDanishMidnight = new Date("2026-10-28T23:05:00Z");

    // Act
    const hour = localHour(justAfterDanishMidnight);

    // Assert
    expect(hour).toBe(0);
  });
});

describe("hourStartsIn", () => {
  it("lists every hour start, excluding the end", () => {
    // Arrange
    const threeHours = {
      start: new Date("2026-10-28T10:00:00Z"),
      end: new Date("2026-10-28T13:00:00Z"),
    };

    // Act
    const starts = hourStartsIn(threeHours);

    // Assert
    expect(starts.map((start) => start.getUTCHours())).toEqual([10, 11, 12]);
  });

  it("returns nothing for an empty range", () => {
    // Arrange
    const sameStartAndEnd = {
      start: new Date("2026-10-28T10:00:00Z"),
      end: new Date("2026-10-28T10:00:00Z"),
    };

    // Act
    const starts = hourStartsIn(sameStartAndEnd);

    // Assert
    expect(starts).toEqual([]);
  });
});

describe("instantsAt", () => {
  it.each([
    ["winter", [2026, 12, 1, 0], ["2026-11-30T23:00:00.000Z"]],
    ["summer", [2026, 7, 1, 0], ["2026-06-30T22:00:00.000Z"]],
    // 25.10.2026: 02-03 happens twice, first in summer time.
    [
      "the repeated hour in autumn",
      [2026, 10, 25, 2],
      ["2026-10-25T00:00:00.000Z", "2026-10-25T01:00:00.000Z"],
    ],
    [
      "the hour before the repeated one",
      [2026, 10, 25, 1],
      ["2026-10-24T23:00:00.000Z"],
    ],
    [
      "the hour after the repeated one",
      [2026, 10, 25, 3],
      ["2026-10-25T02:00:00.000Z"],
    ],
    // 28.03.2027: the clocks go from 02 to 03.
    ["the skipped hour in spring", [2027, 3, 28, 2], []],
    [
      "the hour after the skipped one",
      [2027, 3, 28, 3],
      ["2027-03-28T01:00:00.000Z"],
    ],
    ["a date that does not exist", [2026, 2, 30, 0], []],
    ["an hour that does not exist", [2026, 12, 1, 24], []],
  ])("finds %s", (_name, [year, month, day, hour], expected) => {
    // Arrange
    const clockTime = { year, month, day, hour };

    // Act
    const instants = instantsAt(clockTime);

    // Assert
    expect(instants.map((instant) => instant.toISOString())).toEqual(expected);
  });
});

describe("startOfMonth", () => {
  it.each([
    ["in winter time", "2026-12-23T12:00:00Z", "2026-11-30T23:00:00.000Z"],
    ["in summer time", "2026-07-15T12:00:00Z", "2026-06-30T22:00:00.000Z"],
    // October starts in summer time and ends in winter time.
    [
      "after the clocks change",
      "2026-10-31T12:00:00Z",
      "2026-09-30T22:00:00.000Z",
    ],
    // 23:30 UTC on 31 December is 00:30 on 1 January in Denmark.
    [
      "just after Danish new year",
      "2026-12-31T23:30:00Z",
      "2026-12-31T23:00:00.000Z",
    ],
  ])("is Danish midnight on the 1st %s", (_name, instant, expected) => {
    // Arrange
    const date = new Date(instant);

    // Act
    const start = startOfMonth(date);

    // Assert
    expect(start.toISOString()).toBe(expected);
  });
});
