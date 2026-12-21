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
// No Eloverblik source, as when there is no token, whatever the test computer has set up.
vi.mock("@/lib/sources", () => ({
  consumptionSources: { eloverblik: undefined, demo: { id: "demo" } },
}));

beforeEach(() => {
  requestCookies.clear();
});

describe("getSavedConsumptionSource", () => {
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
