// DEMO DATA. Made-up electricity consumption, so the app works fully without an Eloverblik
// token (AGENTS.md: "Appen skal virke fuldt ud med demodata alene"). The numbers are invented
// to look like a typical home; they are not measured and must never be shown as real data.
//
// Values are computed from the date and hour, not random, so the same hour always gives the same
// number. That keeps tests and screenshots stable, and any period can be asked for.

import type { ConsumptionSource } from "@/lib/domain/sources";
import type { ConsumptionPoint, MeteringPoint } from "@/lib/domain/types";
import { hourStartsIn, localHour } from "@/lib/utils/time";

// #region Demo data

const DEMO_METERING_POINT: MeteringPoint = {
  id: "demo",
  consumptionType: "electricity",
  label: "Demo",
};

/**
 * Made-up kWh per Danish clock hour (index 0 = 00-01, 18 = 18-19): low at night, a morning
 * peak around 07 and an evening peak around 18 (cooking, washing, TV).
 * Six hours per line, so the table reads like a day; prettier-ignore keeps that layout.
 */
// prettier-ignore
const DEMO_KWH_BY_HOUR = [
  0.25, 0.2,  0.2,  0.2,  0.2,  0.25, // 00-05: night, fridge and standby
  0.5,  0.7,  0.5,  0.3,  0.3,  0.3,  // 06-11: morning peak, then out of the house
  0.35, 0.3,  0.3,  0.35, 0.5,  0.8,  // 12-17: home in the afternoon
  1.0,  0.9,  0.7,  0.6,  0.45, 0.3,  // 18-23: evening peak, then winding down
];

/** Made-up: more electricity in the dark months. Index 0 = January. */
// prettier-ignore
const DEMO_SHARE_BY_MONTH = [
  1.2, 1.15, 1.05, 0.95, 0.85, 0.8, 0.75, 0.8, 0.9, 1, 1.1, 1.2,
];

/** Made-up: more at home in the weekend. */
const DEMO_WEEKEND_SHARE = 1.2;

/** Made-up: how much a day, and 3 hours of it, can be over or under: 0.12 is 12 %. */
const DEMO_DAY_VARIATION = 0.12;
const DEMO_HOURS_VARIATION = 0.3;

// #endregion

// #region Public API

/** A consumption source with one made-up electricity meter. */
export function createDemoConsumptionSource(): ConsumptionSource {
  return {
    id: "demo",

    async getMeteringPoints() {
      return [DEMO_METERING_POINT];
    },

    async getConsumption(range, meteringPointId) {
      // The interface asks for an empty list, not an error, when there is no data.
      if (meteringPointId !== DEMO_METERING_POINT.id) return [];

      return hourStartsIn(range).map(demoConsumptionAt);
    },
  };
}

// #endregion

// #region Helpers

const MS_PER_HOUR = 60 * 60_000;
const HOURS_PER_DAY = 24;

function demoConsumptionAt(start: Date): ConsumptionPoint {
  const hour = localHour(start);
  const date = danishDate(start, hour);
  const day = date.getTime() / (HOURS_PER_DAY * MS_PER_HOUR);
  const isWeekend = [0, 6].includes(date.getUTCDay());

  const share =
    DEMO_SHARE_BY_MONTH[date.getUTCMonth()] *
    (isWeekend ? DEMO_WEEKEND_SHARE : 1) *
    (1 + DEMO_DAY_VARIATION * variation(day)) *
    (1 + DEMO_HOURS_VARIATION * variation(day * 8 + Math.floor(hour / 3)));

  return {
    meteringPointId: DEMO_METERING_POINT.id,
    start,
    intervalLength: "hour",
    quantity: roundToWh(DEMO_KWH_BY_HOUR[hour] * share),
    unit: "kWh",
  };
}

/** The Danish date as UTC midnight, found from how far the clock is ahead of UTC (1 or 2 hours). */
function danishDate(start: Date, hour: number): Date {
  const hoursAhead =
    (hour - start.getUTCHours() + HOURS_PER_DAY) % HOURS_PER_DAY;
  const clock = new Date(start.getTime() + hoursAhead * MS_PER_HOUR);
  return new Date(
    Date.UTC(clock.getUTCFullYear(), clock.getUTCMonth(), clock.getUTCDate()),
  );
}

/** -1 to 1. Looks random, but the same number always gives the same answer. */
function variation(seed: number): number {
  const mixed = Math.imul(seed ^ (seed >>> 7), 0x9e3779b1) >>> 0;
  return ((mixed >>> 8) % 1001) / 500 - 1;
}

/** Meters have 3 decimals. */
function roundToWh(kwh: number): number {
  return Math.round(kwh * 1000) / 1000;
}

// #endregion
