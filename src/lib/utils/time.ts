// Time helpers. All times in the app are UTC instants (Date); a "day" is still a Danish
// calendar day, which is 23 or 25 hours long when daylight saving time starts or ends.

import type { DateRange } from "@/lib/domain/types";

const MS_PER_MINUTE = 60_000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const MS_PER_DAY = 24 * MS_PER_HOUR;

// #region Public API

/** The time zone the app shows times in. */
export const DANISH_TIME_ZONE = "Europe/Copenhagen";

/**
 * The local calendar day containing `instant`, moved by `dayOffset` days (1 = tomorrow),
 * as a UTC range. 23 hours long when DST starts, 25 hours when it ends.
 */
export function dayRange(
  instant: Date,
  dayOffset = 0,
  timeZone = DANISH_TIME_ZONE,
): DateRange {
  const { year, month, day } = localDate(instant, timeZone);
  const firstDay = day + dayOffset;

  return {
    start: localMidnight(year, month, firstDay, timeZone),
    end: localMidnight(year, month, firstDay + 1, timeZone),
  };
}

/**
 * The local week (Monday to Sunday) containing `instant`, moved by `weekOffset` weeks, as a UTC
 * range.
 */
export function weekRange(
  instant: Date,
  weekOffset = 0,
  timeZone = DANISH_TIME_ZONE,
): DateRange {
  const { year, month, day } = localDate(instant, timeZone);
  const monday = day - daysSinceMonday(year, month, day) + weekOffset * 7;

  return {
    start: localMidnight(year, month, monday, timeZone),
    end: localMidnight(year, month, monday + 7, timeZone),
  };
}

/** The local calendar month containing `instant`, moved by `monthOffset` months, as a UTC range. */
export function monthRange(
  instant: Date,
  monthOffset = 0,
  timeZone = DANISH_TIME_ZONE,
): DateRange {
  const { year, month } = localDate(instant, timeZone);
  const shownMonth = month + monthOffset;

  return {
    start: localMidnight(year, shownMonth, 1, timeZone),
    end: localMidnight(year, shownMonth + 1, 1, timeZone),
  };
}

/** Week number as in Danish calendars (ISO 8601): week 1 is the one with the first Thursday. */
export function weekNumber(instant: Date, timeZone = DANISH_TIME_ZONE): number {
  const { year, month, day } = localDate(instant, timeZone);
  const thursday = new Date(
    Date.UTC(year, month - 1, day - daysSinceMonday(year, month, day) + 3),
  );
  const newYear = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return 1 + Math.floor((thursday.getTime() - newYear) / (7 * MS_PER_DAY));
}

/**
 * The `count` most recent whole Danish calendar days, oldest first. The last one is yesterday,
 * because today is not over yet.
 */
export function lastFullDays(now: Date, count: number): DateRange[] {
  return Array.from({ length: count }, (_, index) =>
    dayRange(now, index - count),
  );
}

/** Local midnight on the 1st of the calendar month containing `instant`. */
export function startOfMonth(instant: Date, timeZone = DANISH_TIME_ZONE): Date {
  const { year, month } = localDate(instant, timeZone);
  return localMidnight(year, month, 1, timeZone);
}

/**
 * Start of the clock hour containing `instant`. Rounding in UTC gives the local hour too,
 * because Danish time is always a whole number of hours from UTC.
 */
export function startOfHour(instant: Date): Date {
  const wholeHours = Math.floor(instant.getTime() / MS_PER_HOUR);
  return new Date(wholeHours * MS_PER_HOUR);
}

/** The hour after `start`. */
export function addHour(start: Date): Date {
  return new Date(start.getTime() + MS_PER_HOUR);
}

/** Sort comparator: earliest `start` first. Use as `items.sort(compareByStart)`. */
export function compareByStart(a: { start: Date }, b: { start: Date }): number {
  return a.start.getTime() - b.start.getTime();
}

/** The clock hour (0-23) at `instant` in `timeZone`, e.g. 18 for 17:30 UTC in Danish winter time. */
export function localHour(instant: Date, timeZone = DANISH_TIME_ZONE): number {
  return Number(hourFormat(timeZone).format(instant));
}

/** A whole hour as shown on a clock, without a time zone. Month is 1-12. */
export interface ClockTime {
  year: number;
  month: number;
  day: number;
  hour: number;
}

/**
 * When the clocks in `timeZone` show `clockTime`, earliest first. Normally once, but twice for the
 * hour repeated when DST ends. Never for the hour skipped when it starts, or for e.g. 31 November.
 */
