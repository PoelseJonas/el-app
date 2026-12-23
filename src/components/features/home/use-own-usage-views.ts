// Turns the user's own use into finished texts and heights for the card on the front page, in the
// user's language and in Danish time (the time zone is set in src/i18n/request.ts).

import { useFormatter, useTranslations } from "next-intl";
import type { AxisLabel } from "@/components/charts/staircase-chart";
import type { OwnUsage, UsageStep } from "@/lib/calc/own-usage";
import { staircases, type Staircase } from "@/lib/calc/staircase";
import { dayRange, localHour, weekNumber, weekRange } from "@/lib/utils/time";

// #region Types

/** What is shown for one period. A text is left out when its number is not known. */
export interface PeriodTexts {
  title: string;
  /** "15,50", without the unit. */
  cost?: string;
  /** "10,4", without the unit. */
  consumption?: string;
  comparison?: Comparison;
  /** Text on the chart's line: "Normal mandag: 11,5 kWh". */
  lineLabel?: string;
}

export interface Comparison {
  /** "1,1 kWh (10 %) mindre". Left out when the use is the same. */
  change?: string;
  /** "end normalt" or "Som normalt". */
  than: string;
}

export interface UsageView extends Staircase {
  key: keyof OwnUsage;
  tab: string;
  /** Empty when no such period is complete. */
  steps: PeriodTexts[];
  /** Shown before a step is chosen. Left out when the newest step is shown then. */
  whole?: PeriodTexts;
  axisLabels: AxisLabel[];
}

// #endregion

// #region Public API

/** One view per tab, in the order of the tabs. `now` decides what "yesterday" and "last week" is. */
export function useOwnUsageViews(usage: OwnUsage, now: Date): UsageView[] {
  const t = useTranslations("ownUsage");
  const text = useStepTexts(now);
  const stairs = staircases(usage);
  const newestDay = usage.days[usage.days.length - 1];

  const toView = (
    key: keyof OwnUsage,
    toTexts: (step: UsageStep, hasNormal: boolean) => PeriodTexts,
    axisLabels: AxisLabel[],
  ): UsageView => ({
    key,
    tab: t(`tabs.${key}`),
    steps: usage[key].map((step) => toTexts(step, stairs[key].hasNormal)),
    axisLabels,
    ...stairs[key],
  });
  const oneStepEach = (
    steps: UsageStep[],
    toText: (step: UsageStep) => string,
  ) => steps.map((step) => ({ text: toText(step), stepCount: 1 }));

  return [
    {
      ...toView("hours", text.hours, text.partsOfDay),
      whole: text.wholeDay(newestDay, stairs.hours.hasNormal),
    },
    toView("days", text.day, oneStepEach(usage.days, text.dayOnAxis)),
    toView("weeks", text.week, oneStepEach(usage.weeks, text.weekOnAxis)),
    toView("months", text.month, oneStepEach(usage.months, text.monthOnAxis)),
  ];
}

// #endregion

// #region Texts for one step

/** What a period is compared with. */
type Reference = "Normal" | "LastYear" | "YearBefore";

