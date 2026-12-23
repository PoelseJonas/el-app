// Turns the validated BOL102 answer into the app's own types.

import type {
  DwellingCount,
  DwellingType,
  HeatingType,
} from "@/lib/domain/municipality";
import { HEATING_CODES, RESIDENT_CODES, USE_CODES } from "./categories";
import type { DwellingsResponse } from "./schemas";

type Dataset = DwellingsResponse["dataset"];

/** A code for each dimension, e.g. { AMT: "101", BEBO: "1000", ... }. */
type Cell = Record<string, string>;

const DWELLING_TYPES: DwellingType[] = ["house", "apartment"];
const HEATING_TYPES: HeatingType[] = ["electric", "other"];

// #region Public API

/** Up to four groups per municipality. A group is left out when one of its numbers is missing. */
export function mapDwellingCounts({
  dataset,
}: DwellingsResponse): DwellingCount[] {
  const [year] = codesOf(dataset, "Tid");
  const municipalityCodes = codesOf(dataset, "AMT").filter(isMunicipality);

  return municipalityCodes.flatMap((municipalityCode) =>
    DWELLING_TYPES.flatMap((dwellingType) =>
      HEATING_TYPES.flatMap((heating) => {
        const cells = cellsFor(municipalityCode, year, dwellingType, heating);
        const dwellingCount = sum(cells.map((cell) => valueAt(dataset, cell)));
        if (dwellingCount === undefined) return [];
        return [
          {
            municipalityCode,
            year: Number(year),
            dwellingType,
            heating,
            dwellingCount,
          },
        ];
      }),
    ),
  );
}

// #endregion

// #region Helpers

/** "101" to "860". Regions and the whole country start with 0 in the same list. */
function isMunicipality(areaCode: string): boolean {
  return /^[1-9]\d{2}$/.test(areaCode);
}

/** Every combination of codes that makes up one group. */
function cellsFor(
  municipalityCode: string,
  year: string,
  dwellingType: DwellingType,
  heating: HeatingType,
): Cell[] {
  return RESIDENT_CODES.flatMap((residents) =>
    USE_CODES[dwellingType].flatMap((use) =>
      HEATING_CODES[heating].map((heatingCode) => ({
        AMT: municipalityCode,
        BEBO: residents,
        ANVENDELSE: use,
        OPVARMNING: heatingCode,
        Tid: year,
      })),
    ),
  );
}

type CodeDimension = Exclude<keyof Dataset["dimension"], "id" | "size">;

function codesOf(dataset: Dataset, dimension: CodeDimension): string[] {
  return Object.keys(dataset.dimension[dimension].category.index);
}

function valueAt(
  { dimension, value }: Dataset,
  cell: Cell,
): number | undefined {
  let position = 0;
  for (const [order, name] of dimension.id.entries()) {
    const index = positionOf(dimension, name, cell);
    if (index === undefined) return undefined;
    position = position * dimension.size[order] + index;
  }
  return value[position] ?? undefined;
}

/** ContentsCode is not in our schema: it has one value, "number of dwellings". */
function positionOf(
  dimension: Dataset["dimension"],
  name: string,
  cell: Cell,
): number | undefined {
  if (name === "ContentsCode") return 0;
  return dimension[name as CodeDimension]?.category.index[cell[name]];
}

/** Undefined when one of the numbers is missing: a partial count would make the average too high. */
function sum(values: (number | undefined)[]): number | undefined {
  let total = 0;
  for (const value of values) {
    if (value === undefined) return undefined;
    total += value;
  }
  return total;
}

// #endregion
