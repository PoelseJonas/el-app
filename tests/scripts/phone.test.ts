import { describe, expect, it } from "vitest";
import { withoutSecrets } from "../../scripts/phone.mjs";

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
