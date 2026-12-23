// The shapes of StaircaseChart as SVG paths. Kept apart so they can be tested without drawing.

/** The drawing's own units. It is stretched to fit, so they are not pixels. */
export const DRAWING = { width: 360, height: 176 };

const CORNER = 8;

export interface StaircasePaths {
  /** The top edge of the steps, down to the baseline where the steps end. */
  line: string;
  /** The same, closed along the baseline, for filling. */
  area: string;
}

/**
 * `levels` and `baseline` are fractions from the top (0 to 1). An undefined level leaves a hole.
 */
export function staircasePaths(
  levels: (number | undefined)[],
  baseline: number,
): StaircasePaths {
  const stepWidth = DRAWING.width / levels.length;
  const baseY = baseline * DRAWING.height;
  const runs = runsWithoutHoles(levels);

  const lines = runs.map(({ first, levels: runLevels }) =>
    runLine(first * stepWidth, stepWidth, runLevels, baseY),
  );
  const areas = runs.map(
    ({ first }, index) => `${lines[index]}L${point(first * stepWidth, baseY)}Z`,
  );
  return { line: lines.join(""), area: areas.join("") };
}

// #region Helpers

interface Run {
  /** Index of the run's first step. */
  first: number;
  levels: number[];
}

function runsWithoutHoles(levels: (number | undefined)[]): Run[] {
  const runs: Run[] = [];
  let run: Run | undefined;

  levels.forEach((level, index) => {
    if (level === undefined) {
      run = undefined;
      return;
    }
    if (!run) {
      run = { first: index, levels: [] };
      runs.push(run);
    }
    run.levels.push(level);
  });
  return runs;
}

/** From the first step's left edge, over every step, and down (or up) to the baseline. */
function runLine(
  left: number,
  stepWidth: number,
  levels: number[],
  baseY: number,
): string {
  const heights = levels.map((level) => level * DRAWING.height);
  const start = `M${point(left, heights[0])}`;

  const corners = heights.map((y, index) => {
    const x = left + (index + 1) * stepWidth;
    const isLast = index === heights.length - 1;
    return isLast
      ? cornerToBaseline(x, y, baseY, stepWidth)
      : cornersBetween(x, y, heights[index + 1], stepWidth);
  });
  return start + corners.join("");
}

/** Two rounded corners: away from height `from`, and into height `to`. */
function cornersBetween(x: number, from: number, to: number, width: number) {
  const radius = Math.min(CORNER, width / 3, Math.abs(to - from) / 2);
  const turn = Math.sign(to - from) * radius;
  return (
    `L${point(x - radius, from)}Q${point(x, from)} ${point(x, from + turn)}` +
    `L${point(x, to - turn)}Q${point(x, to)} ${point(x + radius, to)}`
  );
}

function cornerToBaseline(x: number, y: number, baseY: number, width: number) {
  const radius = Math.min(CORNER, width / 3, Math.abs(baseY - y));
  const turn = Math.sign(baseY - y) * radius;
  return `L${point(x - radius, y)}Q${point(x, y)} ${point(x, y + turn)}L${point(x, baseY)}`;
}

function point(x: number, y: number): string {
  return `${round(x)} ${round(y)}`;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

// #endregion
