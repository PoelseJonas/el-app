import { describe, expect, it, vi } from "vitest";
import { parseEnv } from "@/lib/config/env";
import packageJson from "../../package.json";
import {
  networkAddresses,
  openForPhone,
  phoneEnvironment,
} from "../../scripts/phone.mjs";

const wifi = [{ address: "192.0.2.10", family: "IPv4", internal: false }];

/** Runs the command without starting anything, and returns what Next.js would have been given. */
function openedWith(args: string[]) {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  const calls: { args: string[]; env: Partial<NodeJS.ProcessEnv> }[] = [];
  openForPhone(
    {
      args,
      env: { ELOVERBLIK_REFRESH_TOKEN: "made-up-token" },
      interfaces: { wifi },
    },
    (nextArgs, env) => calls.push({ args: nextArgs, env }),
  );
  return calls;
}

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

describe("networkAddresses", () => {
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
    const addresses = networkAddresses(interfaces);

    // Assert
    expect(addresses).toEqual(["192.0.2.10"]);
  });
});

describe("npm run phone", () => {
  it("never gives the token to the server it starts", () => {
    // Arrange
    const args = packageJson.scripts.phone.split(" ");

    // Act
    const calls = openedWith(args);

    // Assert: both the build and the server.
    expect(calls.map(({ env }) => env.ELOVERBLIK_REFRESH_TOKEN)).toEqual([
      "",
      "",
    ]);
  });

  it("empties every setting that is not known to be public", () => {
    // Arrange: a new setting in env.ts makes this test fail until someone decides which it is.
    const publicSettings = [
      "PRICE_AREA",
      "ENERGIDATA_BASE_URL",
      "ELOVERBLIK_BASE_URL",
      "ALLOWED_HOSTS",
    ];
    const secrets = Object.keys(
      parseEnv({ ELOVERBLIK_REFRESH_TOKEN: "x" }),
    ).filter((name) => !publicSettings.includes(name));
    const env = Object.fromEntries(secrets.map((name) => [name, "secret"]));

    // Act
    const phoneEnv = phoneEnvironment(env, []);

    // Assert
    expect(phoneEnv).toEqual(
      Object.fromEntries(secrets.map((name) => [name, ""])),
    );
  });

  it("lets the app answer to the computer's network address", () => {
    // Arrange
    const args: string[] = [];

    // Act
    const [, start] = openedWith(args);

    // Assert
    expect(start.args).toContain("0.0.0.0");
    expect(start.env.ALLOWED_HOSTS).toBe("192.0.2.10");
  });
});
