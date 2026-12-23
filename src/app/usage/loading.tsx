import { Skeleton } from "@/components/ui/skeleton";

/** Shown while "Forbrug" loads: grey blocks in the shape of the title, the tabs and the figure. */
export default function UsageLoading() {
  return (
    <div aria-busy className="flex flex-col gap-3 motion-reduce:*:animate-none">
      <Skeleton className="h-10 w-1/2" />
      <Skeleton className="h-13" />
      <Skeleton className="h-112 rounded-4xl" />
    </div>
  );
}
