"use client";

import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

/** Renders the page again on the server, which asks the sources once more. */
export function RetryButton() {
  const t = useTranslations("errors");
  const router = useRouter();
  const [isLoading, startTransition] = useTransition();

  return (
    <Button
      onClick={() => startTransition(() => router.refresh())}
      disabled={isLoading}
      size="lg"
      className="min-h-11"
    >
      <RefreshCw aria-hidden />
      {t("retry")}
    </Button>
  );
}
