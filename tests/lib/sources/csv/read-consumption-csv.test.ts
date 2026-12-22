import { describe, expect, it } from "vitest";
import {
  CSV_HEADER,
  csvExport,
  MADE_UP_METER,
} from "@tests/helpers/csv-export";
import { InvalidFileError } from "@/lib/domain/errors";
import { readConsumptionCsv } from "@/lib/sources/csv/read-consumption-csv";

const firstHour = { from: "01-12-2026 00:00:00", to: "01-12-2026 01:00:00" };
const secondHour = { from: "01-12-2026 01:00:00", to: "01-12-2026 02:00:00" };

function bytes(text: string) {
  return new TextEncoder().encode(text);
}

/** The error a file is refused with. */
function errorFrom(file: Uint8Array<ArrayBuffer>): InvalidFileError {
  try {
    readConsumptionCsv(file);
  } catch (error) {
    if (error instanceof InvalidFileError) return error;
    throw error;
  }
  throw new Error("The file was not refused");
}

function startsOf(file: Uint8Array<ArrayBuffer>): string[] {
  return readConsumptionCsv(file).points.map((point) =>
    point.start.toISOString(),
  );
}

describe("readConsumptionCsv", () => {
  it("reads an hour in UTC, with a decimal comma", () => {
    // Arrange
    const file = csvExport([{ ...firstHour, volume: "1,234" }]);

    // Act
    const { points } = readConsumptionCsv(file);

    // Assert: midnight in Denmark in winter is 23:00 UTC the day before.
    expect(points).toEqual([
      {
        meteringPointId: MADE_UP_METER,
        start: new Date("2026-11-30T23:00:00Z"),
        intervalLength: "hour",
        quantity: 1.234,
        unit: "kWh",
      },
    ]);
  });

  it("reads a file with Windows line endings", () => {
    // Arrange
    const unix = new TextDecoder().decode(csvExport([firstHour, secondHour]));
    const windows = bytes(unix.replaceAll("\n", "\r\n"));

    // Act
    const { points } = readConsumptionCsv(windows);

    // Assert
    expect(points).toHaveLength(2);
  });

  it("tells the two 02 hours apart when summer time ends", () => {
    // Arrange: exactly how eloverblik.dk writes the night to 25.10.2026.
    const file = csvExport([
      { from: "25-10-2026 01:00:00", to: "25-10-2026 02:00:00" },
      { from: "25-10-2026 02:00:00", to: "25-10-2026 03:00:00" },
      { from: "25-10-2026 02:00:00", to: "25-10-2026 03:00:00" },
      { from: "25-10-2026 03:00:00", to: "25-10-2026 04:00:00" },
    ]);

    // Act
    const starts = startsOf(file);

    // Assert
    expect(starts).toEqual([
      "2026-10-24T23:00:00.000Z",
      "2026-10-25T00:00:00.000Z",
      "2026-10-25T01:00:00.000Z",
      "2026-10-25T02:00:00.000Z",
    ]);
  });

  it("leaves out a single 02 hour when summer time ends, because it could be either", () => {
    // Arrange
    const file = csvExport([
      { from: "25-10-2026 02:00:00", to: "25-10-2026 03:00:00" },
      { from: "25-10-2026 03:00:00", to: "25-10-2026 04:00:00" },
    ]);

    // Act
    const { points, leftOutHourCount } = readConsumptionCsv(file);

    // Assert
    expect(points).toHaveLength(1);
    expect(leftOutHourCount).toBe(1);
  });

  // It is not known how the file writes this end time, so both ways are accepted.
  it.each(["28-03-2027 02:00:00", "28-03-2027 03:00:00"])(
    "reads the hour before summer time starts when it ends at %s",
    (to) => {
      // Arrange
      const file = csvExport([{ from: "28-03-2027 01:00:00", to }]);

      // Act
      const starts = startsOf(file);

      // Assert
      expect(starts).toEqual(["2027-03-28T00:00:00.000Z"]);
    },
  );

  it.each([
    ["has an unknown quality", { quality: "Something new" }],
    ["has no number", { volume: "" }],
  ])("leaves out an hour that %s, and never counts it as 0", (_why, change) => {
    // Arrange
    const file = csvExport([firstHour, { ...secondHour, ...change }]);

    // Act
    const { points, leftOutHourCount } = readConsumptionCsv(file);

    // Assert
    expect(points.map((point) => point.quantity)).toEqual([0.5]);
    expect(leftOutHourCount).toBe(1);
  });

  it("skips meters that do not measure consumption", () => {
    // Arrange: E18 is production, e.g. solar panels.
    const file = csvExport([
      firstHour,
      { ...firstHour, meter: "000000000000000002", typeCode: "E18" },
    ]);

    // Act
    const { points } = readConsumptionCsv(file);

    // Assert
    expect(points.map((point) => point.meteringPointId)).toEqual([
      MADE_UP_METER,
    ]);
  });

  it("keeps several meters apart", () => {
    // Arrange: the same hour for two meters is not a repeated hour.
    const file = csvExport([
      firstHour,
      { ...firstHour, meter: "000000000000000002" },
    ]);

    // Act
    const { points } = readConsumptionCsv(file);

    // Assert
    expect(points).toHaveLength(2);
  });
});

