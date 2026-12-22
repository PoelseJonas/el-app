// Formatting for consumption, days and hours in the user's language and in Danish time
// (the time zone is set in src/i18n/request.ts). A hook, unlike getEnergyFormat() for prices,
// so the components that use it are not async and can be rendered directly in tests.

import { useFormatter, useTranslations } from "next-intl";
import type { DateRange } from "@/lib/domain/types";
import { localHour } from "@/lib/utils/time";

export type ConsumptionFormat = ReturnType<typeof useConsumptionFormat>;

export function useConsumptionFormat() {
  const format = useFormatter();
  const tUnits = useTranslations("units");
  const tToday = useTranslations("today");

  const kwh = (consumptionKwh: number, decimals: number) =>
    tUnits("kwh", {
      value: format.number(consumptionKwh, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }),
    });
  // 24-hour clock in every language, as on the front page.
  const hour = (start: Date) =>
    format.dateTime(start, { hour: "2-digit", hourCycle: "h23" });

  // Counted on the clock, not as one hour later in time: when the clocks go back, the first
  // 02 hour is followed by another 02 and would otherwise read "kl. 02-02".
  const nextClockHour = (start: Date) =>
    format.number((localHour(start) + 1) % 24, { minimumIntegerDigits: 2 });

  return {
    /** "0,25 kWh": single hours are small, so they need 2 decimals. */
    hourKwh: (consumptionKwh: number) => kwh(consumptionKwh, 2),
    /** "10,5 kWh" for a day or longer. */
    totalKwh: (consumptionKwh: number) => kwh(consumptionKwh, 1),
    /** "17" */
    hour,
    /** "kl. 17-18" */
    hourRange: (start: Date) =>
      tToday("hourRange", { from: hour(start), to: nextClockHour(start) }),
    /** "man." */
    weekday: (day: Date) => format.dateTime(day, { weekday: "short" }),
    /** "mandag 26. okt." */
    day: (day: Date) =>
      format.dateTime(day, { weekday: "long", day: "numeric", month: "short" }),
    /** "20.–26. okt." */
    period: ({ start, end }: DateRange) =>
      format.dateTimeRange(start, lastMomentBefore(end), {
        day: "numeric",
        month: "short",
      }),
  };
}

/** A range's end is not included, so midnight after the last day must not show as a new day. */
function lastMomentBefore(end: Date): Date {
  return new Date(end.getTime() - 1);
}
