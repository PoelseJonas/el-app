import type { LucideIcon } from "lucide-react";

/**
 * A small square with an icon, like the rows in iOS' Settings. Only decoration. Always the
 * accent colour: green, yellow and red are saved for low, middle and high.
 */
export function IconTile({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span
      aria-hidden
      className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary-subtle text-primary"
    >
      <Icon className="size-4" />
    </span>
  );
}
