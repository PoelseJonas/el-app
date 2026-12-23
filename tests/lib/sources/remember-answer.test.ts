import { describe, expect, it, vi } from "vitest";
import { RateLimitedError, SourceUnavailableError } from "@/lib/domain/errors";
import { rememberAnswer } from "@/lib/sources/remember-answer";

/** A clock the test moves itself. */
function fakeClock() {
  let time = new Date("2026-12-23T12:00:00Z").getTime();
  return {
    now: () => new Date(time),
    waitSeconds: (seconds: number) => {
      time += seconds * 1000;
    },
  };
}

const ONE_DAY_SECONDS = 24 * 60 * 60;

describe("rememberAnswer", () => {
  it("shares one call between visitors who ask at the same time", async () => {
    // Arrange
    const load = vi.fn(async () => "answer");
    const ask = rememberAnswer(load);

    // Act
    const answers = await Promise.all([ask(), ask()]);

    // Assert
    expect(answers).toEqual(["answer", "answer"]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["keeps the answer for a day", ONE_DAY_SECONDS - 1, 1],
    ["asks again after a day", ONE_DAY_SECONDS, 2],
  ])("%s", async (_name, seconds, expectedCalls) => {
    // Arrange
    const clock = fakeClock();
    const load = vi.fn(async () => "answer");
    const ask = rememberAnswer(load, clock.now);
    await ask();
    clock.waitSeconds(seconds);

    // Act
    await ask();

    // Assert
    expect(load).toHaveBeenCalledTimes(expectedCalls);
  });

  it.each([
    ["makes no call while the source asks us to wait", 218, 217, 1],
    ["calls again when the wait is over", 218, 218, 2],
    ["waits 5 minutes when the source does not say", undefined, 299, 1],
    ["calls again after those 5 minutes", undefined, 300, 2],
  ])("%s", async (_name, retryAfter, seconds, expectedCalls) => {
    // Arrange
    const clock = fakeClock();
    const load = vi.fn(async () => {
      throw new RateLimitedError("test", retryAfter);
    });
    const ask = rememberAnswer(load, clock.now);
    await ask().catch(() => undefined);
    clock.waitSeconds(seconds);

    // Act
    const result = ask();

    // Assert
    await expect(result).rejects.toBeInstanceOf(RateLimitedError);
    expect(load).toHaveBeenCalledTimes(expectedCalls);
  });

  it("does not keep other errors", async () => {
    // Arrange
    const load = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(new SourceUnavailableError("test", "network"))
      .mockResolvedValue("answer");
    const ask = rememberAnswer(load, fakeClock().now);
    await ask().catch(() => undefined);

    // Act
    const answer = await ask();

    // Assert
    expect(answer).toBe("answer");
  });
});
