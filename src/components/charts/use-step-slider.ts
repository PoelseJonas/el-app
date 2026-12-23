import type { KeyboardEvent, PointerEvent } from "react";

interface StepSliderOptions {
  /** Read by screen readers as the name of the control. */
  label: string;
  /** What is shown now, in words. Read by screen readers when it changes. */
  valueText: string;
  stepCount: number;
  /** Undefined: all steps are shown as chosen. */
  selected?: number;
  onSelect: (step: number) => void;
  /** Escape was pressed. */
  onReset: () => void;
}

/**
 * Props for the element a chart's steps are drawn in. The steps are equally wide and are chosen by
 * touching or dragging anywhere in it, or with the arrow keys, so a thin bar is not hard to hit.
 */
export function useStepSlider({
  label,
  valueText,
  stepCount,
  selected,
  onSelect,
  onReset,
}: StepSliderOptions) {
  const lastStep = stepCount - 1;

  function selectAt(event: PointerEvent<HTMLElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    const step = Math.floor(((event.clientX - left) / width) * stepCount);
    onSelect(Math.min(Math.max(step, 0), lastStep));
  }

  return {
    role: "slider",
    tabIndex: 0,
    "aria-label": label,
    "aria-valuemin": 1,
    "aria-valuemax": stepCount,
    "aria-valuenow": (selected ?? lastStep) + 1,
    "aria-valuetext": valueText,
    onPointerDown(event: PointerEvent<HTMLElement>) {
      // Keeps the drag going when the finger leaves the chart.
      event.currentTarget.setPointerCapture(event.pointerId);
      selectAt(event);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        selectAt(event);
      }
    },
    onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") return onReset();

      const step = stepForKey(event.key, selected, lastStep);
      if (step === undefined) return;
      event.preventDefault();
      onSelect(step);
    },
  };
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
