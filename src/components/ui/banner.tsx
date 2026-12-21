import { Info } from "lucide-react";
import type { ReactNode } from "react";

interface BannerProps {
  title: string;
  /** One sentence that explains the title. */
  children?: ReactNode;
  /** Decorative; the title carries the meaning. */
  icon?: ReactNode;
  /** E.g. a link or button that solves what the banner is about. */
  action?: ReactNode;
}

/** A calm message at the top of a page. For errors that replace the content, use StatusMessage. */
export function Banner({
  title,
  children,
  icon = <Info />,
  action,
}: BannerProps) {
  return (
    <div
      role="note"
      className="mb-6 flex items-center gap-3 rounded-2xl bg-primary-subtle px-4 py-3"
    >
      <span aria-hidden className="shrink-0 text-primary [&_svg]:size-5">
        {icon}
      </span>
      <div className="flex-1">
        <p className="text-callout font-medium">{title}</p>
        {children && <p className="text-subheadline">{children}</p>}
      </div>
      {action}
    </div>
  );
}
