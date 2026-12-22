// Consumption from a file the user has imported. The file is only kept in the server's memory:
// never on disk, in a cookie or in the browser. It is gone when the app restarts.
//
// There is no login yet, so there is one file for the whole app. That is only safe while the app
// answers nobody but this computer (canImportFiles in src/lib/config/known-hosts.ts).

import "server-only";
import type { ConsumptionSource } from "@/lib/domain/sources";
import type { ConsumptionPoint } from "@/lib/domain/types";
import type { ImportedConsumption } from "./read-consumption-csv";

// #region The imported file

/** On globalThis, because Next.js can load this file once per page, each with its own variables. */
const memory = globalThis as { importedConsumption?: ImportedConsumption };

export function getImportedConsumption(): ImportedConsumption | undefined {
  return memory.importedConsumption;
}

export function keepImportedConsumption(imported: ImportedConsumption): void {
  memory.importedConsumption = imported;
}

export function forgetImportedConsumption(): void {
  memory.importedConsumption = undefined;
}

// #endregion

// #region The source

export function createCsvConsumptionSource(
  points: ConsumptionPoint[],
): ConsumptionSource {
  return {
    id: "csv",

    // The label is just a number, because it may reach the browser and the ID is personal data.
    async getMeteringPoints() {
      const ids = new Set(points.map((point) => point.meteringPointId));
      return [...ids].sort().map((id, index) => ({
        id,
        consumptionType: "electricity",
        label: `CSV ${index + 1}`,
      }));
    },

    async getConsumption(range, meteringPointId) {
      return points.filter(
        (point) =>
          point.meteringPointId === meteringPointId &&
          point.start >= range.start &&
          point.start < range.end,
      );
    },
  };
}

// #endregion
