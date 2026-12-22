import { createFormatter, createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import { getEnergyFormat } from "@/components/features/prices/energy-format";
import da from "@/i18n/messages/da.json";

// next-intl/server only works inside a Next.js request, so the same formatter and texts are
// created directly here, in the time zone from src/i18n/request.ts.
vi.mock("next-intl/server", () => ({
  getFormatter: async () =>
    createFormatter({ locale: "da", timeZone: "Europe/Copenhagen" }),
  getTranslations: async (namespace: "units" | "today") =>
    createTranslator({ locale: "da", messages: da, namespace }),
}));

describe("getEnergyFormat: hourRange", () => {
  it.each([
    ["an ordinary hour", "2026-10-28T16:00:00Z", "kl. 17-18"],
    ["the last hour of the day", "2026-10-28T22:00:00Z", "kl. 23-00"],
    // 25.10.2026: the clocks go back from 03 to 02, so there are two hours from 02 to 03.
    ["the first 02 hour in autumn", "2026-10-25T00:00:00Z", "kl. 02-03"],
    ["the second 02 hour in autumn", "2026-10-25T01:00:00Z", "kl. 02-03"],
    // 29.03.2026: the clocks go from 02 to 03, so the hour from 01 ends at 02.
    [
      "the hour before the skipped one in spring",
      "2026-03-29T00:00:00Z",
      "kl. 01-02",
    ],
  ])("counts the end on the clock for %s", async (_name, start, expected) => {
    // Arrange
    const format = await getEnergyFormat();

    // Act
    const range = format.hourRange(new Date(start));

    // Assert
    expect(range).toBe(expected);
  });
});

describe("getEnergyFormat: price and co2", () => {
  it("shows a price with two decimals and its unit", async () => {
    // Arrange
    const format = await getEnergyFormat();

    // Act
    const price = format.price(1.1);

    // Assert
    expect(price).toBe("1,10 kr./kWh");
  });

  it("shows CO2 in whole grams with its unit", async () => {
    // Arrange
    const format = await getEnergyFormat();

    // Act
    const co2 = format.co2(156.6);

    // Assert
    expect(co2).toBe("157 g CO2/kWh");
  });
});
