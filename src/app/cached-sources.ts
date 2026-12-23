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
import { dayRange, monthRange } from "@/lib/utils/time";

// #region Public API

export const cachedPriceSource: PriceSource = { getPrices };
export const cachedCo2Source: Co2Source = { getCo2: getCachedCo2 };

// #endregion

// #region Prices

const MONTHS_OF_PRICES = 12;

/**
 * Energi Data Service allows one DayAheadPrices call a minute (seen 23.12.2026), and the front page
 * needs both today's prices and a year of old ones. So everything up to and including today is
 * fetched in one call, and each caller gets its part of the answer.
 */
async function getPrices(range: DateRange, area: PriceArea) {
  const now = new Date();
  const start = monthRange(now, -MONTHS_OF_PRICES).start;
  const end = dayRange(now).end;
  const isCovered = range.start >= start && range.end <= end;
  if (!isCovered) return getCachedPrices(range, area);

  const prices = await getPricesOnce(start.getTime(), end.getTime(), area);
  return prices.filter(
    (price) => price.start >= range.start && price.start < range.end,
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

async function getCachedCo2(range: DateRange, area: PriceArea) {
  "use cache";
  // Measured CO2 gets a new value every 5 minutes.
  cacheLife("minutes");
  return co2Source.getCo2(range, area);
}

// #endregion
