// The app's price and CO2 sources wrapped in Next.js' cache ("use cache"), so the external API
// is not called on every page view. This lives in app/ because caching is Next.js-specific
// and src/lib/ must stay framework-free. Services still only see the PriceSource/Co2Source
// interfaces and do not know about the cache.
//
// Consumption must NOT be added here: it is personal data, and this cache is shared between all
// visitors. It has its own cache in src/lib/sources/cache-in-memory.ts.

import { cacheLife } from "next/cache";
import { cache } from "react";
import type { Co2Source, PriceSource } from "@/lib/domain/sources";
import type { DateRange, PriceArea, PricePoint } from "@/lib/domain/types";
import { co2Source, priceSource } from "@/lib/sources";
import { shownPeriod } from "@/lib/services/get-own-usage";
import {
  createHistoryInBackground,
  type HistoryInBackground,
} from "@/lib/sources/history-in-background";
import { dayRange, monthRange } from "@/lib/utils/time";

// #region Public API

export const cachedPriceSource: PriceSource = { getPrices };
export const cachedCo2Source: Co2Source = { getCo2: getCachedCo2 };

/** True while old values are on their way, so a page can show them when they arrive. */
export function isHistoryLoading(): boolean {
  return priceHistory().isLoading();
}

// #endregion

// #region Prices

/**
 * Energi Data Service allows one DayAheadPrices call a minute (seen 23.12.2026), and the front page
 * needs both today's prices and a year of old ones. So the newest are fetched in one call, which
 * today's prices come from, and the older ones arrive later in the background. Until then, or if
 * they fail, the old prices are left out.
 */
async function getPrices(range: DateRange, area: PriceArea) {
  const { older, newest } = coveredPeriods(new Date());
  if (range.start < older.start || range.end > newest.end) {
    return getCachedPrices(range, area);
  }

  const newestPrices = await getPricesOnce(
    newest.start.getTime(),
    newest.end.getTime(),
    area,
  );
  const olderPrices =
    range.start < newest.start ? priceHistory().get(older, area) : [];
  return within(range, [...olderPrices, ...newestPrices]);
}

/** Parts of one page that ask at the same time share the call, also before it is cached. */
const getPricesOnce = cache((start: number, end: number, area: PriceArea) =>
  getCachedPrices({ start: new Date(start), end: new Date(end) }, area),
);

async function getCachedPrices(range: DateRange, area: PriceArea) {
  "use cache";
  // Spot prices for a day are published once, the day before, so they rarely change.
  cacheLife("hours");
  return priceSource.getPrices(range, area);
}

// #endregion

// #region CO2

async function getCachedCo2(range: DateRange, area: PriceArea) {
  "use cache";
  // Measured CO2 gets a new value every 5 minutes.
  cacheLife("minutes");
  return co2Source.getCo2(range, area);
}

// #endregion

// #region Newest and older values

/** `newest` is about a month. Its start only moves once a month, so `older` is rarely loaded. */
function coveredPeriods(now: Date): { older: DateRange; newest: DateRange } {
  // A week back, so the last 7 days are also there at the start of a month.
  const weekAgo = dayRange(now, -DAYS_ALWAYS_IN_NEWEST).start;
  const newest = {
    start: monthRange(weekAgo).start,
    end: dayRange(now).end,
  };
  return {
    older: { start: shownPeriod(weekAgo).start, end: newest.start },
    newest,
  };
}

const DAYS_ALWAYS_IN_NEWEST = 7;

function within<T extends { start: Date }>(range: DateRange, points: T[]): T[] {
  return points.filter(
    (point) => point.start >= range.start && point.start < range.end,
  );
}

/** On globalThis, because each page can get its own copy of this file. */
const memory = globalThis as typeof globalThis & {
  priceHistory?: HistoryInBackground<PricePoint>;
};

function priceHistory() {
  return (memory.priceHistory ??= createHistoryInBackground((range, area) =>
    priceSource.getPrices(range, area),
  ));
}

// #endregion
