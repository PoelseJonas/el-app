import { describe, expect, it, vi } from "vitest";
import {
  AuthExpiredError,
  MeterAccessError,
  RateLimitedError,
  SourceUnavailableError,
} from "@/lib/domain/errors";
import type { ConsumptionSource } from "@/lib/domain/sources";
import type { ConsumptionType } from "@/lib/domain/types";
import { getElectricityMeters } from "@/lib/services/electricity-meters";
import { loadUsage } from "@/lib/services/load-usage";

// #region Test data

const hour = {
  start: new Date("2026-10-20T12:00:00Z"),
  end: new Date("2026-10-20T13:00:00Z"),
};

/** A source with one hour of consumption, so the amount shows whose data it is. */
function fakeSource(id: string, kwh: number): ConsumptionSource {
  return {
    id,
    getMeteringPoints: async () => [
      { id: `${id}-meter`, consumptionType: "electricity", label: id },
    ],
    getConsumption: async (range, meteringPointId) => [
      {
        meteringPointId,
        start: range.start,
        intervalLength: "hour",
        quantity: kwh,
        unit: "kWh",
      },
    ],
  };
}

const realSource = () => fakeSource("eloverblik", 2);
const demoSource = () => fakeSource("demo", 1);

function failingSource(error: Error): ConsumptionSource {
  return {
    ...realSource(),
    getMeteringPoints: async () => {
      throw error;
    },
  };
}

/** Has a meter of each type, but only the first one refuses access to its consumption. */
function sourceWithoutAccess(meterTypes: ConsumptionType[]): ConsumptionSource {
  const source = realSource();
  return {
    ...source,
    getMeteringPoints: async () =>
      meterTypes.map((consumptionType, index) => ({
        id: `meter-${index}`,
        consumptionType,
        label: "Test",
      })),
    getConsumption: vi.fn<ConsumptionSource["getConsumption"]>(
      async (range, meteringPointId) => {
        if (meteringPointId === "meter-0") {
          throw new MeterAccessError("eloverblik/gettimeseries");
        }
        return source.getConsumption(range, meteringPointId);
      },
    ),
  };
}

/** What a page's own service does: finds the meters, and reads the first one. */
async function readFirstMeter(source: ConsumptionSource) {
  const meters = await getElectricityMeters(source);
  const points = meters[0]
    ? await source.getConsumption(hour, meters[0].id)
    : [];
  return { kwh: points[0]?.quantity, electricityMeterCount: meters.length };
}

// #endregion

describe("loadUsage", () => {
  it("shows real data without a demo reason", async () => {
    // Arrange
    const source = realSource();

    // Act
    const usage = await loadUsage(source, demoSource(), readFirstMeter);

    // Assert
    expect(usage).not.toHaveProperty("demoReason");
    expect(usage).toMatchObject({
      status: "ready",
      usage: { kwh: 2 },
    });
  });

  it("says that demo data is the chosen source", async () => {
    // Arrange
    const demo = demoSource();

    // Act
    const usage = await loadUsage(demo, demo, readFirstMeter);

    // Assert
    expect(usage).toMatchObject({ status: "ready", demoReason: "demoSource" });
  });

  it("shows demo data and says why when the token has expired", async () => {
    // Arrange
    const source = failingSource(new AuthExpiredError("eloverblik/token"));

    // Act
    const usage = await loadUsage(source, demoSource(), readFirstMeter);

    // Assert
    expect(usage).toMatchObject({
      status: "ready",
      demoReason: "tokenExpired",
      usage: { kwh: 1 },
    });
  });

  it("falls back also when the token is refused while fetching consumption", async () => {
    // Arrange
    const source: ConsumptionSource = {
      ...realSource(),
      getConsumption: async () => {
        throw new AuthExpiredError("eloverblik/gettimeseries");
      },
    };

    // Act
    const usage = await loadUsage(source, demoSource(), readFirstMeter);

    // Assert
    expect(usage).toMatchObject({
      status: "ready",
      demoReason: "tokenExpired",
    });
  });

  it("says that there is no electricity meter, without any numbers", async () => {
    // Arrange
    const source: ConsumptionSource = {
      ...realSource(),
      getMeteringPoints: async () => [
        { id: "water-meter", consumptionType: "coldWater", label: "Test" },
      ],
    };

    // Act
    const usage = await loadUsage(source, demoSource(), readFirstMeter);

    // Assert: exactly this, so neither empty data nor demo data.
    expect(usage).toEqual({ status: "noMeter" });
  });

  it("says that there is no access to the meter, without any numbers", async () => {
    // Arrange
    const source = sourceWithoutAccess(["electricity"]);

    // Act
    const usage = await loadUsage(source, demoSource(), readFirstMeter);

    // Assert: exactly this, so neither demo data nor a reason for it.
    expect(usage).toEqual({
      status: "noMeterAccess",
      electricityMeterCount: 1,
    });
  });

  it("counts the electricity meters when there is no access to the first, but reads no other", async () => {
    // Arrange
    const source = sourceWithoutAccess([
      "electricity",
      "coldWater",
      "electricity",
    ]);

    // Act
    const usage = await loadUsage(source, demoSource(), readFirstMeter);

    // Assert: another meter can belong to another home, so it is never shown in silence.
    // Exactly this, so the metering point IDs are not passed on either.
    expect(usage).toEqual({
      status: "noMeterAccess",
      electricityMeterCount: 2,
    });
    expect(source.getConsumption).toHaveBeenCalledOnce();
  });

  it.each([
    new SourceUnavailableError("eloverblik/token", "network"),
    new SourceUnavailableError("eloverblik/token", "http", 503),
    new SourceUnavailableError("eloverblik/token", "invalid-response"),
    new RateLimitedError("eloverblik/token", 60),
    new TypeError("a bug in our own code"),
  ])("never hides another error behind demo data: $message", async (error) => {
    // Arrange
    const source = failingSource(error);

    // Act
    const result = loadUsage(source, demoSource(), readFirstMeter);

    // Assert
    await expect(result).rejects.toBe(error);
  });
});
