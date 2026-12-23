import type { ConsumptionSource } from "@/lib/domain/sources";
import type { MeteringPoint } from "@/lib/domain/types";

/** The first one is the meter the app shows. */
export async function getElectricityMeters(
  source: ConsumptionSource,
): Promise<MeteringPoint[]> {
  const meters = await source.getMeteringPoints();
  return meters.filter((meter) => meter.consumptionType === "electricity");
}
