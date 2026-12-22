// Keeps the short-lived data access token in the server's memory only: never on disk, in a
// cookie or in the browser (docs/security.md). Knows nothing about HTTP; client.ts passes in
// how to fetch a token.

import { AuthExpiredError } from "@/lib/domain/errors";

const MS_PER_MINUTE = 60_000;

/** Eloverblik's technical description, section 1.6: a data access token is valid for 24 hours. */
const LIFETIME_MS = 24 * 60 * MS_PER_MINUTE;

/** Renew a little early, so a token does not expire while a request is on its way. */
const RENEW_BEFORE_EXPIRY_MS = 5 * MS_PER_MINUTE;

/**
 * How long a refusal is remembered. Eloverblik counts its 2 token calls per
 * minute, so without this the third page view would say "too many calls", not "token expired".
 */
const REMEMBER_REFUSAL_MS = MS_PER_MINUTE;

export interface TokenCache {
  /** The current token, or a new one if there is none or it is about to expire. */
  get(): Promise<string>;
  /** Forgets `rejectedToken`, so the next get() fetches a new one. */
  discard(rejectedToken: string): void;
  /** Makes get() repeat `error` for a minute. Ignored if `refusedToken` has been replaced. */
  refuse(refusedToken: string, error: AuthExpiredError): void;
}

/**
 * Caches the result of `fetchToken`. An AuthExpiredError from it is remembered like refuse(), so
 * it is repeated without a new call. Other errors may be gone in a moment, so they are passed on
 * and forgotten.
 */
export function createTokenCache(
  fetchToken: () => Promise<string>,
  now: () => Date,
): TokenCache {
  let cached: { token: string; renewAt: number } | undefined;
  let refusal: { error: AuthExpiredError; until: number } | undefined;
  let pending: Promise<string> | undefined;

  async function renew(): Promise<string> {
    // Read before the call: the lifetime starts when Eloverblik issues the token, not when
    // the answer arrives.
    const requestedAt = now().getTime();
    // The old token is no longer current, so a late refusal of it cannot affect the new one.
    cached = undefined;
    const token = await fetchToken().catch((error: unknown) => {
      if (error instanceof AuthExpiredError) rememberRefusal(error);
      throw error;
    });
    cached = {
      token,
      renewAt: requestedAt + LIFETIME_MS - RENEW_BEFORE_EXPIRY_MS,
    };
    return token;
  }

  function rememberRefusal(error: AuthExpiredError): void {
    refusal = { error, until: now().getTime() + REMEMBER_REFUSAL_MS };
  }

  return {
    async get() {
      if (cached && now().getTime() < cached.renewAt) return cached.token;
      if (refusal && now().getTime() < refusal.until) throw refusal.error;

      // Simultaneous callers wait for the same call: only 2 token calls per minute are allowed.
      pending ??= renew().finally(() => {
        pending = undefined;
      });
      return pending;
    },

    discard(rejectedToken) {
      // Another caller may already have renewed it; that new token must be kept.
      if (cached?.token === rejectedToken) cached = undefined;
    },

    refuse(refusedToken, error) {
      // A slow answer about an older token says nothing about the current one.
      if (cached?.token !== refusedToken) return;
      cached = undefined;
      rememberRefusal(error);
    },
  };
}
