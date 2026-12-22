import { Leaf, Zap, type LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { IconTile } from "@/components/ui/icon-tile";
import type { Level } from "@/lib/calc/levels";
import type { HourOverview } from "@/lib/services/get-day-overview";
import { getEnergyFormat, type NumberWithUnit } from "./energy-format";
import { LevelBadge, type LevelKind } from "./level-badge";

/** Shown when the current hour has no value, e.g. before the prices are published. */
const NO_VALUE = "–";

/** Price and CO2 for the current hour, so "is it cheap and green now?" is answered at a glance. */
export async function NowSummary({ hour }: { hour: HourOverview }) {
  const t = await getTranslations("today");
  const format = await getEnergyFormat();

  const price =
    hour.priceDkkPerKwh === undefined
      ? undefined
      : format.priceParts(hour.priceDkkPerKwh);
  const co2 =
    hour.co2GramPerKwh === undefined
      ? undefined
      : format.co2Parts(hour.co2GramPerKwh);

  return (
    <section aria-labelledby="now-heading">
      <h2
        id="now-heading"
        className="mb-2 text-footnote text-muted-foreground uppercase"
      >
        {t("now")} · {format.hourRange(hour.start)}
      </h2>
      <dl className="grid grid-cols-2 gap-3">
        <Stat
          icon={Zap}
          label={t("spotPrice")}
          value={price}
          kind="price"
          level={hour.priceLevel}
        />
        <Stat
          icon={Leaf}
          label={t("co2")}
          value={co2}
          kind="co2"
          level={hour.co2Level}
        />
      </dl>
    </section>
  );
}

interface StatProps {
  icon: LucideIcon;
  label: string;
  /** Left out when the hour has no value. */
  value?: NumberWithUnit;
  kind: LevelKind;
  /** Left out when the hour has no value. */
  level?: Level;
}

function Stat({ icon, label, value, kind, level }: StatProps) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl bg-card p-4">
      <dt className="flex items-center gap-2 text-subheadline text-muted-foreground">
        <IconTile icon={icon} />
        {label}
      </dt>
      <dd className="flex flex-col sm:flex-row sm:items-baseline sm:gap-x-1">
        <span className="text-large-title tabular-nums">
          {value?.number ?? NO_VALUE}
        </span>{" "}
        {value && (
          <span className="text-footnote text-muted-foreground">
            {value.unit}
          </span>
        )}
      </dd>
      {level && (
        <dd>
          <LevelBadge level={level} kind={kind} />
        </dd>
      )}
    </div>
  );
}
