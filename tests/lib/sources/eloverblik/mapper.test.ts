import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import type { DateRange } from "@/lib/domain/types";
import {
  mapConsumption,
  mapMeteringPoints,
} from "@/lib/sources/eloverblik/mapper";
import {
  meteringPointsResponseSchema,
  timeSeriesResponseSchema,
} from "@/lib/sources/eloverblik/schemas";
import { dayRange } from "@/lib/utils/time";
// CONSTRUCTED from the Swagger file (21.12.2026), NOT saved from the real API: we have no token
// yet. IDs, names and quantities are made up. Replace with an anonymised real response later.
import meteringPointsFixture from "@tests/fixtures/eloverblik/metering-points.json";
import timeSeriesFixture from "@tests/fixtures/eloverblik/time-series.json";

// #region Test data

const METER_ID = "000000000000000001";
const normalDay = dayRange(new Date("2026-12-01T12:00:00Z"));

interface RawPoint {
  position: string;
  "out_Quantity.quantity"?: string | null;
  "out_Quantity.quality": string;
}

const rawPoint = (
  position: number,
  quantity: string | null = "0.5",
  quality = "A04",
): RawPoint => ({
  position: String(position),
  "out_Quantity.quantity": quantity,
  "out_Quantity.quality": quality,
});

const rawMeter = (meteringPointId: string | null, overrides = {}) => ({
  meteringPointId,
  typeOfMP: "E17",
  ...overrides,
});

const rawPoints = (count: number) =>
  Array.from({ length: count }, (_, index) => rawPoint(index + 1));

/** One time series with one period covering `range`; `overrides` changes the series. */
const rawSeries = (range: DateRange, points: RawPoint[], overrides = {}) => ({
  businessType: "A04",
  "measurement_Unit.name": "KWH",
  Period: [
    {
      resolution: "PT1H",
      timeInterval: {
        start: range.start.toISOString(),
        end: range.end.toISOString(),
      },
      Point: points,
    },
  ],
  ...overrides,
});

const rawResult = (series: unknown[], overrides = {}) => ({
  success: true,
  errorCode: 10000,
  id: METER_ID,
  MyEnergyData_MarketDocument: { TimeSeries: series },
  ...overrides,
});

const rejected = (errorCode: number) =>
  rawResult([], {
    success: false,
    errorCode,
    errorText: "SECRET TEXT",
    MyEnergyData_MarketDocument: null,
  });

const parse = (...results: unknown[]) =>
  timeSeriesResponseSchema.parse({ result: results });

const normalDayWith = (points: RawPoint[], overrides = {}) =>
  parse(rawResult([rawSeries(normalDay, points, overrides)]));

/** The fixtures, validated from scratch on every call, so no test shares data with another. */
const meteringPointsResponse = () =>
  meteringPointsResponseSchema.parse(meteringPointsFixture);
const timeSeriesResponse = () =>
  timeSeriesResponseSchema.parse(timeSeriesFixture);

// #endregion

