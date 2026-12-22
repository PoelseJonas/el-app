// Which consumption source to use, from the registry in src/lib/sources/index.ts and the choice
// saved in settings. The registry is passed in, so this does not know the concrete sources.

import type { ConsumptionSource } from "@/lib/domain/sources";

/** Sources by id, in order of preference. Undefined means "not set up", e.g. no token. */
export type ConsumptionSources = Record<string, ConsumptionSource | undefined>;

/**
 * The saved source, or the first available one when nothing usable is saved. A cookie can be old
 * or edited by hand, so an unknown or unavailable id is expected and not an error.
 */
export function chooseConsumptionSource(
  sources: ConsumptionSources,
  savedId: string | undefined,
): ConsumptionSource {
  const available = availableSources(sources);
  return available.find((source) => source.id === savedId) ?? available[0];
}

/** Ids of the sources that can be chosen now. */
export function availableSourceIds(sources: ConsumptionSources): string[] {
  return availableSources(sources).map((source) => source.id);
}

function availableSources(sources: ConsumptionSources): ConsumptionSource[] {
  return Object.values(sources).filter((source) => source !== undefined);
}
