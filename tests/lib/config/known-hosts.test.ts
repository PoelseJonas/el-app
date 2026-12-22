import { describe, expect, it } from "vitest";
import { canImportFiles, isKnownHost } from "@/lib/config/known-hosts";

describe("isKnownHost", () => {
  it.each(["localhost", "localhost:3000", "127.0.0.1:3000", "[::1]:3000"])(
    "accepts this computer: %s",
    (host) => {
      // Arrange
      const noExtraHosts: string[] = [];

      // Act
      const known = isKnownHost(host, noExtraHosts);

      // Assert
      expect(known).toBe(true);
    },
  );

  // The last four only look like this computer.
  it.each([
    null,
    "",
    "evil.example",
    "192.0.2.10:3001",
    "localhost.evil.example",
    "127.0.0.1.evil.example:3000",
    "localhost@evil.example",
    "evil.example/localhost",
  ])("refuses everything else: %s", (host) => {
    // Arrange
    const noExtraHosts: string[] = [];

    // Act
    const known = isKnownHost(host, noExtraHosts);

    // Assert
    expect(known).toBe(false);
  });

  it("accepts an extra host, but not the ones next to it", () => {
    // Arrange
    const extraHosts = ["192.0.2.10"];

    // Act
    const answers = ["192.0.2.10:3001", "192.0.2.11:3001"].map((host) =>
      isKnownHost(host, extraHosts),
    );

    // Assert
    expect(answers).toEqual([true, false]);
  });
});

describe("canImportFiles", () => {
  it("allows files while only this computer can open the app", () => {
    // Arrange
    const extraHosts: string[] = [];

    // Act
    const allowed = canImportFiles(extraHosts);

    // Assert
    expect(allowed).toBe(true);
  });

  it("refuses files when the app answers to another name", () => {
    // Arrange: what `npm run phone` or a deployed app sets.
    const extraHosts = ["192.0.2.10"];

    // Act
    const allowed = canImportFiles(extraHosts);

    // Assert
    expect(allowed).toBe(false);
  });
});
