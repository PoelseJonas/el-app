import { describe, expect, it } from "vitest";
import { networkUrls, phoneEnvironment } from "../../scripts/phone.mjs";

describe("phoneEnvironment", () => {
  it("empties the Eloverblik token, so the phone only gets demo data", () => {
    // Arrange
    const env = { ELOVERBLIK_REFRESH_TOKEN: "made-up-token" };

    // Act
    const phoneEnv = phoneEnvironment(env, []);

    // Assert: empty and not removed: Next.js would fill a missing variable from .env.local.
    expect(phoneEnv.ELOVERBLIK_REFRESH_TOKEN).toBe("");
  });

  it("empties the token when it is only set in .env.local", () => {
    // Arrange
    const env = {};

    // Act
    const phoneEnv = phoneEnvironment(env, []);

    // Assert
    expect(phoneEnv.ELOVERBLIK_REFRESH_TOKEN).toBe("");
  });

  it("keeps the other variables", () => {
    // Arrange
    const env = { PRICE_AREA: "DK2" };

    // Act
    const phoneEnv = phoneEnvironment(env, []);

    // Assert
    expect(phoneEnv.PRICE_AREA).toBe("DK2");
  });
});

describe("phoneEnvironment with --own-data", () => {
  it("keeps the token, so the phone shows the owner's own usage", () => {
    // Arrange
    const env = { ELOVERBLIK_REFRESH_TOKEN: "made-up-token" };

    // Act
    const phoneEnv = phoneEnvironment(env, ["--own-data"]);

    // Assert
    expect(phoneEnv.ELOVERBLIK_REFRESH_TOKEN).toBe("made-up-token");
  });

  it("leaves a missing token missing, so Next.js reads it from .env.local", () => {
    // Arrange
    const env = { PRICE_AREA: "DK2" };

    // Act
    const phoneEnv = phoneEnvironment(env, ["--own-data"]);

    // Assert
    expect(phoneEnv).not.toHaveProperty("ELOVERBLIK_REFRESH_TOKEN");
  });

  it("stays on demo data when the option is misspelled", () => {
    // Arrange
    const env = { ELOVERBLIK_REFRESH_TOKEN: "made-up-token" };

    // Act
    const phoneEnv = phoneEnvironment(env, ["--own-dat"]);

    // Assert
    expect(phoneEnv.ELOVERBLIK_REFRESH_TOKEN).toBe("");
  });
});

describe("networkUrls", () => {
  it("gives the addresses a phone can open, not the ones only this computer can", () => {
    // Arrange
    const interfaces = {
      loopback: [{ address: "127.0.0.1", family: "IPv4", internal: true }],
      wifi: [
        { address: "fe80::1", family: "IPv6", internal: false },
        { address: "192.0.2.10", family: "IPv4", internal: false },
      ],
    };

    // Act
    const urls = networkUrls(interfaces, "3001");

    // Assert
    expect(urls).toEqual(["http://192.0.2.10:3001"]);
  });
});
