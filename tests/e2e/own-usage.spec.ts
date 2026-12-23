import { expect, test } from "@playwright/test";

test("shows a touched step and finds the way back", async ({ page }) => {
  // Arrange: no token is set up, so the card shows demo data.
  await page.goto("/");
  const chart = page.getByRole("slider", { name: "Dit forbrug" });
  const back = page.getByRole("button", { name: "Tilbage" });
  await page.getByRole("button", { name: "Uger", exact: true }).click();
  const newestWeek = await chart.getAttribute("aria-valuetext");
  await expect(back).toBeHidden();

  // Act: touch the oldest week, which is the first step from the left.
  const box = (await chart.boundingBox())!;
  await page.mouse.click(box.x + 5, box.y + box.height / 2);

  // Assert
  await expect(back).toBeVisible();
  await expect(chart).not.toHaveAttribute("aria-valuetext", newestWeek!);

  // Act
  await back.click();

  // Assert
  await expect(chart).toHaveAttribute("aria-valuetext", newestWeek!);
});
