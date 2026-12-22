// Remembers that Eloverblik asked us to wait, so no new calls are made until the wait is over.
// The limits count per IP address, so one pause covers all calls, for tokens as well as data.

import { RateLimitedError, SourceUnavailableError } from "@/lib/domain/errors";

const MS_PER_SECOND = 1000;

/** Swagger: "If you get an error 429 or 503, wait 1min. before retrying." */
const DEFAULT_WAIT_SECONDS = 60;

/**
 * The shortest we wait, also when Retry-After is 0, negative or in the past. This is the project's
 * own choice: without a pause every page view would call again at once. 10 seconds is at most 6
 * new tries per minute, far below the limit of 120 calls, and still short for a person waiting.
 * It can pass the limit of 2 token calls per minute; the next 429 then starts a new pause.
 */
const MIN_WAIT_SECONDS = 10;

/**
 * The longest we wait, whatever Retry-After says. This is the project's own choice: Eloverblik's
 * limits are per minute, so an honest wait is short. 10 minutes leaves room for a longer one,
 * while a wrong value cannot lock the app out for hours.
 */
const MAX_WAIT_SECONDS = 10 * 60;

/** 429: too many calls. 503: DataHub cannot keep up. */
export type BusyStatus = 429 | 503;

export interface BusyPause {
  /** Throws the same type of error as the one that started the pause, until the wait is over. */
  check(source: string): void;
  /** Starts a pause. Without `retryAfterSeconds` it lasts a minute. */
  start(status: BusyStatus, retryAfterSeconds?: number): void;
}

export function createBusyPause(now: () => Date): BusyPause {
  let pause: { status: BusyStatus; until: number } | undefined;

  return {
    check(source) {
      if (!pause) return;
      const remainingMs = pause.until - now().getTime();
      if (remainingMs <= 0) return;

      if (pause.status === 503) {
        throw new SourceUnavailableError(source, "http", 503);
      }
      throw new RateLimitedError(
        source,
        Math.ceil(remainingMs / MS_PER_SECOND),
      );
    },

    start(status, retryAfterSeconds = DEFAULT_WAIT_SECONDS) {
      const waitSeconds = Math.min(
        Math.max(retryAfterSeconds, MIN_WAIT_SECONDS),
        MAX_WAIT_SECONDS,
      );
      const until = now().getTime() + waitSeconds * MS_PER_SECOND;

      // Calls already on their way can be told to wait differently. The longest wait counts.
      if (pause && pause.until > until) return;
      pause = { status, until };
    },
  };
}
