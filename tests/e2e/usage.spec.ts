import { expect, test } from "@playwright/test";

// The demo numbers change from day to day, so the tests do not look for an exact number. It is chosen explicitly, because a computer with an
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

test("shows one hour when it is touched, and the whole day again", async ({
  page,
}) => {
  // Arrange
  await page.goto("/usage");
  await page.getByRole("button", { name: "Timer", exact: true }).click();
  await page.getByRole("button", { name: "kWh", exact: true }).click();
  const chart = page.getByRole("slider", { name: "Dit forbrug" });
  const wholeDay = await chart.getAttribute("aria-valuetext");

  // Act: the empty space over the first bar, which is much thinner than a finger.
  const box = (await chart.boundingBox())!;
  await page.mouse.click(box.x + 2, box.y + 2);

  // Assert
  await expect(chart).toHaveAttribute(
    "aria-valuetext",
    /kl\. 0 til 1, \d,\d\d kWh/,
  );

  // Act
  await page.getByRole("button", { name: "Vis hele dagen" }).click();

  // Assert
  await expect(chart).toHaveAttribute("aria-valuetext", wholeDay!);
});
