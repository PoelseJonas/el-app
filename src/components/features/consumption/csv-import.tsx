"use client";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import type { InvalidFileReason } from "@/lib/domain/errors";

/** What came of the last import. Holds nothing from the file, because it reaches the browser. */
export interface CsvImportState {
  status:
    | "idle"
    | "imported"
    | "noFile"
    | "tooLarge"
    | "notAllowed"
    | InvalidFileReason;
  /** Only for "unreadableLine". */
  line?: number;
}

interface CsvImportProps {
  /** Server Actions. The import gets the file under the name "file". */
  importAction: (
    previous: CsvImportState,
    formData: FormData,
  ) => Promise<CsvImportState>;
  removeAction: () => Promise<void>;
  maxBytes: number;
  /** False when others can open the app (canImportFiles in known-hosts.ts). */
  allowed: boolean;
  /** Finished texts about the file in use. Left out when there is none. */
  imported?: { period: string; leftOutHourCount: number };
}

/** Lets the user show consumption from a file instead of a token. */
export function CsvImport({
  importAction,
  removeAction,
  maxBytes,
  allowed,
  imported,
}: CsvImportProps) {
  const t = useTranslations("csvImport");

  return (
    <section aria-labelledby="csv-import-heading">
      <h2
        id="csv-import-heading"
        className="mb-2 text-footnote text-muted-foreground uppercase"
      >
        {t("label")}
      </h2>
      <div className="flex flex-col gap-4 rounded-2xl bg-card p-4">
        {allowed ? (
          <ImportForm action={importAction} maxBytes={maxBytes} />
        ) : (
          <p className="text-subheadline text-muted-foreground">
            {t("result.notAllowed")}
          </p>
        )}
        {imported && <ImportedFile {...imported} removeAction={removeAction} />}
      </div>
    </section>
  );
}

interface ImportFormProps {
  action: CsvImportProps["importAction"];
  maxBytes: number;
}

function ImportForm({ action, maxBytes }: ImportFormProps) {
  const t = useTranslations("csvImport");
  const [state, formAction, isPending] = useActionState(sendIfSmallEnough, {
    status: "idle",
  } satisfies CsvImportState);

  /** The server refuses a too large upload before our code runs, so it cannot say why. */
  async function sendIfSmallEnough(
    previous: CsvImportState,
    formData: FormData,
  ): Promise<CsvImportState> {
    const file = formData.get("file");
    const isTooLarge = file instanceof File && file.size > maxBytes;
    return isTooLarge ? { status: "tooLarge" } : action(previous, formData);
  }

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <p className="text-subheadline text-muted-foreground">{t("help")}</p>
      {/* `accept` only helps the user find the file. The server checks the content. */}
      <input
        type="file"
        name="file"
        accept=".csv,text/csv"
        required
        aria-label={t("file")}
        className="w-full min-w-0 rounded-lg text-subheadline text-muted-foreground outline-none file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-muted file:px-3 file:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      />
      <Button
        type="submit"
        disabled={isPending}
        className="min-h-11 self-start px-4"
      >
        {isPending ? t("submitting") : t("submit")}
      </Button>
      <ImportResult state={state} />
    </form>
  );
}

/** Always on the page, so screen readers announce the text when it appears. */
function ImportResult({
  state: { status, line = 0 },
}: {
  state: CsvImportState;
}) {
  const t = useTranslations("csvImport.result");
  const isRefused = status !== "idle" && status !== "imported";

  return (
    <p
      role="status"
      className={`text-subheadline empty:hidden ${isRefused ? "text-destructive" : ""}`}
    >
      {status !== "idle" && t(status, { line })}
    </p>
  );
}

interface ImportedFileProps {
  period: string;
  leftOutHourCount: number;
  removeAction: () => Promise<void>;
}

function ImportedFile({
  period,
  leftOutHourCount,
  removeAction,
}: ImportedFileProps) {
  const t = useTranslations("csvImport");

  return (
    <form
      action={removeAction}
      className="flex flex-col gap-3 border-t pt-4 text-subheadline"
    >
      <p>{t("period", { period })}</p>
      {leftOutHourCount > 0 && (
        <p>{t("leftOut", { count: leftOutHourCount })}</p>
      )}
      <Button
        type="submit"
        variant="secondary"
        className="min-h-11 self-start px-4"
      >
        {t("remove")}
      </Button>
    </form>
  );
}
