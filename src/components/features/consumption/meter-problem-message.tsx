import { useTranslations } from "next-intl";
import { StatusMessage } from "@/components/ui/status-message";
import type { MeterProblem } from "@/lib/services/load-usage";

/** Says why there is no consumption, and what to do. No "try again": waiting does not help. */
export function MeterProblemMessage({ problem }: { problem: MeterProblem }) {
  const t = useTranslations("usage");

  if (problem.status === "noMeter") {
    return (
      <StatusMessage kind="empty" title={t("noMeter.title")}>
        {t("noMeter.text")}
      </StatusMessage>
    );
  }

  const { electricityMeterCount } = problem;
  const hasMoreMeters = electricityMeterCount > 1;
  return (
    <StatusMessage kind="error" title={t("noMeterAccess.title")}>
      {t("noMeterAccess.text")}
      {hasMoreMeters && (
        <span className="mt-2 block">
          {t("noMeterAccess.severalMeters", { count: electricityMeterCount })}
        </span>
      )}
    </StatusMessage>
  );
}
