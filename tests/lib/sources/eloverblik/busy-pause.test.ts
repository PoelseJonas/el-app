import { describe, expect, it } from "vitest";
import { createBusyPause } from "@/lib/sources/eloverblik/busy-pause";

// #region Test data

const SOURCE = "eloverblik/gettimeseries";

/** A pause with a clock the test can move. */
function setup() {
  let time = Date.parse("2026-12-21T12:00:00Z");
  const pause = createBusyPause(() => new Date(time));
  const advance = (seconds: number) => {
    time += seconds * 1000;
  };
  return { pause, advance };
}

// #endregion

describe("createBusyPause", () => {
  it("lets calls through when nothing has been refused", () => {
    // Arrange
    const { pause } = setup();

    // Act
    const act = () => pause.check(SOURCE);

    // Assert
    expect(act).not.toThrow();
  });

  it("says how long is left, not how long the wait was", () => {
    // Arrange
    const { pause, advance } = setup();
    pause.start(429, 60);
    advance(45);

    // Act
    const act = () => pause.check(SOURCE);

    // Assert
    expect(act).toThrow(
      expect.objectContaining({
        name: "RateLimitedError",
        source: SOURCE,
        retryAfterSeconds: 15,
      }),
    );
  });

  it("does not let a later, shorter wait cut a longer one short", () => {
    // Arrange: two calls were on their way at the same time and were told to wait differently.
    const { pause, advance } = setup();
    pause.start(429, 120);
    pause.start(503, 5);
    advance(119);

    // Act
    const act = () => pause.check(SOURCE);

    // Assert
    expect(act).toThrow(expect.objectContaining({ name: "RateLimitedError" }));
  });

  it("still waits 10 minutes when told to wait a day", () => {
    // Arrange
    const { pause, advance } = setup();
    pause.start(429, 86_400);
    advance(10 * 60 - 1);

    // Act
    const act = () => pause.check(SOURCE);

    // Assert
    expect(act).toThrow(expect.objectContaining({ name: "RateLimitedError" }));
  });

  it("waits at least 10 seconds, even when told not to wait", () => {
    // Arrange
    const { pause, advance } = setup();
    pause.start(429, 0);
    advance(9);

    // Act
    const act = () => pause.check(SOURCE);

    // Assert
    expect(act).toThrow(expect.objectContaining({ name: "RateLimitedError" }));
  });

  it("lets calls through 10 seconds after being told not to wait", () => {
    // Arrange
    const { pause, advance } = setup();
    pause.start(429, 0);
    advance(10);

    // Act
    const act = () => pause.check(SOURCE);

    // Assert
    expect(act).not.toThrow();
  });

  it("never waits more than 10 minutes", () => {
    // Arrange
    const { pause, advance } = setup();
    pause.start(429, 86_400);
    advance(10 * 60);

    // Act
    const act = () => pause.check(SOURCE);

    // Assert
    expect(act).not.toThrow();
  });
});
