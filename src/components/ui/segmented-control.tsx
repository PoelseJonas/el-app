import { cn } from "@/lib/utils/cn";

interface SegmentedControlOption {
  value: string;
  label: string;
  /** Shown, but cannot be chosen. Explain why in the control's `note`. */
  disabled?: boolean;
}

interface SegmentedControlProps {
  /** Server Action that receives the form; the chosen value is sent under `name`. */
  action: (formData: FormData) => Promise<void>;
  name: string;
  /** Heading for the group, also read by screen readers. */
  legend: string;
  /** The currently chosen value, shown as selected. */
  value: string;
  options: readonly SegmentedControlOption[];
  /** Small text under the options, e.g. why one of them is disabled. */
  note?: string;
}

/**
 * A row of mutually exclusive choices, like iOS' segmented control. Each option is a submit
 * button in a plain <form>, so it works without JavaScript: the click posts the form to the
 * Server Action, which saves the choice, and Next.js re-renders the page.
 */
export function SegmentedControl({
  action,
  name,
  legend,
  value,
  options,
  note,
}: SegmentedControlProps) {
  const noteId = `${name}-note`;

  return (
    <form action={action}>
      <fieldset aria-describedby={note && noteId}>
        <legend className="mb-2 text-footnote text-muted-foreground uppercase">
          {legend}
        </legend>
        <div className="flex gap-1 rounded-xl bg-muted p-1">
          {options.map((option) => (
            <Segment
              key={option.value}
              name={name}
              option={option}
              selected={option.value === value}
            />
          ))}
        </div>
        {note && (
          <p id={noteId} className="mt-2 text-footnote text-muted-foreground">
            {note}
          </p>
        )}
      </fieldset>
    </form>
  );
}

interface ViewSwitchProps<Key extends string> {
  /** Read by screen readers as the name of the group. */
  label: string;
  options: readonly { key: Key; label: string }[];
  selected: Key;
  onSelect: (key: Key) => void;
  className?: string;
}

/** Looks the same, but only changes what is shown: nothing is saved. All choices are as wide. */
export function ViewSwitch<Key extends string>({
  label,
  options,
  selected,
  onSelect,
  className,
}: ViewSwitchProps<Key>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        "grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-muted p-1",
        className,
      )}
    >
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={option.key === selected}
          onClick={() => onSelect(option.key)}
          className={segmentClassName(option.key === selected)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** The look of one choice. */
function segmentClassName(selected: boolean): string {
  return cn(
    // As wide as its text needs, so a long name is not covered by the next one.
    // min-h-11 (2.75rem) is the touch target size from docs/design.md (Fitts' law).
    "min-h-11 flex-auto rounded-lg px-2 text-subheadline whitespace-nowrap text-muted-foreground transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
    selected && "bg-background font-medium text-foreground shadow-sm",
  );
}

interface SegmentProps {
  name: string;
  option: SegmentedControlOption;
  selected: boolean;
}

/** One choice. Submitting it sends `name=option.value` to the form's action. */
function Segment({ name, option, selected }: SegmentProps) {
  return (
    <button
      type="submit"
      name={name}
      value={option.value}
      disabled={option.disabled}
      aria-pressed={selected}
      className={segmentClassName(selected)}
    >
      {option.label}
    </button>
  );
}
