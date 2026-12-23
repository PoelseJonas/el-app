import { useTranslations } from "next-intl";
import { StatusMessage } from "@/components/ui/status-message";
import type { UsageHistory } from "@/lib/services/get-usage-periods";
import { UsageFigure } from "./usage-figure";
import { useUsageViews } from "./use-usage-views";

/** The user's use in kWh, DKK and CO2, or why there is none. */
export function UsageOverview({
  usage: { periods, electricityMeterCount },
  now,
}: {
  usage: UsageHistory;
  now: Date;
}) {
  const t = useTranslations("usage");

  return (
    <div className="flex flex-col gap-3">
      {/* Also without data: one of the other meters may have some. */}
      {electricityMeterCount > 1 && (
        <p className="text-subheadline text-muted-foreground">
          {t("severalMeters", { count: electricityMeterCount })}
        </p>
      )}
      {periods ? (
        <Figure periods={periods} now={now} />
      ) : (
        <StatusMessage kind="empty" title={t("empty.title")}>
          {t("delayNote")}
        </StatusMessage>
      )}
    </div>
  );
}

function Figure({
  periods,
  now,
}: {
  periods: NonNullable<UsageHistory["periods"]>;
  now: Date;
}) {
  const t = useTranslations("usage");
  // Only finished texts and heights reach the browser, not the consumption data itself.
  const views = useUsageViews(periods, now);

  return (
    <>
      <UsageFigure views={views} />
      <p className="px-1 text-footnote text-muted-foreground">
        {t("spotPriceOnly")}
      </p>
    </>
  );
}
