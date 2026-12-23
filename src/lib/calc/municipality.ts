// The average home in a municipality, to compare the user's electricity use with. A value is only
// given when both the consumption and the number of homes are known for exactly that group.

import type {
  CalendarMonth,
  DwellingCount,
  HomeGroup,
  MunicipalityConsumption,
} from "@/lib/domain/municipality";
import { DANISH_TIME_ZONE } from "@/lib/utils/time";

/** Energinet's metadata: "Each of the 98 Danish municipalities has a unique code". */
const MUNICIPALITY_COUNT = 98;

// #region Public API

/** Which average to find: a municipality and a kind of home. */
export interface HomeKind extends HomeGroup {
  municipalityCode: string;
}

/**
 * Average kWh per home in `month`: the group's total divided by its number of homes. Undefined
 * when the month, the municipality or the group is unknown, and for apartments with electric heating.
 */
export function averageKwhPerHome(
  consumption: MunicipalityConsumption[],
  dwellingCounts: DwellingCount[],
  home: HomeKind,
  month: CalendarMonth,
): number | undefined {
  if (isTooUncertain(home)) return undefined;

  const total = consumption
    .find((entry) => isSameMunicipality(entry, home) && entry.month === month)
    ?.groups.find((group) => isSameGroup(group, home));
  const homes = dwellingCounts.find(
    (count) => isSameMunicipality(count, home) && isSameGroup(count, home),
  );

  if (!total || !homes || homes.dwellingCount === 0) return undefined;
  return total.consumptionKwh / homes.dwellingCount;
}

/**
 * The newest month that is over in Danish time and has data for all 98 municipalities. A month is
 * published 9-15 days after it ends. Undefined when there is no such month.
 */
export function latestFullMonth(
  consumption: MunicipalityConsumption[],
  now: Date,
): CalendarMonth | undefined {
  const currentMonth = danishMonth(now);
  const entriesByMonth = Map.groupBy(consumption, (entry) => entry.month);

  return [...entriesByMonth]
    .filter(([month]) => month < currentMonth)
    .filter(([, entries]) => coversAllMunicipalities(entries))
    .map(([month]) => month)
    .sort()
    .at(-1);
}

// #endregion

// #region Helpers

/**
 * Apartments with electric heating or a heat pump: many municipalities have under 100 of them, and
 * the average swung from 145 to 787 kWh in November 2026. The owner's choice is to show nothing.
 */
function isTooUncertain({ dwellingType, heating }: HomeGroup): boolean {
  return dwellingType === "apartment" && heating === "electric";
}

function isSameMunicipality(
  a: { municipalityCode: string },
  b: { municipalityCode: string },
): boolean {
  return a.municipalityCode === b.municipalityCode;
}

function isSameGroup(a: HomeGroup, b: HomeGroup): boolean {
  return a.dwellingType === b.dwellingType && a.heating === b.heating;
}

function coversAllMunicipalities(entries: MunicipalityConsumption[]): boolean {
  const codes = new Set(entries.map((entry) => entry.municipalityCode));
  return codes.size === MUNICIPALITY_COUNT;
}

/** "2026-12". Swedish formatting happens to be the ISO date format. */
function danishMonth(instant: Date): CalendarMonth {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: DANISH_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
  }).format(instant);
}

// #endregion