function useStepTexts(now: Date) {
  const t = useTranslations("ownUsage");
  const format = useFormatter();
  const numbers = useNumberTexts();

  const isYesterday = (step: UsageStep) =>
    isSameTime(step.start, dayRange(now, -1).start);
  const yearOf = (date: Date) => format.dateTime(date, { year: "numeric" });
  const isThisYear = (step: UsageStep) => yearOf(step.start) === yearOf(now);
  /** "Uge 50", or "Uge 51, 2025" in another year. */
  const weekTitle = (weekStart: Date) => {
    const week = weekNumber(weekStart);
    if (isSameTime(weekStart, weekRange(now, -1).start)) {
      return t("title.lastWeek", { week });
    }
    // A week belongs to the year its Thursday is in.
    const year = yearOf(dayRange(weekStart, 3).start);
    return year === yearOf(now)
      ? t("title.week", { week })
      : t("title.weekInYear", { week, year });
  };
  const longDay = (step: UsageStep) =>
    capitalize(
      format.dateTime(step.start, {
        weekday: "long",
        day: "numeric",
        month: "long",
        // Data can be old, for example from a CSV file.
        year: isThisYear(step) ? undefined : "numeric",
      }),
    );
  const dayTitle = (step: UsageStep) =>
    isYesterday(step) ? t("title.yesterday") : longDay(step);

  /** `lineLabel` gets the normal amount with its unit. */
  const periodTexts = (
    step: UsageStep,
    title: string,
    decimals: number,
    reference: Reference | undefined,
    lineLabel: (amount: string) => string,
    showShare = true,
  ): PeriodTexts => {
    const { consumptionKwh, normalKwh, costDkk } = step;
    const isCompared = reference !== undefined && normalKwh !== undefined;

    return {
      title,
      cost: costDkk === undefined ? undefined : numbers.dkk(costDkk),
      consumption:
        consumptionKwh === undefined
          ? undefined
          : numbers.kwhNumber(consumptionKwh, decimals),
      lineLabel: isCompared
        ? lineLabel(numbers.kwh(normalKwh, decimals))
        : undefined,
      comparison:
        isCompared && consumptionKwh !== undefined
          ? numbers.comparison(
              { consumptionKwh, normalKwh },
              decimals,
              reference,
              showShare,
            )
          : undefined,
    };
  };
  const normalIf = (hasNormal: boolean) => (hasNormal ? "Normal" : undefined);

  return {
    /** Three hours: small numbers, so 2 decimals and no percentage. */
    hours: (step: UsageStep, hasNormal: boolean) => {
      const from = localHour(step.start);
      // Midnight at the end of the day is written 24, not 0.
      const to = localHour(step.end) || 24;
      const title = isSameTime(
        dayRange(step.start).start,
        dayRange(now, -1).start,
      )
        ? t("title.yesterdayHours", { from, to })
        : t("title.dayHours", { day: longDay(step), from, to });
      return periodTexts(
        step,
        title,
        2,
        normalIf(hasNormal),
        (amount) => t("line.normalHours", { amount }),
        false,
      );
    },
    wholeDay: (day: UsageStep, hasNormal: boolean) =>
      periodTexts(day, dayTitle(day), 1, normalIf(hasNormal), () =>
        t("line.normal"),
      ),
    day: (step: UsageStep, hasNormal: boolean) =>
      periodTexts(step, dayTitle(step), 1, normalIf(hasNormal), (amount) =>
        t("line.weekday", {
          weekday: format.dateTime(step.start, { weekday: "long" }),
          amount,
        }),
      ),
    week: (step: UsageStep, hasNormal: boolean) =>
      periodTexts(
        step,
        weekTitle(step.start),
        1,
        normalIf(hasNormal),
        (amount) => t("line.week", { amount }),
      ),
    month: (step: UsageStep, hasNormal: boolean) => {
      // The months reach into last year, and the year before that is not "last year".
      const isRecent = isThisYear(step);
      const month = format.dateTime(
        step.start,
        isRecent ? { month: "long" } : { month: "long", year: "numeric" },
      );
      const reference = isRecent ? "LastYear" : "YearBefore";
      return periodTexts(
        step,
        t("title.month", { month }),
        0,
        hasNormal ? reference : undefined,
        (amount) =>
          isRecent
            ? t("line.lastYear", { amount })
            : t("line.yearBefore", { amount }),
      );
    },

    /** Each covers two steps of 3 hours. */
    partsOfDay: [
      { text: t("axis.night"), stepCount: 2 },
      { text: t("axis.morning"), stepCount: 2 },
      { text: t("axis.afternoon"), stepCount: 2 },
      { text: t("axis.evening"), stepCount: 2 },
    ],
    dayOnAxis: (step: UsageStep) =>
      isYesterday(step)
        ? t("axis.yesterday")
        : capitalize(
            withoutDot(format.dateTime(step.start, { weekday: "short" })),
          ),
    weekOnAxis: (step: UsageStep) => String(weekNumber(step.start)),
    monthOnAxis: (step: UsageStep) =>
      withoutDot(format.dateTime(step.start, { month: "short" })),
  };
}

// #endregion

// #region Numbers

/** Up to this amount, the øre are shown. */
const MAX_DKK_WITH_DECIMALS = 100;

function useNumberTexts() {
  const t = useTranslations("ownUsage.comparison");
  const tUnits = useTranslations("units");
  const format = useFormatter();

  const number = (value: number, decimals: number) =>
    format.number(value, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  const kwh = (value: number, decimals: number) =>
    tUnits("kwh", { value: number(value, decimals) });

  /** "10 %". Left out when there is nothing to take a share of. */
  const share = (differenceKwh: number, normalKwh: number) => {
    if (normalKwh === 0) return undefined;
    const fraction = Math.abs(differenceKwh) / normalKwh;
    return fraction < 0.005
      ? t("underOnePercent")
      : format.number(fraction, { style: "percent", maximumFractionDigits: 0 });
  };

  return {
    dkk: (value: number) =>
      number(value, Math.abs(value) < MAX_DKK_WITH_DECIMALS ? 2 : 0),
    kwhNumber: number,
    kwh,

    comparison: (
      {
        consumptionKwh,
        normalKwh,
      }: { consumptionKwh: number; normalKwh: number },
      decimals: number,
      reference: Reference,
      showShare: boolean,
    ): Comparison => {
      // From the rounded numbers, because they are the ones on the screen.
      const shownNormalKwh = roundTo(normalKwh, decimals);
      const difference = roundTo(consumptionKwh, decimals) - shownNormalKwh;
      const differenceKwh = roundTo(difference, decimals);
      if (differenceKwh === 0) return { than: t(`sameAs${reference}`) };

      const plainAmount = kwh(Math.abs(differenceKwh), decimals);
      const shareText = showShare
        ? share(differenceKwh, shownNormalKwh)
        : undefined;
      const amount = shareText
        ? t("amountWithShare", { amount: plainAmount, share: shareText })
        : plainAmount;
      return {
        change:
          differenceKwh < 0 ? t("less", { amount }) : t("more", { amount }),
        than: t(`than${reference}`),
      };
    },
  };
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

// #endregion

// #region Helpers

function isSameTime(a: Date, b: Date): boolean {
  return a.getTime() === b.getTime();
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "nov." → "nov": twelve of them only just fit on a phone. */
function withoutDot(text: string): string {
  return text.replace(/\.$/, "");
}

// #endregion
