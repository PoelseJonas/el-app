"use client";
// A staircase around a line: one step per period, above or below what the line stands for.
// Touch, drag or use the arrow keys to choose a step. Knows nothing about electricity.

import { ChevronsLeftRight } from "lucide-react";
import {
  useId,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { cn } from "@/lib/utils/cn";
import { lineLabelPlace } from "./line-label-place";
import { DRAWING, staircasePaths } from "./staircase-path";

// #region Types

export interface AxisLabel {
  text: string;
  /** How many steps the text is centred under. */
  stepCount: number;
}

interface StaircaseChartProps {
  /** Read by screen readers as the name of the control. */
  label: string;
  /** What is shown now, in words. Read by screen readers when it changes. */
  valueText: string;
  /** Fractions of the height from the top. Undefined where the height is not known. */
  levels: (number | undefined)[];
  baseline: number;
  /** False: the steps just stand on the bottom. */
  hasLine: boolean;
  /** Text on the line. Left out when the shown step has nothing to say about it. */
  lineLabel?: string;
  axisLabels: AxisLabel[];
  /** Undefined: all steps are shown as chosen. */
  selected?: number;
  onSelect: (step: number) => void;
  /** Escape was pressed. */
  onReset: () => void;
}

// #endregion

// #region Component

export function StaircaseChart({
  label,
  valueText,
  levels,
  baseline,
  hasLine,
  lineLabel,
  axisLabels,
  selected,
  onSelect,
  onReset,
}: StaircaseChartProps) {
  const clipId = useId();
  const lastStep = levels.length - 1;
  const { line, area } = staircasePaths(levels, baseline);
  const chosen = chosenPart(selected, levels.length);

  function selectAt(event: PointerEvent<HTMLElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const step = Math.floor(((event.clientX - left) / width) * levels.length);
    onSelect(clamp(step, 0, lastStep));
  }

  function handlePointerDown(event: PointerEvent<HTMLElement>) {
    // Keeps the drag going when the finger leaves the chart.
    event.currentTarget.setPointerCapture(event.pointerId);
    selectAt(event);
  }

  function handlePointerMove(event: PointerEvent<HTMLElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) selectAt(event);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape") return onReset();

    const step = stepForKey(event.key, selected, lastStep);
    if (step === undefined) return;
    event.preventDefault();
    onSelect(step);
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={1}
      aria-valuemax={levels.length}
      aria-valuenow={(selected ?? lastStep) + 1}
      aria-valuetext={valueText}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onKeyDown={handleKeyDown}
      // touch-pan-y: a finger moving up or down still scrolls the page.
      className="cursor-ew-resize touch-pan-y rounded-lg pt-7 outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <div className="relative h-44">
        <svg
          aria-hidden
          viewBox={`0 0 ${DRAWING.width} ${DRAWING.height}`}
          preserveAspectRatio="none"
          className="size-full overflow-visible"
        >
          <clipPath id={clipId}>
            {/* Taller than the drawing, so the line's own thickness is not cut off. */}
            <rect
              x={chosen.start * DRAWING.width}
              y={-DRAWING.height}
              width={chosen.width * DRAWING.width}
              height={3 * DRAWING.height}
            />
          </clipPath>
          <path d={area} className="fill-primary-subtle" />
          <path
            d={area}
            clipPath={`url(#${clipId})`}
            className="fill-primary"
          />
          <path
            d={line}
            vectorEffect="non-scaling-stroke"
            className="fill-none stroke-primary stroke-3"
            strokeLinejoin="round"
          />
        </svg>
        {hasLine && (
          <Line label={lineLabel} levels={levels} baseline={baseline} />
        )}
        <Handle
          step={selected ?? lastStep}
          levels={levels}
          baseline={baseline}
        />
      </div>
      <Axis labels={axisLabels} stepCount={levels.length} selected={selected} />
    </div>
  );
}

function Line({
  label,
  levels,
  baseline,
}: {
  label?: string;
  levels: (number | undefined)[];
  baseline: number;
}) {
  return (
    <>
      <span
        aria-hidden
        className="absolute inset-x-0 border-t-2 border-foreground"
        style={{ top: percent(baseline) }}
      />
      {label && (
        <span
          aria-hidden
          className="absolute text-footnote font-semibold whitespace-nowrap"
          style={lineLabelStyle(levels, baseline)}
        >
          {label}
        </span>
      )}
    </>
  );
}

