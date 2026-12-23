// A tiny stand-in for Energi Data Service during the Playwright tests. The app calls the API
// from the server, where Playwright cannot intercept requests, so playwright.config.ts starts
// this server and points ENERGIDATA_BASE_URL at it. It answers every request for a dataset
// with the saved response in tests/fixtures/energidata/, moved to the last day that is asked for,
// because the app only uses prices from the days it asked for.
// Run with plain Node (24 runs TypeScript directly): node tests/e2e/fixture-server.mts

import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { dayRange } from "../../src/lib/utils/time.ts";

const PORT = Number(process.env.PORT ?? 4010);
const fixtures = join(import.meta.dirname, "..", "fixtures", "energidata");

const SAVED_DAY = dayRange(new Date("2026-10-28T12:00:00Z"));

/** The same records at the same Danish time of day, on the last day before `end`. */
function movedToLastDay(json: string, end: Date): string {
  const lastDay = dayRange(new Date(end.getTime() - 1));
  const distance = lastDay.start.getTime() - SAVED_DAY.start.getTime();

  // Only the UTC times are used by the app. They have no "Z".
  return json.replace(
    /("(?:TimeUTC|Minutes5UTC)":\s*")([^"]+)"/g,
    (_match, key: string, time: string) => {
      const moved = new Date(new Date(`${time}Z`).getTime() + distance);
      return `${key}${moved.toISOString().slice(0, 19)}"`;
    },
  );
}

const FILES: Record<string, string> = {
  DayAheadPrices: "day-ahead-prices.json",
  CO2Emis: "co2-emis.json",
  CO2EmisProg: "co2-emis-prog.json",
};

createServer((request, response) => {
  // "/dataset/DayAheadPrices?start=..." -> "DayAheadPrices"
  const url = new URL(request.url ?? "/", "http://localhost");
  const dataset = url.pathname.split("/").at(-1);
  const file = dataset ? FILES[dataset] : undefined;
  if (!file) {
    response.writeHead(404).end();
    return;
  }
  response.writeHead(200, { "content-type": "application/json" });
  const saved = readFileSync(join(fixtures, file), "utf8");
  const end = url.searchParams.get("end");
  response.end(end ? movedToLastDay(saved, new Date(`${end}Z`)) : saved);
}).listen(PORT, () => {
  console.log(`Energi Data Service fixtures on http://localhost:${PORT}`);
});
