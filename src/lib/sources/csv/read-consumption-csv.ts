// Reads the CSV file eloverblik.dk exports into the app's own types.
//
// Only the content decides whether the file is accepted, never its name or type. As in the
// Eloverblik mapper, anything we do not understand is refused or left out, never guessed.

import { InvalidFileError } from "@/lib/domain/errors";
import type { ConsumptionPoint } from "@/lib/domain/types";
import { addHour, instantsAt, type ClockTime } from "@/lib/utils/time";
import { COLUMNS, rowSchema, type CsvRow } from "./schemas";

/** Metering_point_type_Code for consumption (E18 is production). Same codes as the API. */
const CONSUMPTION_METER = "E17";
/** The only quality seen so far. Others may mean "estimated" or "missing", so they are left out. */
const KNOWN_QUALITY = "As provided";

export interface ImportedConsumption {
  /** At least one. Sorted by time within each meter. */
  points: ConsumptionPoint[];
  /** Hours in the file we could not be sure about. The user must be told. */
  leftOutHourCount: number;
}

type NumberedRow = CsvRow & { line: number };

// #region Public API

/** Throws InvalidFileError when the file is not an export with consumption. */
export function readConsumptionCsv(
  file: Uint8Array<ArrayBuffer>,
): ImportedConsumption {
  const rows = parseRows(decode(file));
  const consumptionRows = rows.filter(
    (row) => row.Metering_point_type_Code === CONSUMPTION_METER,
  );
  const rowsByMeter = Map.groupBy(
    consumptionRows,
    (row) => row.Metering_point_ID,
  );

  const points = [...rowsByMeter.values()].flatMap(pointsForMeter);
  if (points.length === 0) throw new InvalidFileError("noConsumption");

  return { points, leftOutHourCount: consumptionRows.length - points.length };
}

// #endregion

// #region Text to rows

/** Strict, so e.g. an Excel file is refused here. Also removes the byte order mark. */
function decode(file: Uint8Array<ArrayBuffer>): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(file);
  } catch {
    throw new InvalidFileError("unknownFormat");
  }
}

function parseRows(text: string): NumberedRow[] {
  const [header, ...lines] = text.trimEnd().split(/\r?\n/);
  if (header !== COLUMNS.join(";")) throw new InvalidFileError("unknownFormat");

  // Line 1 is the header.
  return lines.map((line, index) => parseRow(line, index + 2));
}

/** zod's own error is not passed on, because it can hold text from the file. */
function parseRow(text: string, line: number): NumberedRow {
  const values = text.split(";");
  const fields = Object.fromEntries(
    COLUMNS.map((column, index) => [column, values[index]]),
  );

  const result = rowSchema.safeParse(fields);
  if (!result.success || values.length !== COLUMNS.length) {
    throw new InvalidFileError("unreadableLine", line);
  }
  return { ...result.data, line };
}

// #endregion

// #region Rows to points

/** The file is sorted by time, so an hour that does not come after the last one is a mistake. */
function pointsForMeter(rows: NumberedRow[]): ConsumptionPoint[] {
  const points: ConsumptionPoint[] = [];
  let previousStart = -Infinity;

  rows.forEach((row, index) => {
    const start = startOf(row, rows[index - 1], rows[index + 1]);
    if (!start) return;
    if (start.getTime() <= previousStart) throw unreadable(row);
    previousStart = start.getTime();

    const quantity = quantityOf(row);
    if (quantity === undefined) return;
    points.push({
      meteringPointId: row.Metering_point_ID,
      start,
      intervalLength: "hour",
      quantity,
      unit: "kWh",
    });
  });

  return points;
}

/**
 * The file has no time zone, so when summer time ends the two hours from 02 look the same. Their
 * order tells them apart. With only one of them we cannot know which it is: undefined.
 */
function startOf(
  row: NumberedRow,
  previous: NumberedRow | undefined,
  next: NumberedRow | undefined,
): Date | undefined {
  const [first, second] = instantsAt(row.From_date);
  if (!first || !lastsOneHour(row, first)) throw unreadable(row);

  if (!second) return first;
  if (previous && startTogether(previous, row)) return second;
  if (next && startTogether(row, next)) return first;
  return undefined;
}

function startTogether(a: CsvRow, b: CsvRow): boolean {
  return clockTimeInHours(a.From_date) === clockTimeInHours(b.From_date);
}

/**
 * The end is normally one hour later on the clock, also for the repeated hour in autumn. When an
 * hour is skipped in spring, 01-02 may be written as 01-03, which is the real end on the clock.
 */
function lastsOneHour({ From_date, To_date }: CsvRow, start: Date): boolean {
  if (clockTimeInHours(To_date) === clockTimeInHours(From_date) + 1) {
    return true;
  }
  const end = addHour(start).getTime();
  return instantsAt(To_date).some((instant) => instant.getTime() === end);
}

/** For comparing clock times only: it is not a real point in time. */
function clockTimeInHours({ year, month, day, hour }: ClockTime): number {
  return Date.UTC(year, month - 1, day, hour) / 3_600_000;
}

/** Undefined when the hour has no number, or a quality we do not know. */
function quantityOf(row: CsvRow): number | undefined {
  return row.Quality === KNOWN_QUALITY ? row.Volume : undefined;
}

function unreadable(row: NumberedRow): InvalidFileError {
  return new InvalidFileError("unreadableLine", row.line);
}

// #endregion
