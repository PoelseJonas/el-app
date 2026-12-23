// Turns the user's use into finished texts and bar heights for the figure on "Forbrug", in the
// user's language and in Danish time (the time zone is set in src/i18n/request.ts).

import { useFormatter, useTranslations } from "next-intl";
import type {
  PeriodBar,
  ValueLine,
} from "@/components/charts/period-bar-chart";
import { roundScale } from "@/components/charts/round-scale";
import type { UsageSum } from "@/lib/calc/hourly-usage";
import type { UsagePeriods } from "@/lib/calc/usage-periods";
import { localHour } from "@/lib/utils/time";
import { dkkDecimals } from "./decimals";
import { capitalize, usePeriodNames } from "./use-period-names";

// #region Types

export const USAGE_UNITS = ["consumption", "cost", "co2"] as const;
export type UsageUnit = (typeof USAGE_UNITS)[number];

export interface Amount {
  /** "17,49" */
  number: string;
  /** "kr." */
  unit: string;
}

export interface PeriodTexts {
  title: string;
  /** Left out when the amount is not known. */
  amounts: Partial<Record<UsageUnit, Amount>>;
  /** "Mangler 3 timer.", when the amounts do not cover the whole period or are a forecast. */
  notes: string[];
}

export interface UnitChart {
  bars: PeriodBar[];
  lines: ValueLine[];
  zeroPlace: number;
}

export interface UsageView {
  key: keyof UsagePeriods;
  /** The name of the tab. */
  label: string;
  /** Empty when no such period is over yet. */
  periods: PeriodTexts[];
  /** Shown before a bar is chosen. Left out when the newest bar is shown then. */
  whole?: PeriodTexts;
  charts: Record<UsageUnit, UnitChart>;
}

// #endregion

// #region Public API

/** One view per tab, in the order of the tabs. `now` decides what "yesterday" is. */
export function useUsageViews(periods: UsagePeriods, now: Date): UsageView[] {
  const t = useTranslations("ownUsage.tabs");
  const names = usePeriodNames(now);
  const format = useFormatter();
  const textsFor = usePeriodTexts();
  const chartFor = useUnitChart();

  const dayTitle = ({ start }: UsageSum) =>
    names.isYesterday(start) ? names.dayOnAxis(start) : names.longDay(start);
  const monthTitle = ({ start }: UsageSum) =>
    capitalize(format.dateTime(start, { month: "long", year: "numeric" }));
  const hourTitle = ({ start }: UsageSum) =>
    names.hours(start, localHour(start), localHour(start) + 1);

  const toView = (
    key: keyof UsagePeriods,
    kwhDecimals: number,
    toTitle: (sum: UsageSum) => string,
    toAxisLabel: (sum: UsageSum, index: number) => string | undefined,
  ): UsageView => {
    const sums = periods[key];
    const axisLabels = sums.map(toAxisLabel);
    return {
      key,
      label: t(key),
      periods: sums.map((sum) => textsFor(sum, toTitle(sum), kwhDecimals)),
      charts: {
        consumption: chartFor(sums, "consumption", axisLabels),
        cost: chartFor(sums, "cost", axisLabels),
        co2: chartFor(sums, "co2", axisLabels),
      },
    };
  };

  const newestDay = periods.days[periods.days.length - 1];
  return [
    {
      // An hour's use is small, so it needs 2 decimals.
      ...toView("hours", 2, hourTitle, hourOnAxis),
      whole: textsFor(newestDay, dayTitle(newestDay), 1),
    },
    toView("days", 1, dayTitle, ({ start }) => names.dayOnAxis(start)),
    toView(
      "weeks",
      1,
      ({ start }) => names.week(start),
      ({ start }) => names.weekOnAxis(start),
    ),
    // There is only room for every other month.
    toView("months", 0, monthTitle, ({ start }, index) =>
      index % 2 === 1 ? names.monthOnAxis(start) : undefined,
    ),
  ];
}

// #endregion

// #region Texts for one period

