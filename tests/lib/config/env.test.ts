import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/config/env";

describe("parseEnv", () => {
  it("defaults to DK1, the real APIs and no token", () => {
    // Arrange
    const noVariables = {};

    // Act
    const env = parseEnv(noVariables);

    // Assert
    expect(env).toEqual({
      PRICE_AREA: "DK1",
      ENERGIDATA_BASE_URL: "https://api.energidataservice.dk",
      ELOVERBLIK_BASE_URL: "https://api.eloverblik.dk/customerapi/api",
      ELOVERBLIK_REFRESH_TOKEN: undefined,
      ALLOWED_HOSTS: [],
    });
  });

  it("reads several extra host names", () => {
    // Arrange
    const variables = { ALLOWED_HOSTS: "192.0.2.10,192.0.2.11" };

    // Act
    const env = parseEnv(variables);

    // Assert
    expect(env.ALLOWED_HOSTS).toEqual(["192.0.2.10", "192.0.2.11"]);
  });

  it("treats an empty token as missing", () => {
    // Arrange
    const emptyToken = { ELOVERBLIK_REFRESH_TOKEN: "" };

    // Act
    const env = parseEnv(emptyToken);

    // Assert
    expect(env.ELOVERBLIK_REFRESH_TOKEN).toBeUndefined();
  });

  it("rejects an unknown price area", () => {
    // Arrange
    const unknownArea = { PRICE_AREA: "DK3" };

    // Act
    const parse = () => parseEnv(unknownArea);

    // Assert
    expect(parse).toThrow(/PRICE_AREA/);
  });

  it("rejects an Energi Data Service address that is not a URL", () => {
    // Arrange
    const notAUrl = { ENERGIDATA_BASE_URL: "localhost" };

    // Act
    const parse = () => parseEnv(notAUrl);

    // Assert
    expect(parse).toThrow(/ENERGIDATA_BASE_URL/);
  });

  it("rejects an Eloverblik address that is not a URL", () => {
    // Arrange
    const notAUrl = { ELOVERBLIK_BASE_URL: "localhost" };

    // Act
    const parse = () => parseEnv(notAUrl);

    // Assert
    expect(parse).toThrow(/ELOVERBLIK_BASE_URL/);
  });

  it.each([
    "https://api.eloverblik.dk/customerapi/api",
    "http://localhost:4010/api",
    "http://127.0.0.1:4010/api",
    "http://[::1]:4010/api",
  ])(
    "accepts an Eloverblik address the token can safely be sent to: %s",
    (url) => {
      // Arrange
      const variables = { ELOVERBLIK_BASE_URL: url };

      // Act
      const env = parseEnv(variables);

      // Assert
      expect(env.ELOVERBLIK_BASE_URL).toBe(url);
    },
  );

  // The last four only look like this computer.
  it.each([
    "http://api.eloverblik.dk/customerapi/api",
    "ftp://localhost/api",
    "http://localhost.example.com",
    "http://localhost@example.com",
    "http://127.0.0.1.example.com",
    "http://example.com/localhost",
  ])("refuses to send the Eloverblik token unencrypted to %s", (url) => {
    // Arrange
    const variables = { ELOVERBLIK_BASE_URL: url };

    // Act
    const parse = () => parseEnv(variables);

    // Assert
    expect(parse).toThrow(/must use https[^]*ELOVERBLIK_BASE_URL/);
  });

  it("does not show the token when the Eloverblik address is refused", () => {
    // Arrange
    const variables = {
      ELOVERBLIK_BASE_URL: "http://example.com",
      ELOVERBLIK_REFRESH_TOKEN: "fake-secret-token",
    };

    // Act
    const parse = () => parseEnv(variables);

    // Assert: the error is thrown (first line), but without the token.
    expect(parse).toThrow(/^(?![^]*fake-secret-token)[^]*ELOVERBLIK_BASE_URL/);
  });

  it("still accepts http for Energi Data Service, which gets no token", () => {
    // Arrange
    const variables = { ENERGIDATA_BASE_URL: "http://example.com" };

    // Act
    const env = parseEnv(variables);

    // Assert
    expect(env.ENERGIDATA_BASE_URL).toBe("http://example.com");
  });
});
