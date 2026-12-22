import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SettingsPage from "@/app/settings/page";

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

const NEEDS_TOKEN = /Eloverblik kan først vælges/;

describe("SettingsPage, consumption source", () => {
  it("shows Eloverblik as not available without a token, and says why", async () => {
    // Arrange
    consumptionSources.eloverblik = undefined;

    // Act
    render(await SettingsPage());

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
    render(await SettingsPage());

    // Assert
    const eloverblik = screen.getByRole("button", { name: "Eloverblik" });
    expect(eloverblik).toBeEnabled();
    expect(eloverblik).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(NEEDS_TOKEN)).not.toBeInTheDocument();
  });
});
