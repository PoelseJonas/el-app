import { Skeleton } from "@/components/ui/skeleton";

/** Shown while the user's own use loads: the tabs, the figures and the staircase. */
export function OwnUsageSkeleton() {
  return (
    <div
      aria-busy
      className="mb-8 flex flex-col gap-4 motion-reduce:*:animate-none"
    >
      <Skeleton className="h-13" />
      <Skeleton className="h-32 w-2/3" />
      <Skeleton className="h-58" />
    </div>
  );
}
