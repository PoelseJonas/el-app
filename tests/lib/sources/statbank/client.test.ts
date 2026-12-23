import { describe, expect, it, vi } from "vitest";
import type { Fetch } from "@/lib/sources/api-call";
import { createStatbankDwellingSource } from "@/lib/sources/statbank/client";
import fixture from "@tests/fixtures/statbank/bol102.json";

describe("createStatbankDwellingSource", () => {
  it("asks once for the newest count in every municipality", async () => {
    // Arrange
    const fetch = vi.fn<Fetch>(async () => Response.json(fixture));
    const source = createStatbankDwellingSource({ fetch });
    await source.getDwellingCounts();

    // Act
    const counts = await source.getDwellingCounts();

    // Assert: 6 municipalities with 4 groups each.
    expect(counts).toHaveLength(24);
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("https://api.statbank.dk/v1/data");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      table: "BOL102",
      variables: expect.arrayContaining([
        { code: "AMT", values: ["*"] },
        // Only homes that are lived in.
        { code: "BEBO", values: ["1000"] },
        { code: "Tid", values: ["(1)"] },
      ]),
    });
  });

  it("allows 30 seconds, because the first call of the day is slow", async () => {
    // Arrange
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const source = createStatbankDwellingSource({
      fetch: async () => Response.json(fixture),
    });

    // Act
    await source.getDwellingCounts();

    // Assert
    expect(timeout.mock.calls).toEqual([[30_000]]);
  });

  it("throws a typed error on an HTTP error", async () => {
    // Arrange
    const source = createStatbankDwellingSource({
      fetch: async () => new Response("", { status: 400 }),
    });

    // Act
    const result = source.getDwellingCounts();

    // Assert
    await expect(result).rejects.toMatchObject({
      name: "SourceUnavailableError",
      source: "statbank/BOL102",
      status: 400,
    });
  });
});
