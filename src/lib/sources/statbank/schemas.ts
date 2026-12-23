// zod schema for the raw answer from Danmarks Statistik's API in the JSON-stat format. Only the
// fields we use are listed. Checked against a real answer for BOL102 on 23.12.2026.

import { z } from "zod";

/** The position of each code, e.g. { "125": 0, "130": 1 }. */
const dimension = z.object({
  category: z.object({ index: z.record(z.string(), z.number().int()) }),
});

/** BOL102: dwellings by area, residents, use and heating on 1 January. */
export const dwellingsResponseSchema = z.object({
  dataset: z.object({
    dimension: z.object({
      /** The order of the dimensions in `value`; the last one changes fastest. */
      id: z.array(z.string()),
      size: z.array(z.number().int()),
      AMT: dimension,
      BEBO: dimension,
      ANVENDELSE: dimension,
      OPVARMNING: dimension,
      Tid: dimension,
    }),
    /** One flat list with every combination of codes. null where there is no number. */
    value: z.array(z.number().int().nullable()),
  }),
});
export type DwellingsResponse = z.infer<typeof dwellingsResponseSchema>;
