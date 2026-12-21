import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEnv } from "@/lib/config/env";
import { chooseConsumptionSource } from "@/lib/services/choose-consumption-source";
import { createConsumptionSources } from "@/lib/sources";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createConsumptionSources", () => {
  it("has no Eloverblik source without a token", () => {
    // Arrange
    const env = parseEnv({ ELOVERBLIK_REFRESH_TOKEN: "" });

    // Act
    const sources = createConsumptionSources(env);

    // Assert
    expect(sources.eloverblik).toBeUndefined();
    expect(sources.demo).toBeDefined();
  });

  it("registers each source under its own id", () => {
    // Arrange
    const env = parseEnv({ ELOVERBLIK_REFRESH_TOKEN: "fake-token" });

    // Act
    const sources = createConsumptionSources(env);

    // Assert: the id is what the cookie holds, so it has to match the key.
    expect(sources.eloverblik?.id).toBe("eloverblik");
    expect(sources.demo.id).toBe("demo");
  });

  it("makes Eloverblik the default when there is a token", () => {
    // Arrange: the order in the registry decides, so the real registry is used here.
    const env = parseEnv({ ELOVERBLIK_REFRESH_TOKEN: "fake-token" });
    const sources = createConsumptionSources(env);
    const nothingSaved = undefined;

    // Act
    const source = chooseConsumptionSource(sources, nothingSaved);

    // Assert
    expect(source.id).toBe("eloverblik");
  });

  it("calls the Eloverblik address from the environment", async () => {
    // Arrange
    const fetchFn = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetchFn);
    const env = parseEnv({
      ELOVERBLIK_REFRESH_TOKEN: "fake-token",
      ELOVERBLIK_BASE_URL: "http://localhost:4999/api",
    });
    const { eloverblik } = createConsumptionSources(env);

    // Act
    await eloverblik?.getMeteringPoints().catch(() => undefined);

    // Assert
    expect(fetchFn).toHaveBeenCalledExactlyOnceWith(
      "http://localhost:4999/api/token",
      expect.anything(),
    );
  });
});
