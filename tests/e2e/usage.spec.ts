import { expect, test } from "@playwright/test";

// The demo source has the same numbers every day, so the tests do not depend on the date: they
// look at the newest day, whatever it is. It is chosen explicitly, because a computer with an
// Eloverblik token in .env.local would otherwise show a real person's consumption.
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([
    { name: "CONSUMPTION_SOURCE", value: "demo", url: baseURL },
  ]);
});

test("says that the numbers are sample data", async ({ page }) => {
  // Arrange
  const banner = page.getByRole("note");

  // Act
  await page.goto("/usage");

  // Assert
  await expect(banner).toContainText("Du ser eksempeldata");
});

test("shows consumption for 7 days", async ({ page }) => {
  // Arrange: header row + 7 days.
  const expectedRows = 8;

  // Act
  await page.goto("/usage");

  // Assert
  const table = page.getByRole("table", { name: "Forbrug pr. dag (kWh)" });
  await expect(table.getByRole("row")).toHaveCount(expectedRows);
});

test("shows a day's hours when the day is pressed", async ({ page }) => {
  // Arrange
  await page.goto("/usage");
  const newestDay = page.getByRole("main").getByRole("button").first();

  // Act
  await newestDay.click();

  // Assert: the demo home uses 1 kWh between 18 and 19.
  await expect(newestDay).toHaveAttribute("aria-expanded", "true");
  const hours = page.getByRole("table", { name: /^Forbrug pr\. time/ });
  await expect(
    hours.getByRole("row").filter({ hasText: "kl. 18-19" }),
  ).toContainText("1,00 kWh");
});
