import { fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { beforeAll, describe, expect, it } from "vitest";
import { OwnUsageCard } from "@/components/features/home/own-usage-card";
import da from "@/i18n/messages/da.json";
import en from "@/i18n/messages/en.json";
import type { OwnUsage, UsageStep } from "@/lib/calc/own-usage";
import {
  DANISH_TIME_ZONE,
  dayRange,
  monthRange,
  weekRange,
} from "@/lib/utils/time";

// #region Test data

/** A Wednesday. */
const now = new Date("2026-12-23T08:00:00Z");

type Amounts = Omit<UsageStep, "start" | "end">;
const ordinary: Amounts = { consumptionKwh: 10, costDkk: 15, normalKwh: 10 };

/** 8 steps, 7 days, 8 weeks and 12 months, with these amounts in the newest one. */
function ownUsageWith({
  newest = {},
  newestDayOffset = -1,
}: { newest?: Partial<Amounts>; newestDayOffset?: number } = {}): OwnUsage {
  const amounts = { ...ordinary, ...newest };
  const steps = (
    count: number,
    rangeAt: (stepsBack: number) => Pick<UsageStep, "start" | "end">,
  ) =>
    Array.from({ length: count }, (_, index) => {
      const stepsBack = count - 1 - index;
      return {
        ...rangeAt(stepsBack),
        ...(stepsBack === 0 ? amounts : ordinary),
      };
    });

  const { end: dayEnd } = dayRange(now, newestDayOffset);
  const threeHours = 3 * 3_600_000;
  return {
    hours: steps(8, (back) => ({
      start: new Date(dayEnd.getTime() - (back + 1) * threeHours),
      end: new Date(dayEnd.getTime() - back * threeHours),
    })),
    days: steps(7, (back) => dayRange(now, newestDayOffset - back)),
    weeks: steps(8, (back) => weekRange(now, -1 - back)),
    months: steps(12, (back) => monthRange(now, -1 - back)),
  };
}

function renderCard(
  usage: OwnUsage,
  locale: "da" | "en" = "da",
  shownAt = now,
) {
  render(
    <NextIntlClientProvider
      locale={locale}
      messages={{ da, en }[locale]}
      timeZone={DANISH_TIME_ZONE}
    >
      <OwnUsageCard usage={usage} now={shownAt} />
    </NextIntlClientProvider>,
  );
}

const openTab = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));
const chart = () => screen.getByRole("slider");
/** Intl puts a non-breaking space in "10 %". */
const shownText = () =>
  chart().getAttribute("aria-valuetext")?.replaceAll("\u00a0", " ");

// jsdom has no pointer capture and no layout: the chart is 400 wide here.
beforeAll(() => {
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.hasPointerCapture = () => true;
  Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 400, 200);
});

// #endregion

