import { describe, expect, it, vi } from "vitest";
import { SourceUnavailableError } from "@/lib/domain/errors";
import type {
  Co2Source,
  ConsumptionSource,
  PriceSource,
} from "@/lib/domain/sources";
import { getUsagePeriods } from "@/lib/services/get-usage-periods";
import { dayRange, hourStartsIn, monthRange } from "@/lib/utils/time";

// #region Test data

const now = new Date("2026-12-23T08:00:00Z");

const getConsumption: ConsumptionSource["getConsumption"] = async (
  range,
  meteringPointId,
) =>
  hourStartsIn(range).map((start) => ({
    meteringPointId,
    start,
    intervalLength: "hour",
    quantity: 1,
    unit: "kWh",
  }));

/** Two meters, in DK2. */
const consumptionSource: ConsumptionSource = {
  id: "eloverblik",
  getMeteringPoints: async () =>
    ["meter-1", "meter-2"].map((id) => ({
      id,
      consumptionType: "electricity",
      label: "Test",
      priceArea: "DK2",
    })),
  getConsumption,
};
const demoSource: ConsumptionSource = { ...consumptionSource, id: "demo" };

const getPrices: PriceSource["getPrices"] = async (range, priceArea) =>
  hourStartsIn(range).map((start) => ({
    start,
    intervalLength: "hour",
    priceArea,
    priceDkkPerKwh: 2,
  }));
const getCo2: Co2Source["getCo2"] = async (range, priceArea) =>
  hourStartsIn(range).map((start) => ({
    start,
    intervalLength: "hour",
    priceArea,
    co2GramPerKwh: 100,
    isForecast: false,
  }));

const fail = async () => {
  throw new SourceUnavailableError("energidata", "http", 429);
};

async function loadPeriods(
  sources: Partial<Parameters<typeof getUsagePeriods>[0]> = {},
) {
  const loaded = await getUsagePeriods(
    {
      consumptionSource,
      demoSource,
      priceSource: { getPrices },
      co2Source: { getCo2 },
      ...sources,
    },
    "DK1",
    now,
  );
  return loaded.status === "ready" ? loaded.usage : undefined;
}

// #endregion

describe("getUsagePeriods", () => {
  it("combines the first meter's use with prices and CO2 from its own area", async () => {
    // Arrange
    const co2Source = { getCo2: vi.fn(getCo2) };
    const priceSource = { getPrices: vi.fn(getPrices) };
    const period = {
      start: monthRange(now, -13).start,
      end: dayRange(now).start,
    };

    // Act
    const usage = await loadPeriods({ co2Source, priceSource });

    // Assert
    expect(usage?.electricityMeterCount).toBe(2);
    expect(usage?.periods?.days.at(-1)).toMatchObject({
      consumptionKwh: 24,
      costDkk: 48,
      co2Gram: 2400,
    });
    // One call each: the API allows one a minute.
    expect(priceSource.getPrices.mock.calls).toEqual([[period, "DK2"]]);
    expect(co2Source.getCo2.mock.calls).toEqual([[period, "DK2"]]);
  });

  it("still shows kWh and DKK when CO2 fails", async () => {
    // Arrange
    const co2Source = { getCo2: fail };

    // Act
    const usage = await loadPeriods({ co2Source });

    // Assert
    const newestDay = usage?.periods?.days.at(-1);
    expect(newestDay).toMatchObject({ consumptionKwh: 24, costDkk: 48 });
    expect(newestDay?.co2Gram).toBeUndefined();
  });

  it("still shows the newest use when the rest of the year fails", async () => {
    // Arrange
    const onlyNewest: ConsumptionSource = {
      ...consumptionSource,
      getConsumption: async (range, meteringPointId) => {
        if (range.start < monthRange(now, -3).start) return fail();
        return getConsumption(range, meteringPointId);
      },
    };

    // Act
    const usage = await loadPeriods({ consumptionSource: onlyNewest });

    // Assert
    expect(usage?.periods?.days.at(-1)?.consumptionKwh).toBe(24);
    expect(usage?.periods?.months.at(-1)?.consumptionKwh).toBe(720);
  });

  it("has no periods, rather than zeros, when the meter has no use yet", async () => {
    // Arrange
    const withoutUse = { ...consumptionSource, getConsumption: async () => [] };

    // Act
    const usage = await loadPeriods({ consumptionSource: withoutUse });

    // Assert
    expect(usage).toEqual({ periods: undefined, electricityMeterCount: 2 });
  });

  it("does not include any metering point ID (personal data)", async () => {
    // Arrange
    const sources = {};

    // Act
    const usage = await loadPeriods(sources);

    // Assert
    expect(JSON.stringify(usage)).not.toContain("meter-");
  });
});
