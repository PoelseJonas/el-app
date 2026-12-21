import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
// Adds DOM matchers such as toBeInTheDocument() to expect().
import "@testing-library/jest-dom/vitest";

// React warnings that point to real bugs, not just noise. They are only logged by React, so
// without this a test would pass even though the code is wrong (decided 11.12.2026,
// docs/decisions.md). Add a pattern here when another warning is serious enough.
const SERIOUS_REACT_WARNINGS = [
  // Two list items with the same key: React may reuse the wrong row when the list changes,
  // e.g. the two "02" hours on the day summer time ends.
  /Encountered two children with the same key/,
  /Each child in a list should have a unique "key" prop/,
];

let seriousWarnings: string[] = [];

beforeEach(() => {
  seriousWarnings = [];
  const originalError = console.error;
  vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
    rememberIfSerious(args);
    originalError(...args);
  });
});

// Testing Library only unmounts rendered components automatically when Vitest runs with
// `globals: true`. We don't, so without this each test would see the previous test's DOM.
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  failOnSeriousWarnings();
});

// #region Helpers

/** React passes a format string plus values ("... key, `%s`."), so all parts are joined. */
function rememberIfSerious(args: unknown[]) {
  const message = args.map(String).join(" ");
  const isSerious = SERIOUS_REACT_WARNINGS.some((pattern) =>
    pattern.test(message),
  );
  if (isSerious) seriousWarnings.push(message);
}

// Thrown here, not inside console.error, because React catches errors thrown while it renders.
function failOnSeriousWarnings() {
  if (seriousWarnings.length === 0) return;
  throw new Error(
    `React warned about a bug during the test:\n${seriousWarnings.join("\n")}`,
  );
}

// #endregion