describe("OwnUsageCard", () => {
  it("shows yesterday's DKK, kWh and difference from a normal weekday first", () => {
    // Arrange
    const usage = ownUsageWith({
      newest: { consumptionKwh: 10.4, costDkk: 15.5, normalKwh: 11.5 },
    });

    // Act
    renderCard(usage);

    // Assert
    expect(
      screen.getByRole("heading", { name: "Forbrug i går" }),
    ).toBeInTheDocument();
    expect(shownText()).toBe(
      "Forbrug i går, 15,50 kr., 10,4 kWh, 1,1 kWh (10 %) mindre end normalt, Normal tirsdag: 11,5 kWh",
    );
  });

  it("says which year it is when the newest day is from last year", () => {
    // Arrange: an old CSV file.
    const usage = ownUsageWith({ newestDayOffset: -367 });

    // Act
    renderCard(usage);

    // Assert
    expect(
      screen.getByRole("heading", { name: "Søndag den 21. december 2025" }),
    ).toBeInTheDocument();
  });

  it("names the day when the newest complete day is not yesterday", () => {
    // Arrange
    const usage = ownUsageWith({ newestDayOffset: -2 });

    // Act
    renderCard(usage);

    // Assert
    expect(
      screen.getByRole("heading", { name: "Mandag 21. december" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("I går")).not.toBeInTheDocument();
  });

  it.each([
    [
      "Timer",
      "Forbrug i går, 15,00 kr., 12,0 kWh, 2,0 kWh (20 %) mere end normalt, Normalt",
    ],
    [
      "Uger",
      "Sidste uge, uge 51, 15,00 kr., 12,0 kWh, 2,0 kWh (20 %) mere end normalt, Normal uge: 10,0 kWh",
    ],
    [
      "Måneder",
      "Forbrug i november, 15,00 kr., 12 kWh, 2 kWh (20 %) mere end sidste år, Sidste år: 10 kWh",
    ],
  ])("shows the newest period in the tab %s", (tab, expected) => {
    // Arrange
    renderCard(ownUsageWith({ newest: { consumptionKwh: 12 } }));

    // Act
    openTab(tab);

    // Assert
    expect(shownText()).toBe(expected);
    expect(screen.getByRole("button", { name: tab })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows the step that is touched, and goes back", () => {
    // Arrange: 7 days on 400 pixels, so 10 is in the first one, Wednesday 16 December.
    renderCard(ownUsageWith());
    fireEvent.pointerDown(chart(), { clientX: 10 });
    const touched = shownText();

    // Act
    fireEvent.click(screen.getByRole("button", { name: "Tilbage" }));

    // Assert
    expect(touched).toMatch(/^Onsdag 16\. december, /);
    expect(shownText()).toMatch(/^Forbrug i går, /);
    expect(
      screen.queryByRole("button", { name: "Tilbage" }),
    ).not.toBeInTheDocument();
  });

  it("follows a finger that is dragged", () => {
    // Arrange
    renderCard(ownUsageWith());
    fireEvent.pointerDown(chart(), { clientX: 10 });

    // Act
    fireEvent.pointerMove(chart(), { clientX: 70 });

    // Assert
    expect(shownText()).toMatch(/^Torsdag 17\. december, /);
  });

  it.each([
    ["ArrowLeft", "Mandag 21. december"],
    ["ArrowRight", "Forbrug i går"],
    ["Home", "Onsdag 16. december"],
  ])("moves with the key %s", (key, expectedTitle) => {
    // Arrange
    renderCard(ownUsageWith());

    // Act
    fireEvent.keyDown(chart(), { key });

    // Assert
    expect(
      screen.getByRole("heading", { name: expectedTitle }),
    ).toBeInTheDocument();
  });

  it("goes back with Escape", () => {
    // Arrange
    renderCard(ownUsageWith());
    fireEvent.keyDown(chart(), { key: "Home" });

    // Act
    fireEvent.keyDown(chart(), { key: "Escape" });

    // Assert
    expect(
      screen.getByRole("heading", { name: "Forbrug i går" }),
    ).toBeInTheDocument();
  });

  it("shows three hours with 2 decimals and without a percentage", () => {
    // Arrange
    renderCard(
      ownUsageWith({
        newest: { consumptionKwh: 1.25, costDkk: 2, normalKwh: 1 },
      }),
    );
    openTab("Timer");

    // Act
    fireEvent.keyDown(chart(), { key: "End" });

    // Assert: the last step ends at 24, not at 0.
    expect(shownText()).toBe(
      "I går kl. 21 til 24, 2,00 kr., 1,25 kWh, 0,25 kWh mere end normalt, Normalt: 1,00 kWh",
    );
  });

  it("calls the comparison for a month last year the year before", () => {
    // Arrange
    renderCard(ownUsageWith());
    openTab("Måneder");

    // Act
    fireEvent.keyDown(chart(), { key: "Home" });

    // Assert
    expect(shownText()).toBe(
      "Forbrug i december 2025, 15,00 kr., 10 kWh, Som året før, Året før: 10 kWh",
    );
  });

  it("says which year a week is from when it is not this year", () => {
    // Arrange: the weeks of 2026, read a month into 2027.
    renderCard(ownUsageWith(), "da", new Date("2027-01-27T08:00:00Z"));

    // Act
    openTab("Uger");

    // Assert
    expect(screen.getByText("Uge 51, 2026")).toBeInTheDocument();
  });

  it("shows only kWh, and not 0 kr., when a price is missing", () => {
    // Arrange
    const usage = ownUsageWith({ newest: { costDkk: undefined } });

    // Act
    renderCard(usage);

    // Assert
    expect(screen.queryByText("kr.")).not.toBeInTheDocument();
    expect(shownText()).toMatch(/^Forbrug i går, 10,0 kWh, /);
  });

  it("says that a step is missing, not that it is 0", () => {
    // Arrange
    const usage = ownUsageWith();
    usage.days[5] = { start: usage.days[5].start, end: usage.days[5].end };
    renderCard(usage);

    // Act
    fireEvent.keyDown(chart(), { key: "ArrowLeft" });

    // Assert
    expect(shownText()).toBe("Mandag 21. december, Mangler");
    expect(screen.getByText("Mangler")).toBeInTheDocument();
  });

  it("has no line and no comparison without enough history", () => {
    // Arrange
    const usage = ownUsageWith();
    usage.days = usage.days.map((day) => ({ ...day, normalKwh: undefined }));

    // Act
    renderCard(usage);

    // Assert
    expect(shownText()).toBe("Forbrug i går, 15,00 kr., 10,0 kWh");
    expect(screen.queryByText(/ormal/)).not.toBeInTheDocument();
  });

  it("says so when no month is complete", () => {
    // Arrange
    renderCard({ ...ownUsageWith(), months: [] });

    // Act
    openTab("Måneder");

    // Assert
    expect(screen.getByText("Der er ikke data nok endnu.")).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });

  it("is in English when that is the language", () => {
    // Arrange
    const usage = ownUsageWith({ newest: { consumptionKwh: 9 } });

    // Act
    renderCard(usage, "en");

    // Assert
    expect(shownText()).toBe(
      "Usage yesterday, 15.00 DKK, 9.0 kWh, 1.0 kWh (10%) less than normal, Normal Tuesday: 10.0 kWh",
    );
  });
});
