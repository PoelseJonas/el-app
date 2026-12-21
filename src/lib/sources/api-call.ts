// What the API clients in this folder have in common: how long a call may take, and how an answer
// is read and validated. Sending the request and handling error statuses differ too much between
// the APIs, so each client does that itself.
//
// Errors from here may be logged, and an answer can hold a token or personal data. They say which
// fields were wrong, never what the fields held. Original errors are not passed on as `cause`,
// because JSON.parse quotes the text it could not read.

import type { z } from "zod";
import { SourceUnavailableError } from "@/lib/domain/errors";

/**
 * How long one call may take, including reading the answer. The number is this project's own
 * choice, not a limit from Energinet: long enough for a slow answer, short enough to wait for.
 */
const TIMEOUT_MS = 10_000;

// #region Public API

/**
 * A new time limit for one call, to pass to fetch as `signal`. It covers the whole call: fetch
 * also stops reading the body when the signal is aborted.
 */
export function callTimeout(): AbortSignal {
  return AbortSignal.timeout(TIMEOUT_MS);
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
