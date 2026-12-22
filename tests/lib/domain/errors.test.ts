import { describe, expect, it } from "vitest";
import {
  AuthExpiredError,
  MeterAccessError,
  RateLimitedError,
} from "@/lib/domain/errors";

describe("AuthExpiredError", () => {
  it("names the source, so the UI and the log can tell which token to renew", () => {
    // Arrange
    const source = "eloverblik/token";

    // Act
    const error = new AuthExpiredError(source);

    // Assert
    expect(error).toMatchObject({ name: "AuthExpiredError", source });
    expect(error.message).toBe("eloverblik/token: token expired or invalid");
  });
});

describe("MeterAccessError", () => {
  it("names the source and says that access is missing", () => {
    // Arrange
    const source = "eloverblik/gettimeseries";

    // Act
    const error = new MeterAccessError(source);

    // Assert
    expect(error).toMatchObject({ name: "MeterAccessError", source });
    expect(error.message).toBe(
      "eloverblik/gettimeseries: no access to the meter",
    );
  });
});

describe("RateLimitedError", () => {
  it("carries how long to wait when the API says so", () => {
    // Arrange
    const retryAfterSeconds = 60;

    // Act
    const error = new RateLimitedError("eloverblik/token", retryAfterSeconds);

    // Assert
    expect(error).toMatchObject({
      name: "RateLimitedError",
      retryAfterSeconds,
    });
    expect(error.message).toBe("eloverblik/token rate limited (retry in 60 s)");
  });

  it("does not guess a wait when the API gives none", () => {
    // Arrange
    const source = "eloverblik/token";

    // Act
    const error = new RateLimitedError(source);

    // Assert
    expect(error.retryAfterSeconds).toBeUndefined();
    expect(error.message).toBe("eloverblik/token rate limited");
  });
});
