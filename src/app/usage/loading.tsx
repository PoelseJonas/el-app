import { Skeleton } from "@/components/ui/skeleton";

/** Shown while "Forbrug" loads: grey blocks in the shape of the total, the chart and the days. */
export default function UsageLoading() {
  return (
    <div aria-busy className="flex flex-col gap-8 motion-reduce:*:animate-none">
      <Skeleton className="h-10 w-1/2" />
      <Skeleton className="h-24" />
      <Skeleton className="aspect-video w-full md:aspect-[3/1]" />
      <Skeleton className="h-80" />
    </div>
  );
}
