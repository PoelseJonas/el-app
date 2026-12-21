import { describe, expect, it } from "vitest";
import { timeSeriesResponseSchema } from "@/lib/sources/eloverblik/schemas";

/** A made-up response, shaped like Swagger, with a single point. */
const responseWithPosition = (position: string, quality = "A04") => ({
  result: [
    {
      success: true,
      id: "000000000000000001",
      MyEnergyData_MarketDocument: {
        TimeSeries: [
          {
            businessType: "A04",
            "measurement_Unit.name": "KWH",
            Period: [
              {
                resolution: "PT1H",
                timeInterval: {
                  start: "2026-11-30T23:00:00Z",
                  end: "2026-12-01T23:00:00Z",
                },
                Point: [
                  {
                    position,
                    "out_Quantity.quantity": "0.5",
                    "out_Quantity.quality": quality,
                  },
                ],
              },
            ],
          },
        ],
      },
    },
  ],
});

describe("position in timeSeriesResponseSchema", () => {
  // Swagger: "Possible values: 1-96" (96 quarters in a day).
  it.each(["1", "96"])("accepts %s", (position) => {
    // Arrange
    const response = responseWithPosition(position);

    // Act
    const result = timeSeriesResponseSchema.safeParse(response);

    // Assert
    expect(result.success).toBe(true);
  });

  // The last one is too large for a date, so the hour used to disappear without an error.
  it.each(["0", "97", "1000000000000"])("rejects %s", (position) => {
    // Arrange
    const response = responseWithPosition(position);

    // Act
    const result = timeSeriesResponseSchema.safeParse(response);

    // Assert
    expect(result.success).toBe(false);
  });

  it("rejects it for a missing value too, which the mapper leaves out", () => {
    // Arrange
    const response = responseWithPosition("97", "A02");

    // Act
    const result = timeSeriesResponseSchema.safeParse(response);

    // Assert
    expect(result.success).toBe(false);
  });
});
