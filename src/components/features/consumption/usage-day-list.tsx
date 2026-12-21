"use client";
// A Client Component because pressing a day opens its hours. It gets finished texts only.

import { useTranslations } from "next-intl";
import { HourBarChart, type HourBar } from "@/components/charts/hour-bar-chart";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

export interface UsageDayItem {
  key: string;
  /** "mandag 26. okt." */
  title: string;
  /** "10,5 kWh" */
  totalLabel: string;
  /** "Mangler 3 timer", when only some of the day has data. */
  missingLabel?: string;
  /** Empty when the whole day is missing. */
  hourBars: HourBar[];
}

/** One row per day; pressing it shows the day's hours. */
export function UsageDayList({ days }: { days: UsageDayItem[] }) {
  return (
    <Accordion>
      {days.map((day) => (
        <AccordionItem key={day.key} value={day.key}>
          <AccordionTrigger>
            <DaySummary day={day} />
          </AccordionTrigger>
          <AccordionContent>
            <DayHours day={day} />
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

function DaySummary({ day }: { day: UsageDayItem }) {
  return (
    <>
      <span className="flex-1">
        <span className="block first-letter:uppercase">{day.title}</span>
        {day.missingLabel && (
          <span className="block text-footnote text-muted-foreground">
            {day.missingLabel}
          </span>
        )}
      </span>
      <span className="text-muted-foreground tabular-nums">
        {day.totalLabel}
      </span>
    </>
  );
}

function DayHours({ day }: { day: UsageDayItem }) {
  const t = useTranslations("usage");

  if (day.hourBars.length === 0) {
    return (
      <p className="text-subheadline text-muted-foreground">{t("dayNoData")}</p>
    );
  }
  return (
    <>
      <p className="mb-2 text-footnote text-muted-foreground">
        {t("perHourShort")}
      </p>
      <HourBarChart
        bars={day.hourBars}
        title={t("perHour", { day: day.title })}
        hourHeading={t("hourHeading")}
        valueHeading={t("consumptionHeading")}
      />
    </>
  );
}
