import { describe, expect, it } from "vitest";
import { mapDwellingCounts } from "@/lib/sources/statbank/mapper";
import { dwellingsResponseSchema } from "@/lib/sources/statbank/schemas";
// A real answer for 6 municipalities and 3 larger areas from 23.12.2026 (public statistics).
import fixture from "@tests/fixtures/statbank/bol102.json";

const response = dwellingsResponseSchema.parse(fixture);

describe("mapDwellingCounts", () => {
  it("adds up homes with and without residents for each kind of home", () => {
    // Arrange: Copenhagen, added up by hand from the raw answer:
    // apartments, other = 296,181 + 8,562 + 491 with residents, 14,876 + 877 without;
    // houses, electric = 922 with residents, 35 without.
    const copenhagen = "101";

    // Act
    const counts = mapDwellingCounts(response);

    // Assert
    const inCopenhagen = counts.filter(
      (count) => count.municipalityCode === copenhagen,
    );
    expect(inCopenhagen).toHaveLength(4);
    expect(inCopenhagen).toEqual(
      expect.arrayContaining([
        {
          municipalityCode: copenhagen,
          year: 2026,
          dwellingType: "apartment",
          heating: "other",
          dwellingCount: 320_987,
        },
        {
          municipalityCode: copenhagen,
          year: 2026,
          dwellingType: "house",
          heating: "electric",
          dwellingCount: 957,
        },
      ]),
    );
  });

  it("leaves out regions and the whole country", () => {
    // Arrange: the answer also has "000", "084" and "01".

    // Act
    const counts = mapDwellingCounts(response);

    // Assert
    const codes = new Set(counts.map((count) => count.municipalityCode));
    expect([...codes].sort()).toEqual([
      "101",
      "147",
      "151",
      "201",
      "259",
      "825",
    ]);
  });

  it("gives no count when one of its numbers is missing", () => {
    // Arrange: every number in the answer is missing except the zeros.
    const { dataset } = response;
    const withGaps = {
      dataset: {
        ...dataset,
        value: dataset.value.map((value) => (value === 0 ? 0 : null)),
      },
    };

    // Act
    const counts = mapDwellingCounts(withGaps);

    // Assert
    expect(counts).toEqual([]);
  });
});
