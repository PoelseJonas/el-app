import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Co2Source, PriceSource } from "@/lib/domain/sources";
import { dayRange, hourStartsIn, monthRange } from "@/lib/utils/time";

// "use cache" does nothing outside Next.js, so these tests see every question to the source.
vi.mock("next/cache", () => ({ cacheLife: () => undefined }));
const getPrices = vi.hoisted(() => vi.fn<PriceSource["getPrices"]>());
const getCo2 = vi.hoisted(() => vi.fn<Co2Source["getCo2"]>());
vi.mock("@/lib/sources", () => ({
  priceSource: { getPrices },
  co2Source: { getCo2 },
}));

// #region Test data

const now = new Date("2026-12-23T08:00:00Z");
const today = dayRange(now);
/** What the front page shows: up to and including yesterday. */
const shown = { start: monthRange(now, -13).start, end: today.start };
const recent = { start: monthRange(now).start, end: today.end };
const A_MINUTE = 61_000;

/** Loaded anew for each test, because old values are remembered. */
let sources: typeof import("@/app/cached-sources");

beforeEach(async () => {
  vi.useFakeTimers({ now });
  vi.resetModules();
  Reflect.deleteProperty(globalThis, "priceHistory");
  Reflect.deleteProperty(globalThis, "co2History");
  sources = await import("@/app/cached-sources");
  getCo2.mockReset();
  getCo2.mockImplementation(async (range, priceArea) =>
    hourStartsIn(range).map((start) => ({
      start,
      intervalLength: "hour",
      priceArea,
      co2GramPerKwh: 100,
      isForecast: false,
    })),
  );
  getPrices.mockReset();
  getPrices.mockImplementation(async (range, priceArea) =>
    hourStartsIn(range).map((start) => ({
      start,
      intervalLength: "hour",
      priceArea,
      priceDkkPerKwh: 1,
    })),
  );
});

afterEach(() => {
  vi.useRealTimers();
});

// #endregion

describe("cachedPriceSource", () => {
  it("gets today's prices without waiting for, or asking for, a year", async () => {
    // Arrange
    const expectedStarts = hourStartsIn(today);

    // Act
    const prices = await sources.cachedPriceSource.getPrices(today, "DK1");
    await vi.advanceTimersByTimeAsync(5 * A_MINUTE);

    // Assert
    expect(prices.map((price) => price.start)).toEqual(expectedStarts);
    expect(getPrices.mock.calls).toEqual([[recent, "DK1"]]);
  });

  it("gives the newest prices at once, and the year when it has arrived", async () => {
    // Arrange
    const first = await sources.cachedPriceSource.getPrices(shown, "DK1");
    const wasLoading = sources.isHistoryLoading();

    // Act
    await vi.advanceTimersByTimeAsync(A_MINUTE);
    const second = await sources.cachedPriceSource.getPrices(shown, "DK1");

    // Assert
    const recentStarts = hourStartsIn({ ...shown, start: recent.start });
    expect(first.map(({ start }) => start)).toEqual(recentStarts);
    expect(wasLoading).toBe(true);
    expect(second.map(({ start }) => start)).toEqual(hourStartsIn(shown));
    expect(sources.isHistoryLoading()).toBe(false);
  });

  it("still has today's prices when the year fails", async () => {
    // Arrange
    const answer = getPrices.getMockImplementation()!;
    getPrices.mockImplementation(async (range, area) => {
      if (range.start < recent.start) throw new Error("too much");
      return answer(range, area);
    });
    await sources.cachedPriceSource.getPrices(shown, "DK1");
    await vi.advanceTimersByTimeAsync(5 * A_MINUTE);

    // Act
    const prices = await sources.cachedPriceSource.getPrices(today, "DK1");

    // Assert
    expect(prices).toHaveLength(24);
  });

  it("asks for exactly the period when it is not covered", async () => {
    // Arrange
    const tomorrow = dayRange(now, 1);

    // Act
    await sources.cachedPriceSource.getPrices(tomorrow, "DK2");

    // Assert
    expect(getPrices.mock.calls).toEqual([[tomorrow, "DK2"]]);
  });
});

describe("cachedCo2Source", () => {
  it("gets today's CO2 without waiting for, or asking for, a year", async () => {
    // Arrange
    const expectedStarts = hourStartsIn(today);

    // Act
    const co2 = await sources.cachedCo2Source.getCo2(today, "DK1");
    await vi.advanceTimersByTimeAsync(5 * A_MINUTE);

    // Assert
    expect(co2.map(({ start }) => start)).toEqual(expectedStarts);
    expect(getCo2.mock.calls).toEqual([[recent, "DK1"]]);
  });

  it("gives the newest CO2 at once, and the year when it has arrived", async () => {
    // Arrange
    const first = await sources.cachedCo2Source.getCo2(shown, "DK1");
    const wasLoading = sources.isHistoryLoading();

    // Act
    await vi.advanceTimersByTimeAsync(A_MINUTE);
    const second = await sources.cachedCo2Source.getCo2(shown, "DK1");

    // Assert
    const recentStarts = hourStartsIn({ ...shown, start: recent.start });
    expect(first.map(({ start }) => start)).toEqual(recentStarts);
    expect(wasLoading).toBe(true);
    expect(second.map(({ start }) => start)).toEqual(hourStartsIn(shown));
    expect(sources.isHistoryLoading()).toBe(false);
  });
});
