// Everything the "Forbrug" page needs: electricity use per day and hour for the last 7 days.
// The source is passed in, so the service does not know whether data is real, demo or a fake.

import {
  consumptionByDay,
  sumKnown,
  type ConsumptionDay,
} from "@/lib/calc/consumption";
import type { ConsumptionSource } from "@/lib/domain/sources";
import type { DateRange, MeteringPoint } from "@/lib/domain/types";
import { lastFullDays } from "@/lib/utils/time";

// #region Types

/** Has no metering point ID on purpose: it is personal data the page does not need. */
export interface ConsumptionWeek {
  period: DateRange;
  /** Always 7 days, oldest first, also when some or all data is missing. */
  days: ConsumptionDay[];
  /** Sum of the hours that have data. Left out when the whole week is missing. */
  totalKwh?: number;
  missingHourCount: number;
  /** Only the first meter's data is shown, so the page must say so when there are more. */
  electricityMeterCount: number;
}

// #endregion

// #region Public API

const DAYS_IN_WEEK = 7;

/** The 7 whole Danish days up to and including yesterday; real data is 1-2 days late. */
export async function getConsumptionWeek(
  source: ConsumptionSource,
  now: Date,
): Promise<ConsumptionWeek> {
  const dayRanges = lastFullDays(now, DAYS_IN_WEEK);
  const period = {
    start: dayRanges[0].start,
    end: dayRanges[DAYS_IN_WEEK - 1].end,
  };

  const electricityMeters = await getElectricityMeters(source);
  // Choosing between several meters is not built yet.
  const shownMeter = electricityMeters.at(0);
  const points = shownMeter
    ? await source.getConsumption(period, shownMeter.id)
    : [];
  const days = consumptionByDay(points, dayRanges);

  return {
    period,
    days,
    totalKwh: sumKnown(days.map((day) => day.totalKwh)),
    missingHourCount: days.reduce(
      (total, day) => total + day.missingHourCount,
      0,
    ),
    electricityMeterCount: electricityMeters.length,
  };
}

/** The first one is the meter the app shows. */
export async function getElectricityMeters(
  source: ConsumptionSource,
): Promise<MeteringPoint[]> {
  const meters = await source.getMeteringPoints();
  return meters.filter((meter) => meter.consumptionType === "electricity");
}

// #endregion
