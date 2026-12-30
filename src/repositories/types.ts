// What every repository returns. Screens only see these types, never where the data lives.

/**
 * Why something could not be read or saved.
 * - quota: storage is full.
 * - unavailable: storage is blocked or switched off.
 * - damaged: stored data could not be read, so it is not overwritten.
 * - not-found: the record does not exist.
 * - not-allowed: this person may not do this, or is not signed in.
 * - rejected: the request broke a rule, such as a bad price or not enough stock.
 * - offline: no connection to the server.
 * - server: the server failed.
 * - unknown: anything else.
 */
export type FailureReason =
  | "quota"
  | "unavailable"
  | "damaged"
  | "not-found"
  | "not-allowed"
  | "rejected"
  | "offline"
  | "server"
  | "unknown";

export type Failure = { ok: false; reason: FailureReason; message: string };

/**
 * A read can succeed with some records left out. `skipped` counts damaged records that were
 * set aside; they stay in storage untouched.
 */
export type ReadResult<T> = { ok: true; value: T; skipped: number } | Failure;

export type WriteResult = { ok: true } | Failure;

/** Called when the data changes somewhere else, such as another tab. Returns an unsubscribe. */
export type Subscribe = (listener: () => void) => () => void;
