import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@tests/helpers/render-with-intl";
import UsagePage from "@/app/usage/page";
import {
  AuthExpiredError,
  MeterAccessError,
  SourceUnavailableError,
} from "@/lib/domain/errors";
import type { ConsumptionSource } from "@/lib/domain/sources";
import { createDemoConsumptionSource } from "@/lib/sources/demo/demo-consumption-source";

// The page needs a Next.js request, so the request is faked and no cookie is saved: the default
// source is used. Each test decides which sources are set up.
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/headers", () => ({ cookies: async () => new Map() }));
vi.mock("next-intl/server", () => import("@tests/helpers/next-intl-server"));
vi.mock("@/app/cached-sources", () => ({
  cachedPriceSource: { getPrices: async () => [] },
  isHistoryLoading: () => false,
  cachedCo2Source: { getCo2: async () => [] },
}));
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
    getMeteringPoints: async () => {
      if (error) throw error;
      return [{ id: "fake", consumptionType: "electricity", label: "Test" }];
    },
    getConsumption: async () => [],
  };
}

/** Eloverblik lists the meters, but refuses to give their consumption. */
function eloverblikWithoutAccess(meterCount: number): ConsumptionSource {
  return {
    id: "eloverblik",
    getMeteringPoints: async () =>
      Array.from({ length: meterCount }, (_, index) => ({
        id: `fake-${index}`,
        consumptionType: "electricity" as const,
        label: "Test",
      })),
    getConsumption: async () => {
      throw new MeterAccessError("eloverblik/gettimeseries");
    },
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
      screen.getByRole("slider", { name: "Dit forbrug" }),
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

  it("says that no electricity meter was found, without sample data or a retry", async () => {
    // Arrange
    consumptionSources.eloverblik = {
      ...fakeEloverblik(),
      getMeteringPoints: async () => [],
    };

    // Act
    renderWithIntl(await UsagePage());

    // Assert: waiting does not help, so it must not say "no usage yet" either.
    expect(
      screen.getByRole("heading", { name: "Forbrug" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Appen fandt ingen elmåler")).toBeInTheDocument();
    expect(
      screen.getByText("Tjek på eloverblik.dk, at din måler er tilføjet."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Intet forbrug endnu")).not.toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("asks the user to check the meter when there is no access to it", async () => {
    // Arrange
    consumptionSources.eloverblik = eloverblikWithoutAccess(1);

    // Act
    renderWithIntl(await UsagePage());

    // Assert
    expect(
      screen.getByRole("heading", { name: "Forbrug" }),
    ).toBeInTheDocument();
    const message = screen.getByRole("alert");
    expect(message).toHaveTextContent("Appen har ikke adgang til din måler");
    expect(message).toHaveTextContent("Tjek den på eloverblik.dk.");
    expect(message).not.toHaveTextContent("elmålere");
  });

  it("says that there are more meters when there is no access to the first", async () => {
    // Arrange
    consumptionSources.eloverblik = eloverblikWithoutAccess(2);

    // Act
    renderWithIntl(await UsagePage());

    // Assert
    const message = screen.getByRole("alert");
    expect(message).toHaveTextContent("Appen har ikke adgang til din måler");
    expect(message).toHaveTextContent(
      "Appen kan kun vise den første af dine 2 elmålere.",
    );
  });

  it("offers neither sample data nor a retry when there is no access to the meter", async () => {
    // Arrange
    consumptionSources.eloverblik = eloverblikWithoutAccess(1);

    // Act
    renderWithIntl(await UsagePage());

    // Assert: waiting does not help, and made-up numbers would hide the problem.
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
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
