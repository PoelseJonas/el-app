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

/** How long after a call the next one to the same dataset is refused. */
const CALL_INTERVAL_MS = 60_000;

/**
 * The same limit as for prices: one call a minute to each of the two CO2 datasets (seen
 * 23.12.2026). So the first call of the day gets the whole year and is also used for today.
 * After a minute, today is fetched alone, because it gets new values all the time.
 */
async function getCo2(range: DateRange, area: PriceArea) {
  const { start, today, now } = coveredPeriod();
  const isHistory = range.start >= start && range.end <= today.start;
  const isOnlyToday = range.start >= today.start && range.end <= today.end;
  if (!isHistory && !isOnlyToday) return getCachedCo2(range, area);

  const fromYear = await partOfYear({
    dataset: "co2",
    isOnlyToday,
    now,
    fromYear: async () => {
      const year = await getCo2YearOnce(
        start.getTime(),
        today.start.getTime(),
        today.end.getTime(),
        area,
      );
      if (isHistory) return within(range, year.history);

      const age = now.getTime() - year.askedAt.getTime();
      return age < CALL_INTERVAL_MS ? within(range, year.today) : undefined;
    },
    alone: () => getCachedCo2(range, area),
  });
  return fromYear ?? getCachedCo2(range, area);
}

const getCo2YearOnce = cache(
  (start: number, todayStart: number, end: number, area: PriceArea) =>
    getCachedCo2Year(
      { start: new Date(start), end: new Date(end) },
      new Date(todayStart),
      area,
    ),
);

async function getCachedCo2Year(
  range: DateRange,
  todayStart: Date,
  area: PriceArea,
) {
  "use cache";
  // The days before today do not change, and tomorrow is a new question.
  cacheLife("days");
  const askedAt = new Date();
  const points = await co2Source.getCo2(range, area);

  return {
    askedAt,
    // Over 100,000 values of 5 minutes, but only the hours are used.
    history: co2ByCompleteHour(
      points.filter((point) => point.start < todayStart),
    ),
    today: points.filter((point) => point.start >= todayStart),
  };
}

async function getCachedCo2(range: DateRange, area: PriceArea) {
  "use cache";
  // Measured CO2 gets a new value every 5 minutes.
  cacheLife("minutes");
  return co2Source.getCo2(range, area);
}

// #endregion

// #region A year of CO2 in one call

function coveredPeriod() {
  const now = new Date();
  return { start: shownPeriod(now).start, today: dayRange(now), now };
}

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

type SharedDataset = "prices" | "co2";
const failedAt = new Map<SharedDataset, Date>();
const PAUSE_AFTER_FAILURE_MS = 10 * 60_000;

/**
 * If the call for the year fails, today is fetched alone, and for a while it is not made to depend
 * on the year again. A failed call also counts, so right after it the small one can be refused
 * too: then today is back a minute later.
 */
async function partOfYear<T>({
  dataset,
  isOnlyToday,
  now,
  fromYear,
  alone,
}: {
  dataset: SharedDataset;
  isOnlyToday: boolean;
  now: Date;
  fromYear: () => Promise<T>;
  alone: () => Promise<T>;
}): Promise<T> {
  if (isOnlyToday && hasJustFailed(dataset, now)) return alone();

  try {
    return await fromYear();
  } catch (error) {
    failedAt.set(dataset, now);
    if (!isOnlyToday) throw error;
    return alone();
  }
}

function hasJustFailed(dataset: SharedDataset, now: Date): boolean {
  const failed = failedAt.get(dataset);
  if (!failed) return false;
  return now.getTime() - failed.getTime() < PAUSE_AFTER_FAILURE_MS;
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
