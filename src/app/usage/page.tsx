import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { DemoBanner } from "@/components/features/consumption/demo-banner";
import { UsageWeek } from "@/components/features/consumption/usage-week";
import { PageHeader } from "@/components/layout/page-header";
import { StatusMessage } from "@/components/ui/status-message";
import {
  getUsageOverview,
  type UsageOverview,
} from "@/lib/services/get-usage-overview";
import { consumptionSources } from "@/lib/sources";
import { getSavedConsumptionSource } from "../settings/get-saved-consumption-source";

/** "Forbrug": electricity use per day and hour for the last 7 days. */
export default async function UsagePage() {
  const t = await getTranslations("usage");
  const usage = await loadUsageOverview();

  if (usage.status === "noMeter") {
    return (
      <>
        <PageHeader title={t("title")} />
        <StatusMessage kind="empty" title={t("noMeter.title")}>
          {t("noMeter.text")}
        </StatusMessage>
      </>
    );
  }

  if (usage.status === "noMeterAccess") {
    const { electricityMeterCount } = usage;
    const hasMoreMeters = electricityMeterCount > 1;

    return (
      <>
        <PageHeader title={t("title")} />
        <StatusMessage kind="error" title={t("noMeterAccess.title")}>
          {t("noMeterAccess.text")}
          {hasMoreMeters && (
            <span className="mt-2 block">
              {t("noMeterAccess.severalMeters", {
                count: electricityMeterCount,
              })}
            </span>
          )}
        </StatusMessage>
      </>
    );
  }

  const { week, demoReason } = usage;

  return (
    <>
      {demoReason && <DemoBanner reason={demoReason} />}
      <PageHeader title={t("title")} />
      <UsageWeek week={week} />
    </>
  );
}

async function loadUsageOverview(): Promise<UsageOverview> {
  // "Now" differs per request, so wait for the request before reading the clock.
  await connection();
  const source = await getSavedConsumptionSource();

  return getUsageOverview(source, consumptionSources.demo, new Date());
}
