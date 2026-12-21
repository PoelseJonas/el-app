// Remembers a consumption source's answers for a while, so the external API is not called on
// every page view (rate limits, docs/datakilder.md).
//
// Not Next.js' "use cache", which prices and CO2 use (src/app/cached-sources.ts), because
// consumption is personal data and an expired token is an expected error:
// - "use cache" shares its entries between all visitors, and a hosting platform can plug in
//   storage outside the server. Here the data lives inside the source object, which belongs to
//   one token, and is gone when the server stops.
// - Errors thrown inside "use cache" lose their class, so the app could not recognise
//   AuthExpiredError. Here the original error is passed on.

import type { ConsumptionSource } from "@/lib/domain/sources";
import type { DateRange } from "@/lib/domain/types";

/** Old hours do not change, but missing ones arrive 1-2 days late, so it cannot be too long. */
const LIFETIME_MS = 60 * 60_000;

// #region Public API

/** The same source, but the same question within an hour is only asked once. */
export function cacheInMemory(
  source: ConsumptionSource,
  now: () => Date = () => new Date(),
): ConsumptionSource {
  const rememberMeteringPoints = createMemory(
    () => source.getMeteringPoints(),
    now,
  );
  const rememberConsumption = createMemory(
    (range: DateRange, meteringPointId: string) =>
      source.getConsumption(range, meteringPointId),
    now,
  );

  return {
    id: source.id,
    label: source.label,
    getMeteringPoints: () => rememberMeteringPoints("all"),
    getConsumption: (range, meteringPointId) =>
      rememberConsumption(
        consumptionKey(range, meteringPointId),
        range,
        meteringPointId,
      ),
  };
}

// #endregion

// #region Helpers

function consumptionKey(range: DateRange, meteringPointId: string): string {
  return `${meteringPointId}/${range.start.toISOString()}/${range.end.toISOString()}`;
}

/** Wraps `load` so its answers are kept by key. Errors are passed on and never kept. */
function createMemory<Args extends unknown[], Value>(
  load: (...args: Args) => Promise<Value>,
  now: () => Date,
) {
  const entries = new Map<
    string,
    { answer: Promise<Value>; expiresAt: number }
  >();

  return (key: string, ...args: Args): Promise<Value> => {
    removeExpired();
    const remembered = entries.get(key);
    if (remembered) return remembered.answer;

    // The promise is kept, not the value, so visitors who ask at the same time share one call.
    const entry = {
      answer: load(...args),
      expiresAt: now().getTime() + LIFETIME_MS,
    };
    entries.set(key, entry);
    entry.answer.catch(() => {
      if (entries.get(key) === entry) entries.delete(key);
    });
    return entry.answer;
  };

  /** Also keeps the memory small: the period changes every day, so old keys are never reused. */
  function removeExpired() {
    const time = now().getTime();
    for (const [key, entry] of entries) {
      if (time >= entry.expiresAt) entries.delete(key);
    }
  }
}

// #endregion
