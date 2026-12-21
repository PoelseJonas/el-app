import { Database } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { UsageWeek } from "@/components/features/consumption/usage-week";
import { PageHeader } from "@/components/layout/page-header";
import { Banner } from "@/components/ui/banner";
import type { ConsumptionSource } from "@/lib/domain/sources";
import {
  getConsumptionWeek,
  type ConsumptionWeek,
} from "@/lib/services/get-consumption-week";
import { getSavedConsumptionSource } from "../settings/get-saved-consumption-source";

/** "Forbrug": electricity use per day and hour for the last 7 days. */
export default async function UsagePage() {
  const t = await getTranslations("usage");
  const source = await getSavedConsumptionSource();
  const week = await loadConsumptionWeek(source);
  const isDemo = source.id === "demo";

  return (
    <>
      {isDemo && (
        <Banner title={t("demo.title")} icon={<Database />}>
          {t("demo.text")}
        </Banner>
      )}
      <PageHeader title={t("title")} />
      <UsageWeek week={week} />
    </>
  );
}

async function loadConsumptionWeek(
  source: ConsumptionSource,
): Promise<ConsumptionWeek> {
  // "Now" differs per request, so wait for the request before reading the clock.
  await connection();
  return getConsumptionWeek(source, new Date());
}
