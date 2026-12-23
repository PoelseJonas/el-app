// Which BOL102 codes make up each group of homes. Both BOL102 and Energinet's housing and heating
// categories are built on the codes in BBR, the Danish building register (checked 23.12.2026):
// - Use: Danmarks Statistik's documentation of "Boligopgørelsen" and the comment on
//   HousingCategory in Energinet's metadata for PrivateConsumptionHeatingMonth.
// - Heating: "Varmepumpe" and "Elvarme" are BBR's installation codes 5 and 7, the two in Energinet's
//   "Elvarme eller varmepumpe". "Uoplyst" is gas radiators, no installation and unknown, which
//   Energinet counts as "Andet". See Danmarks Statistik's TIMES variable OPVARMNINGFH.

import type { DwellingType, HeatingType } from "@/lib/domain/municipality";

export const USE_CODES: Record<DwellingType, string[]> = {
  // Detached houses and farmhouses; terraced, linked and semi-detached houses.
  house: ["125", "130"],
  // Multi-dwelling houses, student hostels, residential institutions.
  apartment: ["140", "150", "160"],
};

export const HEATING_CODES: Record<HeatingType, string[]> = {
  // Heat pump, electric heating.
  electric: ["VP", "ELV"],
  // District heating, central heating (oil, natural gas, other), stoves, not stated.
  other: ["FJ", "CO", "CN", "CA", "OV", "UOPL"],
};

/**
 * Homes with and without registered residents. Energinet's totals are not limited to homes that
 * are lived in, so empty homes are counted too. Holiday homes (5000) are a category of their own.
 */
export const RESIDENT_CODES = ["1000", "2000"];
