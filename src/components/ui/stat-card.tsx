interface StatCardProps {
  label: string;
  /** Already formatted in the user's language, with unit, e.g. "73,2 kWh". */
  value: string;
  /** Small text under the value, e.g. what the number leaves out. */
  note?: string;
}

/** One large number with a label. */
export function StatCard({ label, value, note }: StatCardProps) {
  return (
    <dl className="rounded-2xl bg-card p-4">
      <dt className="text-subheadline text-muted-foreground">{label}</dt>
      <dd className="text-large-title tabular-nums">{value}</dd>
      {note && (
        <dd className="mt-1 text-footnote text-muted-foreground">{note}</dd>
      )}
    </dl>
  );
}
