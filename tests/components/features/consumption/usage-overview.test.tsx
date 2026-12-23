import { fireEvent, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it } from "vitest";
import { UsageOverview } from "@/components/features/consumption/usage-overview";
import type { Locale } from "@/i18n/config";
import { usagePeriods } from "@/lib/calc/usage-periods";
import type { HourlyUsage } from "@/lib/domain/types";
import { dayRange, hourStartsIn, monthRange } from "@/lib/utils/time";
import { renderWithIntl } from "@tests/helpers/render-with-intl";

// #region Test data

/** A Wednesday. */
const now = new Date("2026-12-23T08:00:00Z");
const history = { start: monthRange(now, -13).start, end: dayRange(now).start };

/** 0.5 kWh, 0.75 DKK and 50 g CO2 in every hour, unless `change` says otherwise. */
function hours(
  change: (
    hour: HourlyUsage,
    hoursBack: number,
  ) => Partial<HourlyUsage> = () => ({}),
): HourlyUsage[] {
  const starts = hourStartsIn(history);
  return starts.map((start, index) => {
    const hour = { start, consumptionKwh: 0.5, costDkk: 0.75, co2Gram: 50 };
    return { ...hour, ...change(hour, starts.length - index) };
  });
}

function renderUsage(usage: HourlyUsage[], locale?: Locale, meterCount = 1) {
  return renderWithIntl(
    <UsageOverview
      usage={{
        periods: usagePeriods(usage, now),
        electricityMeterCount: meterCount,
      }}
      now={now}
    />,
    locale,
  );
}

const press = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const chart = () => screen.getByRole("slider");
const shownText = () => chart().getAttribute("aria-valuetext");

// jsdom has no pointer capture and no layout: the chart is 240 wide here.
beforeAll(() => {
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.hasPointerCapture = () => true;
  Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 240, 200);
});

// #endregion

describe("UsageOverview", () => {
  it("shows yesterday in DKK first, with kWh and CO2 in one line", () => {
    // Arrange
    const usage = hours();

    // Act
    renderUsage(usage);

    // Assert
    expect(shownText()).toBe("I går, 18,00 kr., 12,0 kWh, 1,2 kg CO2");
    expect(screen.getByText("12,0 kWh og 1,2 kg CO2")).toBeInTheDocument();
    expect(
      screen.getByText("Kr. er kun spotpris, uden afgifter, nettarif og moms."),
    ).toBeInTheDocument();
  });

  it.each([
    ["kWh", "I går, 12,0 kWh, 18,00 kr., 1,2 kg CO2"],
    ["CO2", "I går, 1,2 kg CO2, 12,0 kWh, 18,00 kr."],
  ])("makes %s the large amount", (unit, expectedText) => {
    // Arrange
    renderUsage(hours());

    // Act
    press(unit);

    // Assert
    expect(shownText()).toBe(expectedText);
  });

  it.each([
    ["Timer", "I går, 18,00 kr., 12,0 kWh, 1,2 kg CO2"],
    ["Uger", "Sidste uge, uge 51, 126 kr., 84,0 kWh, 8,4 kg CO2"],
    ["Måneder", "November 2026, 540 kr., 360 kWh, 36,0 kg CO2"],
  ])("shows the newest under %s", (tab, expectedText) => {
    // Arrange
    renderUsage(hours());

    // Act
    press(tab);

    // Assert
    expect(shownText()).toBe(expectedText);
  });

  it("shows the hour that is touched, and then the whole day again", () => {
    // Arrange: each hour is 10 wide.
    renderUsage(hours());
    press("Timer");

    // Act
    fireEvent.pointerDown(chart(), { clientX: 185, pointerId: 1 });
    const touched = shownText();
    press("Vis hele dagen");

    // Assert
    expect(touched).toBe("I går kl. 18 til 19, 0,75 kr., 0,50 kWh, 50 g CO2");
    expect(shownText()).toBe("I går, 18,00 kr., 12,0 kWh, 1,2 kg CO2");
  });

  it("goes to the day before with the arrow key", () => {
    // Arrange
    renderUsage(hours());

    // Act
    fireEvent.keyDown(chart(), { key: "ArrowLeft" });

    // Assert
    expect(shownText()).toMatch(/^Mandag 21\. december, /);
  });

  it("says how many hours are missing", () => {
    // Arrange
    const usage = hours((_hour, hoursBack) =>
      hoursBack <= 3
        ? { consumptionKwh: undefined, costDkk: undefined, co2Gram: undefined }
        : {},
    );

    // Act
    renderUsage(usage);

    // Assert: the price and CO2 are not to blame.
    expect(shownText()).toBe(
      "I går, 15,75 kr., 10,5 kWh, 1,1 kg CO2, Mangler 3 timer.",
    );
  });

  it("says that a price is missing, and that CO2 is a forecast", () => {
    // Arrange
    const usage = hours((_hour, hoursBack) => ({
      ...(hoursBack === 1 && { costDkk: undefined }),
      ...(hoursBack <= 2 && { isCo2Forecast: true }),
    }));

    // Act
    renderUsage(usage);

    // Assert
    expect(
      screen.getByText(
        "Pris mangler for 1 time. CO2 er en prognose for 2 timer.",
      ),
    ).toBeInTheDocument();
  });

  it("starts with kWh when no price is known, and shows DKK as missing, not 0", () => {
    // Arrange
    renderUsage(hours(() => ({ costDkk: undefined })));
    const first = shownText();

    // Act
    press("kr.");

    // Assert
    expect(first).toMatch(/^I går, 12,0 kWh, 1,2 kg CO2/);
    expect(shownText()).toMatch(/^I går, Mangler, 12,0 kWh/);
  });

  it("says that there is no use yet, and that only one of the meters is shown", () => {
    // Arrange
    const usage: HourlyUsage[] = [];

    // Act
    renderUsage(usage, "da", 2);

    // Assert
    expect(screen.getByText("Intet forbrug endnu")).toBeInTheDocument();
    expect(
      screen.getByText("Viser kun forbrug fra én af dine 2 elmålere."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });

  it("is in English when that is the language", () => {
    // Arrange
    const usage = hours();

    // Act
    renderUsage(usage, "en");

    // Assert
    expect(shownText()).toBe("Yesterday, 18.00 DKK, 12.0 kWh, 1.2 kg CO2");
  });
});
