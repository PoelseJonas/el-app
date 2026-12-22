/**
 * More than three years of hours for one meter. Checked in the browser, so a larger file gets a
 * message, and again on the server, because anyone can post the form. Next.js itself stops
 * everything over bodySizeLimit in next.config.ts, which must stay a little higher.
 */
export const MAX_CSV_BYTES = 4 * 1024 * 1024;
