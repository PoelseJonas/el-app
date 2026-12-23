// Eloverblik Customer API (Energinet): a person's own electricity consumption.
// See docs/datakilder.md. The client only fetches; token-cache.ts remembers the access token,
// schemas.ts validates and mapper.ts converts (one job per file).
//
// Errors from here may be logged, so they never contain a token, headers, a metering point ID or
// response text. Original errors are NOT passed on as `cause`: fetch quotes an invalid header
// value (the token). Reading the answer in ../api-call.ts follows the same rule.

import {
  AuthExpiredError,
  RateLimitedError,
  SourceUnavailableError,
} from "@/lib/domain/errors";
import type { ConsumptionSource } from "@/lib/domain/sources";
import type { ConsumptionPoint, DateRange } from "@/lib/domain/types";
import { DANISH_TIME_ZONE, dayRange } from "@/lib/utils/time";
import { callTimeout, readJson } from "../api-call";
import { createBusyPause } from "./busy-pause";
import { mapConsumption, mapMeteringPoints, startsTooEarly } from "./mapper";
import {
  meteringPointsResponseSchema,
  timeSeriesResponseSchema,
  tokenResponseSchema,
} from "./schemas";
import { createTokenCache } from "./token-cache";

const MS_PER_DAY = 24 * 60 * 60_000;

// #region Types and settings

export type Fetch = typeof fetch;

export interface EloverblikOptions {
  /** Created by the customer on eloverblik.dk, valid for a year. Personal: server only. */
  refreshToken: string;
  /** Without a trailing slash. Defaults to the real API. */
  baseUrl?: string;
  /** Swapped in tests, so they never call the real API. */
  fetch?: Fetch;
  /** Swapped in tests to control the clock. */
  now?: () => Date;
}

const DEFAULT_BASE_URL = "https://api.eloverblik.dk/customerapi/api";

/** One data call. `source` names it in errors, since the URL is never shown. */
interface DataRequest {
  source: string;
  path: string;
  /** Sent as JSON with POST. Without a body the call is a GET. */
  body?: unknown;
}

/** Token error codes that only a new refresh token can fix (Swagger, "Token"). */
const REFRESH_TOKEN_ERRORS = [
  50000, // WrongTokenType
  50001, // TokenNotValid
  50005, // TokenAlreadyDeactivated
];

const TOKEN_SOURCE = "eloverblik/token";

/**
 * How many of the newest days to ask for when a period starts too early. Not only yesterday, which
 * may not have arrived yet, and not only a week, because the meter can be newer than that.
 */
const NEWEST_DAYS = [7, 4, 2, 1];

// #endregion

// #region Public API

/**
 * Hourly electricity consumption from Eloverblik. Create it once per refresh token and keep it:
 * the access token is remembered inside, and Eloverblik allows only 2 token calls per minute.
 */
