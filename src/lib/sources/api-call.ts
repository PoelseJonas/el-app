// What the API clients in this folder have in common: how long a call may take, and how an answer
// is read and validated. sendRequest is for the open APIs. Eloverblik needs tokens and has its own
// error statuses, so its client sends requests itself.
//
// Errors from here may be logged, and an answer can hold a token or personal data. They say which
// fields were wrong, never what the fields held. Original errors are not passed on as `cause`,
// because JSON.parse quotes the text it could not read.

import type { z } from "zod";
import { RateLimitedError, SourceUnavailableError } from "@/lib/domain/errors";

/**
 * How long one call may take, including reading the answer. The number is this project's own
 * choice, not a limit from Energinet: long enough for a slow answer, short enough to wait for.
 */
const TIMEOUT_MS = 10_000;

export type Fetch = typeof fetch;

// #region Public API

/**
 * A new time limit for one call, to pass to fetch as `signal`. It covers the whole call: fetch
 * also stops reading the body when the signal is aborted.
 */
export function callTimeout(timeoutMs = TIMEOUT_MS): AbortSignal {
  return AbortSignal.timeout(timeoutMs);
}

/**
 * Calls an open API. Network errors and error statuses become a SourceUnavailableError, and 429
 * a RateLimitedError with the seconds to wait.
 */
export async function sendRequest(
  fetchFn: Fetch,
  url: string,
  source: string,
  init: RequestInit = {},
): Promise<Response> {
  let response: Response;
  try {
    response = await fetchFn(url, {
      ...init,
      signal: init.signal ?? callTimeout(),
    });
  } catch (error) {
    throw new SourceUnavailableError(source, "network", undefined, {
      cause: error,
    });
  }

  if (response.status === 429) {
    const retryAfter = response.headers.get("Retry-After");
    throw new RateLimitedError(source, parseRetryAfter(retryAfter, new Date()));
  }
  if (!response.ok) {
    throw new SourceUnavailableError(source, "http", response.status);
  }
  return response;
}

/** Retry-After is either seconds or an HTTP date. Undefined when missing or unreadable. */
export function parseRetryAfter(
  value: string | null,
  now: Date,
): number | undefined {
  if (!value) return undefined;
  // A negative number is not allowed, but Date.parse would read it as a year or a month.
  if (/^-?\d+$/.test(value)) return Math.max(0, Number(value));

  const waitMs = Date.parse(value) - now.getTime();
  return Number.isNaN(waitMs)
    ? undefined
    : Math.max(0, Math.ceil(waitMs / 1000));
}

/**
 * Reads the body and checks it against its zod schema. Callers get typed data or a
 * SourceUnavailableError that names `source`, never a raw error or unchecked JSON.
 */
export async function readJson<T>(
  response: Response,
  schema: z.ZodType<T>,
  source: string,
): Promise<T> {
  const text = await readText(response, source);
  const result = schema.safeParse(parseJson(text, source));

  if (!result.success) {
    throw new SourceUnavailableError(source, "invalid-response", undefined, {
      cause: new Error(describeIssues(result.error)),
    });
  }
  return result.data;
}

// #endregion

// #region Helpers

/** Fails when the connection is lost or the time runs out halfway through the body. */
async function readText(response: Response, source: string): Promise<string> {
  try {
    return await response.text();
  } catch {
    throw new SourceUnavailableError(source, "network");
  }
}

/** Not every answer is JSON: a server under maintenance can send a web page with status 200. */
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

// #endregion
