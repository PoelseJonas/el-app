// Composition root: the one place that decides which concrete sources the app uses.
// Everything else depends on the interfaces in src/lib/domain/sources.ts.

import { getEnv, type Env } from "@/lib/config/env";
import type {
  Co2Source,
  ConsumptionSource,
  PriceSource,
} from "@/lib/domain/sources";
import { cacheInMemory } from "./cache-in-memory";
import { createDemoConsumptionSource } from "./demo/demo-consumption-source";
import { createEloverblikConsumptionSource } from "./eloverblik/client";
import {
  createEnergiDataCo2Source,
  createEnergiDataPriceSource,
} from "./energidata/client";

const env = getEnv();

// #region Prices and CO2

const energiData = { baseUrl: env.ENERGIDATA_BASE_URL };

export const priceSource: PriceSource = createEnergiDataPriceSource(energiData);
export const co2Source: Co2Source = createEnergiDataCo2Source(energiData);

// #endregion

// #region Consumption

/**
 * Every consumption source the app knows, by id. A new source is one line here, plus its name
 * under settings.consumptionSource in the messages. The first available source is the default,
 * so real data comes before demo data. Undefined means "known, but not set up".
 */
export function createConsumptionSources(env: Env) {
  return {
    eloverblik: createEloverblik(env),
    demo: createDemoConsumptionSource(),
  } satisfies Record<string, ConsumptionSource | undefined>;
}

/** Created once, because the Eloverblik source remembers its access token and answers. */
export const consumptionSources = createConsumptionSources(env);

export type ConsumptionSourceId = keyof typeof consumptionSources;

/** Undefined without a token: there is nobody's consumption to ask for. */
function createEloverblik(env: Env): ConsumptionSource | undefined {
  if (!env.ELOVERBLIK_REFRESH_TOKEN) return undefined;

  return cacheInMemory(
    createEloverblikConsumptionSource({
      refreshToken: env.ELOVERBLIK_REFRESH_TOKEN,
      baseUrl: env.ELOVERBLIK_BASE_URL,
    }),
  );
}

// #endregion

// Until the usage page uses the source chosen in settings.
export const consumptionSource: ConsumptionSource = consumptionSources.demo;
