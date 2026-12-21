import { cookies } from "next/headers";
import type { ConsumptionSource } from "@/lib/domain/sources";
import { chooseConsumptionSource } from "@/lib/services/choose-consumption-source";
import { consumptionSources } from "@/lib/sources";

/** Holds only the id of the chosen source, never a token. */
export const consumptionSourceCookieName = "CONSUMPTION_SOURCE";

/** The source chosen in settings, or the default. Server only: reads the cookie. */
export async function getSavedConsumptionSource(): Promise<ConsumptionSource> {
  const savedId = (await cookies()).get(consumptionSourceCookieName)?.value;
  return chooseConsumptionSource(consumptionSources, savedId);
}