describe("mapMeteringPoints", () => {
  it("keeps only consumption meters, with a stable order and neutral labels", () => {
    // Arrange: the fixture also has a production meter (E18) and a child meter (D14).
    const response = meteringPointsResponse();

    // Act
    const meteringPoints = mapMeteringPoints(response);

    // Assert
    expect(meteringPoints).toEqual([
      { id: METER_ID, consumptionType: "electricity", label: "Eloverblik 1" },
      {
        id: "000000000000000002",
        consumptionType: "electricity",
        label: "Eloverblik 2",
      },
    ]);
  });

  it("leaves out meters the customer has moved out of", () => {
    // Arrange: the old meter has the lowest ID, so it used to be chosen first.
    const response = meteringPointsResponseSchema.parse({
      result: [
        rawMeter("000000000000000001", { isMovedOut: true }),
        rawMeter("000000000000000002", { isMovedOut: false }),
      ],
    });

    // Act
    const meteringPoints = mapMeteringPoints(response);

    // Assert
    expect(meteringPoints.map(({ id }) => id)).toEqual(["000000000000000002"]);
  });

  it("returns an empty list when the customer has moved out of all meters", () => {
    // Arrange
    const response = meteringPointsResponseSchema.parse({
      result: [rawMeter(METER_ID, { isMovedOut: true })],
    });

    // Act
    const meteringPoints = mapMeteringPoints(response);

    // Assert
    expect(meteringPoints).toEqual([]);
  });

  it("counts a meter as active when nothing says the customer moved out", () => {
    // Arrange
    const response = meteringPointsResponseSchema.parse({
      result: [rawMeter(METER_ID)],
    });

    // Act
    const meteringPoints = mapMeteringPoints(response);

    // Assert
    expect(meteringPoints).toHaveLength(1);
  });

  it("reads null instead of a list as no meters", () => {
    // Arrange: Swagger allows null for the list.
    const response = meteringPointsResponseSchema.parse({ result: null });

    // Act
    const meteringPoints = mapMeteringPoints(response);

    // Assert
    expect(meteringPoints).toEqual([]);
  });

  it.each([null, ""])(
    "skips a meter with the ID %j, but keeps the rest",
    (id) => {
      // Arrange: Swagger allows null for the ID. Without one we cannot ask for its data.
      const response = meteringPointsResponseSchema.parse({
        result: [rawMeter(id), rawMeter(METER_ID)],
      });

      // Act
      const meteringPoints = mapMeteringPoints(response);

      // Assert
      expect(meteringPoints.map((meter) => meter.id)).toEqual([METER_ID]);
    },
  );

  it("refuses a response without a list, which could be an unknown error", () => {
    // Arrange
    const response = { errorCode: 20011 };

    // Act
    const result = meteringPointsResponseSchema.safeParse(response);

    // Assert
    expect(result.success).toBe(false);
  });

  it("drops address and names already when validating", () => {
    // Arrange
    const personalData = /Falsk/;
    const rawText = JSON.stringify(meteringPointsFixture);

    // Act
    const response = meteringPointsResponse();

    // Assert
    expect(rawText).toMatch(personalData);
    expect(JSON.stringify(response)).not.toMatch(personalData);
  });
});