/** The round handle that shows the steps can be dragged over. */
function Handle({
  step,
  levels,
  baseline,
}: {
  step: number;
  levels: (number | undefined)[];
  baseline: number;
}) {
  return (
    <span
      aria-hidden
      className="absolute flex size-8 -translate-1/2 items-center justify-center rounded-full border-3 border-background bg-foreground text-background"
      style={{
        top: percent(handleTop(levels, step, baseline)),
        // The outermost steps can be narrower than the handle.
        left: `clamp(1rem, ${percent((step + 0.5) / levels.length)}, 100% - 1rem)`,
      }}
    >
      <ChevronsLeftRight className="size-4" />
    </span>
  );
}

function Axis({
  labels,
  stepCount,
  selected,
}: {
  labels: AxisLabel[];
  stepCount: number;
  selected?: number;
}) {
  const isDense = labels.length > 8;
  const firstSteps = labels.map((_, index) =>
    labels.slice(0, index).reduce((sum, label) => sum + label.stepCount, 0),
  );

  return (
    <div
      aria-hidden
      className={cn(
        // Same height for both text sizes, so the page below does not move between views.
        "grid h-12 items-end pb-1 text-center whitespace-nowrap text-muted-foreground",
        isDense ? "text-caption" : "text-footnote",
      )}
      style={{ gridTemplateColumns: `repeat(${stepCount}, minmax(0, 1fr))` }}
    >
      {labels.map((label, index) => (
        <span
          key={firstSteps[index]}
          className={cn(
            isWithin(selected, firstSteps[index], label.stepCount) &&
              "font-bold text-foreground",
          )}
          style={{ gridColumn: `span ${label.stepCount}` }}
        >
          {label.text}
        </span>
      ))}
    </div>
  );
}

// #endregion

// #region Helpers

/** The part of the width that is filled with the strong colour. */
function chosenPart(selected: number | undefined, stepCount: number) {
  return selected === undefined
    ? { start: 0, width: 1 }
    : { start: selected / stepCount, width: 1 / stepCount };
}

/** The first press goes to the newest step when none is chosen. */
function stepForKey(
  key: string,
  selected: number | undefined,
  lastStep: number,
): number | undefined {
  switch (key) {
    case "ArrowLeft":
    case "ArrowDown":
      return selected === undefined ? lastStep : Math.max(0, selected - 1);
    case "ArrowRight":
    case "ArrowUp":
      return selected === undefined
        ? lastStep
        : Math.min(lastStep, selected + 1);
    case "Home":
      return 0;
    case "End":
      return lastStep;
    default:
      return undefined;
  }
}

function isWithin(
  step: number | undefined,
  first: number,
  count: number,
): boolean {
  return step !== undefined && step >= first && step < first + count;
}

/** At least this far from the line, so the handle does not hide which side the step is on. */
const HANDLE_DISTANCE = 0.09;

function handleTop(
  levels: (number | undefined)[],
  step: number,
  baseline: number,
) {
  const level = levels[step];
  if (level === undefined) return baseline;

  // A step on the line itself: the handle goes where the line's text is not.
  const isBelow =
    level === baseline
      ? lineLabelPlace(levels, baseline).side === "above" && baseline < 1
      : level > baseline;
  return isBelow
    ? Math.max(level, baseline + HANDLE_DISTANCE)
    : Math.min(level, baseline - HANDLE_DISTANCE);
}

function lineLabelStyle(
  levels: (number | undefined)[],
  baseline: number,
): CSSProperties {
  const { side, right, top } = lineLabelPlace(levels, baseline);
  const horizontal =
    right === undefined
      ? { left: 0 }
      : { right: `calc(${percent(1 - right)} + 0.5rem)` };
  const vertical =
    side === "above"
      ? { bottom: `calc(${percent(1 - top)} + 0.25rem)` }
      : { top: `calc(${percent(top)} + 0.25rem)` };
  return { ...horizontal, ...vertical };
}

function percent(fraction: number): string {
  return `${Math.round(fraction * 10_000) / 100}%`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

// #endregion
