// What days, weeks and months are called in the usage figures, in the user's language and in
// Danish time (the time zone is set in src/i18n/request.ts).

import { useFormatter, useTranslations } from "next-intl";
import { dayRange, weekNumber, weekRange } from "@/lib/utils/time";

/** `now` decides what "yesterday" and "last week" is. A period is known by its start. */
export function usePeriodNames(now: Date) {
  const t = useTranslations("ownUsage");
  const format = useFormatter();

  const yearOf = (date: Date) => format.dateTime(date, { year: "numeric" });
  const isThisYear = (start: Date) => yearOf(start) === yearOf(now);
  const isYesterday = (dayStart: Date) =>
    isSameTime(dayStart, dayRange(now, -1).start);
  /** "Mandag 21. december" */
  const longDay = (dayStart: Date) =>
    capitalize(
      format.dateTime(dayStart, {
        weekday: "long",
        day: "numeric",
        month: "long",
        // Data can be old, for example from a CSV file.
        year: isThisYear(dayStart) ? undefined : "numeric",
      }),
    );

  return {
    isThisYear,
    isYesterday,
    longDay,
    /** "I går kl. 6 til 9", from hours on the clock. */
    hours: (start: Date, from: number, to: number) =>
      isYesterday(dayRange(start).start)
        ? t("title.yesterdayHours", { from, to })
        : t("title.dayHours", { day: longDay(start), from, to }),
    /** "Uge 50", or "Uge 51, 2025" in another year. */
    week: (weekStart: Date) => {
      const week = weekNumber(weekStart);
      if (isSameTime(weekStart, weekRange(now, -1).start)) {
        return t("title.lastWeek", { week });
      }
      // A week belongs to the year its Thursday is in.
      const thursday = dayRange(weekStart, 3).start;
      return isThisYear(thursday)
        ? t("title.week", { week })
        : t("title.weekInYear", { week, year: yearOf(thursday) });
    },

    dayOnAxis: (dayStart: Date) =>
      isYesterday(dayStart)
        ? t("axis.yesterday")
        : capitalize(
            withoutDot(format.dateTime(dayStart, { weekday: "short" })),
          ),
    weekOnAxis: (weekStart: Date) => String(weekNumber(weekStart)),
    monthOnAxis: (monthStart: Date) =>
      withoutDot(format.dateTime(monthStart, { month: "short" })),
  };
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function isSameTime(a: Date, b: Date): boolean {
  return a.getTime() === b.getTime();
}

/** "nov." → "nov": twelve of them only just fit on a phone. */
function withoutDot(text: string): string {
  return text.replace(/\.$/, "");
}
