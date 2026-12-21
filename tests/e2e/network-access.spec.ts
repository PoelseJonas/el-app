import { networkInterfaces } from "node:os";
import { expect, test } from "@playwright/test";

// The app has no login, so nobody but the owner's own computer may open it.
// `npm run phone` is the deliberate exception, and it only shows demo data.
test("the app cannot be opened through the computer's network address", async ({
  baseURL,
  request,
}) => {
  // Arrange
  const networkAddress = Object.values(networkInterfaces())
    .flat()
    .find(
      (address) => address?.family === "IPv4" && !address.internal,
    )?.address;
  test.skip(!networkAddress, "This computer is not on a network");
  const url = new URL(baseURL!);
  url.hostname = networkAddress!;

  // Act
  const openFromNetwork = request.get(url.href);

  // Assert
  await expect(openFromNetwork).rejects.toThrow("ECONNREFUSED");
});
