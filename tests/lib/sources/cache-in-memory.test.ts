import { describe, expect, it, vi } from "vitest";
import { AuthExpiredError } from "@/lib/domain/errors";
import type { ConsumptionSource } from "@/lib/domain/sources";
import type { ConsumptionPoint } from "@/lib/domain/types";
import { cacheInMemory } from "@/lib/sources/cache-in-memory";

// #region Test data

const monday = {
  start: new Date("2026-10-25T23:00:00Z"),
  end: new Date("2026-10-26T23:00:00Z"),
};
const tuesday = {
  start: new Date("2026-10-26T23:00:00Z"),
  end: new Date("2026-10-27T23:00:00Z"),
};
const MS_PER_MINUTE = 60_000;

/** Finds the meters and reads the first one. */
async function readLikeAPage(source: ConsumptionSource) {
  const [meter] = await source.getMeteringPoints();
  return source.getConsumption(monday, meter.id);
}

/** A new source for each test, which counts its calls. */
function fakeSource() {
  return {
    id: "fake",
    getMeteringPoints: vi.fn<ConsumptionSource["getMeteringPoints"]>(
      async () => [],
    ),
    getConsumption: vi.fn<ConsumptionSource["getConsumption"]>(
      async (range, meterId) => [oneKwh(range.start, meterId)],
    ),
  };
}

function oneKwh(start: Date, meteringPointId: string): ConsumptionPoint {
  return {
    meteringPointId,
    start,
    intervalLength: "hour",
    quantity: 1,
    unit: "kWh",
  };
}

/** A clock the test moves itself. */
function fakeClock() {
  let time = new Date("2026-10-28T12:00:00Z").getTime();
  return {
    now: () => new Date(time),
    wait: (minutes: number) => {
      time += minutes * MS_PER_MINUTE;
    },
  };
}

// #endregion

describe("cacheInMemory", () => {
  it("asks the source once for the same meter and period", async () => {
    // Arrange
    const source = fakeSource();
    const cached = cacheInMemory(source);
    const first = await cached.getConsumption(monday, "meter-a");

    // Act
    const second = await cached.getConsumption({ ...monday }, "meter-a");

    // Assert
    expect(second).toEqual(first);
    expect(source.getConsumption).toHaveBeenCalledOnce();
  });

  it("does not mix up two meters", async () => {
    // Arrange
    const cached = cacheInMemory(fakeSource());
    await cached.getConsumption(monday, "meter-a");

    // Act
    const [point] = await cached.getConsumption(monday, "meter-b");

    // Assert
    expect(point.meteringPointId).toBe("meter-b");
  });

  it("does not mix up two periods", async () => {
    // Arrange
    const cached = cacheInMemory(fakeSource());
    await cached.getConsumption(monday, "meter-a");

    // Act
    const [point] = await cached.getConsumption(tuesday, "meter-a");

    // Assert
    expect(point.start).toEqual(tuesday.start);
  });

  it("shares one call between visitors who ask at the same time", async () => {
    // Arrange
    const source = fakeSource();
    const cached = cacheInMemory(source);

    // Act
    await Promise.all([cached.getMeteringPoints(), cached.getMeteringPoints()]);

    // Assert
    expect(source.getMeteringPoints).toHaveBeenCalledOnce();
  });

  it("shows the week again within the hour without asking the source", async () => {
    // Arrange: the same steps as when the usage page is opened twice, 59 minutes apart.
    const source = fakeSource();
    source.getMeteringPoints.mockResolvedValue([
      { id: "meter-a", consumptionType: "electricity", label: "Test" },
    ]);
    const clock = fakeClock();
    const cached = cacheInMemory(source, clock.now);
    await readLikeAPage(cached);
    clock.wait(59);

    // Act
    await readLikeAPage(cached);

    // Assert
    expect(source.getMeteringPoints).toHaveBeenCalledOnce();
    expect(source.getConsumption).toHaveBeenCalledOnce();
  });

  it("asks again after an hour, so late data shows up", async () => {
    // Arrange
    const source = fakeSource();
    const clock = fakeClock();
    const cached = cacheInMemory(source, clock.now);
    await cached.getConsumption(monday, "meter-a");
    clock.wait(60);

    // Act
    await cached.getConsumption(monday, "meter-a");

    // Assert
    expect(source.getConsumption).toHaveBeenCalledTimes(2);
  });

  it("does not remember an error", async () => {
    // Arrange
    const source = fakeSource();
    source.getMeteringPoints.mockRejectedValueOnce(new Error("temporary"));
    const cached = cacheInMemory(source);
    await cached.getMeteringPoints().catch(() => undefined);

    // Act
    const meters = await cached.getMeteringPoints();

    // Assert
    expect(meters).toEqual([]);
  });

  it("passes on the original error, so its type can be checked", async () => {
    // Arrange
    const source = fakeSource();
    source.getMeteringPoints.mockRejectedValue(new AuthExpiredError("fake"));
    const cached = cacheInMemory(source);

    // Act
    const result = cached.getMeteringPoints();

    // Assert
    await expect(result).rejects.toBeInstanceOf(AuthExpiredError);
  });

  it("does not share data between two sources (two people's tokens)", async () => {
    // Arrange
    const mine = cacheInMemory(fakeSource());
    const otherSource = fakeSource();
    const others = cacheInMemory(otherSource);
    await mine.getConsumption(monday, "meter-a");

    // Act
    await others.getConsumption(monday, "meter-a");

    // Assert
    expect(otherSource.getConsumption).toHaveBeenCalledOnce();
  });
});
