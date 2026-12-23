// What the "Forbrug" page shows: the week from the chosen source, or demo data when the token
// has expired.

import type { ConsumptionSource } from "@/lib/domain/sources";
import {
  getConsumptionWeek,
  type ConsumptionWeek,
} from "./get-consumption-week";
import { loadUsage, type LoadedUsage } from "./load-usage";

export type UsageOverview = LoadedUsage<ConsumptionWeek>;

export function getUsageOverview(
  source: ConsumptionSource,
  demoSource: ConsumptionSource,
  now: Date,
): Promise<UsageOverview> {
  return loadUsage(source, demoSource, (from) => getConsumptionWeek(from, now));
}
