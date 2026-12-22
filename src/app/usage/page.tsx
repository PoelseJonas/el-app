import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { DemoBanner } from "@/components/features/consumption/demo-banner";
import { UsageWeek } from "@/components/features/consumption/usage-week";
import { PageHeader } from "@/components/layout/page-header";
import {
  getUsageOverview,
  type UsageOverview,
} from "@/lib/services/get-usage-overview";
import { consumptionSources } from "@/lib/sources";
import { getSavedConsumptionSource } from "../settings/get-saved-consumption-source";

/** "Forbrug": electricity use per day and hour for the last 7 days. */
export default async function UsagePage() {
  const t = await getTranslations("usage");
  const { week, demoReason } = await loadUsageOverview();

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
