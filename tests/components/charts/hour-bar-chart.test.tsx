import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithIntl } from "@tests/helpers/render-with-intl";
import { HourBarChart, type HourBar } from "@/components/charts/hour-bar-chart";

const twoHours: HourBar[] = [
  {
    key: "2026-10-28T16:00:00.000Z",
    label: "17",
    rangeLabel: "kl. 17-18",
    value: 1.2,
    valueLabel: "1,20 kr./kWh",
  },
  {
    key: "2026-10-28T17:00:00.000Z",
    label: "18",
    rangeLabel: "kl. 18-19",
    value: 0.9,
    valueLabel: "0,90 kr./kWh",
    current: true,
  },
];

function renderPriceChart(bars: HourBar[]) {
  renderWithIntl(
    <HourBarChart
      bars={bars}
      title="Spotpris pr. time i dag"
      hourHeading="Time"
      valueHeading="Spotpris"
    />,
  );
}

/** The chart is hidden from screen readers, so its parts are found by Recharts' class names. */
function chartPart(name: "wrapper" | "tooltip-wrapper"): Element {
  const part = document.querySelector(`.recharts-${name}`);
  if (!part) throw new Error(`The chart has no ${name}`);
  return part;
}

// The SVG chart is hidden from screen readers; the table carries the same data.
describe("HourBarChart", () => {
  it("has a table version with one row per hour", () => {
    // Arrange
    const bars = twoHours;

    // Act
    renderPriceChart(bars);

    // Assert
    const table = screen.getByRole("table", {
      name: "Spotpris pr. time i dag",
    });
    // Header row + one row per hour.
    expect(within(table).getAllByRole("row")).toHaveLength(3);
  });

  it("shows each hour with its value in the table", () => {
    // Arrange
    const bars = twoHours;

    // Act
    renderPriceChart(bars);

    // Assert
    const row = screen.getByRole("row", { name: /kl. 18-19/ });
    expect(within(row).getByText("0,90 kr./kWh")).toBeInTheDocument();
  });

  it("says the level in words, because colour alone is not enough", () => {
    // Arrange
    const cheapHour: HourBar = {
      ...twoHours[1],
      level: "low",
      levelLabel: "Billig",
    };

    // Act
    renderPriceChart([twoHours[0], cheapHour]);

    // Assert
    const row = screen.getByRole("row", { name: /kl. 18-19/ });
    expect(row).toHaveTextContent("0,90 kr./kWh (Billig)");
  });

  it("keeps an hour without a value in the table, with its label", () => {
    // Arrange
    const missingHour: HourBar = {
      ...twoHours[1],
      value: null,
      valueLabel: "Mangler",
    };

    // Act
    renderPriceChart([twoHours[0], missingHour]);

    // Assert
    const row = screen.getByRole("row", { name: /kl. 18-19/ });
    expect(within(row).getByText("Mangler")).toBeInTheDocument();
  });

  it("has a tooltip for an hour without a value", async () => {
    // Arrange
    const missingHour: HourBar = {
      ...twoHours[0],
      value: null,
      valueLabel: "Mangler",
    };
    renderPriceChart([missingHour, twoHours[1]]);

    // Act: the pointer is over the left half of the chart, where the first hour is.
    fireEvent.mouseMove(chartPart("wrapper"), { clientX: 100, clientY: 100 });

    // Assert: Recharts draws the tooltip in the next animation frame, so it has to be awaited.
    await waitFor(() =>
      expect(chartPart("tooltip-wrapper")).toHaveTextContent(
        "kl. 17-18Mangler",
      ),
    );
  });

  it("shows both 02 hours on the day summer time ends", () => {
    // Arrange: 00:00 and 01:00 UTC on 25.10.2026 are both 02:00 in Denmark, so the labels
    // are the same and only the key tells them apart.
    const twoHoursAtTwo: HourBar[] = [
      {
        key: "2026-10-25T00:00:00.000Z",
        label: "02",
        rangeLabel: "kl. 02-03",
        value: 0.5,
        valueLabel: "0,50 kr./kWh",
      },
      {
        key: "2026-10-25T01:00:00.000Z",
        label: "02",
        rangeLabel: "kl. 02-03",
        value: 0.7,
        valueLabel: "0,70 kr./kWh",
      },
    ];

    // Act
    renderPriceChart(twoHoursAtTwo);

    // Assert
    const rows = screen.getAllByRole("row", { name: /kl. 02-03/ });
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText("0,50 kr./kWh")).toBeInTheDocument();
    expect(within(rows[1]).getByText("0,70 kr./kWh")).toBeInTheDocument();
  });
});
