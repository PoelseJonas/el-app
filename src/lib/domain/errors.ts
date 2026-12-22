// Typed errors that sources throw. Services pass them on, and the UI picks the text for each
// (src/lib never returns user-facing text). See "Fejlhåndtering" in docs/architecture.md.

/** Why a source could not deliver data. */
export type SourceUnavailableReason = "network" | "http" | "invalid-response";

/** An external source could not be reached, answered with an error, or sent data we do not understand. */
export class SourceUnavailableError extends Error {
  override readonly name = "SourceUnavailableError";

  constructor(
    /** Which source or dataset failed, e.g. "energidata/DayAheadPrices". Never a URL with secrets. */
    readonly source: string,
    readonly reason: SourceUnavailableReason,
    /** HTTP status when reason is "http". */
    readonly status?: number,
    options?: ErrorOptions,
  ) {
    super(
      `${source} unavailable: ${reason}${status ? ` (${status})` : ""}`,
      options,
    );
  }
}

/** The user's token has expired, was deleted or is not valid. Only a new token fixes it. */
export class AuthExpiredError extends Error {
  override readonly name = "AuthExpiredError";

  constructor(
    /** Which call was refused, e.g. "eloverblik/token". Never the token itself. */
    readonly source: string,
  ) {
    super(`${source}: token expired or invalid`);
  }
}

/**
 * The source gives no access to the meter's data. Waiting does not help: the customer has to give
 * access to the meter again.
 */
export class MeterAccessError extends Error {
  override readonly name = "MeterAccessError";

  constructor(
    /** Which call was refused, e.g. "eloverblik/gettimeseries". Never the metering point ID. */
    readonly source: string,
  ) {
    super(`${source}: no access to the meter`);
  }
}

/** The source asked us to slow down (HTTP 429). Nothing is retried automatically. */
export class RateLimitedError extends Error {
  override readonly name = "RateLimitedError";

  constructor(
    /** Which call was limited, e.g. "eloverblik/token". */
    readonly source: string,
    /** Seconds to wait before trying again. Undefined when the source did not say. */
    readonly retryAfterSeconds?: number,
  ) {
    const wait =
      retryAfterSeconds === undefined
        ? ""
        : ` (retry in ${retryAfterSeconds} s)`;
    super(`${source} rate limited${wait}`);
  }
}

/** Why an imported file could not be used. */
export type InvalidFileReason =
  "unknownFormat" | "unreadableLine" | "noConsumption";

/** A file the user chose is not one we can read. Holds no text from the file: it is personal data. */
export class InvalidFileError extends Error {
  override readonly name = "InvalidFileError";

  constructor(
    readonly reason: InvalidFileReason,
    /** Counted from 1, as in a text editor, when one line is the problem. */
    readonly line?: number,
  ) {
    super(`File refused: ${reason}${line ? ` (line ${line})` : ""}`);
  }
}