describe("readConsumptionCsv, files it refuses", () => {
  it.each([
    ["is empty", bytes("")],
    ["has other columns", bytes("Dato;kWh\n01-12-2026;1,2\n")],
    // The first bytes of an Excel file, whatever it is called.
    ["is not text", new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0xfe])],
  ])("refuses a file that %s", (_why, file) => {
    // Arrange: `file` comes from the table.

    // Act
    const error = errorFrom(file);

    // Assert
    expect(error.reason).toBe("unknownFormat");
  });

  it.each([
    ["only the header", []],
    ["only production", [{ ...firstHour, typeCode: "E18" }]],
  ])("refuses a file with %s", (_what, rows) => {
    // Arrange
    const file = csvExport(rows);

    // Act
    const error = errorFrom(file);

    // Assert
    expect(error.reason).toBe("noConsumption");
  });

  it.each([
    ["another unit", { unit: "MWH" }],
    ["a number with a decimal point", { volume: "1.234" }],
    ["text instead of a number", { volume: "abc" }],
    ["a date that does not exist", { from: "31-11-2026 00:00:00" }],
    ["another date format", { from: "2026-12-01 01:00:00" }],
    ["a quarter instead of an hour", { to: "01-12-2026 01:15:00" }],
    ["a day instead of an hour", { to: "02-12-2026 01:00:00" }],
    ["an ID that is not a metering point", { meter: "=cmd()" }],
  ])("refuses a line with %s, and says which", (_what, change) => {
    // Arrange: line 1 is the header, so the changed row is line 3.
    const file = csvExport([firstHour, { ...secondHour, ...change }]);

    // Act
    const error = errorFrom(file);

    // Assert
    expect(error).toMatchObject({ reason: "unreadableLine", line: 3 });
  });

  it("refuses the hour that does not exist when summer time starts", () => {
    // Arrange
    const file = csvExport([
      { from: "28-03-2027 02:00:00", to: "28-03-2027 03:00:00" },
    ]);

    // Act
    const error = errorFrom(file);

    // Assert
    expect(error).toMatchObject({ reason: "unreadableLine", line: 2 });
  });

  it.each([
    ["repeated", [firstHour, firstHour]],
    ["in the wrong order", [secondHour, firstHour]],
  ])("refuses hours that are %s", (_how, rows) => {
    // Arrange
    const file = csvExport(rows);

    // Act
    const error = errorFrom(file);

    // Assert
    expect(error).toMatchObject({ reason: "unreadableLine", line: 3 });
  });

  it("refuses a line with too few columns", () => {
    // Arrange
    const file = bytes(`${CSV_HEADER}\n\t${MADE_UP_METER};01-12-2026\n`);

    // Act
    const error = errorFrom(file);

    // Assert
    expect(error).toMatchObject({ reason: "unreadableLine", line: 2 });
  });

  it("never puts the ID or the numbers in the error", () => {
    // Arrange
    const file = csvExport([{ ...firstHour, volume: "98,76x" }]);

    // Act
    const error = errorFrom(file);

    // Assert
    const everything = `${error.stack} ${JSON.stringify(error)} ${String(error.cause)}`;
    expect(everything).not.toContain(MADE_UP_METER);
    expect(everything).not.toContain("98,76");
  });
});
