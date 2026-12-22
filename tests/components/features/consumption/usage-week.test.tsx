import { fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import { UsageWeek } from "@/components/features/consumption/usage-week";
import type { ConsumptionPoint } from "@/lib/domain/types";
import type { Locale } from "@/i18n/config";
import da from "@/i18n/messages/da.json";
import en from "@/i18n/messages/en.json";
import {
  getConsumptionWeek,
  type ConsumptionWeek,
} from "@/lib/services/get-consumption-week";
import { DANISH_TIME_ZONE, hourStartsIn } from "@/lib/utils/time";

// #region Test data

/** A week with 1 kWh per hour. Hours that start before `dataFrom` are missing. */
function weekWithDataFrom(
  dataFrom: string,
  now = "2026-10-20T12:00:00Z",
  meterCount = 1,
) {
  const meters = Array.from({ length: meterCount }, (_, index) => ({
    id: `secret-meter-id-${index}`,
    consumptionType: "electricity" as const,
    label: "Test",
  }));
  const source = {
    id: "fake",
    getMeteringPoints: async () => meters,
    getConsumption: async (range: { start: Date; end: Date }) =>
      hourStartsIn(range)
        .filter((start) => start >= new Date(dataFrom))
        .map(oneKwh),
  };
  return getConsumptionWeek(source, new Date(now));
}

function oneKwh(start: Date): ConsumptionPoint {
  return {
    meteringPointId: "secret-meter-id-0",
    start,
    intervalLength: "hour",
    quantity: 1,
    unit: "kWh",
  };
}

// 13-19 October 2026. Danish midnight is 22:00 UTC the evening before.
const completeWeek = () => weekWithDataFrom("2026-10-12T22:00:00Z");
const weekMissingThreeHours = () => weekWithDataFrom("2026-10-13T01:00:00Z");
const weekMissingFirstDay = () => weekWithDataFrom("2026-10-13T22:00:00Z");
const weekWithoutData = () => weekWithDataFrom("2027-01-01T00:00:00Z");
const weekWithMeters = (meterCount: number) =>
  weekWithDataFrom("2026-10-12T22:00:00Z", undefined, meterCount);
const weekWithMetersWithoutData = (meterCount: number) =>
  weekWithDataFrom("2027-01-01T00:00:00Z", undefined, meterCount);

/** Like the app: Danish texts (by default) and Danish time, whatever time zone the test computer uses. */
function renderWeek(week: ConsumptionWeek, locale: Locale = "da") {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={{ da, en }[locale]}
      timeZone={DANISH_TIME_ZONE}
    >
      <UsageWeek week={week} />
    </NextIntlClientProvider>,
  );
}

const dayTable = () =>
  screen.getByRole("table", { name: "Forbrug pr. dag (kWh)" });

/**
 * How solid each day's bar is drawn, oldest day first. The chart is hidden from screen readers,
 * so its bars can only be found by Recharts' class name.
 */
function barOpacities(container: HTMLElement): number[] {
  const bars = container.querySelectorAll(".recharts-bar-rectangle path");
  return [...bars].map((bar) => Number(bar.getAttribute("fill-opacity")));
}

// #endregion

