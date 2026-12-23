import { describe, expect, it } from "vitest";
import {
  averageKwhPerHome,
  latestFullMonth,
  type HomeKind,
} from "@/lib/calc/municipality";
import type {
  DwellingCount,
  MunicipalityConsumption,
} from "@/lib/domain/municipality";

// #region Test data

const apartment: HomeKind = {
  municipalityCode: "101",
  dwellingType: "apartment",
  heating: "other",
};

/** Copenhagen in November: 50,000 kWh in apartments without electric heating. */
const november: MunicipalityConsumption = {
  municipalityCode: "101",
  municipality: "København",
  month: "2026-11",
  groups: [
    { dwellingType: "apartment", heating: "other", consumptionKwh: 50_000 },
  ],
};

function homes(count: number, kind: HomeKind = apartment): DwellingCount {
  return { ...kind, year: 2026, dwellingCount: count };
}

/** One entry without groups for each of the first `count` municipalities. */
function publishedMonth(month: string, count = 98): MunicipalityConsumption[] {
  return Array.from({ length: count }, (_, index) => ({
    municipalityCode: String(101 + index),
    municipality: `Municipality ${index}`,
    month,
    groups: [],
  }));
}

// #endregion

describe("averageKwhPerHome", () => {
  it("divides the group's total by its number of homes", () => {
    // Arrange
    const counts = [homes(500)];

    // Act
    const average = averageKwhPerHome([november], counts, apartment, "2026-11");

    // Assert
    expect(average).toBe(100);
  });

  it.each<[string, HomeKind, string]>([
    [
      "another municipality",
      { ...apartment, municipalityCode: "147" },
      "2026-11",
    ],
    [
      "another dwelling type",
      { ...apartment, dwellingType: "house" },
      "2026-11",
    ],
    ["another heating", { ...apartment, heating: "electric" }, "2026-11"],
    ["another month", apartment, "2026-10"],
  ])("gives no value for %s without consumption", (_name, kind, month) => {
    // Arrange: the homes are known, so only the consumption is missing.
    const counts = [homes(500), homes(500, kind)];

    // Act
    const average = averageKwhPerHome([november], counts, kind, month);

    // Assert
    expect(average).toBeUndefined();
  });

  it.each<[string, DwellingCount[]]>([
    ["is unknown", []],
    ["is 0", [homes(0)]],
    [
      "is only known for other groups",
      [
        homes(500, { ...apartment, municipalityCode: "147" }),
        homes(500, { ...apartment, dwellingType: "house" }),
        homes(500, { ...apartment, heating: "electric" }),
      ],
    ],
  ])("gives no value when the number of homes %s", (_name, counts) => {
    // Arrange: `counts` does not have a usable number.

    // Act
    const average = averageKwhPerHome([november], counts, apartment, "2026-11");

    // Assert
    expect(average).toBeUndefined();
  });

  it.each([
    ["no value for apartments", "apartment", undefined],
    ["a value for houses", "house", 100],
  ] as const)(
    "gives %s with electric heating",
    (_name, dwellingType, expected) => {
      // Arrange: both the consumption and the number of homes are known.
      const kind: HomeKind = {
        ...apartment,
        dwellingType,
        heating: "electric",
      };
      const consumption = [
        {
          ...november,
          groups: [
            { dwellingType, heating: kind.heating, consumptionKwh: 50_000 },
          ],
        },
      ];

      // Act
      const average = averageKwhPerHome(
        consumption,
        [homes(500, kind)],
        kind,
        "2026-11",
      );

      // Assert
      expect(average).toBe(expected);
    },
  );
});

describe("latestFullMonth", () => {
  const now = new Date("2026-12-23T12:00:00Z");

  it("gives the newest month, whatever the order", () => {
    // Arrange
    const consumption = [
      ...publishedMonth("2026-11"),
      ...publishedMonth("2026-09"),
      ...publishedMonth("2026-10"),
    ];

    // Act
    const month = latestFullMonth(consumption, now);

    // Assert
    expect(month).toBe("2026-11");
  });

  it("skips a month where some municipalities are missing", () => {
    // Arrange
    const consumption = [
      ...publishedMonth("2026-10"),
      ...publishedMonth("2026-11", 97),
    ];

    // Act
    const month = latestFullMonth(consumption, now);

    // Assert
    expect(month).toBe("2026-10");
  });

  it.each([
    ["is not over in Denmark", "2026-11-30T22:59:00Z", "2026-10"],
    ["is over in Denmark but not in UTC", "2026-11-30T23:00:00Z", "2026-11"],
  ])("knows that the month %s", (_name, instant, expected) => {
    // Arrange
    const consumption = [
      ...publishedMonth("2026-10"),
      ...publishedMonth("2026-11"),
    ];

    // Act
    const month = latestFullMonth(consumption, new Date(instant));

    // Assert
    expect(month).toBe(expected);
  });

  it("gives nothing when no month is complete", () => {
    // Arrange
    const consumption = publishedMonth("2026-11", 97);

    // Act
    const month = latestFullMonth(consumption, now);

    // Assert
    expect(month).toBeUndefined();
  });
});
