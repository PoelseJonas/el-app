import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cachedPriceSource } from "@/app/cached-sources";
import type { PriceSource } from "@/lib/domain/sources";
import { dayRange, hourStartsIn, monthRange } from "@/lib/utils/time";

// "use cache" does nothing outside Next.js, so these tests see every question to the source.
vi.mock("next/cache", () => ({ cacheLife: () => undefined }));
const getPrices = vi.hoisted(() => vi.fn<PriceSource["getPrices"]>());
vi.mock("@/lib/sources", () => ({ priceSource: { getPrices }, co2Source: {} }));

const now = new Date("2026-12-23T08:00:00Z");
const today = dayRange(now);

beforeEach(() => {
  vi.useFakeTimers({ now });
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

describe("cachedPriceSource", () => {
  it("asks the same question for today and for the last year", async () => {
    // Arrange: the same question is only one call, because the answer is cached.
    const lastYear = { start: monthRange(now, -12).start, end: today.start };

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
