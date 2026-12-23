// Loads a long period of old values in the background and keeps them in memory, so no page waits
// for them or fails because of them. Only for public data (prices and CO2): the values are shared
// between all visitors.
//
// ponytail: needs a server that keeps running, which is how the app is used today. On a host that
// stops between requests the values must be kept outside the server instead.

import type { DateRange, PriceArea } from "@/lib/domain/types";

export interface HistoryInBackground<T> {
  /** What is known right now: empty at first, then all of it. Starts the loading when needed. */
  get(range: DateRange, area: PriceArea): T[];
  /** True while more values are on their way. */
  isLoading(): boolean;
}

/** Energi Data Service allows one call a minute to each dataset, and failed ones count too. */
const WAIT_BEFORE_CALL_MS = 61_000;
const MAX_ATTEMPTS = 3;
const PAUSE_AFTER_GIVING_UP_MS = 10 * 60_000;

interface Entry<T> {
  values: T[];
  /** The period `values` cover. */
  loadedKey?: string;
  isLoading: boolean;
  /** Milliseconds since 1970. Not tried again before this. */
  pausedUntil: number;
}

export function createHistoryInBackground<T>(
  load: (range: DateRange, area: PriceArea) => Promise<T[]>,
): HistoryInBackground<T> {
  const entries = new Map<PriceArea, Entry<T>>();

  /** Waits before each call, because today's values must have the first one. */
  async function fill(
    entry: Entry<T>,
    key: string,
    range: DateRange,
    area: PriceArea,
  ) {
    entry.isLoading = true;
    for (
      let attempt = 0;
      attempt < MAX_ATTEMPTS && entry.loadedKey !== key;
      attempt++
    ) {
      await new Promise((resolve) => setTimeout(resolve, WAIT_BEFORE_CALL_MS));
      try {
        entry.values = await load(range, area);
        entry.loadedKey = key;
      } catch {
        entry.pausedUntil = Date.now() + PAUSE_AFTER_GIVING_UP_MS;
      }
    }
    entry.isLoading = false;
  }

  return {
    get(range, area) {
      const key = `${range.start.toISOString()}/${range.end.toISOString()}`;
      const entry = entries.get(area) ?? {
        values: [],
        isLoading: false,
        pausedUntil: 0,
      };
      entries.set(area, entry);

      const isMissing = entry.loadedKey !== key && !entry.isLoading;
      if (isMissing && Date.now() >= entry.pausedUntil) {
        void fill(entry, key, range, area);
      }
      return entry.values;
    },
    isLoading: () => [...entries.values()].some((entry) => entry.isLoading),
  };
}
