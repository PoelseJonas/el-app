"use server";
// Server Actions for the settings page. Each saves one choice in a cookie; setting a cookie
// in a Server Action makes Next.js re-render the page, so the new choice shows at once.
// The last two import and remove a CSV file with consumption.

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import type { CsvImportState } from "@/components/features/consumption/csv-import";
import { themeCookieName, themes } from "@/components/layout/theme";
import { localeCookieName, locales } from "@/i18n/config";
import { getEnv } from "@/lib/config/env";
import { canImportFiles } from "@/lib/config/known-hosts";
import { InvalidFileError } from "@/lib/domain/errors";
import { availableSourceIds } from "@/lib/services/choose-consumption-source";
import { consumptionSources } from "@/lib/sources";
import {
  forgetImportedConsumption,
  keepImportedConsumption,
} from "@/lib/sources/csv/csv-consumption-source";
import { readConsumptionCsv } from "@/lib/sources/csv/read-consumption-csv";
import { consumptionSourceCookieName } from "./get-saved-consumption-source";
import { MAX_CSV_BYTES } from "./max-csv-bytes";

// One year. The choices are preferences, not personal data, so a long lifetime is fine.
const ONE_YEAR_IN_SECONDS = 60 * 60 * 24 * 365;

// Form data comes from the browser and can be anything, so it is validated like any other input.
const localeSchema = z.enum(locales);
const themeSchema = z.enum(themes);

async function saveChoice(name: string, value: string): Promise<void> {
  (await cookies()).set(name, value, {
    maxAge: ONE_YEAR_IN_SECONDS,
    sameSite: "lax",
    // Every choice is only read on the server (language, theme, consumption source), so page
    // scripts need no access.
    httpOnly: true,
  });
}

export async function setLocale(formData: FormData): Promise<void> {
  const result = localeSchema.safeParse(formData.get("locale"));
  if (result.success) await saveChoice(localeCookieName, result.data);
}

export async function setTheme(formData: FormData): Promise<void> {
  const result = themeSchema.safeParse(formData.get("theme"));
  if (result.success) await saveChoice(themeCookieName, result.data);
}

export async function setConsumptionSource(formData: FormData): Promise<void> {
  // Only sources that are set up: the button is disabled for the others, but anyone can post a
  // form. Not a constant, because a CSV file can be imported or removed while the app runs.
  const sourceSchema = z.enum(availableSourceIds(consumptionSources));
  const result = sourceSchema.safeParse(formData.get("consumptionSource"));
  if (result.success) {
    await saveChoice(consumptionSourceCookieName, result.data);
  }
}

/**
 * Reads the file, keeps it in memory and chooses it as the source. A refused file changes nothing.
 * The file's name and type are never used: only the content decides (OWASP, File Upload).
 */
export async function importCsv(
  _previous: CsvImportState,
  formData: FormData,
): Promise<CsvImportState> {
  if (!canImportFiles(getEnv().ALLOWED_HOSTS)) return { status: "notAllowed" };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { status: "noFile" };
  if (file.size > MAX_CSV_BYTES) return { status: "tooLarge" };

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    keepImportedConsumption(readConsumptionCsv(bytes));
  } catch (error) {
    if (!(error instanceof InvalidFileError)) throw error;
    return { status: error.reason, line: error.line };
  }

  await saveChoice(consumptionSourceCookieName, "csv");
  return { status: "imported" };
}

/** If the file was the chosen source, the app goes back to the default source by itself. */
export async function removeCsv(): Promise<void> {
  forgetImportedConsumption();
  // Not refresh(): it leaves a newly opened page unchanged, as if the file were still there.
  revalidatePath("/settings");
}