export function createEloverblikConsumptionSource({
  refreshToken,
  baseUrl = DEFAULT_BASE_URL,
  fetch: fetchFn = fetch,
  now = () => new Date(),
}: EloverblikOptions): ConsumptionSource {
  const tokens = createTokenCache(fetchAccessToken, now);
  const busyPause = createBusyPause(now);

  return {
    id: "eloverblik",

    async getMeteringPoints() {
      const source = "eloverblik/meteringpoints";
      const response = await fetchData({
        source,
        // Only meters the customer has linked; the API gives no data for the others.
        path: "/meteringpoints/meteringpoints?includeAll=false",
      });
      return mapMeteringPoints(
        await readJson(response, meteringPointsResponseSchema, source),
      );
    },

    async getConsumption(range, meteringPointId) {
      const whole = await fetchConsumption(range, meteringPointId);
      if (!whole.startsTooEarly) return whole.points();

      return (
        (await consumptionSinceFirstDay(range, meteringPointId)) ??
        whole.points()
      );
    },
  };

  // #region A period that starts too early

  /**
   * The customer may only have had the meter for a part of `range`, and then all of it is refused.
   * Finds the first day that is not, by halving: about 10 calls for a year, and only for a new
   * meter. Undefined when the newest days are refused too, so nothing in the period can be read.
   */
  async function consumptionSinceFirstDay(
    range: DateRange,
    meteringPointId: string,
  ): Promise<ConsumptionPoint[] | undefined> {
    const dayAt = (index: number) => dayRange(range.start, index).start;
    const dayCount = Math.round(
      (range.end.getTime() - range.start.getTime()) / MS_PER_DAY,
    );

    let refusedDay = 0;
    let firstDay = 0;
    let points: ConsumptionPoint[] | undefined;
    for (const length of NEWEST_DAYS) {
      if (length >= dayCount) continue;
      const newest = await fetchConsumption(
        { start: dayAt(dayCount - length), end: range.end },
        meteringPointId,
      );
      if (newest.startsTooEarly) {
        refusedDay = dayCount - length;
      } else {
        firstDay = dayCount - length;
        points = newest.points();
        break;
      }
    }
    if (!points) return undefined;

    while (firstDay - refusedDay > 1) {
      const middle = Math.floor((refusedDay + firstDay) / 2);
      const earlier = await fetchConsumption(
        { start: dayAt(middle), end: dayAt(firstDay) },
        meteringPointId,
      );
      if (earlier.startsTooEarly) {
        refusedDay = middle;
      } else {
        points.unshift(...earlier.points());
        firstDay = middle;
      }
    }
    return points;
  }

  /** One call. `points` throws when the meter was refused for another reason. */
  async function fetchConsumption(range: DateRange, meteringPointId: string) {
    const dates = danishDatesFor(range, now());
    if (!dates) return { startsTooEarly: false, points: () => [] };

    const source = "eloverblik/gettimeseries";
    const response = await fetchData({
      source,
      path: `/meterdata/gettimeseries/${dates.from}/${dates.to}/Hour`,
      body: { meteringPoints: { meteringPoint: [meteringPointId] } },
    });
    const answer = await readJson(response, timeSeriesResponseSchema, source);
    return {
      startsTooEarly: startsTooEarly(answer, meteringPointId),
      points: () => mapConsumption(answer, meteringPointId, range),
    };
  }

  // #endregion

  // #region Requests

  /** Trades the refresh token for a data access token. */
  async function fetchAccessToken(): Promise<string> {
    const response = await send("/token", refreshToken, TOKEN_SOURCE);

    // 401: the token is not accepted. 403: "a non-refresh token is used" (Swagger). In both
    // cases the customer has to create a new token, so they are the same error to the app.
    if (response.status === 401 || response.status === 403) {
      throw new AuthExpiredError(TOKEN_SOURCE);
    }
    checkStatus(response, TOKEN_SOURCE);

    const { success, result, errorCode } = await readJson(
      response,
      tokenResponseSchema,
      TOKEN_SOURCE,
    );
    if (errorCode && REFRESH_TOKEN_ERRORS.includes(errorCode)) {
      throw new AuthExpiredError(TOKEN_SOURCE);
    }
    // On an error, `result` could hold a text instead of a token.
    if (success === false || !result) {
      throw new SourceUnavailableError(TOKEN_SOURCE, "invalid-response");
    }
    return result;
  }

  /**
   * Calls the API with an access token. A 401 gives one more try with a new token. If that is
   * refused too, a third would not help, so the refusal is remembered for a minute: every try
   * uses the token calls, and only 2 per minute are allowed.
   */
  async function fetchData(request: DataRequest): Promise<Response> {
    const token = await tokens.get();
    let response = await sendData(request, token);

    if (response.status === 401) {
      tokens.discard(token);
      const newToken = await tokens.get();
      response = await sendData(request, newToken);

      if (response.status === 401) {
        const error = new AuthExpiredError(request.source);
        tokens.refuse(newToken, error);
        throw error;
      }
    }

    // Swagger does not document 403 for data calls, so it is not taken as an expired token:
    // telling the customer to create a new one might not help.
    checkStatus(response, request.source);
    return response;
  }

  function sendData(
    { source, path, body }: DataRequest,
    accessToken: string,
  ): Promise<Response> {
    return send(path, accessToken, source, body);
  }

  async function send(
    path: string,
    token: string,
    source: string,
    body?: unknown,
  ): Promise<Response> {
    busyPause.check(source);

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      // The API can also answer in XML.
      Accept: "application/json",
    };
    if (body) headers["Content-Type"] = "application/json";

    try {
      return await fetchFn(`${baseUrl}${path}`, {
        method: body ? "POST" : "GET",
        headers,
        body: body ? JSON.stringify(body) : undefined,
        // Tokens and personal data must not end up in a shared or on-disk fetch cache.
        cache: "no-store",
        // Never follow a redirect: another server would get the metering point ID, and its answer
        // would be shown as real consumption. fetch throws instead.
        redirect: "error",
        signal: callTimeout(),
      });
    } catch {
      throw new SourceUnavailableError(source, "network");
    }
  }

  /**
   * Turns 429 and other error statuses into typed errors. Nothing is retried, and after 429 or
   * 503 no new calls are made until the wait is over.
   */
  function checkStatus(response: Response, source: string): void {
    const { status, headers } = response;
    const retryAfter = parseRetryAfter(headers.get("Retry-After"), now());

    if (status === 429 || status === 503) busyPause.start(status, retryAfter);
    if (status === 429) throw new RateLimitedError(source, retryAfter);
    if (!response.ok) {
      throw new SourceUnavailableError(source, "http", response.status);
    }
  }

  // #endregion
}

// #endregion

// #region Helpers

/**
 * The Danish calendar days that cover `range`, as the API wants them: `to` is not included and
 * may be tomorrow at the latest (error 30003). Undefined when there is nothing to ask for.
 */
function danishDatesFor(
  range: DateRange,
  now: Date,
): { from: string; to: string } | undefined {
  const tomorrow = dayRange(now, 1).start;
  const end = range.end < tomorrow ? range.end : tomorrow;
  if (range.start >= end) return undefined;

  const lastInstant = new Date(end.getTime() - 1);
  return {
    from: toDanishDate(range.start),
    to: toDanishDate(dayRange(lastInstant, 1).start),
  };
}

/** "2026-12-01". Swedish formatting happens to be the ISO date format. */
function toDanishDate(instant: Date): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: DANISH_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

/** Retry-After is either seconds or an HTTP date. Undefined when missing or unreadable. */
function parseRetryAfter(value: string | null, now: Date): number | undefined {
  if (!value) return undefined;
  // A negative number is not allowed, but Date.parse would read it as a year or a month.
  if (/^-?\d+$/.test(value)) return Math.max(0, Number(value));

  const waitMs = Date.parse(value) - now.getTime();
  return Number.isNaN(waitMs)
    ? undefined
    : Math.max(0, Math.ceil(waitMs / 1000));
}

// #endregion
