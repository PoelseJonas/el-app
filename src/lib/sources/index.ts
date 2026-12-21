// Composition root: the one place that decides which concrete sources the app uses.
// Everything else depends on the interfaces in src/lib/domain/sources.ts.

import { getEnv } from "@/lib/config/env";
import type {
  Co2Source,
  ConsumptionSource,
  PriceSource,
} from "@/lib/domain/sources";
import { createDemoConsumptionSource } from "./demo/demo-consumption-source";
import {
  createEnergiDataCo2Source,
  createEnergiDataPriceSource,
} from "./energidata/client";

const energiData = { baseUrl: getEnv().ENERGIDATA_BASE_URL };

export const priceSource: PriceSource = createEnergiDataPriceSource(energiData);
export const co2Source: Co2Source = createEnergiDataCo2Source(energiData);

// Always demo data until Eloverblik can be chosen in settings (docs/plan.md, phase 2).
export const consumptionSource: ConsumptionSource =
  createDemoConsumptionSource();
