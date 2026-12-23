"use client";
// One bar per period. A bar is chosen by touching or dragging anywhere in the chart, so 24 thin
// bars are not hard to hit. Knows nothing about electricity: it gets heights and finished texts.

import { cn } from "@/lib/utils/cn";
import { useStepSlider } from "./use-step-slider";

// #region Types

/** Places are fractions of the drawing's height, measured from the top: 0 to 1. */
export interface PeriodBar {
  /** Left out where there is no room for a label under every bar. */
  axisLabel?: string;
  /** Where the value is. Left out when it is not known: then there is no bar. */
  place?: number;
  /** A part of the period is missing, so the bar is only drawn as an outline. */
  isIncomplete: boolean;
}

export interface ValueLine {
  text: string;
  place: number;
}

interface PeriodBarChartProps {
  /** Read by screen readers as the name of the control. */
  label: string;
  /** What is shown now, in words. Read by screen readers when it changes. */
  valueText: string;
  bars: PeriodBar[];
  lines: ValueLine[];
  /** Where 0 is: the bars start there. */
  zeroPlace: number;
  /** Undefined: all bars are shown as chosen. */
  selected?: number;
  onSelect: (bar: number) => void;
  /** Escape was pressed. */
  onReset: () => void;
}

// #endregion

// #region Component

export function PeriodBarChart({
  label,
  valueText,
  bars,
  lines,
  zeroPlace,
  selected,
  onSelect,
  onReset,
}: PeriodBarChartProps) {
  const slider = useStepSlider({
    label,
    valueText,
    stepCount: bars.length,
    selected,
    onSelect,
    onReset,
  });

  return (
    // The numbers have a column of their own to the right of the bars.
    <div className="relative pr-9">
      <ValueLines lines={lines} />
      <div
        {...slider}
        // touch-pan-y: a finger moving up or down still scrolls the page.
        className="relative flex cursor-pointer touch-pan-y rounded-lg outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {bars.map((bar, index) => (
          <BarColumn
            key={index}
            bar={bar}
            zeroPlace={zeroPlace}
            isSelected={index === selected}
            isFaded={selected !== undefined && index !== selected}
          />
        ))}
      </div>
    </div>
  );
}

function ValueLines({ lines }: { lines: ValueLine[] }) {
  return (
    <div aria-hidden className="absolute inset-x-0 top-0 h-48">
      {lines.map(({ text, place }) => (
        <div
          key={place}
          className="absolute inset-x-0"
          style={{ top: percent(place) }}
        >
          <div className="mr-9 border-t border-border" />
          <span className="absolute right-0 -translate-y-1/2 text-footnote text-muted-foreground tabular-nums">
            {text}
          </span>
        </div>
      ))}
    </div>
  );
}

function BarColumn({
  bar,
  zeroPlace,
  isSelected,
  isFaded,
}: {
  bar: PeriodBar;
  zeroPlace: number;
  isSelected: boolean;
  isFaded: boolean;
}) {
  const { place, isIncomplete, axisLabel } = bar;
  return (
    <div aria-hidden className="flex min-w-0 flex-1 flex-col items-center">
      <div className="relative h-48 w-2/3 max-w-7">
        {place !== undefined && (
          <div
            className={cn(
              "absolute inset-x-0",
              place <= zeroPlace ? "rounded-t-sm" : "rounded-b-sm",
              isIncomplete
                ? "border-2 border-dashed border-primary"
                : "bg-primary",
              isFaded && "opacity-40",
            )}
            style={{
              top: percent(Math.min(place, zeroPlace)),
              bottom: percent(1 - Math.max(place, zeroPlace)),
            }}
          />
        )}
      </div>
      {/* Also a mark, so the colour is not the only sign. */}
      <div
        className={cn(
          "mt-1 h-0.75 w-2/3 max-w-7 rounded-full",
          isSelected && "bg-foreground",
        )}
      />
      <span
        className={cn(
          "h-6 pt-1 text-footnote whitespace-nowrap text-muted-foreground",
          isSelected && "font-bold text-foreground",
        )}
      >
        {axisLabel}
      </span>
    </div>
  );
}

// #endregion

// #region Helpers

function percent(fraction: number): string {
  return `${Math.round(fraction * 10_000) / 100}%`;
}

// #endregion
