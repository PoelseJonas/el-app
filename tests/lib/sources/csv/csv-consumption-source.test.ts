import { afterEach, describe, expect, it } from "vitest";
import type { ConsumptionPoint } from "@/lib/domain/types";
import {
  createCsvConsumptionSource,
  forgetImportedConsumption,
  getImportedConsumption,
  keepImportedConsumption,
} from "@/lib/sources/csv/csv-consumption-source";

function point(meteringPointId: string, start: string): ConsumptionPoint {
  return {
    meteringPointId,
    start: new Date(start),
    intervalLength: "hour",
    quantity: 1,
    unit: "kWh",
  };
}

const december = {
  start: new Date("2026-12-01T00:00:00Z"),
  end: new Date("2026-12-02T00:00:00Z"),
};

describe("createCsvConsumptionSource", () => {
  it("lists each meter once, without its ID in the label", async () => {
    // Arrange
    const source = createCsvConsumptionSource([
      point("000000000000000002", "2026-12-01T00:00:00Z"),
      point("000000000000000001", "2026-12-01T00:00:00Z"),
      point("000000000000000001", "2026-12-01T01:00:00Z"),
    ]);

    // Act
    const meters = await source.getMeteringPoints();

    // Assert
    expect(meters).toEqual([
      {
        id: "000000000000000001",
        consumptionType: "electricity",
        label: "CSV 1",
      },
      {
        id: "000000000000000002",
        consumptionType: "electricity",
        label: "CSV 2",
      },
    ]);
  });

  it("gives only the asked meter's hours in the period, without its end", async () => {
    // Arrange
    const wanted = point("a", "2026-12-01T00:00:00Z");
    const source = createCsvConsumptionSource([
      point("a", "2026-11-30T23:00:00Z"),
      wanted,
      point("b", "2026-12-01T00:00:00Z"),
      point("a", "2026-12-02T00:00:00Z"),
    ]);

    // Act
    const points = await source.getConsumption(december, "a");

    // Assert
    expect(points).toEqual([wanted]);
  });
});

describe("the imported file", () => {
  afterEach(forgetImportedConsumption);

  it("replaces the one before", () => {
    // Arrange
    const older = { points: [], leftOutHourCount: 1 };
    const newer = { points: [], leftOutHourCount: 2 };
    keepImportedConsumption(older);

    // Act
    keepImportedConsumption(newer);

    // Assert
    expect(getImportedConsumption()).toBe(newer);
  });

  it("is gone after it is forgotten", () => {
    // Arrange
    keepImportedConsumption({ points: [], leftOutHourCount: 0 });

    // Act
    forgetImportedConsumption();

    // Assert
    expect(getImportedConsumption()).toBeUndefined();
  });
});
