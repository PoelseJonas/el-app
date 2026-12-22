// zod schemas for the raw Eloverblik Customer API responses. Only the fields we use are listed;
// zod drops the rest, so addresses and names never get past this file. Field names and codes are
// from the official Swagger file (21.12.2026) and NOT yet checked against a real response.
//
// Swagger marks nearly every field as nullable. A missing list means "nothing here", while a
// missing value we need for a calculation is an error (checked here or in mapper.ts).

import { z } from "zod";

// #region Helpers

/** Lists may be null or left out; both mean empty. */
const listOf = <T extends z.ZodType>(item: T) =>
  z
    .array(item)
    .nullish()
    .transform((items) => items ?? []);

/** "2026-11-30T23:00:00Z": UTC, with "Z". Anything else is refused rather than guessed. */
const utcTimestamp = z.iso.datetime().transform((text) => new Date(text));

// #endregion

// #region Responses

/**
 * GET /token. Swagger lists only `result`, but its text says errors can come with status 200 and
 * must be read from `success` and `errorCode`, so both are read. They may be missing.
 */
export const tokenResponseSchema = z.object({
  success: z.boolean().nullish(),
  result: z.string().nullish(),
  errorCode: z.number().nullish(),
});

/**
 * GET /meteringpoints/meteringpoints. Swagger allows null for the list and for each ID. A
 * response without `result` at all is still refused, since it could be an error we do not know.
 */
export const meteringPointsResponseSchema = z.object({
  result: z
    .array(
      z.object({
        meteringPointId: z.string().nullish(),
        typeOfMP: z.string().nullish(),
        isMovedOut: z.boolean().nullish(),
      }),
    )
    .nullable()
    .transform((meters) => meters ?? []),
});
export type MeteringPointsResponse = z.infer<
  typeof meteringPointsResponseSchema
>;

const pointSchema = z.object({
  /** Position in the period, counted from "1". Swagger: "Possible values: 1-96". */
  position: z
    .string()
    .regex(/^\d+$/)
    .transform((text) => Number(text))
    .pipe(z.number().min(1).max(96)),
  /** Left out when the quality is A02, so mapper.ts checks it. */
  "out_Quantity.quantity": z.string().nullish(),
  /**
   * A01 adjusted, A02 not available, A03 estimated, A04 measured, A05 incomplete (a sum where
   * at least one part is not available).
   */
  "out_Quantity.quality": z.enum(["A01", "A02", "A03", "A04", "A05"]),
});
export type QuantityPoint = z.infer<typeof pointSchema>;

const periodSchema = z.object({
  resolution: z.string(),
  timeInterval: z.object({ start: utcTimestamp, end: utcTimestamp }),
  Point: listOf(pointSchema),
});
export type Period = z.infer<typeof periodSchema>;

/** POST /meterdata/gettimeseries: one result per metering point, each with its own success. */
export const timeSeriesResponseSchema = z.object({
  result: listOf(
    z.object({
      success: z.boolean(),
      errorCode: z.number().nullish(),
      /** The metering point the result belongs to. */
      id: z.string().nullish(),
      MyEnergyData_MarketDocument: z
        .object({
          TimeSeries: listOf(
            z.object({
              /** A01 production, A04 consumption, A64 consumption (profiled). */
              businessType: z.enum(["A01", "A04", "A64"]),
              "measurement_Unit.name": z.string().nullish(),
              Period: listOf(periodSchema),
            }),
          ),
        })
        .nullish(),
    }),
  ),
});
export type TimeSeriesResponse = z.infer<typeof timeSeriesResponseSchema>;

// #endregion
