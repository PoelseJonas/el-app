import { getTranslations } from "next-intl/server";
import { ChartCard } from "@/components/charts/chart-card";
import { HourBarChart, type HourBar } from "@/components/charts/hour-bar-chart";
import {
  hasCo2,
  hasPrice,
  type HourOverview,
} from "@/lib/services/get-day-overview";
import { getEnergyFormat, type EnergyFormat } from "./energy-format";
import { LevelLegend, type LevelKind } from "./level-badge";

interface DayChartsProps {
  hours: HourOverview[];
  currentHour?: HourOverview;
}

// #region Components

/** Price and CO2 per hour as two bar charts. Colours compare each hour with the day. */
export async function DayCharts({ hours, currentHour }: DayChartsProps) {
  const t = await getTranslations("today");
  const tLevels = await getTranslations("levels");
  const format = await getEnergyFormat();

  const priceBars = hours.filter(hasPrice).map((hour) => ({
    ...hourLabels(hour, currentHour, format),
    value: hour.priceDkkPerKwh,
    valueLabel: format.price(hour.priceDkkPerKwh),
    level: hour.priceLevel,
    levelLabel: hour.priceLevel && tLevels(`price.${hour.priceLevel}`),
  }));
  const co2Bars = hours.filter(hasCo2).map((hour) => ({
    ...hourLabels(hour, currentHour, format),
    value: hour.co2GramPerKwh,
    valueLabel: format.co2(hour.co2GramPerKwh),
    level: hour.co2Level,
    levelLabel: hour.co2Level && tLevels(`co2.${hour.co2Level}`),
    muted: hour.co2IsForecast,
  }));

  return (
    <>
      <ChartSection
        title={t("priceChart")}
        kind="price"
        bars={priceBars}
        hourHeading={t("hourHeading")}
        valueHeading={t("spotPrice")}
        // Honest about what the number is (docs/design.md, "Ærlighed om tal").
        note={t("spotPriceNote")}
      />
      <ChartSection
        title={t("co2Chart")}
        kind="co2"
        bars={co2Bars}
        hourHeading={t("hourHeading")}
        valueHeading={t("co2")}
        note={t("co2ForecastNote")}
      />
    </>
  );
}

interface ChartSectionProps {
  title: string;
  kind: LevelKind;
  bars: HourBar[];
  hourHeading: string;
  valueHeading: string;
  /** Small text under the chart. */
  note: string;
}

async function ChartSection({
  title,
  kind,
  bars,
  hourHeading,
  valueHeading,
  note,
}: ChartSectionProps) {
  const t = await getTranslations("today");

  return (
    <ChartCard title={title} note={`${t("levelNote")} ${note}`}>
      <HourBarChart
        bars={bars}
        title={title}
        hourHeading={hourHeading}
        valueHeading={valueHeading}
      />
      <LevelLegend kind={kind} />
    </ChartCard>
  );
}

// #endregion

// #region Helpers

/** The parts of a bar that are the same for price and CO2: key, labels and "is it now". */
function hourLabels(
  hour: HourOverview,
  currentHour: HourOverview | undefined,
  format: EnergyFormat,
) {
  return {
    key: hour.start.toISOString(),
    label: format.hour(hour.start),
    rangeLabel: format.hourRange(hour.start),
    current: hour.start.getTime() === currentHour?.start.getTime(),
  };
}

// #endregion
