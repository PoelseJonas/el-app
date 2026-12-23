import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { DemoBanner } from "@/components/features/consumption/demo-banner";
import { MeterProblemMessage } from "@/components/features/consumption/meter-problem-message";
import { OwnUsageCard } from "@/components/features/home/own-usage-card";
import { StatusMessage } from "@/components/ui/status-message";
import { getEnv } from "@/lib/config/env";
import {
  getOwnUsage,
  type OwnUsageHistory,
} from "@/lib/services/get-own-usage";
import type { LoadedUsage } from "@/lib/services/load-usage";
import { consumptionSources } from "@/lib/sources";
import { cachedPriceSource, isHistoryLoading } from "../cached-sources";
import { RefreshWhileLoading } from "../refresh-while-loading";
import { getSavedConsumptionSource } from "../settings/get-saved-consumption-source";
import { RetryButton } from "./retry-button";

/** The top of the front page: the user's own use, or why it cannot be shown. */
export async function OwnUsageSection() {
  // "Now" differs per request, so wait for the request before reading the clock.
  await connection();
  const now = new Date();
  const loaded = await loadOwnUsage(now);

  return (
    <div className="mb-8">
      <OwnUsageContent loaded={loaded} now={now} />
      {isHistoryLoading() && <RefreshWhileLoading />}
    </div>
  );
}

// #region Content

type Loaded = LoadedUsage<OwnUsageHistory> | { status: "failed" };

async function OwnUsageContent({
  loaded,
  now,
}: {
  loaded: Loaded;
  now: Date;
}): Promise<ReactNode> {
  const t = await getTranslations("usage");

  if (loaded.status === "failed") {
    return (
      <StatusMessage
        kind="error"
        title={t("error.title")}
        action={<RetryButton />}
      >
        {t("error.text")}
      </StatusMessage>
    );
  }
  if (loaded.status !== "ready")
    return <MeterProblemMessage problem={loaded} />;

  const { usage } = loaded.usage;
  return (
    <>
      {loaded.demoReason && <DemoBanner reason={loaded.demoReason} isShort />}
      {usage ? (
        <OwnUsageCard usage={usage} now={now} />
      ) : (
        <StatusMessage kind="empty" title={t("empty.title")}>
          {t("delayNote")}
        </StatusMessage>
      )}
    </>
  );
}

// #endregion

// #region Data

/** An error stays in this section: the prices below are still right. */
async function loadOwnUsage(now: Date): Promise<Loaded> {
  const consumptionSource = await getSavedConsumptionSource();

  try {
    return await getOwnUsage(
      {
        consumptionSource,
        demoSource: consumptionSources.demo,
        priceSource: cachedPriceSource,
      },
      getEnv().PRICE_AREA,
      now,
    );
  } catch (error) {
    // The sources' errors name the endpoint and the status, never a token or personal data.
    console.error("Own usage could not be loaded:", errorMessage(error));
    return { status: "failed" };
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "unknown error";
}

// #endregion
