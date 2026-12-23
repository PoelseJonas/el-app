import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import { BestHoursSection } from "@/components/features/prices/best-hours-section";
import { DayCharts } from "@/components/features/prices/day-charts";
import { NowSummary } from "@/components/features/prices/now-summary";
import { getEnv } from "@/lib/config/env";
import {
  getDayOverview,
  type DayOverview,
} from "@/lib/services/get-day-overview";
import { dayRange } from "@/lib/utils/time";
import { cachedCo2Source, cachedPriceSource } from "../cached-sources";
import { OwnUsageSection } from "./own-usage-section";
import { OwnUsageSkeleton } from "./own-usage-skeleton";

// #region Page

/** The user's own use first. Then "I dag": price and CO2 now, the best hours, and every hour. */
export default async function TodayPage() {
  const t = await getTranslations("today");
  const tNav = await getTranslations("nav");
  const overview = await loadTodayOverview();
  const hasData = overview.hours.length > 0;

  return (
    <>
      {/* Not on the screen: the menu already says it, and the card is first. */}
      <h1 className="sr-only">{tNav("home")}</h1>
      {/* On its own, so slow or missing consumption does not hold back the prices. */}
      <Suspense fallback={<OwnUsageSkeleton />}>
        <OwnUsageSection />
      </Suspense>
      <h2 className="mb-4 text-large-title">{t("title")}</h2>
      {hasData ? (
        <TodayContent overview={overview} />
      ) : (
        <p className="text-body text-muted-foreground">{t("noData")}</p>
      )}
    </>
  );
}

function TodayContent({ overview }: { overview: DayOverview }) {
  return (
    <div className="flex flex-col gap-8">
      {overview.currentHour && <NowSummary hour={overview.currentHour} />}
      <BestHoursSection
        cheapestHours={overview.cheapestHours}
        greenestHours={overview.greenestHours}
      />
      <DayCharts hours={overview.hours} currentHour={overview.currentHour} />
    </div>
  );
}

// #endregion

// #region Data

async function loadTodayOverview(): Promise<DayOverview> {
  // "Now" differs per request, so wait for the request before reading the clock.
  await connection();
  const now = new Date();

  return getDayOverview(
    { priceSource: cachedPriceSource, co2Source: cachedCo2Source },
    getEnv().PRICE_AREA,
    dayRange(now),
    now,
  );
}

// #endregion
