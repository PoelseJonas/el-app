// One line of the CSV file eloverblik.dk exports ("Consumption and production"). The format is
// not documented by Energinet; it is described from a real file in docs/datakilder.md.

import { z } from "zod";
import type { ClockTime } from "@/lib/utils/time";

export const COLUMNS = [
  "Metering_point_ID",
  "From_date",
  "To_date",
  "Volume",
  "Measuring_unit",
  "Quality",
  "Type",
  "Metering_point_type_Code",
  "Metering_point_type",
] as const;

/** "01-12-2026 00:00:00", Danish time. Only whole hours: other intervals have not been seen. */
const clockTimeSchema = z
  .string()
  .regex(/^\d{2}-\d{2}-\d{4} \d{2}:00:00$/)
  .transform((text): ClockTime => {
    const [day, month, year, hour] = text.split(/[- :]/).map(Number);
    return { year, month, day, hour };
  });

/** "1,234". Undefined when empty: a missing number must never become 0. */
const volumeSchema = z
  .string()
  .regex(/^(-?\d+(,\d+)?)?$/)
  .transform((text) =>
    text === "" ? undefined : Number(text.replace(",", ".")),
  );

/** The file has a tab before the ID and the type code, so spreadsheets keep them as text. */
const afterTab = (text: string) => text.replace(/^\t/, "");

export const rowSchema = z.object({
  Metering_point_ID: z
    .string()
    .transform(afterTab)
    .pipe(z.string().regex(/^\d{18}$/)),
  From_date: clockTimeSchema,
  To_date: clockTimeSchema,
  Volume: volumeSchema,
  Measuring_unit: z.literal("KWH"),
  Quality: z.string(),
  Type: z.literal("Time series"),
  Metering_point_type_Code: z
    .string()
    .transform(afterTab)
    .pipe(z.string().regex(/^[A-Z]\d{2}$/)),
});

export type CsvRow = z.infer<typeof rowSchema>;
