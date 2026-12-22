import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { csvExport, MADE_UP_METER } from "@tests/helpers/csv-export";
import { importCsv, removeCsv } from "@/app/settings/actions";
import {
  forgetImportedConsumption,
  getImportedConsumption,
  keepImportedConsumption,
} from "@/lib/sources/csv/csv-consumption-source";

// Cookies and revalidatePath() only exist inside a Next.js request, so the test records the calls.
const cookieStore = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));
// Each test decides who can open the app, whatever the test computer has set up.
const env = vi.hoisted(() => ({ ALLOWED_HOSTS: [] as string[] }));
vi.mock("@/lib/config/env", () => ({ getEnv: () => env }));
vi.mock("@/lib/sources", () => ({ consumptionSources: {} }));

beforeEach(() => {
  env.ALLOWED_HOSTS = [];
  cookieStore.set.mockReset();
  revalidatePath.mockReset();
});
afterEach(forgetImportedConsumption);

const START = { status: "idle" } as const;
const oneHour = { from: "01-12-2026 00:00:00", to: "01-12-2026 01:00:00" };

function formWith(content: BlobPart, name = "export.csv"): FormData {
  const data = new FormData();
  data.set("file", new File([content], name));
  return data;
}

describe("importCsv", () => {
  it("keeps the consumption and chooses the file as the source", async () => {
    // Arrange
    const form = formWith(csvExport([oneHour]));

    // Act
    const state = await importCsv(START, form);

    // Assert
    expect(state).toEqual({ status: "imported" });
    expect(getImportedConsumption()?.points).toHaveLength(1);
    expect(cookieStore.set).toHaveBeenCalledExactlyOnceWith(
      "CONSUMPTION_SOURCE",
      "csv",
      expect.objectContaining({ httpOnly: true }),
    );
  });

  it("refuses the file when other devices can open the app", async () => {
    // Arrange: anyone can post the form, also when the page does not show it.
    env.ALLOWED_HOSTS = ["192.0.2.10"];
    const form = formWith(csvExport([oneHour]));

    // Act
    const state = await importCsv(START, form);

    // Assert
    expect(state).toEqual({ status: "notAllowed" });
    expect(getImportedConsumption()).toBeUndefined();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("refuses a file over 4 MB without reading it", async () => {
    // Arrange
    const form = formWith(new Uint8Array(4 * 1024 * 1024 + 1));
    const read = vi.spyOn(File.prototype, "arrayBuffer");

    // Act
    const state = await importCsv(START, form);

    // Assert
    expect(state).toEqual({ status: "tooLarge" });
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
  });

  it("decides from the content, not from the name", async () => {
    // Arrange
    const form = formWith("<script>alert(1)</script>", "export.csv");

    // Act
    const state = await importCsv(START, form);

    // Assert
    expect(state).toEqual({ status: "unknownFormat" });
  });

  it.each([
    ["no file", new FormData()],
    ["an empty file", formWith("")],
  ])("asks for a file when it gets %s", async (_what, form) => {
    // Arrange: `form` comes from the table.

    // Act
    const state = await importCsv(START, form);

    // Assert
    expect(state).toEqual({ status: "noFile" });
  });

  it("keeps the file before when a new one is refused, and says which line is wrong", async () => {
    // Arrange
    const before = { points: [], leftOutHourCount: 0 };
    keepImportedConsumption(before);
    const form = formWith(csvExport([oneHour, { ...oneHour, volume: "x" }]));

    // Act
    const state = await importCsv(START, form);

    // Assert: the answer goes to the browser, so it holds nothing else from the file.
    expect(state).toEqual({ status: "unreadableLine", line: 3 });
    expect(JSON.stringify(state)).not.toContain(MADE_UP_METER);
    expect(getImportedConsumption()).toBe(before);
    expect(cookieStore.set).not.toHaveBeenCalled();
  });
});

describe("removeCsv", () => {
  it("forgets the consumption and shows the page again", async () => {
    // Arrange
    keepImportedConsumption({ points: [], leftOutHourCount: 0 });

    // Act
    await removeCsv();

    // Assert
    expect(getImportedConsumption()).toBeUndefined();
    expect(revalidatePath).toHaveBeenCalledWith("/settings");
  });
});