export function instantsAt(
  clockTime: ClockTime,
  timeZone = DANISH_TIME_ZONE,
): Date[] {
  if (!existsInCalendar(clockTime)) return [];

  const asUtc = clockTimeAsUtc(clockTime);
  // The offset only changes at DST, so the days around it have every offset that can apply.
  const offsets = new Set([
    offsetAt(asUtc - MS_PER_DAY, timeZone),
    offsetAt(asUtc + MS_PER_DAY, timeZone),
  ]);

  return [...offsets]
    .filter((offset) => offsetAt(asUtc - offset, timeZone) === offset)
    .map((offset) => new Date(asUtc - offset));
}

/** Every hour start from `range.start` up to (not including) `range.end`. */
export function hourStartsIn(range: DateRange): Date[] {
  const starts: Date[] = [];
  for (
    let start = startOfHour(range.start);
    start < range.end;
    start = addHour(start)
  ) {
    starts.push(start);
  }
  return starts;
}

// #endregion

// #region Helpers

function clockTimeAsUtc({ year, month, day, hour }: ClockTime): number {
  return Date.UTC(year, month - 1, day, hour);
}

/** Date.UTC turns 31 November into 1 December, so a date that changes does not exist. */
function existsInCalendar(clockTime: ClockTime): boolean {
  const date = new Date(clockTimeAsUtc(clockTime));
  return (
    date.getUTCMonth() + 1 === clockTime.month &&
    date.getUTCDate() === clockTime.day &&
    date.getUTCHours() === clockTime.hour
  );
}

/** The calendar date at `instant` in `timeZone`. Month is 1-12. */
function localDate(instant: Date, timeZone: string) {
  const parts = dateFormat(timeZone).formatToParts(instant);

  const partAsNumber = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);

  return {
    year: partAsNumber("year"),
    month: partAsNumber("month"),
    day: partAsNumber("day"),
  };
}

/** 0 for Monday, 6 for Sunday. */
function daysSinceMonday(year: number, month: number, day: number): number {
  const sundayIsZero = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (sundayIsZero + 6) % 7;
}

const hourFormats = new Map<string, Intl.DateTimeFormat>();

/** Kept for the same reason as in offsetFormat. */
function hourFormat(timeZone: string): Intl.DateTimeFormat {
  const known = hourFormats.get(timeZone);
  if (known) return known;

  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    hourCycle: "h23",
  });
  hourFormats.set(timeZone, format);
  return format;
}

const dateFormats = new Map<string, Intl.DateTimeFormat>();

/** Kept for the same reason as in offsetFormat: a year of hours needs thousands of dates. */
function dateFormat(timeZone: string): Intl.DateTimeFormat {
  const known = dateFormats.get(timeZone);
  if (known) return known;

  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  });
  dateFormats.set(timeZone, format);
  return format;
}

/**
 * The UTC instant of local midnight on the given date. `day` may overflow
 * (32 October → 1 November); Date.UTC handles that.
 */
function localMidnight(
  year: number,
  month: number,
  day: number,
  timeZone: string,
): Date {
  const utcMidnight = Date.UTC(year, month - 1, day);

  // The offset at UTC midnight is a first guess. On DST days the offset at local midnight
  // can differ, so the guess is used to look up the real one.
  const firstGuess = utcMidnight - offsetAt(utcMidnight, timeZone);
  return new Date(utcMidnight - offsetAt(firstGuess, timeZone));
}

/** How far `timeZone` is ahead of UTC at `time`, in ms (Copenhagen: 1 h in winter, 2 h in summer). */
function offsetAt(time: number, timeZone: string): number {
  const offsetName = offsetFormat(timeZone)
    .formatToParts(new Date(time))
    .find((part) => part.type === "timeZoneName")?.value;

  return parseGmtOffsetMinutes(offsetName ?? "GMT") * MS_PER_MINUTE;
}

const offsetFormats = new Map<string, Intl.DateTimeFormat>();

/** Kept, because creating one is slow and a file with a year of hours needs thousands of offsets. */
function offsetFormat(timeZone: string): Intl.DateTimeFormat {
  const known = offsetFormats.get(timeZone);
  if (known) return known;

  const format = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "longOffset",
  });
  offsetFormats.set(timeZone, format);
  return format;
}

/** "GMT+01:00" → 60, "GMT-03:30" → -210, "GMT" (UTC itself) → 0. */
function parseGmtOffsetMinutes(offsetName: string): number {
  const match = /GMT([+-])(\d{2}):(\d{2})/.exec(offsetName);
  if (!match) return 0;

  const [, sign, hours, minutes] = match;
  const totalMinutes = Number(hours) * 60 + Number(minutes);
  return sign === "-" ? -totalMinutes : totalMinutes;
}

// #endregion
