import { screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OwnUsageSection } from "@/app/(today)/own-usage-section";
import {
  AuthExpiredError,
  MeterAccessError,
  SourceUnavailableError,
} from "@/lib/domain/errors";
import type { ConsumptionSource } from "@/lib/domain/sources";
import { createDemoConsumptionSource } from "@/lib/sources/demo/demo-consumption-source";
import { renderWithIntl } from "@tests/helpers/render-with-intl";

// The section needs a Next.js request, so the request is faked and no cookie is saved: the default
// source is used. Each test decides which sources are set up.
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/headers", () => ({ cookies: async () => new Map() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("next-intl/server", () => import("@tests/helpers/next-intl-server"));
vi.mock("@/app/cached-sources", () => ({
  cachedPriceSource: { getPrices: async () => [] },
  isHistoryLoading: () => false,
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
    getMeteringPoints: async () => [
      { id: "fake", consumptionType: "electricity", label: "Test" },
    ],
    getConsumption: async () => {
      if (error) throw error;
      return [];
    },
  };
}

/** React only renders async components on the server, so the one inside is awaited here. */
async function renderSection() {
  const section = (await OwnUsageSection()) as ReactElement<{
    children: [
      ReactElement<object, (props: object) => Promise<ReactElement>>,
      unknown,
    ];
  }>;
  const [content] = section.props.children;
  renderWithIntl(await content.type(content.props));
}

describe("OwnUsageSection", () => {
  it("shows the demo source's use and says that it is sample data", async () => {
    // Arrange
    consumptionSources.eloverblik = undefined;

    // Act
    await renderSection();

    // Assert
    expect(screen.getByRole("note")).toHaveTextContent("Du ser eksempeldata");
    expect(screen.getByRole("slider")).toBeInTheDocument();
  });

  it("explains that the numbers are not the user's own when the token has expired", async () => {
    // Arrange
    consumptionSources.eloverblik = fakeEloverblik(
      new AuthExpiredError("eloverblik/token"),
    );

    // Act
    await renderSection();

    // Assert
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("Dit token er udløbet eller ugyldigt");
    expect(note).toHaveTextContent(
      "Du ser eksempeldata, ikke dit eget forbrug",
    );
    expect(screen.getByRole("slider")).toBeInTheDocument();
  });

  it("offers to try again when the source fails, and shows no sample data", async () => {
    // Arrange
    consumptionSources.eloverblik = fakeEloverblik(
      new SourceUnavailableError("eloverblik/gettimeseries", "network"),
    );

    // Act
    await renderSection();

    // Assert
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Dit forbrug kunne ikke hentes",
    );
    expect(screen.getByRole("button", { name: "Prøv igen" })).toBeEnabled();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("asks the user to check the meter when there is no access to it", async () => {
    // Arrange
    consumptionSources.eloverblik = fakeEloverblik(
      new MeterAccessError("eloverblik/gettimeseries"),
    );

    // Act
    await renderSection();

    // Assert
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Appen har ikke adgang til din måler",
    );
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });

  it("says that there is no use yet when the source has no data", async () => {
    // Arrange
    consumptionSources.eloverblik = fakeEloverblik();

    // Act
    await renderSection();

    // Assert
    expect(screen.getByText("Intet forbrug endnu")).toBeInTheDocument();
    expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  });
});