describe("UsageWeek", () => {
  it("shows the period and its total", async () => {
    // Arrange
    const week = await completeWeek();

    // Act
    renderWeek(week);

    // Assert
    expect(screen.getByText(/^13\.\s*[–-]\s*19\. okt\.$/)).toBeInTheDocument();
    expect(screen.getByText("168,0 kWh")).toBeInTheDocument();
  });

  it("has a table version of the consumption per day", async () => {
    // Arrange
    const week = await completeWeek();

    // Act
    renderWeek(week);

    // Assert: header row + 7 days.
    expect(within(dayTable()).getAllByRole("row")).toHaveLength(8);
    expect(
      within(dayTable()).getByRole("row", { name: /mandag 19\. okt\./ }),
    ).toHaveTextContent("24,0 kWh");
  });

  it("lists the newest day first, with the hours closed", async () => {
    // Arrange
    const week = await completeWeek();

    // Act
    renderWeek(week);

    // Assert
    const days = screen.getAllByRole("button");
    expect(days).toHaveLength(7);
    expect(days[0]).toHaveTextContent("mandag 19. okt.");
    expect(days[0]).toHaveAttribute("aria-expanded", "false");
  });

  it("shows a day's hours when the day is pressed", async () => {
    // Arrange
    renderWeek(await completeWeek());

    // Act
    fireEvent.click(screen.getByRole("button", { name: /mandag 19\. okt\./ }));

    // Assert
    const hours = screen.getByRole("table", {
      name: "Forbrug pr. time (kWh), mandag 19. okt.",
    });
    expect(within(hours).getAllByRole("row")).toHaveLength(25);
    expect(
      within(hours).getByRole("row", { name: /kl\. 17-18/ }),
    ).toHaveTextContent("1,00 kWh");
  });

  it("shows both 02 hours on the day summer time ends", async () => {
    // Arrange
    renderWeek(
      await weekWithDataFrom("2026-10-01T00:00:00Z", "2026-10-28T12:00:00Z"),
    );

    // Act
    fireEvent.click(screen.getByRole("button", { name: /søndag 25\. okt\./ }));

    // Assert
    expect(screen.getAllByRole("row", { name: /kl\. 02-03/ })).toHaveLength(2);
  });

  it("skips the 02 hour on the day summer time starts", async () => {
    // Arrange: on 29.03.2026 clocks go from 02:00 to 03:00.
    renderWeek(
      await weekWithDataFrom("2026-03-01T00:00:00Z", "2026-04-01T12:00:00Z"),
    );

    // Act
    fireEvent.click(screen.getByRole("button", { name: /søndag 29\. mar/ }));

    // Assert: header row + 23 hours.
    const hours = screen.getByRole("table", { name: /^Forbrug pr\. time/ });
    expect(within(hours).getAllByRole("row")).toHaveLength(24);
    expect(
      within(hours).getByRole("row", { name: /kl\. 01-02/ }),
    ).toBeInTheDocument();
    expect(
      within(hours).queryByRole("row", { name: /kl\. 02-03/ }),
    ).not.toBeInTheDocument();
  });

  it("says that a day is incomplete, and leaves the gap out of the total", async () => {
    // Arrange
    const week = await weekMissingThreeHours();

    // Act
    renderWeek(week);

    // Assert
    expect(
      screen.getByRole("button", { name: /tirsdag 13\. okt\./ }),
    ).toHaveTextContent("Mangler 3 timer");
    expect(
      within(dayTable()).getByRole("row", { name: /tirsdag 13\. okt\./ }),
    ).toHaveTextContent("21,0 kWh (Mangler 3 timer)");
    expect(
      screen.getByText("3 timer mangler og er ikke talt med."),
    ).toBeInTheDocument();
  });

  it("draws the bar of an incomplete day fainter than the others", async () => {
    // Arrange: only the oldest day, 13 October, misses hours.
    const week = await weekMissingThreeHours();

    // Act
    const { container } = renderWeek(week);

    // Assert
    const [incompleteDay, ...completeDays] = barOpacities(container);
    expect(completeDays).toEqual([1, 1, 1, 1, 1, 1]);
    expect(incompleteDay).toBeLessThan(1);
  });

  it("explains the faint bars when a day is incomplete", async () => {
    // Arrange
    const week = await weekMissingThreeHours();

    // Act
    renderWeek(week);

    // Assert
    expect(screen.getByText(/^Svagere søjler/)).toBeInTheDocument();
  });

  it("does not mention faint bars when the week is complete", async () => {
    // Arrange
    const week = await completeWeek();

    // Act
    renderWeek(week);

    // Assert
    expect(screen.queryByText(/^Svagere søjler/)).not.toBeInTheDocument();
  });

  it("shows a missing hour as missing, not as 0", async () => {
    // Arrange
    renderWeek(await weekMissingThreeHours());

    // Act
    fireEvent.click(screen.getByRole("button", { name: /tirsdag 13\. okt\./ }));

    // Assert
    const firstHour = screen.getByRole("row", { name: /kl\. 00-01/ });
    expect(firstHour).toHaveTextContent("Mangler");
    expect(firstHour).not.toHaveTextContent("kWh");
  });

  it("explains a day without any data instead of showing an empty chart", async () => {
    // Arrange
    renderWeek(await weekMissingFirstDay());

    // Act
    fireEvent.click(screen.getByRole("button", { name: /tirsdag 13\. okt\./ }));

    // Assert
    expect(
      screen.getByText("Der er ingen data for denne dag endnu."),
    ).toBeInTheDocument();
  });

  it("explains why there is nothing to show when the week has no data", async () => {
    // Arrange
    const week = await weekWithoutData();

    // Act
    renderWeek(week);

    // Assert
    expect(screen.getByText("Intet forbrug endnu")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it.each([
    ["da", "Viser kun forbrug fra én af dine 3 elmålere."],
    ["en", "Showing usage from only one of your 3 electricity meters."],
  ] as const)(
    "says that only one of several meters is shown (%s)",
    async (locale, note) => {
      // Arrange
      const week = await weekWithMeters(3);

      // Act
      renderWeek(week, locale);

      // Assert
      expect(screen.getByText(note)).toBeInTheDocument();
    },
  );

  it("also says so when the meter it shows has no data", async () => {
    // Arrange: another meter may have data, so "no usage" alone would mislead.
    const week = await weekWithMetersWithoutData(2);

    // Act
    renderWeek(week);

    // Assert
    expect(screen.getByText("Intet forbrug endnu")).toBeInTheDocument();
    expect(
      screen.getByText("Viser kun forbrug fra én af dine 2 elmålere."),
    ).toBeInTheDocument();
  });

  it("says nothing about the number of meters when there is only one", async () => {
    // Arrange
    const week = await weekWithMeters(1);

    // Act
    renderWeek(week);

    // Assert
    expect(screen.getByText("168,0 kWh")).toBeInTheDocument();
    expect(screen.queryByText(/elmåler/)).not.toBeInTheDocument();
  });

  it("does not put any metering point ID in the page", async () => {
    // Arrange
    const week = await weekWithMeters(2);

    // Act
    const { container } = renderWeek(week);

    // Assert
    expect(container.innerHTML).not.toContain("secret-meter-id");
  });
});
