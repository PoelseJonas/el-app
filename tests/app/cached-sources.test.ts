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

const now = new Date("2026-12-23T08:00:00Z");
const today = dayRange(now);

/** Loaded anew for each test, because the module remembers failures. */
let cachedPriceSource: PriceSource;
let cachedCo2Source: Co2Source;

beforeEach(async () => {
  vi.resetModules();
  ({ cachedPriceSource, cachedCo2Source } =
    await import("@/app/cached-sources"));
  vi.useFakeTimers({ now });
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

function failForLongPeriods() {
  const answer = getPrices.getMockImplementation()!;
  getPrices.mockImplementation(async (range, area) => {
    if (range.start < today.start) throw new Error("too much");
    return answer(range, area);
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe("cachedPriceSource", () => {
  it("asks the same question for today and for the last year", async () => {
    // Arrange: the same question is only one call, because the answer is cached.
    const lastYear = { start: monthRange(now, -13).start, end: today.start };

    // Act
    await cachedPriceSource.getPrices(today, "DK1");
    await cachedPriceSource.getPrices(lastYear, "DK1");

    // Assert
    const everything = { start: lastYear.start, end: today.end };
    expect(getPrices.mock.calls).toEqual([
      [everything, "DK1"],
      [everything, "DK1"],
    ]);
  });

  it("still has today's prices when the year of prices fails", async () => {
    // Arrange
    failForLongPeriods();

    // Act
    const prices = await cachedPriceSource.getPrices(today, "DK1");

    // Assert
    expect(prices).toHaveLength(24);
  });

  it("does not spend the one call a minute on the year again right after it failed", async () => {
    // Arrange
    failForLongPeriods();
    await cachedPriceSource.getPrices(today, "DK1");
    getPrices.mockClear();

    // Act
    await cachedPriceSource.getPrices(today, "DK1");

    // Assert
    expect(getPrices.mock.calls).toEqual([[today, "DK1"]]);
  });

  it("passes the error on to the one who needs the whole year", async () => {
    // Arrange
    failForLongPeriods();
    const lastYear = { start: monthRange(now, -13).start, end: today.start };

    // Act
    const loading = cachedPriceSource.getPrices(lastYear, "DK1");

    // Assert
    await expect(loading).rejects.toThrow("too much");
    expect(getPrices).toHaveBeenCalledOnce();
  });

  it("only returns the prices that were asked for", async () => {
    // Arrange
    const expectedStarts = hourStartsIn(today);

    // Act
    const prices = await cachedPriceSource.getPrices(today, "DK1");

    // Assert
    expect(prices.map((price) => price.start)).toEqual(expectedStarts);
  });

  it("asks for exactly the period when it is not covered", async () => {
    // Arrange
    const tomorrow = dayRange(now, 1);

    // Act
    await cachedPriceSource.getPrices(tomorrow, "DK2");

    // Assert
    expect(getPrices.mock.calls).toEqual([[tomorrow, "DK2"]]);
  });
});

describe("cachedCo2Source", () => {
  const lastYear = { start: monthRange(now, -13).start, end: today.start };
  const everything = { start: lastYear.start, end: today.end };

  it("asks the same question for today and for the last year", async () => {
    // Arrange: a second call to the API within a minute would be refused.
    const expectedCall = [everything, "DK1"];

    // Act
    const co2Today = await cachedCo2Source.getCo2(today, "DK1");
    const co2LastYear = await cachedCo2Source.getCo2(lastYear, "DK1");

    // Assert
    expect(getCo2.mock.calls).toEqual([expectedCall, expectedCall]);
    expect(co2Today.map(({ start }) => start)).toEqual(hourStartsIn(today));
    expect(co2LastYear.map(({ start }) => start)).toEqual(
      hourStartsIn(lastYear),
    );
  });

  it("still has today's CO2 when the year of CO2 fails", async () => {
    // Arrange
    const answer = getCo2.getMockImplementation()!;
    getCo2.mockImplementation(async (range, area) => {
      if (range.start < today.start) throw new Error("too much");
      return answer(range, area);
    });

    // Act
    const co2 = await cachedCo2Source.getCo2(today, "DK1");

    // Assert
    expect(co2).toHaveLength(24);
  });
});
