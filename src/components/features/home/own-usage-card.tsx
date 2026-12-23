import type { OwnUsage } from "@/lib/calc/own-usage";
import { OwnUsageTabs } from "./own-usage-tabs";
import { useOwnUsageViews } from "./use-own-usage-views";

/** The user's own use compared with what is normal for them: hours, days, weeks and months. */
export function OwnUsageCard({ usage, now }: { usage: OwnUsage; now: Date }) {
  // Only finished texts and heights reach the browser, not the consumption data itself.
  return <OwnUsageTabs views={useOwnUsageViews(usage, now)} />;
}
