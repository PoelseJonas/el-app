"use client";
// Error boundaries must be Client Components. The usage page has its own, because the shared
// one in src/app/error.tsx talks about prices and CO2.

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { StatusMessage } from "@/components/ui/status-message";

interface UsageErrorProps {
  /** Not shown: it can hold technical details the user cannot act on. */
  error: unknown;
  /** Fetches and renders the page again. */
  retry: () => void;
}

export default function UsageError({ retry }: UsageErrorProps) {
  const t = useTranslations("usage");
  const tErrors = useTranslations("errors");

  const retryButton = (
    <Button onClick={() => retry()} size="lg" className="min-h-11">
      <RefreshCw aria-hidden />
      {tErrors("retry")}
    </Button>
  );

  return (
    <>
      <PageHeader title={t("title")} />
      <StatusMessage kind="error" title={t("error.title")} action={retryButton}>
        {t("error.text")}
      </StatusMessage>
    </>
  );
}
