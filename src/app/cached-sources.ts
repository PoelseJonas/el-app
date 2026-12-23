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
import type { DateRange, PriceArea } from "@/lib/domain/types";
import { co2Source, priceSource } from "@/lib/sources";
import { shownPeriod } from "@/lib/services/get-own-usage";
import { dayRange } from "@/lib/utils/time";

// #region Public API

export const cachedPriceSource: PriceSource = { getPrices };
export const cachedCo2Source: Co2Source = { getCo2: getCachedCo2 };

// #endregion

// #region Prices

/**
 * Energi Data Service allows one DayAheadPrices call a minute (seen 23.12.2026), and the front page
 * needs both today's prices and a year of old ones. So everything up to and including today is
 * fetched in one call, and each caller gets its part of the answer.
 *
 * If that call fails, today's prices are fetched alone, and for a while they are not made to
 * depend on it again. A failed call also counts, so right after it the small one can be refused
 * too: then today's prices are back a minute later.
 */
async function getPrices(range: DateRange, area: PriceArea) {
  const now = new Date();
  const today = dayRange(now);
  const { start } = shownPeriod(now);
  const isCovered = range.start >= start && range.end <= today.end;
  if (!isCovered) return getCachedPrices(range, area);

  const isOnlyToday = range.start >= today.start;
  if (isOnlyToday && hasJustFailed(now)) return getCachedPrices(range, area);

  try {
    const prices = await getPricesOnce(
      start.getTime(),
      today.end.getTime(),
      area,
    );
    return prices.filter(
      (price) => price.start >= range.start && price.start < range.end,
    );
  } catch (error) {
    failedAt = now;
    if (!isOnlyToday) throw error;
    return getCachedPrices(range, area);
  }
}

const PAUSE_AFTER_FAILURE_MS = 10 * 60_000;
let failedAt: Date | undefined;

function hasJustFailed(now: Date): boolean {
  if (!failedAt) return false;
  return now.getTime() - failedAt.getTime() < PAUSE_AFTER_FAILURE_MS;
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
