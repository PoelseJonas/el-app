import { cn } from "@/lib/utils/cn";
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Level } from "@/lib/calc/levels";

/** What the level is about: a low price is "Billig", low CO2 is "Grøn". */
export type LevelKind = "price" | "co2";

const LEVELS: Level[] = ["low", "mid", "high"];

const ICONS = { low: ArrowDown, mid: Minus, high: ArrowUp };

const BADGE_COLOURS = {
  low: "bg-price-low-subtle text-price-low-text",
  mid: "bg-price-mid-subtle text-price-mid-text",
  high: "bg-price-high-subtle text-price-high-text",
};

const BAR_COLOURS = {
  low: "bg-price-low",
  mid: "bg-price-mid",
  high: "bg-price-high",
};

/** Colour, icon and word together, because colour must never be the only signal. */
export function LevelBadge({ level, kind }: { level: Level; kind: LevelKind }) {
  const t = useTranslations("levels");
  const Icon = ICONS[level];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-footnote font-medium",
        BADGE_COLOURS[level],
      )}
    >
      <Icon aria-hidden className="size-3.5" />
      {t(`${kind}.${level}`)}
    </span>
  );
}

/** Explains the bar colours under a chart. */
export function LevelLegend({ kind }: { kind: LevelKind }) {
  const t = useTranslations("levels");

  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-footnote text-muted-foreground">
      {LEVELS.map((level) => (
        <li key={level} className="flex items-center gap-1.5">
          <span
            aria-hidden
            className={cn("size-3 rounded-sm", BAR_COLOURS[level])}
          />
          {t(`${kind}.${level}`)}
        </li>
      ))}
    </ul>
  );
}
