import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@tests/helpers/render-with-intl";
import SettingsPage from "@/app/settings/page";
import {
  forgetImportedConsumption,
  keepImportedConsumption,
} from "@/lib/sources/csv/csv-consumption-source";

vi.mock("next-intl/server", () => import("@tests/helpers/next-intl-server"));
// Each test decides which sources are set up. No cookie is saved, so the default is used.
vi.mock("next/headers", () => ({ cookies: async () => new Map() }));
const consumptionSources = vi.hoisted(
  (): Record<string, { id: string } | undefined> => ({}),
);
vi.mock("@/lib/sources", () => ({
  // The page reads the ids once, when it is loaded.
  consumptionSources: Object.assign(consumptionSources, {
    eloverblik: undefined,
    demo: undefined,
  }),
}));

beforeEach(() => {
  consumptionSources.eloverblik = undefined;
  consumptionSources.demo = { id: "demo" };
});

afterEach(forgetImportedConsumption);

const NEEDS_TOKEN = /Eloverblik kan først vælges/;

describe("SettingsPage, consumption source", () => {
  it("shows Eloverblik as not available without a token, and says why", async () => {
    // Arrange
    consumptionSources.eloverblik = undefined;

    // Act
    renderWithIntl(await SettingsPage());

    // Assert
    expect(screen.getByRole("button", { name: "Eloverblik" })).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Eksempeldata" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(NEEDS_TOKEN)).toBeInTheDocument();
  });

  it("lets the user choose Eloverblik when there is a token", async () => {
    // Arrange
    consumptionSources.eloverblik = { id: "eloverblik" };

    // Act
    renderWithIntl(await SettingsPage());

    // Assert
    const eloverblik = screen.getByRole("button", { name: "Eloverblik" });
    expect(eloverblik).toBeEnabled();
    expect(eloverblik).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(NEEDS_TOKEN)).not.toBeInTheDocument();
  });
});

describe("SettingsPage, imported file", () => {
  it("shows which days the file covers, but not the meter's ID", async () => {
    // Arrange: the last hour starts at 23 on 21 December in Denmark.
    const meteringPointId = "000000000000000001";
    const hour = { intervalLength: "hour", quantity: 1, unit: "kWh" } as const;
    keepImportedConsumption({
      points: [
        { ...hour, meteringPointId, start: new Date("2026-09-30T22:00:00Z") },
        { ...hour, meteringPointId, start: new Date("2026-12-21T22:00:00Z") },
      ],
      leftOutHourCount: 3,
    });

    // Act
    renderWithIntl(await SettingsPage());

    // Assert
    expect(screen.getByText(/Din fil dækker/)).toHaveTextContent(
      /1\. okt\..*21\. dec\. 2026/,
    );
    expect(screen.getByText(/3 timer er udeladt/)).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain(meteringPointId);
  });
});
