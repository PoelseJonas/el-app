import { CircleAlert, Inbox } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

interface StatusMessageProps {
  kind: "error" | "empty";
  title: string;
  /** Why it happened, or what to do about it. */
  children?: ReactNode;
  /** E.g. a "try again" button for errors. */
  action?: ReactNode;
}

/** Stands in for content that could not be loaded ("error") or does not exist yet ("empty"). */
export function StatusMessage({
  kind,
  title,
  children,
  action,
}: StatusMessageProps) {
  const isError = kind === "error";
  const Icon = isError ? CircleAlert : Inbox;

  return (
    <div
      // Screen readers announce an error at once; missing data is not urgent.
      role={isError ? "alert" : undefined}
      className="flex flex-col items-center gap-3 rounded-2xl bg-card px-4 py-8 text-center"
    >
      <span
        aria-hidden
        className={cn(
          "rounded-full p-3",
          isError
            ? "bg-price-high-subtle text-destructive"
            : "bg-muted text-muted-foreground",
        )}
      >
        <Icon className="size-6" />
      </span>
      <p className="text-headline">{title}</p>
      {children && (
        <p className="text-subheadline text-muted-foreground">{children}</p>
      )}
      {action}
    </div>
  );
}
