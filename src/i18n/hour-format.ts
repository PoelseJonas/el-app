// How hours are written in the user's language and in Danish time (the time zone is set in
// request.ts). It lives here because both prices and consumption use it, and features must not
// import from each other.

import type { useFormatter, useTranslations } from "next-intl";
import { localHour } from "@/lib/utils/time";

type Formatter = ReturnType<typeof useFormatter>;
type TodayTranslations = ReturnType<typeof useTranslations<"today">>;

/**
 * Takes the formatter and texts as arguments instead of fetching them, so it works both with
 * hooks (useFormatter) and on the server (getFormatter).
 */
export function createHourFormat(format: Formatter, tToday: TodayTranslations) {
  // 24-hour clock in every language, as on Danish price sites (docs/design.md).
  const hour = (start: Date) =>
    format.dateTime(start, { hour: "2-digit", hourCycle: "h23" });

  // Counted on the clock, not as one hour later in time: when the clocks go back, the first
  // 02 hour is followed by another 02 and would otherwise read "kl. 02-02".
  const nextClockHour = (start: Date) =>
    format.number((localHour(start) + 1) % 24, { minimumIntegerDigits: 2 });

  return {
    /** "17" */
    hour,
    /** "kl. 17-18" */
    hourRange: (start: Date) =>
      tToday("hourRange", { from: hour(start), to: nextClockHour(start) }),
  };
}
