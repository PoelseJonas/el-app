import { get } from "node:http";
import { expect, test } from "@playwright/test";

/** Playwright's own requests always send the real host name, so this uses Node directly. */
function statusFor(url: string, host: string): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    get(url, { headers: { host } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    }).on("error", reject);
  });
}

// A foreign website can point its own name at 127.0.0.1 ("DNS rebinding") and would then be
// able to read the page in the owner's browser.
for (const path of ["/", "/usage", "/settings"]) {
  test(`${path} is refused under a foreign host name`, async ({ baseURL }) => {
    // Arrange
    const url = new URL(path, baseURL).href;

    // Act
    const status = await statusFor(url, "evil.example");

    // Assert
    expect(status).toBe(403);
  });
}
