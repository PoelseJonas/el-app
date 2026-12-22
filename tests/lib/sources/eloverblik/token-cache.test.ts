import { describe, expect, it, vi } from "vitest";
import { AuthExpiredError } from "@/lib/domain/errors";
import { createTokenCache } from "@/lib/sources/eloverblik/token-cache";

// #region Test data

const HOUR_MS = 60 * 60_000;

/** A clock the test can move, and a token call that returns "token-1", "token-2" ... */
function setup() {
  let time = Date.parse("2026-12-01T12:00:00Z");
  let calls = 0;
  const fetchToken = vi.fn(async () => `token-${++calls}`);
  const cache = createTokenCache(fetchToken, () => new Date(time));
  const advance = (ms: number) => {
    time += ms;
  };
  return { cache, fetchToken, advance };
}

// #endregion

describe("createTokenCache", () => {
  it("reuses the token within its lifetime", async () => {
    // Arrange
    const { cache, fetchToken, advance } = setup();
    await cache.get();
    advance(23 * HOUR_MS);

    // Act
    const token = await cache.get();

    // Assert
    expect(token).toBe("token-1");
    expect(fetchToken).toHaveBeenCalledTimes(1);
  });

  it("renews shortly before the 24 hours are up", async () => {
    // Arrange
    const { cache, advance } = setup();
    await cache.get();
    advance(24 * HOUR_MS - 60_000);

    // Act
    const token = await cache.get();

    // Assert
    expect(token).toBe("token-2");
  });

  it("shares one token call between simultaneous callers", async () => {
    // Arrange
    const { cache, fetchToken } = setup();

    // Act
    const tokens = await Promise.all([cache.get(), cache.get(), cache.get()]);

    // Assert
    expect(tokens).toEqual(["token-1", "token-1", "token-1"]);
    expect(fetchToken).toHaveBeenCalledTimes(1);
  });

  it("does not remember a failed token call", async () => {
    // Arrange
    const { cache, fetchToken } = setup();
    fetchToken.mockRejectedValueOnce(new Error("temporary"));
    await cache.get().catch(() => undefined);

    // Act
    const token = await cache.get();

    // Assert
    expect(token).toBe("token-1");
  });

  it("repeats a refusal for a minute without a new token call", async () => {
    // Arrange
    const { cache, fetchToken, advance } = setup();
    const refusal = new AuthExpiredError("eloverblik/token");
    fetchToken.mockRejectedValueOnce(refusal);
    await cache.get().catch(() => undefined);
    advance(59_999);

    // Act
    const result = cache.get();

    // Assert
    await expect(result).rejects.toBe(refusal);
    expect(fetchToken).toHaveBeenCalledTimes(1);
  });

  it("asks again a minute after a refusal", async () => {
    // Arrange
    const { cache, fetchToken, advance } = setup();
    fetchToken.mockRejectedValueOnce(new AuthExpiredError("eloverblik/token"));
    await cache.get().catch(() => undefined);
    advance(60_000);

    // Act
    const token = await cache.get();

    // Assert
    expect(token).toBe("token-1");
  });

  it("fetches a new token after the current one is discarded", async () => {
    // Arrange
    const { cache } = setup();
    cache.discard(await cache.get());

    // Act
    const token = await cache.get();

    // Assert
    expect(token).toBe("token-2");
  });

  it("keeps the new token when a slow caller discards the old one", async () => {
    // Arrange: two calls were rejected with token-1; the first has already renewed it.
    const { cache } = setup();
    const oldToken = await cache.get();
    cache.discard(oldToken);
    await cache.get();
    cache.discard(oldToken);

    // Act
    const token = await cache.get();

    // Assert
    expect(token).toBe("token-2");
  });

  it("repeats the error for a minute when the current token is refused", async () => {
    // Arrange
    const { cache, fetchToken, advance } = setup();
    const refusal = new AuthExpiredError("eloverblik/gettimeseries");
    cache.refuse(await cache.get(), refusal);
    advance(59_999);

    // Act
    const result = cache.get();

    // Assert
    await expect(result).rejects.toBe(refusal);
    expect(fetchToken).toHaveBeenCalledTimes(1);
  });

  it("ignores a refusal of an older token", async () => {
    // Arrange
    const { cache } = setup();
    const oldToken = await cache.get();
    cache.discard(oldToken);
    await cache.get();
    cache.refuse(oldToken, new AuthExpiredError("eloverblik/gettimeseries"));

    // Act
    const token = await cache.get();

    // Assert
    expect(token).toBe("token-2");
  });

  it("ignores a refusal of an expiring token while the new one is on its way", async () => {
    // Arrange
    const { cache, advance } = setup();
    const oldToken = await cache.get();
    advance(24 * HOUR_MS);
    const renewal = cache.get();
    cache.refuse(oldToken, new AuthExpiredError("eloverblik/gettimeseries"));

    // Act
    const token = await cache.get();

    // Assert
    expect(token).toBe("token-2");
    expect(await renewal).toBe("token-2");
  });
});
