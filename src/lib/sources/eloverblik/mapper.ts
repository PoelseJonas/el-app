// Turns validated Eloverblik responses into the app's own types. After this point nothing in the
// app knows the API's field names or codes.
//
// Anything we do not understand becomes an error, never a guess: a wrong number would look just
// as real as a right one in the UI. Error causes hold codes only, never IDs or values.

import { MeterAccessError, SourceUnavailableError } from "@/lib/domain/errors";
import type {
  ConsumptionPoint,
  DateRange,
  MeteringPoint,
} from "@/lib/domain/types";
import { compareByStart } from "@/lib/utils/time";
import type {
  MeteringPointsResponse,
  Period,
  QuantityPoint,
  TimeSeriesResponse,
} from "./schemas";

// #region Codes from the API

/** typeOfMP for a consumption meter (E18 is production, D-codes are special or child meters). */
const CONSUMPTION_METER = "E17";
/** businessType for metered consumption. */
const CONSUMPTION_SERIES = "A04";
/**
 * Error codes that mean "no data" (Swagger, "MeterData"). 30018 is also used when the period only
 * starts before the meter was registered, see startsTooEarly.
 */
const NO_DATA_CODES = [
  30015, // NoDataAvailable
  30018, // MeteringPointDataNotAvailableForTheRequestedPeriod
];

/** Error codes that mean we may not read the meter, so trying again later does not help. */
const NO_ACCESS_CODES = [
  20010, // RelationNotFound
  30010, // DateNotCoveredByAuthorization: Swagger gives the same advice as for 30016
  30016, // RelationHasExpired
  40014, // "no authorization found"
];

/**
 * The whole period is refused, but Swagger says to ask for a later start: when the meter was
 * registered (30018), or when the authorization begins (30010). Not seen in a real answer yet.
 */
const STARTS_TOO_EARLY_CODES = [30010, 30018];

const SOURCE = "eloverblik/gettimeseries";

const HOURLY = "PT1H";
const MS_PER_HOUR = 60 * 60_000;

/**
 * A02: not available. A05: a sum where a part is not available, so the number is too low.
 * Both are left out and must never be shown as 0.
 */
const UNAVAILABLE_QUALITIES: QuantityPoint["out_Quantity.quality"][] = [
  "A02",
  "A05",
];

// #endregion

// #region Public API

/**
 * Consumption meters the customer still uses. A meter from an old home would hide the current one,
 * since the app shows the first meter. The label is just a number, because it may reach the browser
 * and the address, names and ID are personal data. Sorted by ID, so a meter keeps its number.
 */
export function mapMeteringPoints(
  response: MeteringPointsResponse,
): MeteringPoint[] {
  const ids = response.result
    .filter((meter) => meter.typeOfMP === CONSUMPTION_METER)
    .filter((meter) => !meter.isMovedOut)
    // Without an ID we cannot ask for the meter's data, so such a meter is skipped.
    .flatMap(({ meteringPointId }) =>
      meteringPointId ? [meteringPointId] : [],
    )
    .sort();

  return ids.map((id, index) => ({
    id,
    consumptionType: "electricity",
    label: `Eloverblik ${index + 1}`,
  }));
}

/** True when a shorter period, with the same end, may have data although this one was refused. */
export function startsTooEarly(
  response: TimeSeriesResponse,
  meteringPointId: string,
): boolean {
  const results = resultsFor(response, meteringPointId);
  return (
    results.every((result) => !result.success) &&
    results.some(({ errorCode }) =>
      STARTS_TOO_EARLY_CODES.some((tooEarly) => tooEarly === errorCode),
    )
  );
}

/** Hourly consumption in kWh for one meter, limited to `range` and sorted by time. */
export function mapConsumption(
  response: TimeSeriesResponse,
  meteringPointId: string,
  range: DateRange,
): ConsumptionPoint[] {
  const results = resultsFor(response, meteringPointId);
  const points = results
    .filter((result) => result.success)
    .flatMap(periodsOf)
    .flatMap((period) => mapPeriod(period, meteringPointId))
    .filter(({ start }) => start >= range.start && start < range.end);

  // The same meter can be listed both with data and with an error. An error only counts when
  // there is nothing to show, otherwise it would hide real consumption.
  if (points.length === 0) results.forEach(throwIfRejected);

  return withoutRepeatedHours(points).sort(compareByStart);
}

