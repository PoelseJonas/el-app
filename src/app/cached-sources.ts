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
import type {
  Co2Point,
  DateRange,
  PriceArea,
  PricePoint,
} from "@/lib/domain/types";
import { co2ByCompleteHour } from "@/lib/calc/hourly-usage";
import { co2Source, priceSource } from "@/lib/sources";
import { shownPeriod } from "@/lib/services/get-own-usage";
import {
  createHistoryInBackground,
  type HistoryInBackground,
} from "@/lib/sources/history-in-background";
import { dayRange, monthRange } from "@/lib/utils/time";

// #region Public API

export const cachedPriceSource: PriceSource = { getPrices };
export const cachedCo2Source: Co2Source = { getCo2 };

/** True while old values are on their way, so a page can show them when they arrive. */
export function isHistoryLoading(): boolean {
  return priceHistory().isLoading() || co2History().isLoading();
}

// #endregion

// #region Prices

function getPrices(range: DateRange, area: PriceArea) {
  return newestAndOlder(range, area, getCachedPrices, getPricesOnce, () =>
    priceHistory().get(coveredPeriods().older, area),
  );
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

function getCo2(range: DateRange, area: PriceArea) {
  return newestAndOlder(range, area, getCachedCo2, getCo2Once, () =>
    co2History().get(coveredPeriods().older, area),
  );
}

const getCo2Once = cache((start: number, end: number, area: PriceArea) =>
  getCachedCo2({ start: new Date(start), end: new Date(end) }, area),
);

async function getCachedCo2(range: DateRange, area: PriceArea) {
  "use cache";
  // Measured CO2 gets a new value every 5 minutes. Asking more often would also use the one call a
  // minute that the older values are waiting for.
  cacheLife({ stale: 5 * 60, revalidate: 5 * 60, expire: 60 * 60 });
  return co2Source.getCo2(range, area);
}

// #endregion

// #region Newest and older values

/**
 * Energi Data Service allows one call a minute to each dataset (seen 23.12.2026), and the pages need
 * both today's values and a year of old ones. So the newest are fetched in one call, which today's
 * values come from, and the older ones arrive later in the background. Until then, or if they
 * fail, the old values are left out.
 */
async function newestAndOlder<T extends { start: Date }>(
  range: DateRange,
  area: PriceArea,
  getExactly: (range: DateRange, area: PriceArea) => Promise<T[]>,
  getNewest: (start: number, end: number, area: PriceArea) => Promise<T[]>,
  getOlder: () => T[],
): Promise<T[]> {
  const { older, newest } = coveredPeriods();
  if (range.start < older.start || range.end > newest.end) {
    return getExactly(range, area);
  }

  const newestValues = await getNewest(
    newest.start.getTime(),
    newest.end.getTime(),
    area,
  );
  const olderValues = range.start < newest.start ? getOlder() : [];
  return [...olderValues, ...newestValues].filter(
    ({ start }) => start >= range.start && start < range.end,
  );
}

/** `newest` is about a month. Its start only moves once a month, so `older` is rarely loaded. */
function coveredPeriods(): { older: DateRange; newest: DateRange } {
  const now = new Date();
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

/** On globalThis, because each page can get its own copy of this file. */
const memory = globalThis as typeof globalThis & {
  priceHistory?: HistoryInBackground<PricePoint>;
  co2History?: HistoryInBackground<Co2Point>;
};

function priceHistory() {
  return (memory.priceHistory ??= createHistoryInBackground((range, area) =>
    priceSource.getPrices(range, area),
  ));
}

function co2History() {
  return (memory.co2History ??= createHistoryInBackground(
    // Over 100,000 values of 5 minutes, but only the hours are used.
    async (range, area) =>
      co2ByCompleteHour(await co2Source.getCo2(range, area)),
  ));
}

// #endregion
