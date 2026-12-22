import { expect, test, type Page } from "@playwright/test";
import { csvExport, type CsvRow } from "../helpers/csv-export";

const MS_PER_HOUR = 3_600_000;

/** Danish time as the export writes it: "01-12-2026 00:00:00". */
function danishTime(instant: number): string {
  const [date, time] = new Date(instant)
    .toLocaleString("sv-SE", { timeZone: "Europe/Copenhagen" })
    .split(" ");
  return `${date.split("-").reverse().join("-")} ${time}`;
}

/** The file writes the end as one hour later on the clock, also when summer time ends. */
function oneHourLater(clockTime: string): string {
  const [day, month, year, hour] = clockTime.split(/[- :]/).map(Number);
  return danishTimeText(new Date(Date.UTC(year, month - 1, day, hour + 1)));
}

function danishTimeText(clock: Date): string {
  const [date, time] = clock.toISOString().split(/[T.]/);
  return `${date.split("-").reverse().join("-")} ${time}`;
}

/** 2 kWh every hour for the last 9 days, so the 7 days shown are always whole. */
function madeUpHours(): CsvRow[] {
  const thisHour = Math.floor(Date.now() / MS_PER_HOUR) * MS_PER_HOUR;
  return Array.from({ length: 9 * 24 }, (_, index) => {
    const from = danishTime(thisHour - (9 * 24 - index) * MS_PER_HOUR);
    return { from, to: oneHourLater(from), volume: "2,000" };
  });
}

// There is one imported file for the whole app, so these tests cannot run at the same time.
test.describe.configure({ mode: "serial" });
test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "Would share the file with the desktop tests.");
});

function chooseFile(page: Page, content: Uint8Array | string) {
  return page.getByLabel("CSV-fil", { exact: true }).setInputFiles({
    name: "export.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(content),
  });
}

async function importMadeUpHours(page: Page) {
  await page.goto("/settings");
  await chooseFile(page, csvExport(madeUpHours()));
  await page.getByRole("button", { name: "Importér fil" }).click();
  await expect(page.getByText("Filen er importeret")).toBeVisible();
}

test("shows consumption from an imported CSV file", async ({ page }) => {
  // Arrange
  await importMadeUpHours(page);

  // Act
  await page.goto("/usage");

  // Assert: 48 kWh is 24 hours of 2 kWh (a day when the clocks change has 46 or 50).
  await expect(page.getByText("48,0 kWh").first()).toBeVisible();
  await expect(page.getByText("Du ser eksempeldata")).toHaveCount(0);
});

test("removes an imported file, and goes back to sample data", async ({
  page,
}) => {
  // Arrange
  await importMadeUpHours(page);
  // Opened again: a page that has just imported a file is updated in another way.
  await page.goto("/settings");

  // Act
  await page.getByRole("button", { name: "Fjern filen" }).click();

  // Assert
  await expect(page.getByText("Din fil dækker")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Eksempeldata" }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("refuses a file that is not an export, and keeps the source", async ({
  page,
}) => {
  // Arrange
  await page.goto("/settings");
  await chooseFile(page, "not an export");

  // Act
  await page.getByRole("button", { name: "Importér fil" }).click();

  // Assert
  await expect(page.getByText("Filen ligner ikke en CSV-fil")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Eksempeldata" }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("says that a file is too large, also when the server would refuse it unread", async ({
  page,
}) => {
  // Arrange: over the 5 MB Next.js accepts at all (next.config.ts).
  await page.goto("/settings");
  await chooseFile(page, "x".repeat(6 * 1024 * 1024));

  // Act
  await page.getByRole("button", { name: "Importér fil" }).click();

  // Assert
  await expect(page.getByText("Filen er for stor")).toBeVisible();
});
