// Turns PrivateConsumptionHeatingMonth into the app's own types, and leaves out every group whose
// consumption is not complete.
//
// Energinet hides an hour that could reveal a home by moving it to a merged category. The normal
// rows are still there, but too low: in November 2026 Køge's "Ukendt" row was exactly the 3 hours
// its other rows lacked (checked against PrivateConsumptionHeatingHour, 23.12.2026).

import type {
  DwellingType,
  GroupConsumption,
  HeatingType,
  MunicipalityConsumption,
} from "@/lib/domain/municipality";
import type { MunicipalityConsumptionResponse } from "./schemas";

type ConsumptionRecord = MunicipalityConsumptionResponse["records"][number];

const DWELLING_TYPES: Partial<
  Record<ConsumptionRecord["HousingCategory"], DwellingType>
> = {
  "Parcel- og rækkehuse": "house",
  Etageejendom: "apartment",
};

const HEATING_TYPES: Partial<
  Record<ConsumptionRecord["HeatingCategory"], HeatingType>
> = {
  "Elvarme eller varmepumpe": "electric",
  Andet: "other",
};

const MERGED_HOUSING = "Ukendt";
const MERGED_HEATING = "-";

// #region Public API

/** One entry per municipality and month, also when none of its groups are complete. */
export function mapMunicipalityConsumption(
  response: MunicipalityConsumptionResponse,
): MunicipalityConsumption[] {
  const recordsByMunicipalityAndMonth = Map.groupBy(
    response.records,
    (record) => `${record.MunicipalityCode}/${record.Month}`,
  );
  return [...recordsByMunicipalityAndMonth.values()].map(
    toMunicipalityConsumption,
  );
}

// #endregion

// #region Helpers

function toMunicipalityConsumption(
  records: ConsumptionRecord[],
): MunicipalityConsumption {
  const [first] = records;
  return {
    municipalityCode: String(first.MunicipalityCode),
    municipality: first.Municipality,
    month: first.Month.slice(0, "2026-11".length),
    groups: records.flatMap((record) =>
      isComplete(record, records) ? toGroup(record) : [],
    ),
  };
}

/** False when some of the record's hours can be in a merged record instead. */
function isComplete(
  { HeatingCategory }: ConsumptionRecord,
  sameMunicipality: ConsumptionRecord[],
): boolean {
  return !sameMunicipality.some(
    (other) =>
      other.HeatingCategory === MERGED_HEATING ||
      (other.HousingCategory === MERGED_HOUSING &&
        other.HeatingCategory === HeatingCategory),
  );
}

/** Empty for categories the app does not compare, such as holiday homes. */
function toGroup(record: ConsumptionRecord): GroupConsumption[] {
  const dwellingType = DWELLING_TYPES[record.HousingCategory];
  const heating = HEATING_TYPES[record.HeatingCategory];
  if (!dwellingType || !heating) return [];
  return [{ dwellingType, heating, consumptionKwh: record.ConsumptionkWh }];
}

// #endregion