describe("mapConsumption", () => {
  it("maps position 1 to the period start and text to numbers", () => {
    // Arrange
    const response = timeSeriesResponse();

    // Act
    const [first, second] = mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(first).toEqual({
      meteringPointId: METER_ID,
      start: new Date("2026-11-30T23:00:00Z"),
      intervalLength: "hour",
      quantity: 0.1,
      unit: "kWh",
    });
    expect(second.start).toEqual(new Date("2026-12-01T00:00:00Z"));
  });

  it("leaves out an hour that is not available instead of making it 0", () => {
    // Arrange: position 5 in the fixture is A02 and has no quantity.
    const response = timeSeriesResponse();
    const missingHour = new Date("2026-12-01T03:00:00Z").getTime();

    // Act
    const points = mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(points).toHaveLength(23);
    expect(points.map((p) => p.start.getTime())).not.toContain(missingHour);
  });

  it.each(["A02", "A05"])("leaves out quality %s even with a number", (q) => {
    // Arrange: A05 is a sum where a part is missing, so the number would be too low.
    const response = normalDayWith([rawPoint(1, "0", q), rawPoint(2)]);

    // Act
    const points = mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(points).toHaveLength(1);
  });

  it("keeps a measured zero", () => {
    // Arrange
    const response = normalDayWith([rawPoint(1, "0.000")]);

    // Act
    const points = mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(points.map((point) => point.quantity)).toEqual([0]);
  });

  it.each([
    ["23 hours when summer time starts", "2026-03-29", 23],
    ["25 hours when summer time ends", "2026-10-25", 25],
  ])("maps %s without gaps or repeats", (_name, date, hours) => {
    // Arrange
    const day = dayRange(new Date(`${date}T12:00:00Z`));
    const response = parse(rawResult([rawSeries(day, rawPoints(hours))]));

    // Act
    const points = mapConsumption(response, METER_ID, day);

    // Assert
    const expectedTimes = Array.from(
      { length: hours },
      (_, hour) => day.start.getTime() + hour * 3_600_000,
    );
    expect(points.map((p) => p.start.getTime())).toEqual(expectedTimes);
    expect(points.at(-1)?.start.getTime()).toBe(day.end.getTime() - 3_600_000);
  });

  it("includes the start of the range and excludes the end", () => {
    // Arrange
    const response = timeSeriesResponse();
    const range = {
      start: new Date("2026-12-01T10:00:00Z"),
      end: new Date("2026-12-01T12:00:00Z"),
    };

    // Act
    const points = mapConsumption(response, METER_ID, range);

    // Assert
    expect(points.map((point) => point.start.toISOString())).toEqual([
      "2026-12-01T10:00:00.000Z",
      "2026-12-01T11:00:00.000Z",
    ]);
  });

  it("sorts and does not count an hour twice when a meter is repeated", () => {
    // Arrange: Swagger allows several results for one ID (historical access periods).
    const nextDay = dayRange(normalDay.start, 1);
    const later = rawResult([rawSeries(nextDay, rawPoints(24))]);
    const earlier = rawResult([rawSeries(normalDay, rawPoints(24))]);
    const response = parse(later, earlier, earlier);
    const range = { start: normalDay.start, end: nextDay.end };

    // Act
    const points = mapConsumption(response, METER_ID, range);

    // Assert
    const times = points.map((point) => point.start.getTime());
    expect(times).toHaveLength(48);
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("rejects an hour that is listed twice with different quantities", () => {
    // Arrange: we cannot know which one is right.
    const response = parse(
      rawResult([rawSeries(normalDay, [rawPoint(1, "0.5")])]),
      rawResult([rawSeries(normalDay, [rawPoint(1, "0.6")])]),
    );

    // Act
    const act = () => mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(act).toThrow(
      expect.objectContaining({
        reason: "invalid-response",
        cause: new Error("an hour has two different quantities"),
      }),
    );
  });

  it.each([
    ["no access (30016)", 30016],
    ["no data (30015)", 30015],
    ["an unknown error (20011)", 20011],
  ])("uses the data when the meter is also listed with %s", (_n, code) => {
    // Arrange: the error comes first, so it would be found before the data.
    const withData = rawResult([rawSeries(normalDay, rawPoints(24))]);
    const response = parse(rejected(code), withData);

    // Act
    const points = mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(points).toHaveLength(24);
  });

  it.each([
    ["no hours", () => []],
    [
      "only hours that are not available",
      () => [rawSeries(normalDay, [rawPoint(1, null, "A02")])],
    ],
    [
      "only hours outside the range",
      () => [rawSeries(dayRange(normalDay.start, 1), rawPoints(24))],
    ],
  ])("still throws the error when the other result has %s", (_n, series) => {
    // Arrange: an empty list would say "no consumption yet" and hide the real reason.
    const response = parse(rawResult(series()), rejected(30016));

    // Act
    const act = () => mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(act).toThrow(expect.objectContaining({ name: "MeterAccessError" }));
  });

  it("ignores profiled series, which cover days rather than hours", () => {
    // Arrange
    const profiled = {
      ...rawSeries(normalDay, rawPoints(1)),
      businessType: "A64",
    };
    const response = parse(rawResult([profiled]));

    // Act
    const points = mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(points).toEqual([]);
  });

  it.each([
    ["no data", 30015],
    ["a period outside the meter's data", 30018],
  ])("returns an empty list for %s (%i)", (_name, errorCode) => {
    // Arrange
    const response = parse(rejected(errorCode));

    // Act
    const points = mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(points).toEqual([]);
  });

  it.each([
    ["no relation to the meter", 20010],
    ["a period the authorization does not cover", 30010],
    ["an expired relation", 30016],
    ["no authorization", 40014],
  ])("throws MeterAccessError for %s (%i)", (_name, errorCode) => {
    // Arrange
    const response = parse(rejected(errorCode));

    // Act
    const act = () => mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(act).toThrow(
      expect.objectContaining({
        name: "MeterAccessError",
        source: "eloverblik/gettimeseries",
      }),
    );
  });

  it("throws with the code, but not the text, when the meter is rejected", () => {
    // Arrange
    const response = parse(rejected(20011));

    // Act
    const act = () => mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(act).toThrow(
      expect.objectContaining({
        name: "SourceUnavailableError",
        reason: "invalid-response",
        cause: new Error("Eloverblik error code 20011"),
      }),
    );
  });

  it.each([
    [
      "a unit other than kWh",
      () => normalDayWith([rawPoint(1)], { "measurement_Unit.name": "MWH" }),
    ],
    [
      "no unit",
      () => normalDayWith([rawPoint(1)], { "measurement_Unit.name": null }),
    ],
    [
      "a measured point without a quantity",
      () => normalDayWith([rawPoint(1, null)]),
    ],
    ["an empty quantity", () => normalDayWith([rawPoint(1, "")])],
    ["a decimal comma", () => normalDayWith([rawPoint(1, "0,5")])],
    [
      "a position after the end of the period",
      () => normalDayWith([rawPoint(25)]),
    ],
    [
      "success without a document",
      () => parse(rawResult([], { MyEnergyData_MarketDocument: null })),
    ],
    [
      "only another meter's data",
      () => parse(rawResult([], { id: "000000000000000009" })),
    ],
    ["no result at all", () => parse()],
  ])("rejects %s", (_name, buildResponse) => {
    // Arrange
    const response = buildResponse();

    // Act
    const act = () => mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(act).toThrow(
      expect.objectContaining({ reason: "invalid-response" }),
    );
  });

  it("rejects periods that are not hourly", () => {
    // Arrange
    const series = rawSeries(normalDay, rawPoints(1));
    series.Period[0].resolution = "PT15M";
    const response = parse(rawResult([series]));

    // Act
    const act = () => mapConsumption(response, METER_ID, normalDay);

    // Assert
    expect(act).toThrow(
      expect.objectContaining({ reason: "invalid-response" }),
    );
  });
});

describe("personal data in mapper errors", () => {
  const RESPONSE_TEXT = "text-from-the-response";
  const OTHER_METER_ID = "000000000000000009";
  /** Everything here is in the responses below and must never be in an error. */
  const PRIVATE_VALUES = [
    METER_ID,
    OTHER_METER_ID,
    RESPONSE_TEXT,
    // Two quantities for the same hour.
    "0.123",
    "0.456",
    // The day the period starts, in UTC.
    "2026-11-30",
  ];

  const errorFrom = (act: () => unknown): unknown => {
    try {
      act();
    } catch (error) {
      return error;
    }
    return undefined;
  };

  const withResolution = (resolution: string) => {
    const series = rawSeries(normalDay, rawPoints(1));
    series.Period[0].resolution = resolution;
    return parse(rawResult([series]));
  };

  // One row per way to fail in mapper.ts. The reason proves that the row reaches its own path.
  it.each([
    [
      "no result for the meter",
      () => parse(rawResult([], { id: OTHER_METER_ID })),
    ],
    [
      "Eloverblik error code 20011",
      () =>
        parse(
          rawResult([], {
            success: false,
            errorCode: 20011,
            errorText: `${RESPONSE_TEXT} ${METER_ID}`,
            stackTrace: `${RESPONSE_TEXT} ${METER_ID}`,
          }),
        ),
    ],
    [
      "success without a document",
      () =>
        parse(
          rawResult([], {
            errorText: RESPONSE_TEXT,
            MyEnergyData_MarketDocument: null,
          }),
        ),
    ],
    [
      "unit is not KWH",
      () =>
        normalDayWith([rawPoint(1)], {
          "measurement_Unit.name": RESPONSE_TEXT,
        }),
    ],
    ["not hourly data", () => withResolution(RESPONSE_TEXT)],
    ["position outside the period", () => normalDayWith([rawPoint(25)])],
    [
      "quantity is not a number",
      () => normalDayWith([rawPoint(1, RESPONSE_TEXT)]),
    ],
    [
      "an hour has two different quantities",
      () => normalDayWith([rawPoint(1, "0.123"), rawPoint(1, "0.456")]),
    ],
  ])("never has IDs or response values in: %s", (reason, buildResponse) => {
    // Arrange
    const response = buildResponse();

    // Act
    const error = errorFrom(() =>
      mapConsumption(response, METER_ID, normalDay),
    );

    // Assert: inspect() follows message, stack, own fields and every nested cause.
    const everything = inspect(error, { depth: Infinity, showHidden: true });
    for (const value of PRIVATE_VALUES) expect(everything).not.toContain(value);
    expect(error).toMatchObject({ cause: { message: reason } });
  });
});
