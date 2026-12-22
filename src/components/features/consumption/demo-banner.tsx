import { Database, KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { Banner } from "@/components/ui/banner";
import type { DemoReason } from "@/lib/services/get-usage-overview";

const ICONS = {
  demoSource: <Database />,
  tokenExpired: <KeyRound />,
} satisfies Record<DemoReason, React.ReactNode>;

/** Says that the numbers are made up, and why. One banner, whatever the reason. */
export function DemoBanner({ reason }: { reason: DemoReason }) {
  const t = useTranslations("usage.demo");
  return (
    <Banner title={t(`${reason}.title`)} icon={ICONS[reason]}>
      {t(`${reason}.text`)}
    </Banner>
  );
}
