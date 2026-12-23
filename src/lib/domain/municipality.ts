// Types and sources for comparing a home with the average home of the same kind in its
// municipality. Public statistics, so the same sources are used with demo data.

/** A calendar month in Danish time, e.g. "2026-11". Sorts in time order as text. */
export type CalendarMonth = string;

export type DwellingType = "apartment" | "house";

/** What mainly heats the home. "electric" is electric heating or a heat pump. */
export type HeatingType = "electric" | "other";

/** The homes that are compared with each other. */
export interface HomeGroup {
  dwellingType: DwellingType;
  heating: HeatingType;
}

/** What all homes in a group used together in one month. */
export interface GroupConsumption extends HomeGroup {
  consumptionKwh: number;
}

/** One municipality's electricity consumption in one month. */
export interface MunicipalityConsumption {
  /** Three digits, e.g. "101" for Copenhagen. */
  municipalityCode: string;
  /** Danish name from the source, e.g. "København". */
  municipality: string;
  month: CalendarMonth;
  /** Only groups with their whole consumption. Left out when the source has merged some of it. */
  groups: GroupConsumption[];
}

/** How many homes a municipality has of one group, both lived in and empty. */
export interface DwellingCount extends HomeGroup {
  municipalityCode: string;
  /** Counted on 1 January of this year. */
  year: number;
  dwellingCount: number;
}

export interface MunicipalityConsumptionSource {
  /** Every municipality for the last 12 months. The newest can be missing: it arrives late. */
  getMunicipalityConsumption(): Promise<MunicipalityConsumption[]>;
}

export interface DwellingCountSource {
  /** Every municipality, from the newest yearly count. */
  getDwellingCounts(): Promise<DwellingCount[]>;
}
