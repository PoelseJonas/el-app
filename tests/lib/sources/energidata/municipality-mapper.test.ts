import { describe, expect, it } from "vitest";
import type { MunicipalityConsumption } from "@/lib/domain/municipality";
import { mapMunicipalityConsumption } from "@/lib/sources/energidata/municipality-mapper";
import { municipalityConsumptionResponseSchema } from "@/lib/sources/energidata/schemas";
// A real answer from 23.12.2026, cut down to 7 municipalities and 3 months (public statistics).
import fixture from "@tests/fixtures/energidata/private-consumption-heating-month.json";

const response = municipalityConsumptionResponseSchema.parse(fixture);

function find(
  consumption: MunicipalityConsumption[],
  municipalityCode: string,
  month: string,
) {
  return consumption.find(
    (entry) =>
      entry.municipalityCode === municipalityCode && entry.month === month,
  );
}

/** "house/electric" for each group, sorted. */
function groupNames(entry: MunicipalityConsumption | undefined) {
  return entry?.groups
    .map((group) => `${group.dwellingType}/${group.heating}`)
    .sort();
}

describe("mapMunicipalityConsumption", () => {
  it("gives the total for each kind of home", () => {
    // Arrange: Copenhagen has nothing merged in November 2026.
    const copenhagen = "101";

    // Act
    const consumption = mapMunicipalityConsumption(response);

    // Assert
    const entry = find(consumption, copenhagen, "2026-11");
    expect(entry?.municipality).toBe("København");
    expect(entry?.groups).toHaveLength(4);
    expect(entry?.groups).toEqual(
      expect.arrayContaining([
        {
          dwellingType: "apartment",
          heating: "other",
          consumptionKwh: 34915205.511,
        },
        {
          dwellingType: "house",
          heating: "electric",
          consumptionKwh: 695340.06,
        },
      ]),
    );
  });

  it.each([
    [
      "every group, when all housing is merged (Frederiksberg)",
      "147",
      "2026-11",
      [],
    ],
    [
      "only the heating whose housing is merged (Ballerup)",
      "151",
      "2026-11",
      ["apartment/other", "house/other"],
    ],
    [
      "groups that lack only a few hours (Køge)",
      "259",
      "2026-11",
      ["apartment/electric", "house/electric"],
    ],
    [
      "every group, when heating is merged for some hours (Vejle)",
      "630",
      "2026-01",
      [],
    ],
  ])("leaves out %s", (_name, municipalityCode, month, expected) => {
    // Arrange: `municipalityCode` and `month` pick a real case from the fixture.

    // Act
    const consumption = mapMunicipalityConsumption(response);

    // Assert
    const entry = find(consumption, municipalityCode, month);
    expect(groupNames(entry)).toEqual(expected);
  });

  it("keeps an entry for every municipality and month, also without groups", () => {
    // Arrange: 7 municipalities and 3 months.

    // Act
    const consumption = mapMunicipalityConsumption(response);

    // Assert
    expect(consumption).toHaveLength(21);
  });
});

describe("municipalityConsumptionResponseSchema", () => {
  it("refuses a category we do not know, instead of ignoring it", () => {
    // Arrange
    const [record] = fixture.records;
    const unknown = {
      records: [{ ...record, HousingCategory: "Ny kategori" }],
    };

    // Act
    const result = municipalityConsumptionResponseSchema.safeParse(unknown);

    // Assert
    expect(result.success).toBe(false);
  });
});
