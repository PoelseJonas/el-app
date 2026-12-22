import { expect, test } from "@playwright/test";

// Demo data can always be chosen, also without an Eloverblik token.
test("shows sample data after it is chosen in settings", async ({ page }) => {
  // Arrange
  await page.goto("/settings");
  const demo = page.getByRole("button", { name: "Eksempeldata" });
  await demo.click();
  await expect(demo).toHaveAttribute("aria-pressed", "true");

  // Act
  await page.goto("/usage");

  // Assert
  await expect(page.getByRole("note")).toContainText("Du ser eksempeldata");
});
