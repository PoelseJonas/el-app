import { describe, expect, it, vi } from "vitest";
import type { Fetch } from "@/lib/sources/api-call";
import { createEnergiDataMunicipalitySource } from "@/lib/sources/energidata/municipality-client";
import fixture from "@tests/fixtures/energidata/private-consumption-heating-month.json";

describe("createEnergiDataMunicipalitySource", () => {
  it("asks for all municipalities in one call, however many times it is used", async () => {
    // Arrange
    const fetch = vi.fn<Fetch>(async () => Response.json(fixture));
    const source = createEnergiDataMunicipalitySource({ fetch });
    await source.getMunicipalityConsumption();

    // Act
    const consumption = await source.getMunicipalityConsumption();

    // Assert
    expect(consumption).toHaveLength(21);
    expect(fetch).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetch.mock.calls[0][0]));
    expect(url.origin + url.pathname).toBe(
      "https://api.energidataservice.dk/dataset/PrivateConsumptionHeatingMonth",
    );
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      start: "StartOfMonth",
      startOffset: "-P12M",
      limit: "0",
    });
  });

  it("says how long to wait when there were too many calls", async () => {
    // Arrange: status and header as the API really answered on 23.12.2026.
    const source = createEnergiDataMunicipalitySource({
      fetch: async () =>
        new Response("", { status: 429, headers: { "Retry-After": "236" } }),
    });

    // Act
    const result = source.getMunicipalityConsumption();

    // Assert
    await expect(result).rejects.toMatchObject({
      name: "RateLimitedError",
      source: "energidata/PrivateConsumptionHeatingMonth",
      retryAfterSeconds: 236,
    });
  });
});
