import { describe, expect, it, vi } from "vitest";
import type { ConsumptionSource } from "@/lib/domain/sources";
import { SourceUnavailableError } from "@/lib/domain/errors";
import type {
  ConsumptionPoint,
  DateRange,
  MeteringPoint,
} from "@/lib/domain/types";
import { getConsumptionWeek } from "@/lib/services/get-consumption-week";
import { hourStartsIn } from "@/lib/utils/time";

// #region Test data

// The week before includes 25.10.2026, which has 25 hours.
const now = new Date("2026-10-28T12:00:00Z");
const HOURS_IN_WEEK = 7 * 24 + 1;

const electricityMeter: MeteringPoint = {
  id: "electricity-meter",
  consumptionType: "electricity",
  label: "Test",
};
const secondElectricityMeter: MeteringPoint = {
  ...electricityMeter,
  id: "second-electricity-meter",
};
const waterMeter: MeteringPoint = {
  id: "water-meter",
  consumptionType: "coldWater",
  label: "Test",
};

function oneKwhPerHour(range: DateRange, meterId: string): ConsumptionPoint[] {
  return hourStartsIn(range).map((start) => ({
    meteringPointId: meterId,
    start,
    intervalLength: "hour",
    quantity: 1,
    unit: "kWh",
  }));
}

function fakeSource(
  meters: MeteringPoint[],
  getPoints = oneKwhPerHour,
): ConsumptionSource {
  return {
    id: "fake",
    getMeteringPoints: async () => meters,
    getConsumption: vi.fn(async (range: DateRange, meterId: string) =>
      getPoints(range, meterId),
    ),
  };
}

// #endregion

describe("getConsumptionWeek", () => {
  it("covers the 7 full Danish days up to and including yesterday", async () => {
    // Arrange
    const source = fakeSource([electricityMeter]);

    // Act
    const week = await getConsumptionWeek(source, now);

    // Assert: 21-27 October; the clock change makes the start UTC+2 and the end UTC+1.
    expect(week.days).toHaveLength(7);
    expect(week.period).toEqual({
      start: new Date("2026-10-20T22:00:00Z"),
      end: new Date("2026-10-27T23:00:00Z"),
    });
  });

  it("sums the whole week, including the 25-hour day", async () => {
    // Arrange
    const source = fakeSource([electricityMeter]);

    // Act
    const week = await getConsumptionWeek(source, now);

    // Assert
    expect(week.totalKwh).toBe(HOURS_IN_WEEK);
    expect(week.missingHourCount).toBe(0);
  });

  it("sums the whole week, including the 23-hour day", async () => {
    // Arrange: 29.03.2026 has 23 hours.
    const source = fakeSource([electricityMeter]);
    const afterSummerTimeStarts = new Date("2026-04-01T12:00:00Z");

    // Act
    const week = await getConsumptionWeek(source, afterSummerTimeStarts);

    // Assert
    expect(week.totalKwh).toBe(7 * 24 - 1);
    expect(week.missingHourCount).toBe(0);
  });

  it("counts missing hours and leaves them out of the total", async () => {
    // Arrange: the last day has not arrived yet.
    const lastDayStart = new Date("2026-10-26T23:00:00Z");
    const source = fakeSource([electricityMeter], (range, meterId) =>
      oneKwhPerHour({ ...range, end: lastDayStart }, meterId),
    );

    // Act
    const week = await getConsumptionWeek(source, now);

    // Assert
    expect(week.missingHourCount).toBe(24);
    expect(week.totalKwh).toBe(HOURS_IN_WEEK - 24);
    expect(week.days[6].totalKwh).toBeUndefined();
  });

  it("reads the first electricity meter when there are several meters", async () => {
    // Arrange
    const source = fakeSource([
      waterMeter,
      electricityMeter,
      secondElectricityMeter,
    ]);

    // Act
    const week = await getConsumptionWeek(source, now);

    // Assert
    expect(source.getConsumption).toHaveBeenCalledExactlyOnceWith(
      week.period,
      electricityMeter.id,
    );
  });

  it("counts the electricity meters, but not other meters", async () => {
    // Arrange
    const source = fakeSource([
      waterMeter,
      electricityMeter,
      secondElectricityMeter,
    ]);

    // Act
    const week = await getConsumptionWeek(source, now);

    // Assert
    expect(week.electricityMeterCount).toBe(2);
  });

  it("has no total when there is no electricity meter", async () => {
    // Arrange
    const source = fakeSource([waterMeter]);

    // Act
    const week = await getConsumptionWeek(source, now);

    // Assert
    expect(week.totalKwh).toBeUndefined();
    expect(source.getConsumption).not.toHaveBeenCalled();
  });

  it("has no total when the source has no data", async () => {
    // Arrange
    const source = fakeSource([electricityMeter], () => []);

    // Act
    const week = await getConsumptionWeek(source, now);

    // Assert
    expect(week.totalKwh).toBeUndefined();
    expect(week.missingHourCount).toBe(HOURS_IN_WEEK);
  });

  it("does not include any metering point ID (personal data)", async () => {
    // Arrange
    const source = fakeSource([electricityMeter, secondElectricityMeter]);

    // Act
    const week = await getConsumptionWeek(source, now);

    // Assert
    const sentToPage = JSON.stringify(week);
    expect(sentToPage).not.toContain(electricityMeter.id);
    expect(sentToPage).not.toContain(secondElectricityMeter.id);
  });

  it("passes the source's error on, so the page can explain it", async () => {
    // Arrange
    const error = new SourceUnavailableError("fake", "network");
    const source = fakeSource([electricityMeter], () => {
      throw error;
    });

    // Act
    const result = getConsumptionWeek(source, now);

    // Assert
    await expect(result).rejects.toBe(error);
  });
});
