import { beforeEach, describe, expect, it, vi } from "vitest";
import { setConsumptionSource } from "@/app/settings/actions";

// cookies() only exists inside a Next.js request, so the test records what would be set.
const cookieStore = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
// No Eloverblik source, as when there is no token, whatever the test computer has set up.
vi.mock("@/lib/sources", () => ({
  consumptionSources: { eloverblik: undefined, demo: { id: "demo" } },
}));

beforeEach(() => {
  cookieStore.set.mockReset();
});

function form(source: string): FormData {
  const data = new FormData();
  data.set("consumptionSource", source);
  return data;
}

describe("setConsumptionSource", () => {
  it("saves only the source's id, in a cookie page scripts cannot read", async () => {
    // Arrange
    const demo = form("demo");

    // Act
    await setConsumptionSource(demo);

    // Assert
    expect(cookieStore.set).toHaveBeenCalledExactlyOnceWith(
      "CONSUMPTION_SOURCE",
      "demo",
      expect.objectContaining({ httpOnly: true, sameSite: "lax" }),
    );
  });

  it("remembers the choice for a year", async () => {
    // Arrange
    const demo = form("demo");
    const secondsInAYear = 365 * 24 * 60 * 60;

    // Act
    await setConsumptionSource(demo);

    // Assert
    expect(cookieStore.set).toHaveBeenCalledExactlyOnceWith(
      "CONSUMPTION_SOURCE",
      "demo",
      expect.objectContaining({ maxAge: secondsInAYear }),
    );
  });

  it.each(["eloverblik", "csv", ""])(
    "ignores a source that is not available (%j)",
    async (id) => {
      // Arrange
      const unavailable = form(id);

      // Act
      await setConsumptionSource(unavailable);

      // Assert
      expect(cookieStore.set).not.toHaveBeenCalled();
    },
  );
});
