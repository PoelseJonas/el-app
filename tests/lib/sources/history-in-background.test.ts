import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PriceArea } from "@/lib/domain/types";
import { createHistoryInBackground } from "@/lib/sources/history-in-background";

// #region Test data

const november = {
  start: new Date("2025-10-31T23:00:00Z"),
  end: new Date("2026-10-31T23:00:00Z"),
};
const december = {
  start: new Date("2025-11-30T23:00:00Z"),
  end: new Date("2026-11-30T23:00:00Z"),
};
const A_MINUTE = 61_000;

type Load = (
  range: { start: Date; end: Date },
  area: PriceArea,
) => Promise<string[]>;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

// #endregion

describe("createHistoryInBackground", () => {
  it("waits a minute, because today's values have just used the one call allowed", async () => {
    // Arrange
    const load = vi.fn<Load>(async () => ["old"]);
    const history = createHistoryInBackground(load);
    history.get(november, "DK1");

    // Act
    await vi.advanceTimersByTimeAsync(59_000);
    const callsWithinAMinute = load.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2_000);

    // Assert
    expect(callsWithinAMinute).toBe(0);
    expect(load).toHaveBeenCalledOnce();
    expect(history.get(november, "DK1")).toEqual(["old"]);
  });

  it("only loads once, however many ask", async () => {
    // Arrange
    const load = vi.fn<Load>(async () => ["old"]);
    const history = createHistoryInBackground(load);

    // Act
    history.get(november, "DK1");
    history.get(november, "DK1");
    await vi.advanceTimersByTimeAsync(5 * A_MINUTE);
    history.get(november, "DK1");
    await vi.advanceTimersByTimeAsync(5 * A_MINUTE);

    // Assert
    expect(load).toHaveBeenCalledOnce();
  });

  it("keeps the values of one price area away from the other", async () => {
    // Arrange
    const history = createHistoryInBackground<string>(async (_range, area) => [
      area,
    ]);
    history.get(november, "DK1");
    history.get(november, "DK2");

    // Act
    await vi.advanceTimersByTimeAsync(5 * A_MINUTE);

    // Assert
    expect(history.get(november, "DK1")).toEqual(["DK1"]);
    expect(history.get(november, "DK2")).toEqual(["DK2"]);
  });

  it("gives the old values while a newer period is loading", async () => {
    // Arrange
    const history = createHistoryInBackground<string>(async (range) => [
      range === november ? "november" : "december",
    ]);
    history.get(november, "DK1");
    await vi.advanceTimersByTimeAsync(A_MINUTE);

    // Act
    const whileLoading = history.get(december, "DK1");
    await vi.advanceTimersByTimeAsync(A_MINUTE);

    // Assert
    expect(whileLoading).toEqual(["november"]);
    expect(history.get(december, "DK1")).toEqual(["december"]);
  });

  it("tries 3 times, gives up, and tries again after 10 minutes", async () => {
    // Arrange
    const load = vi.fn<Load>(async () => {
      throw new Error("429");
    });
    const history = createHistoryInBackground(load);
    history.get(november, "DK1");

    // Act
    await vi.advanceTimersByTimeAsync(4 * A_MINUTE);
    const values = history.get(november, "DK1");
    const isLoadingAfterGivingUp = history.isLoading();
    const callsBeforePause = load.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10 * A_MINUTE);
    history.get(november, "DK1");
    await vi.advanceTimersByTimeAsync(A_MINUTE);

    // Assert
    expect(values).toEqual([]);
    expect(isLoadingAfterGivingUp).toBe(false);
    expect(callsBeforePause).toBe(3);
    expect(load).toHaveBeenCalledTimes(4);
  });
});
