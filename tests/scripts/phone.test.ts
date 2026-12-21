import { describe, expect, it } from "vitest";
import { networkUrls, withoutSecrets } from "../../scripts/phone.mjs";

describe("withoutSecrets", () => {
  it("empties the Eloverblik token, so the phone only gets demo data", () => {
    // Arrange
    const env = { ELOVERBLIK_REFRESH_TOKEN: "made-up-token" };

    // Act
    const phoneEnv = withoutSecrets(env);

    // Assert: empty and not removed: Next.js would fill a missing variable from .env.local.
    expect(phoneEnv.ELOVERBLIK_REFRESH_TOKEN).toBe("");
  });

  it("empties the token when it is only set in .env.local", () => {
    // Arrange
    const env = {};

    // Act
    const phoneEnv = withoutSecrets(env);

    // Assert
    expect(phoneEnv.ELOVERBLIK_REFRESH_TOKEN).toBe("");
  });

  it("keeps the other variables", () => {
    // Arrange
    const env = { PRICE_AREA: "DK2" };

    // Act
    const phoneEnv = withoutSecrets(env);

    // Assert
    expect(phoneEnv.PRICE_AREA).toBe("DK2");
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
