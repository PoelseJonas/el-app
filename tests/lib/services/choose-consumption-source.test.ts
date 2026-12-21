import { describe, expect, it } from "vitest";
import type { ConsumptionSource } from "@/lib/domain/sources";
import {
  availableSourceIds,
  chooseConsumptionSource,
} from "@/lib/services/choose-consumption-source";

function fakeSource(id: string): ConsumptionSource {
  return {
    id,
    label: id,
    getMeteringPoints: async () => [],
    getConsumption: async () => [],
  };
}

const withToken = () => ({
  eloverblik: fakeSource("eloverblik"),
  demo: fakeSource("demo"),
});
const withoutToken = () => ({
  eloverblik: undefined,
  demo: fakeSource("demo"),
});

describe("chooseConsumptionSource", () => {
  it("uses the saved choice", () => {
    // Arrange
    const sources = withToken();

    // Act
    const source = chooseConsumptionSource(sources, "demo");

    // Assert
    expect(source.id).toBe("demo");
  });

  it("uses Eloverblik when nothing is saved and there is a token", () => {
    // Arrange
    const sources = withToken();

    // Act
    const source = chooseConsumptionSource(sources, undefined);

    // Assert
    expect(source.id).toBe("eloverblik");
  });

  it("uses demo data when nothing is saved and there is no token", () => {
    // Arrange
    const sources = withoutToken();

    // Act
    const source = chooseConsumptionSource(sources, undefined);

    // Assert
    expect(source.id).toBe("demo");
  });

  it("uses the default when the saved source is no longer available", () => {
    // Arrange
    const sources = withoutToken();

    // Act
    const source = chooseConsumptionSource(sources, "eloverblik");

    // Assert
    expect(source.id).toBe("demo");
  });

  // "constructor" exists on every object, so a plain lookup would find something.
  it.each(["csv", "", "constructor"])(
    "uses the default when the saved id is unknown (%j)",
    (savedId) => {
      // Arrange
      const sources = withToken();

      // Act
      const source = chooseConsumptionSource(sources, savedId);

      // Assert
      expect(source.id).toBe("eloverblik");
    },
  );
});

describe("availableSourceIds", () => {
  it("leaves out a source that is not set up", () => {
    // Arrange
    const sources = withoutToken();

    // Act
    const ids = availableSourceIds(sources);

    // Assert
    expect(ids).toEqual(["demo"]);
  });
});
