import { afterEach, describe, expect, it, vi } from "vitest";
import { parseEnv } from "@/lib/config/env";
import type { ConsumptionSource } from "@/lib/domain/sources";
import { chooseConsumptionSource } from "@/lib/services/choose-consumption-source";
import { createConsumptionSources } from "@/lib/sources";
import {
  forgetImportedConsumption,
  keepImportedConsumption,
} from "@/lib/sources/csv/csv-consumption-source";

afterEach(() => {
  vi.unstubAllGlobals();
});

const day = {
  start: new Date("2026-10-26T23:00:00Z"),
  end: new Date("2026-10-27T23:00:00Z"),
};

/** Finds the meters and reads the first one. */
async function readLikeAPage(source: ConsumptionSource) {
  const [meter] = await source.getMeteringPoints();
  return source.getConsumption(day, meter.id);
}

/** Answers like Eloverblik for a customer with one meter that has no consumption yet. */
async function fakeEloverblikApi(url: string): Promise<Response> {
  const meterId = "571313000000000000";
  if (url.endsWith("/token")) return Response.json({ result: "fake-access" });
  if (url.includes("/meteringpoints/")) {
    return Response.json({
      result: [{ meteringPointId: meterId, typeOfMP: "E17" }],
    });
  }
  const noDataAvailable = 30015;
  return Response.json({
    result: [{ id: meterId, success: false, errorCode: noDataAvailable }],
  });
}

afterEach(forgetImportedConsumption);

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

  it("does not call Eloverblik again when the same week is shown twice", async () => {
    // Arrange
    const fetchFn = vi.fn(fakeEloverblikApi);
    vi.stubGlobal("fetch", fetchFn);
    const env = parseEnv({ ELOVERBLIK_REFRESH_TOKEN: "fake-token" });
    const sources = createConsumptionSources(env);
    const source = chooseConsumptionSource(sources, "eloverblik");
    await readLikeAPage(source);

    // Act
    await readLikeAPage(source);

    // Assert: token, meters and consumption, once each.
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("has a CSV source only while a file is imported", () => {
    // Arrange: the same registry before and after, because the app creates it once.
    const sources = createConsumptionSources(parseEnv({}));
    const before = sources.csv;

    // Act
    keepImportedConsumption({ points: [], leftOutHourCount: 0 });

    // Assert
    expect(before).toBeUndefined();
    expect(sources.csv?.id).toBe("csv");
  });

  it("does not make an imported file the default for those who did not choose it", () => {
    // Arrange
    const sources = createConsumptionSources(parseEnv({}));
    keepImportedConsumption({ points: [], leftOutHourCount: 0 });
    const nothingSaved = undefined;

    // Act
    const source = chooseConsumptionSource(sources, nothingSaved);

    // Assert
    expect(source.id).toBe("demo");
  });
});