function usePeriodTexts() {
  const t = useTranslations("usage.notes");
  const toAmount = useAmount();

  return (sum: UsageSum, title: string, kwhDecimals: number): PeriodTexts => {
    const { consumptionKwh, costDkk, co2Gram } = sum;
    return {
      title,
      amounts: {
        consumption: toAmount.consumption(consumptionKwh, kwhDecimals),
        cost: toAmount.cost(costDkk),
        co2: toAmount.co2(co2Gram),
      },
      notes: notesFor(sum, t),
    };
  };
}

type NoteTranslations = ReturnType<typeof useTranslations<"usage.notes">>;

/** Each hour is only mentioned once: without the use, the cost and CO2 are of course missing too. */
function notesFor(sum: UsageSum, t: NoteTranslations): string[] {
  const { hoursWithoutConsumption, hoursWithForecastCo2 } = sum;
  const withoutPrice = sum.hoursWithoutCost - hoursWithoutConsumption;
  const withoutCo2 = sum.hoursWithoutCo2 - hoursWithoutConsumption;

  const notes: [number, (count: number) => string][] = [
    [hoursWithoutConsumption, (count) => t("missingHours", { count })],
    [withoutPrice, (count) => t("missingPrice", { count })],
    [withoutCo2, (count) => t("missingCo2", { count })],
    [hoursWithForecastCo2, (count) => t("forecastCo2", { count })],
  ];
  return notes.flatMap(([count, toText]) => (count > 0 ? [toText(count)] : []));
}

const GRAMS_PER_KG = 1000;

function useAmount() {
  const tUnits = useTranslations("units");
  const format = useFormatter();

  const amount = (value: number, decimals: number, unit: string): Amount => ({
    number: format.number(value, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }),
    unit,
  });

  return {
    consumption: (kwh: number | undefined, decimals: number) =>
      kwh === undefined ? undefined : amount(kwh, decimals, tUnits("kwhUnit")),
    cost: (dkk: number | undefined) =>
      dkk === undefined
        ? undefined
        : amount(dkk, dkkDecimals(dkk), tUnits("dkk")),
    /** An hour is a few dozen grams, and a month many kilos. */
    co2: (gram: number | undefined) => {
      if (gram === undefined) return undefined;
      return gram < GRAMS_PER_KG
        ? amount(gram, 0, tUnits("gramCo2"))
        : amount(gram / GRAMS_PER_KG, 1, tUnits("kgCo2"));
    },
  };
}

// #endregion

// #region Bars

function useUnitChart() {
  const format = useFormatter();

  return (
    sums: UsageSum[],
    unit: UsageUnit,
    axisLabels: (string | undefined)[],
  ): UnitChart => {
    const values = inOneUnit(sums.map(valueOf[unit]), unit);
    const scale = roundScale(values.filter((value) => value !== undefined));

    return {
      bars: sums.map((sum, index) => {
        const value = values[index];
        return {
          axisLabel: axisLabels[index],
          place: value === undefined ? undefined : scale.placeOf(value),
          isIncomplete: missingHours[unit](sum) > 0,
        };
      }),
      lines: scale.ticks.map((tick) => ({
        text: format.number(tick, { maximumFractionDigits: 3 }),
        place: scale.placeOf(tick),
      })),
      zeroPlace: scale.placeOf(0),
    };
  };
}

const valueOf: Record<UsageUnit, (sum: UsageSum) => number | undefined> = {
  consumption: (sum) => sum.consumptionKwh,
  cost: (sum) => sum.costDkk,
  co2: (sum) => sum.co2Gram,
};

const missingHours: Record<UsageUnit, (sum: UsageSum) => number> = {
  consumption: (sum) => sum.hoursWithoutConsumption,
  cost: (sum) => sum.hoursWithoutCost,
  co2: (sum) => sum.hoursWithoutCo2,
};

/** CO2 in kilos when one of the bars reaches a kilo, like the amounts. */
function inOneUnit(values: (number | undefined)[], unit: UsageUnit) {
  const isInKilos =
    unit === "co2" && values.some((value = 0) => value >= GRAMS_PER_KG);
  return isInKilos
    ? values.map((value) => value && value / GRAMS_PER_KG)
    : values;
}

/** "00", "06", "12" and "18". The rest are easy to count. */
function hourOnAxis({ start }: UsageSum): string | undefined {
  const hour = localHour(start);
  return hour % 6 === 0 ? String(hour).padStart(2, "0") : undefined;
}

// #endregion
