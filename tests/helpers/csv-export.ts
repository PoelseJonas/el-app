// Builds a made-up file in the format eloverblik.dk exports (docs/datakilder.md). Never put a
// real export in the project: it holds a metering point ID and a person's consumption.

export const CSV_HEADER =
  "Metering_point_ID;From_date;To_date;Volume;Measuring_unit;Quality;Type;Metering_point_type_Code;Metering_point_type";

/** Made up: real Danish IDs start with 57. */
export const MADE_UP_METER = "000000000000000001";

export interface CsvRow {
  meter?: string;
  /** Danish time without a zone, as in the file: "01-12-2026 00:00:00". */
  from: string;
  to: string;
  volume?: string;
  unit?: string;
  quality?: string;
  typeCode?: string;
}

/** The whole file as bytes, with the same byte order mark and tabs as a real one. */
export function csvExport(rows: CsvRow[]): Uint8Array<ArrayBuffer> {
  const lines = [CSV_HEADER, ...rows.map(toLine)];
  return new TextEncoder().encode(`\uFEFF${lines.join("\n")}\n`);
}

function toLine({
  meter = MADE_UP_METER,
  from,
  to,
  volume = "0,500",
  unit = "KWH",
  quality = "As provided",
  typeCode = "E17",
}: CsvRow): string {
  return `\t${meter};${from};${to};${volume};${unit};${quality};Time series;\t${typeCode};Consumption metering point`;
}
