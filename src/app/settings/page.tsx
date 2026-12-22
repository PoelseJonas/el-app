import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { CsvImport } from "@/components/features/consumption/csv-import";
import { getSavedTheme } from "@/components/layout/get-saved-theme";
import { PageHeader } from "@/components/layout/page-header";
import { themes } from "@/components/layout/theme";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { locales } from "@/i18n/config";
import { getEnv } from "@/lib/config/env";
import { canImportFiles } from "@/lib/config/known-hosts";
import { availableSourceIds } from "@/lib/services/choose-consumption-source";
import { consumptionSources, type ConsumptionSourceId } from "@/lib/sources";
import { getImportedConsumption } from "@/lib/sources/csv/csv-consumption-source";
import {
  importCsv,
  removeCsv,
  setConsumptionSource,
  setLocale,
  setTheme,
} from "./actions";
import { getSavedConsumptionSource } from "./get-saved-consumption-source";
import { MAX_CSV_BYTES } from "./max-csv-bytes";

// Object.keys() only promises strings, but the registry's keys are exactly these ids.
const consumptionSourceIds = Object.keys(
  consumptionSources,
) as ConsumptionSourceId[];

export default async function SettingsPage() {
  const t = await getTranslations("settings");
  const locale = await getLocale();
  const theme = await getSavedTheme();
  const source = await getSavedConsumptionSource();
  const importedFile = await describeImportedFile();

  // Each language is named in its own language ("Dansk", "English"), so it can be found
  // even when the UI is in a language the user does not read.
  const languageOptions = locales.map((value) => ({
    value,
    label: t(`language.${value}`),
  }));
  const themeOptions = themes.map((value) => ({
    value,
    label: t(`theme.${value}`),
  }));
  const availableIds = availableSourceIds(consumptionSources);
  const sourceOptions = consumptionSourceIds.map((value) => ({
    value,
    label: t(`consumptionSource.${value}`),
    disabled: !availableIds.includes(value),
  }));
  const sourceNote = consumptionSources.eloverblik
    ? undefined
    : t("consumptionSource.eloverblikNeedsToken");

  return (
    <>
      <PageHeader title={t("title")} />
      <div className="flex flex-col gap-6">
        <SegmentedControl
          action={setLocale}
          name="locale"
          legend={t("language.label")}
          value={locale}
          options={languageOptions}
        />
        <SegmentedControl
          action={setTheme}
          name="theme"
          legend={t("theme.label")}
          value={theme}
          options={themeOptions}
        />
        <SegmentedControl
          action={setConsumptionSource}
          name="consumptionSource"
          legend={t("consumptionSource.label")}
          value={source.id}
          options={sourceOptions}
          note={sourceNote}
        />
        <CsvImport
          importAction={importCsv}
          removeAction={removeCsv}
          maxBytes={MAX_CSV_BYTES}
          allowed={canImportFiles(getEnv().ALLOWED_HOSTS)}
          imported={importedFile}
        />
      </div>
    </>
  );
}

/** Only the dates and a count: the ID and the numbers stay on the server. */
async function describeImportedFile() {
  const imported = getImportedConsumption();
  if (!imported) return undefined;

  const format = await getFormatter();
  const starts = imported.points.map((point) => point.start.getTime());
  const first = new Date(starts.reduce((a, b) => Math.min(a, b)));
  const last = new Date(starts.reduce((a, b) => Math.max(a, b)));

  return {
    period: format.dateTimeRange(first, last, { dateStyle: "medium" }),
    leftOutHourCount: imported.leftOutHourCount,
  };
}
