// Keeps one answer from a public statistics API in memory. These APIs change once a month or less,
// and Energi Data Service allows one call per dataset every 5 minutes, also counting calls that
// fail (seen 23.12.2026).

import { RateLimitedError } from "@/lib/domain/errors";

/** Energinet recommends asking for PrivateConsumptionHeatingMonth once a day. */
const LIFETIME_MS = 24 * 60 * 60_000;

/** Used when a 429 does not say how long to wait: the limit seen at Energi Data Service. */
const DEFAULT_WAIT_SECONDS = 300;

/**
 * Asks `load` at most once a day. Visitors who ask at the same time share one call. After a 429 no
 * new call is made until the wait is over; other errors are not kept.
 */
export function rememberAnswer<T>(
  load: () => Promise<T>,
  now: () => Date = () => new Date(),
): () => Promise<T> {
  let remembered: { answer: Promise<T>; expiresAt: number } | undefined;

  return () => {
    if (remembered && now().getTime() < remembered.expiresAt) {
      return remembered.answer;
    }

    const entry = { answer: load(), expiresAt: now().getTime() + LIFETIME_MS };
    remembered = entry;
    entry.answer.catch((error: unknown) => {
      entry.expiresAt = now().getTime() + waitMs(error);
    });
    return entry.answer;
  };
}

function waitMs(error: unknown): number {
  if (!(error instanceof RateLimitedError)) return 0;
  return (error.retryAfterSeconds ?? DEFAULT_WAIT_SECONDS) * 1000;
}
