import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@tests/helpers/render-with-intl";
import UsagePage from "@/app/usage/page";
import { AuthExpiredError, SourceUnavailableError } from "@/lib/domain/errors";
import type { ConsumptionSource } from "@/lib/domain/sources";
import { createDemoConsumptionSource } from "@/lib/sources/demo/demo-consumption-source";

// The page needs a Next.js request, so the request is faked and no cookie is saved: the default
// source is used. Each test decides which sources are set up.
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/headers", () => ({ cookies: async () => new Map() }));
vi.mock("next-intl/server", () => import("@tests/helpers/next-intl-server"));
const consumptionSources = vi.hoisted(
  (): { eloverblik?: ConsumptionSource; demo?: ConsumptionSource } => ({}),
);
vi.mock("@/lib/sources", () => ({ consumptionSources }));

beforeEach(() => {
  // Same order as the real registry: the first one that is set up is the default.
  consumptionSources.eloverblik = undefined;
  consumptionSources.demo = createDemoConsumptionSource();
});

/** An Eloverblik source with a meter but no consumption yet, or one that fails. */
function fakeEloverblik(error?: Error): ConsumptionSource {
  return {
    id: "eloverblik",
    label: "Eloverblik",
    getMeteringPoints: async () => {
      if (error) throw error;
      return [{ id: "fake", consumptionType: "electricity", label: "Test" }];
    },
    getConsumption: async () => [],
  };
}

describe("UsagePage", () => {
  it("says that the numbers are sample data when demo is the source", async () => {
    // Arrange
    consumptionSources.eloverblik = undefined;

    // Act
    renderWithIntl(await UsagePage());

    // Assert
    expect(screen.getByRole("note")).toHaveTextContent("Du ser eksempeldata");
  });

  it("shows sample data with one banner about the token when it has expired", async () => {
    // Arrange
    consumptionSources.eloverblik = fakeEloverblik(
      new AuthExpiredError("eloverblik/token"),
    );

    // Act
    renderWithIntl(await UsagePage());

    // Assert: getByRole also fails if there is more than one banner.
    expect(screen.getByRole("note")).toHaveTextContent(
      "Dit token er udløbet eller ugyldigt",
    );
    expect(
      screen.getByRole("table", { name: "Forbrug pr. dag (kWh)" }),
    ).toBeInTheDocument();
  });

  it("has no banner when the source is real", async () => {
    // Arrange
    consumptionSources.eloverblik = fakeEloverblik();

    // Act
    renderWithIntl(await UsagePage());

    // Assert
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("leaves other errors to the error page", async () => {
    // Arrange
    const error = new SourceUnavailableError("eloverblik/token", "network");
    consumptionSources.eloverblik = fakeEloverblik(error);

    // Act
    const page = UsagePage();

    // Assert
    await expect(page).rejects.toBe(error);
  });
});
