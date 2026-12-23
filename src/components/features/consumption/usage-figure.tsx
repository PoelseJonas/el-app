"use client";
// The figure on "Forbrug". Keeps track of which period, unit and bar is shown. The texts are made
// in use-usage-views.ts.

import { useTranslations } from "next-intl";
import { useState } from "react";
import { PeriodBarChart } from "@/components/charts/period-bar-chart";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ViewSwitch } from "@/components/ui/segmented-control";
import {
  USAGE_UNITS,
  type Amount,
  type PeriodTexts,
  type UsageUnit,
  type UsageView,
} from "./use-usage-views";

// #region Components

export function UsageFigure({ views }: { views: UsageView[] }) {
  const t = useTranslations("usage");
  const tPeriods = useTranslations("ownUsage");
  const [viewKey, setViewKey] = useState<UsageView["key"]>("days");
  const [unit, setUnit] = useState<UsageUnit>(() => firstUnit(views));
  const [chosenBar, setChosenBar] = useState<number>();
  const view = views.find(({ key }) => key === viewKey) ?? views[0];

  function showView(key: UsageView["key"]) {
    setViewKey(key);
    setChosenBar(undefined);
  }

  const canShowWholeDay = view.whole !== undefined && chosenBar !== undefined;
  return (
    <div className="flex flex-col gap-3">
      <ViewSwitch
        label={tPeriods("periods")}
        options={views}
        selected={view.key}
        onSelect={showView}
      />
      <Card size="sm" className="px-4">
        <View
          view={view}
          unit={unit}
          chosenBar={chosenBar}
          onChoose={setChosenBar}
        />
        <ViewSwitch
          label={t("unitSwitch")}
          options={USAGE_UNITS.map((key) => ({
            key,
            label: t(`units.${key}`),
          }))}
          selected={unit}
          onSelect={setUnit}
          className="mx-auto w-56"
        />
      </Card>
      {canShowWholeDay && (
        <Button
          variant="secondary"
          onClick={() => setChosenBar(undefined)}
          className="min-h-11 self-center px-5"
        >
          {t("showWholeDay")}
        </Button>
      )}
    </div>
  );
}

function View({
  view,
  unit,
  chosenBar,
  onChoose,
}: {
  view: UsageView;
  unit: UsageUnit;
  chosenBar?: number;
  onChoose: (bar: number | undefined) => void;
}) {
  const t = useTranslations("ownUsage");
  const valueText = useValueText();

  if (view.periods.length === 0) {
    return (
      <p className="text-body text-muted-foreground">{t("notEnoughData")}</p>
    );
  }

  // Before a bar is chosen: the whole day, or the newest bar where there is no whole.
  const selected =
    chosenBar ?? (view.whole ? undefined : view.periods.length - 1);
  const shown = shownPeriod(view, selected);

  return (
    <>
      <Period period={shown} unit={unit} />
      <PeriodBarChart
        {...view.charts[unit]}
        label={t("chart")}
        valueText={valueText(shown, unit)}
        selected={selected}
        onSelect={onChoose}
        onReset={() => onChoose(undefined)}
      />
    </>
  );
}

function Period({ period, unit }: { period: PeriodTexts; unit: UsageUnit }) {
  const t = useTranslations("usage");
  const { title, amounts, notes } = period;
  const amount = amounts[unit];
  const others = otherAmounts(period, unit).map(toText);

  return (
    <div>
      <h2 className="text-subheadline font-semibold text-muted-foreground">
        {title}
      </h2>
      {amount ? (
        <p className="whitespace-nowrap tabular-nums">
          <span className="text-figure-small">{amount.number}</span>{" "}
          <span className="ml-1 text-title-2 font-semibold text-muted-foreground">
            {amount.unit}
          </span>
        </p>
      ) : (
        <p className="text-figure-small text-muted-foreground">
          {t("missing")}
        </p>
      )}
      {/* The empty lines keep the chart in place when there is nothing to say. */}
      <p className="min-h-[1lh] text-headline tabular-nums">
        {others.length === 2
          ? t("twoAmounts", { first: others[0], second: others[1] })
          : others[0]}
      </p>
      <p className="mt-1 min-h-[1lh] text-footnote text-muted-foreground">
        {notes.join(" ")}
      </p>
    </div>
  );
}

// #endregion

// #region Helpers

/** DKK, unless no price is known at all. */
function firstUnit(views: UsageView[]): UsageUnit {
  const hasCost = views.some(({ periods }) =>
    periods.some(({ amounts }) => amounts.cost),
  );
  return hasCost ? "cost" : "consumption";
}

function shownPeriod(view: UsageView, selected: number | undefined) {
  const period = selected === undefined ? view.whole : view.periods[selected];
  return period ?? view.periods[view.periods.length - 1];
}

function otherAmounts({ amounts }: PeriodTexts, unit: UsageUnit): Amount[] {
  return USAGE_UNITS.flatMap((key) => {
    const amount = amounts[key];
    return key !== unit && amount ? [amount] : [];
  });
}

function toText({ number, unit }: Amount): string {
  return `${number} ${unit}`;
}

/** Everything a period shows as one text, for screen readers. The chosen unit first. */
function useValueText() {
  const t = useTranslations("usage");

  return (period: PeriodTexts, unit: UsageUnit) => {
    const amount = period.amounts[unit];
    return [
      period.title,
      amount ? toText(amount) : t("missing"),
      ...otherAmounts(period, unit).map(toText),
      ...period.notes,
    ].join(", ");
  };
}

// #endregion
