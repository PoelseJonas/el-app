import { Database, KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { Banner } from "@/components/ui/banner";
import type { DemoReason } from "@/lib/services/load-usage";

const ICONS = {
  demoSource: <Database />,
  tokenExpired: <KeyRound />,
} satisfies Record<DemoReason, React.ReactNode>;

interface DemoBannerProps {
  reason: DemoReason;
  /** Only the title, where that alone says that the numbers are made up. */
  isShort?: boolean;
}

/** Says that the numbers are made up, and why. One banner, whatever the reason. */
export function DemoBanner({ reason, isShort = false }: DemoBannerProps) {
  const t = useTranslations("usage.demo");
  // The title about the token does not mention sample data, so it always needs its text.
  const hasText = !isShort || reason === "tokenExpired";
  return (
    <Banner title={t(`${reason}.title`)} icon={ICONS[reason]}>
      {hasText && t(`${reason}.text`)}
    </Banner>
  );
}
