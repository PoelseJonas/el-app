"use client";
// Keeps track of which tab and which step is shown. The texts are made in use-own-usage-views.ts.

import { useTranslations } from "next-intl";
import { useState } from "react";
import { StaircaseChart } from "@/components/charts/staircase-chart";
import { Button } from "@/components/ui/button";
import { segmentClassName } from "@/components/ui/segmented-control";
import { cn } from "@/lib/utils/cn";
import type { PeriodTexts, UsageView } from "./use-own-usage-views";

// #region Components

export function OwnUsageTabs({ views }: { views: UsageView[] }) {
  const [viewKey, setViewKey] = useState<UsageView["key"]>("days");
  const [chosenStep, setChosenStep] = useState<number>();
  const view = views.find(({ key }) => key === viewKey) ?? views[0];

  function showView(key: UsageView["key"]) {
    setViewKey(key);
    setChosenStep(undefined);
  }

  return (
    <section>
      <Tabs views={views} shown={view.key} onShow={showView} />
      <View view={view} chosenStep={chosenStep} onChoose={setChosenStep} />
    </section>
  );
}

function Tabs({
  views,
  shown,
  onShow,
}: {
  views: UsageView[];
  shown: UsageView["key"];
  onShow: (key: UsageView["key"]) => void;
}) {
  const t = useTranslations("ownUsage");
  return (
    <div
      role="group"
      aria-label={t("periods")}
      className="mb-4 grid grid-cols-4 gap-1 rounded-xl bg-muted p-1"
    >
      {views.map(({ key, tab }) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === shown}
          onClick={() => onShow(key)}
          className={segmentClassName(key === shown)}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}

function View({
  view,
  chosenStep,
  onChoose,
}: {
  view: UsageView;
  chosenStep?: number;
  onChoose: (step: number | undefined) => void;
}) {
  const t = useTranslations("ownUsage");
  const valueText = useValueText();

  if (view.steps.length === 0) {
    return (
      <p className="text-body text-muted-foreground">{t("notEnoughData")}</p>
    );
  }

  // Before a step is chosen: the whole day, or the newest step where there is no whole.
  const restingStep = view.whole ? undefined : view.steps.length - 1;
  const selected = chosenStep ?? restingStep;
  const shown = shownPeriod(view, selected);
  const canGoBack = selected !== restingStep;

  return (
    <>
      <div className="relative">
        <Period period={shown} />
        {canGoBack && (
          <Button
            variant="secondary"
            onClick={() => onChoose(undefined)}
            className="absolute -top-2 right-0 min-h-11 px-4"
          >
            {t("back")}
          </Button>
        )}
      </div>
      <StaircaseChart
        label={t("chart")}
        valueText={valueText(shown)}
        levels={view.levels}
        baseline={view.baseline}
        hasLine={view.hasNormal}
        lineLabel={shown.lineLabel}
        axisLabels={view.axisLabels}
        selected={selected}
        onSelect={onChoose}
        onReset={() => onChoose(undefined)}
      />
    </>
  );
}

function Period({ period }: { period: PeriodTexts }) {
  const { title, cost, consumption, comparison } = period;
  return (
    <>
      <h2 className="text-headline">{title}</h2>
      <Amounts cost={cost} consumption={consumption} />
      {/* The empty line keeps the chart in place when a step has no comparison. */}
      <p className="min-h-[1lh] text-title-3 tabular-nums">
        {comparison?.change && (
          <span className="font-bold text-primary">{comparison.change} </span>
        )}
        {comparison?.than}
      </p>
    </>
  );
}

/** DKK large and kWh small. Without a price the kWh are the large ones. */
function Amounts({
  cost,
  consumption,
}: {
  cost?: string;
  consumption?: string;
}) {
  const tUsage = useTranslations("usage");
  const tUnits = useTranslations("units");

  if (consumption === undefined) {
    return (
      <p className="flex h-[4.75rem] items-center text-title-1 text-muted-foreground">
        {tUsage("missing")}
      </p>
    );
  }

  return (
    <p className="flex min-h-[4.75rem] flex-wrap items-baseline gap-x-4 whitespace-nowrap tabular-nums">
      {cost === undefined ? (
        <Amount number={consumption} unit={tUnits("kwhUnit")} isLarge />
      ) : (
        <>
          <Amount number={cost} unit={tUnits("dkk")} isLarge />
          <Amount number={consumption} unit={tUnits("kwhUnit")} />
        </>
      )}
    </p>
  );
}

function Amount({
  number,
  unit,
  isLarge = false,
}: {
  number: string;
  unit: string;
  isLarge?: boolean;
}) {
  return (
    <span>
      <span className={cn(isLarge ? "text-figure" : "text-title-1")}>
        {number}
      </span>{" "}
      <span
        className={cn(
          "text-muted-foreground",
          // The figure's tight letter spacing also pulls the unit closer.
          isLarge ? "ml-1 text-title-2 font-semibold" : "text-headline",
        )}
      >
        {unit}
      </span>
    </span>
  );
}

// #endregion

// #region Helpers

function shownPeriod(view: UsageView, selected: number | undefined) {
  const step = selected === undefined ? view.whole : view.steps[selected];
  return step ?? view.steps[view.steps.length - 1];
}

/** Everything a step shows as one sentence, for screen readers. */
function useValueText() {
  const tUsage = useTranslations("usage");
  const tUnits = useTranslations("units");

  return ({ title, cost, consumption, comparison, lineLabel }: PeriodTexts) => {
    const amounts =
      consumption === undefined
        ? [tUsage("missing")]
        : [
            cost && `${cost} ${tUnits("dkk")}`,
            tUnits("kwh", { value: consumption }),
          ];
    const compared =
      comparison &&
      [comparison.change, comparison.than].filter(Boolean).join(" ");
    return [title, ...amounts, compared, lineLabel].filter(Boolean).join(", ");
  };
}

// #endregion
