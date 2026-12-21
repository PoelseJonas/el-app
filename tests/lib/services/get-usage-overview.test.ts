import { describe, expect, it } from "vitest";
import {
  AuthExpiredError,
  RateLimitedError,
  SourceUnavailableError,
} from "@/lib/domain/errors";
import type { ConsumptionSource } from "@/lib/domain/sources";
import { getUsageOverview } from "@/lib/services/get-usage-overview";
import { hourStartsIn } from "@/lib/utils/time";

// #region Test data

const now = new Date("2026-10-20T12:00:00Z");
const HOURS_IN_WEEK = 7 * 24;

/** A source with the same consumption every hour, so the total shows whose data it is. */
function fakeSource(id: string, kwhPerHour: number): ConsumptionSource {
  return {
    id,
    label: id,
    getMeteringPoints: async () => [
      { id: `${id}-meter`, consumptionType: "electricity", label: id },
    ],
    getConsumption: async (range, meteringPointId) =>
      hourStartsIn(range).map((start) => ({
        meteringPointId,
        start,
        intervalLength: "hour",
        quantity: kwhPerHour,
        unit: "kWh",
      })),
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

// #endregion

describe("getUsageOverview", () => {
  it("shows real data without a demo reason", async () => {
    // Arrange
    const source = realSource();

    // Act
    const usage = await getUsageOverview(source, demoSource(), now);

    // Assert
    expect(usage.demoReason).toBeUndefined();
    expect(usage.week.totalKwh).toBe(2 * HOURS_IN_WEEK);
  });

  it("says that demo data is the chosen source", async () => {
    // Arrange
    const demo = demoSource();

    // Act
    const usage = await getUsageOverview(demo, demo, now);

    // Assert
    expect(usage.demoReason).toBe("demoSource");
  });

  it("shows demo data and says why when the token has expired", async () => {
    // Arrange
    const source = failingSource(new AuthExpiredError("eloverblik/token"));

    // Act
    const usage = await getUsageOverview(source, demoSource(), now);

    // Assert
    expect(usage.demoReason).toBe("tokenExpired");
    expect(usage.week.totalKwh).toBe(HOURS_IN_WEEK);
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
    const usage = await getUsageOverview(source, demoSource(), now);

    // Assert
    expect(usage.demoReason).toBe("tokenExpired");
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
    const result = getUsageOverview(source, demoSource(), now);

    // Assert
    await expect(result).rejects.toBe(error);
  });
});
