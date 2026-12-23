import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { DemoBanner } from "@/components/features/consumption/demo-banner";
import { MeterProblemMessage } from "@/components/features/consumption/meter-problem-message";
import { UsageOverview } from "@/components/features/consumption/usage-overview";
import { PageHeader } from "@/components/layout/page-header";
import { getEnv } from "@/lib/config/env";
import { getUsagePeriods } from "@/lib/services/get-usage-periods";
import { consumptionSources } from "@/lib/sources";
import {
  cachedCo2Source,
  cachedPriceSource,
  isHistoryLoading,
} from "../cached-sources";
import { RefreshWhileLoading } from "../refresh-while-loading";
import { getSavedConsumptionSource } from "../settings/get-saved-consumption-source";

/** "Forbrug": electricity use, cost and CO2 per hour, day, week and month. */
export default async function UsagePage() {
  const t = await getTranslations("usage");
  // "Now" differs per request, so wait for the request before reading the clock.
  await connection();
  const now = new Date();
  const loaded = await loadUsagePeriods(now);

  if (loaded.status !== "ready") {
    return (
      <>
        <PageHeader title={t("title")} />
        <MeterProblemMessage problem={loaded} />
      </>
    );
  }

  const { usage, demoReason } = loaded;

  return (
    <>
      {demoReason && <DemoBanner reason={demoReason} />}
      <PageHeader title={t("title")} />
      <UsageOverview usage={usage} now={now} />
      {isHistoryLoading() && <RefreshWhileLoading />}
    </>
  );
}

async function loadUsagePeriods(now: Date) {
  return getUsagePeriods(
    {
      consumptionSource: await getSavedConsumptionSource(),
      demoSource: consumptionSources.demo,
      priceSource: cachedPriceSource,
      co2Source: cachedCo2Source,
    },
    getEnv().PRICE_AREA,
    now,
  );
}
