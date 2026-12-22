// Eloverblik Customer API (Energinet): a person's own electricity consumption.
// See docs/datakilder.md. The client only fetches; token-cache.ts remembers the access token,
// schemas.ts validates and mapper.ts converts (one job per file).
//
// Errors from here may be logged, so they never contain a token, headers, a metering point ID or
// response text. Original errors are NOT passed on as `cause`: fetch quotes an invalid header
// value (the token), and JSON.parse quotes the text it could not read.

import {
  AuthExpiredError,
  RateLimitedError,
  SourceUnavailableError,
} from "@/lib/domain/errors";
import type { ConsumptionSource } from "@/lib/domain/sources";
import type { DateRange } from "@/lib/domain/types";
import { DANISH_TIME_ZONE, dayRange } from "@/lib/utils/time";
import type { z } from "zod";
import { createBusyPause } from "./busy-pause";
import { mapConsumption, mapMeteringPoints } from "./mapper";
import {
  meteringPointsResponseSchema,
  timeSeriesResponseSchema,
  tokenResponseSchema,
} from "./schemas";
import { createTokenCache } from "./token-cache";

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

/**
 * How long one call may take, including reading the answer. The number is this project's own
 * choice, not a limit from Energinet: long enough for a slow answer, short enough to wait for.
 */
const TIMEOUT_MS = 10_000;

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
    label: "Eloverblik",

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
      const dates = danishDatesFor(range, now());
      if (!dates) return [];

      const source = "eloverblik/gettimeseries";
      const response = await fetchData({
        source,
        path: `/meterdata/gettimeseries/${dates.from}/${dates.to}/Hour`,
        body: { meteringPoints: { meteringPoint: [meteringPointId] } },
      });
      return mapConsumption(
        await readJson(response, timeSeriesResponseSchema, source),
        meteringPointId,
        range,
      );
    },
  };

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
        // Covers the whole call: fetch also stops reading the body when the signal is aborted.
        signal: AbortSignal.timeout(TIMEOUT_MS),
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

/** Reads and validates the body. The error says which fields were wrong, not what they held. */
async function readJson<T>(
  response: Response,
  schema: z.ZodType<T>,
  source: string,
): Promise<T> {
  const result = schema.safeParse(
    parseJson(await readText(response, source), source),
  );
  if (!result.success) {
    throw new SourceUnavailableError(source, "invalid-response", undefined, {
      cause: new Error(describeIssues(result.error)),
    });
  }
  return result.data;
}

/** Fails when the connection is lost or the time runs out halfway through the body. */
async function readText(response: Response, source: string): Promise<string> {
  try {
    return await response.text();
  } catch {
    throw new SourceUnavailableError(source, "network");
  }
}

function parseJson(text: string, source: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new SourceUnavailableError(source, "invalid-response");
  }
}

/** "result.0.success: invalid_type". Paths come from our own schemas, so they hold no data. */
function describeIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issue.path.join(".")}: ${issue.code}`)
    .join(", ");
}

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
  if (/^\d+$/.test(value)) return Number(value);

  const waitMs = Date.parse(value) - now.getTime();
  return Number.isNaN(waitMs)
    ? undefined
    : Math.max(0, Math.ceil(waitMs / 1000));
}

// #endregion
