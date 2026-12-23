/** Where the text on the baseline fits. Fractions of the drawing, from the left and the top. */
export interface LineLabelPlace {
  side: "above" | "below";
  /** The text ends here. Undefined: it starts at the left edge instead. */
  right?: number;
  /** The text stands on this height, or hangs under it. */
  top: number;
}

/** Roughly how much of a phone's width the longest text takes. Text cannot be measured here. */
const LABEL_WIDTH = 0.5;

/**
 * Puts the text where the staircase is not: on the side of the baseline, and at the end, of the
 * longest stretch of steps that do not go to that side.
 */
export function lineLabelPlace(
  levels: (number | undefined)[],
  baseline: number,
): LineLabelPlace {
  const above = longestStretch(levels, (level) => level >= baseline);
  const below = longestStretch(levels, (level) => level <= baseline);
  const side = above.length >= below.length ? "above" : "below";
  const { end } = side === "above" ? above : below;

  const right = end / levels.length;
  const fits = right >= LABEL_WIDTH;
  const covered = levels.filter((_, index) => {
    const from = fits ? right - LABEL_WIDTH : 0;
    const to = fits ? right : LABEL_WIDTH;
    return (index + 1) / levels.length > from && index / levels.length < to;
  });
  const known = covered.filter((level) => level !== undefined);

  return {
    side,
    right: fits ? right : undefined,
    // Past any step in the way.
    top:
      side === "above"
        ? Math.min(baseline, ...known)
        : Math.max(baseline, ...known),
  };
}

/** The last one when two are equally long. A hole is free on both sides. */
function longestStretch(
  levels: (number | undefined)[],
  isFree: (level: number) => boolean,
): { length: number; end: number } {
  let longest = { length: 0, end: levels.length };
  let length = 0;

  levels.forEach((level, index) => {
    length = level === undefined || isFree(level) ? length + 1 : 0;
    if (length > 0 && length >= longest.length) {
      longest = { length, end: index + 1 };
    }
  });
  return longest;
}
