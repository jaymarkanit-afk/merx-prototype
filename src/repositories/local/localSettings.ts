import { STORAGE_KEYS } from "../keys";
import { normalizeDeviceSettings, type DeviceSettings } from "../settings";
import type { ReadResult } from "../types";
import { failure, readJson, writeJson, type KeyValueStorage } from "./browserStore";

/**
 * This device's settings, kept in this browser.
 */
export function createDeviceSettings(storage: KeyValueStorage) {
  const read = (): ReadResult<Record<string, unknown>> => {
    const raw = readJson(storage, STORAGE_KEYS.settings);
    if (raw.status === "unavailable") return failure("unavailable");
    if (raw.status === "damaged") return failure("damaged");
    const value =
      raw.status === "ok" && raw.value && typeof raw.value === "object" && !Array.isArray(raw.value)
        ? (raw.value as Record<string, unknown>)
        : {};
    return { ok: true, value, skipped: 0 };
  };
  return {
    read,
    get(): DeviceSettings {
      const saved = read();
      return normalizeDeviceSettings(saved.ok ? saved.value : {});
    },
    save(changes: Partial<DeviceSettings>) {
      const saved = read();
      if (!saved.ok) return saved;
      return writeJson(storage, STORAGE_KEYS.settings, { ...saved.value, ...changes });
    },
  };
}