// #endregion

// #region Helpers

type TimeSeriesResult = TimeSeriesResponse["result"][number];

/** Usually one, but a meter can be listed more than once (Swagger). */
function resultsFor(
  response: TimeSeriesResponse,
  meteringPointId: string,
): TimeSeriesResult[] {
  const results = response.result.filter(({ id }) => id === meteringPointId);
  if (results.length === 0) throw invalidResponse("no result for the meter");
  return results;
}

/** The hourly consumption periods in a successful result, after checking the unit. */
function periodsOf(result: TimeSeriesResult): Period[] {
  if (!result.MyEnergyData_MarketDocument) {
    throw invalidResponse("success without a document");
  }

  return result.MyEnergyData_MarketDocument.TimeSeries.filter(
    (series) => series.businessType === CONSUMPTION_SERIES,
  ).flatMap((series) => {
    if (series["measurement_Unit.name"] !== "KWH") {
      throw invalidResponse("unit is not KWH");
    }
    return series.Period;
  });
}

/** A meter can fail on its own (`success: false`) even though the HTTP status is 200. */
function throwIfRejected({ success, errorCode }: TimeSeriesResult): void {
  if (success) return;

  const code = errorCode ?? "missing";
  if (NO_DATA_CODES.some((noData) => noData === code)) return;
  if (NO_ACCESS_CODES.some((noAccess) => noAccess === code)) {
    throw new MeterAccessError(SOURCE);
  }
  throw invalidResponse(`Eloverblik error code ${code}`);
}

function mapPeriod(
  period: Period,
  meteringPointId: string,
): ConsumptionPoint[] {
  if (period.resolution !== HOURLY) throw invalidResponse("not hourly data");

  return period.Point.filter(isAvailable).map((point) => ({
    meteringPointId,
    start: startOf(point, period),
    intervalLength: "hour",
    quantity: quantityOf(point),
    unit: "kWh",
  }));
}

function isAvailable(point: QuantityPoint): boolean {
  return !UNAVAILABLE_QUALITIES.includes(point["out_Quantity.quality"]);
}

/**
 * Counted in UTC from the period's own start, so days with 23 or 25 hours need no special case:
 * the period is simply shorter or longer.
 */
function startOf({ position }: QuantityPoint, period: Period): Date {
  const { start, end } = period.timeInterval;
  const time = new Date(start.getTime() + (position - 1) * MS_PER_HOUR);

  // schemas.ts allows 1-96, but a period can be shorter: 24 hours is only 1-24.
  if (time >= end) throw invalidResponse("position outside the period");
  return time;
}

/** Strict, because Number("") is 0 and would turn a missing value into "no consumption". */
function quantityOf(point: QuantityPoint): number {
  const text = point["out_Quantity.quantity"] ?? "";
  if (!/^-?\d+(\.\d+)?$/.test(text)) {
    throw invalidResponse("quantity is not a number");
  }
  return Number(text);
}

/**
 * A meter can be listed more than once (Swagger), and an hour must not be counted twice. If the
 * quantities differ, we cannot know which one is right.
 */
function withoutRepeatedHours(points: ConsumptionPoint[]): ConsumptionPoint[] {
  const byStart = new Map<number, ConsumptionPoint>();
  for (const point of points) {
    const time = point.start.getTime();
    const known = byStart.get(time);
    if (known && known.quantity !== point.quantity) {
      throw invalidResponse("an hour has two different quantities");
    }
    byStart.set(time, point);
  }
  return [...byStart.values()];
}

function invalidResponse(why: string): SourceUnavailableError {
  return new SourceUnavailableError(SOURCE, "invalid-response", undefined, {
    cause: new Error(why),
  });
}

// #endregion
