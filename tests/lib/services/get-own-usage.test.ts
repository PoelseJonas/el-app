import { describe, expect, it, vi } from "vitest";
import {
  AuthExpiredError,
  MeterAccessError,
  SourceUnavailableError,
} from "@/lib/domain/errors";
import type { ConsumptionSource, PriceSource } from "@/lib/domain/sources";
import type { DateRange } from "@/lib/domain/types";
import { getOwnUsage } from "@/lib/services/get-own-usage";
import { dayRange, hourStartsIn, monthRange } from "@/lib/utils/time";

// #region Test data

/** A Wednesday, so yesterday is Tuesday 22 December. */
const now = new Date("2026-12-23T08:00:00Z");
const MS_PER_DAY = 24 * 3_600_000;

type GetConsumption = ConsumptionSource["getConsumption"];

const constantUse =
  (kwhPerHour: number): GetConsumption =>
  async (range, meteringPointId) =>
    hourStartsIn(range).map((start) => ({
      meteringPointId,
      start,
      intervalLength: "hour",
      quantity: kwhPerHour,
      unit: "kWh",
    }));

function fakeSource(
  id: string,
  getConsumption: GetConsumption,
  meterCount = 1,
): ConsumptionSource {
  return {
    id,
    getMeteringPoints: async () =>
      Array.from({ length: meterCount }, (_, index) => ({
        id: `${id}-${index}`,
        consumptionType: "electricity",
        label: id,
      })),
    getConsumption,
  };
}

const demoSource = fakeSource("demo", constantUse(1));

/** 2 DKK/kWh every hour. */
const priceSource: PriceSource = {
  getPrices: async (range, priceArea) =>
    hourStartsIn(range).map((start) => ({
      start,
      intervalLength: "hour",
      priceArea,
      priceDkkPerKwh: 2,
    })),
};

const load = (
  consumptionSource: ConsumptionSource,
  prices: PriceSource = priceSource,
  loadedAt = now,
) =>
  getOwnUsage(
    { consumptionSource, demoSource, priceSource: prices },
    "DK1",
    loadedAt,
  );

/** Fails when asked about the time before `firstMonth`, counted from this month. */
const withoutOldData =
  (error: Error, firstMonth = -13): GetConsumption =>
  async (range, meteringPointId) => {
    if (range.start < monthRange(now, firstMonth).start) throw error;
    return constantUse(1)(range, meteringPointId);
  };

// #endregion

