import { failure } from "../failure";
import type { FailureReason, WriteResult } from "../types";

export { failure };

// The part of the browser's Storage this code uses, so tests can pass a store that fails.
export type KeyValueStorage = Pick<Storage, "getItem" | "setItem"> &
  Partial<Pick<Storage, "removeItem">>;

// The same reasons the old app's storageFailureReason() gives.
export function storageFailureReason(error: unknown): FailureReason {
  const { name, code } = (error ?? {}) as { name?: unknown; code?: unknown };
  if (name === "QuotaExceededError" || code === 22 || code === 1014) return "quota";
  if (name === "SecurityError" || name === "InvalidStateError") return "unavailable";
  return "unknown";
}

export type RawRead =
  | { status: "missing" }
  | { status: "ok"; value: unknown }
  | { status: "damaged" }
  | { status: "unavailable" };

/** Reads and parses one key. Never throws and never writes. */
export function readJson(storage: KeyValueStorage, key: string): RawRead {
  let saved: string | null;
  try {
    saved = storage.getItem(key);
  } catch {
    return { status: "unavailable" };
  }
  if (saved === null) return { status: "missing" };
  try {
    return { status: "ok", value: JSON.parse(saved) as unknown };
  } catch {
    return { status: "damaged" };
  }
}

/** Saves one key as JSON. Never throws. */
export function writeJson(storage: KeyValueStorage, key: string, value: unknown): WriteResult {
  try {
    storage.setItem(key, JSON.stringify(value));
    return { ok: true };
  } catch (error) {
    return failure(storageFailureReason(error));
  }
}

/** Calls the listener when another tab changes one of these keys. */
export function onKeysChanged(keys: readonly string[], listener: () => void): () => void {
  const handle = (event: StorageEvent) => {
    if (event.key === null || keys.includes(event.key)) listener();
  };
  window.addEventListener("storage", handle);
  return () => window.removeEventListener("storage", handle);
}

/** Removes one key, as the old safeWrite(key, null, { remove: true }). Never throws. */
export function removeKey(storage: KeyValueStorage, key: string): WriteResult {
  try {
    if (storage.removeItem) storage.removeItem(key);
    else storage.setItem(key, "null");
    return { ok: true };
  } catch (error) {
    return failure(storageFailureReason(error));
  }
}
