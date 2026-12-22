import type { ReactNode } from "react";

interface ChartCardProps {
  title: string;
  /** Small text under the card, e.g. what the numbers leave out. */
  note?: ReactNode;
  /** The chart, and a legend if the bars have different colours. */
  children: ReactNode;
}

/** A chart on a card with its title above, like the lists on the same page. */
export function ChartCard({ title, note, children }: ChartCardProps) {
  return (
    <section>
      <h2 className="mb-2 text-headline">{title}</h2>
      <div className="flex flex-col gap-3 rounded-2xl bg-card p-4">
        {children}
      </div>
      {note && (
        <p className="mt-2 text-footnote text-muted-foreground">{note}</p>
      )}
    </section>
  );
}