describe("getOwnUsage", () => {
  it("combines the use with the spot price and with last year", async () => {
    // Arrange
    const source = fakeSource("eloverblik", constantUse(3));

    // Act
    const loaded = await load(source);

    // Assert
    expect(loaded).toMatchObject({ status: "ready" });
    expect(loaded).not.toHaveProperty("demoReason");
    const usage = loaded.status === "ready" ? loaded.usage.usage : undefined;
    expect(usage?.days.at(-1)).toEqual({
      ...dayRange(now, -1),
      consumptionKwh: 72,
      costDkk: 144,
      normalKwh: 72,
    });
    // November has 720 hours, this year and last year.
    expect(usage?.months.at(-1)?.normalKwh).toBe(2160);
    expect(usage?.months[0].normalKwh).toBe(3 * 744);
    expect(usage?.months[0].costDkk).toBe(2 * 3 * 744);
  });

  it("asks for at most 730 days at a time, without a gap or an overlap", async () => {
    // Arrange: 730 is Eloverblik's limit.
    const getConsumption = vi.fn(constantUse(1));

    // Act
    await load(fakeSource("eloverblik", getConsumption));

    // Assert
    const ranges = getConsumption.mock.calls
      .map(([range]): DateRange => range)
      .toSorted((a, b) => a.start.getTime() - b.start.getTime());
    expect(ranges).toEqual([
      { start: monthRange(now, -25).start, end: monthRange(now, -13).start },
      { start: monthRange(now, -13).start, end: monthRange(now, -3).start },
      { start: monthRange(now, -3).start, end: dayRange(now).start },
    ]);
    for (const { start, end } of ranges) {
      const days = (end.getTime() - start.getTime()) / MS_PER_DAY;
      expect(days).toBeLessThanOrEqual(730);
    }
  });

  it("knows all 12 months when the newest month is not complete yet", async () => {
    // Arrange: New Year's Day, and the use on 31 December has not arrived.
    const newYear = new Date("2027-01-01T08:00:00Z");
    const lastDay = dayRange(newYear, -1);
    const source = fakeSource("eloverblik", async (range, meteringPointId) => {
      const points = await constantUse(1)(range, meteringPointId);
      return points.filter(({ start }) => start < lastDay.start);
    });

    // Act
    const loaded = await load(source, priceSource, newYear);

    // Assert: December 2025 to November 2026.
    const usage = loaded.status === "ready" ? loaded.usage.usage : undefined;
    expect(usage?.months[0]).toEqual({
      ...monthRange(newYear, -13),
      consumptionKwh: 744,
      costDkk: 1488,
      normalKwh: 744,
    });
  });

  it("asks for prices once", async () => {
    // Arrange: the API allows one call a minute.
    const getPrices = vi.fn(priceSource.getPrices);

    // Act
    await load(demoSource, { getPrices });

    // Assert
    expect(getPrices).toHaveBeenCalledOnce();
  });

  it("shows kWh without DKK when the prices fail", async () => {
    // Arrange
    const failingPrices: PriceSource = {
      getPrices: async () => {
        throw new SourceUnavailableError("energidata", "http", 429);
      },
    };

    // Act
    const loaded = await load(demoSource, failingPrices);

    // Assert
    const usage = loaded.status === "ready" ? loaded.usage.usage : undefined;
    expect(usage?.days.at(-1)?.consumptionKwh).toBe(24);
    expect(usage?.days.at(-1)?.costDkk).toBeUndefined();
  });

  it("only loses the comparison with last year when old data fails", async () => {
    // Arrange: for example because the customer had no access to the meter then.
    const source = fakeSource(
      "eloverblik",
      withoutOldData(new MeterAccessError("eloverblik/gettimeseries")),
    );

    // Act
    const loaded = await load(source);

    // Assert
    const usage = loaded.status === "ready" ? loaded.usage.usage : undefined;
    expect(usage?.days.at(-1)?.normalKwh).toBe(24);
    // October. November last year is one of the months that are loaded anyway.
    expect(usage?.months.at(-2)?.consumptionKwh).toBe(745);
    expect(usage?.months.at(-2)?.normalKwh).toBeUndefined();
  });

  it("still shows the newest days and weeks when the rest of the year fails", async () => {
    // Arrange: for example because Eloverblik is too slow with a whole year.
    const error = new SourceUnavailableError("eloverblik", "network");
    const source = fakeSource("eloverblik", withoutOldData(error, -3));

    // Act
    const loaded = await load(source);

    // Assert
    const usage = loaded.status === "ready" ? loaded.usage.usage : undefined;
    expect(usage?.days.at(-1)?.consumptionKwh).toBe(24);
    expect(usage?.weeks.at(-1)?.consumptionKwh).toBe(168);
    expect(usage?.months.at(-1)?.consumptionKwh).toBe(720);
    // A month without data is unknown, never 0.
    expect(usage?.months.map((month) => month.consumptionKwh)).not.toContain(0);
  });

  it("has no usage, rather than 0, when the source has no data", async () => {
    // Arrange
    const source = fakeSource("eloverblik", async () => []);

    // Act
    const loaded = await load(source);

    // Assert
    expect(loaded).toEqual({
      status: "ready",
      usage: { usage: undefined, electricityMeterCount: 1 },
    });
  });

  it("shows demo data and says why when the token has expired", async () => {
    // Arrange
    const source = fakeSource("eloverblik", async () => {
      throw new AuthExpiredError("eloverblik/token");
    });

    // Act
    const loaded = await load(source);

    // Assert
    expect(loaded).toMatchObject({
      status: "ready",
      demoReason: "tokenExpired",
    });
  });

  it("says when there is no meter", async () => {
    // Arrange
    const source = fakeSource("eloverblik", constantUse(1), 0);

    // Act
    const loaded = await load(source);

    // Assert
    expect(loaded).toEqual({ status: "noMeter" });
  });

  it("passes other errors on instead of showing demo data", async () => {
    // Arrange
    const error = new SourceUnavailableError("eloverblik", "network");
    const source = fakeSource("eloverblik", async () => {
      throw error;
    });

    // Act
    const loading = load(source);

    // Assert
    await expect(loading).rejects.toBe(error);
  });
});
