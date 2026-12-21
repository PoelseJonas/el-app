import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSavedConsumptionSource } from "@/app/settings/get-saved-consumption-source";

// cookies() only exists inside a Next.js request, so each test decides what the cookies hold.
const requestCookies = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = requestCookies.get(name);
      return value === undefined ? undefined : { value };
    },
  }),
}));
// Each test decides which sources are set up, whatever the test computer has a token for.
const consumptionSources = vi.hoisted(
  (): Record<string, { id: string } | undefined> => ({}),
);
vi.mock("@/lib/sources", () => ({ consumptionSources }));

beforeEach(() => {
  requestCookies.clear();
  // Same order as the real registry: without a token only demo is available.
  consumptionSources.eloverblik = undefined;
  consumptionSources.demo = { id: "demo" };
});

describe("getSavedConsumptionSource", () => {
  it("gives the saved source, also when it is not the default", async () => {
    // Arrange: with a token Eloverblik is the default, so only the cookie can give demo.
    consumptionSources.eloverblik = { id: "eloverblik" };
    requestCookies.set("CONSUMPTION_SOURCE", "demo");

    // Act
    const source = await getSavedConsumptionSource();

    // Assert
    expect(source.id).toBe("demo");
  });

  it.each(["eloverblik", "nonsense"])(
    "gives the default, not an error, when the cookie says %j",
    async (savedId) => {
      // Arrange
      requestCookies.set("CONSUMPTION_SOURCE", savedId);

      // Act
      const source = await getSavedConsumptionSource();

      // Assert
      expect(source.id).toBe("demo");
    },
  );

  it("gives the default when nothing is saved", async () => {
    // Arrange
    requestCookies.clear();

    // Act
    const source = await getSavedConsumptionSource();

    // Assert
    expect(source.id).toBe("demo");
  });
});
