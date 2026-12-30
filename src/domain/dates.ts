// Store dates. Plain functions only: no React and no data access.

export const DEFAULT_TIMEZONE = "Asia/Manila";

function dayParts(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

/**
 * The calendar day at the store as YYYY-MM-DD, whatever this computer's clock is set to, exactly
 * as the old app's storeDateString(). A time zone setting that is not valid falls back to Manila.
 */
export function storeDateString(
  date: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE,
): string {
  try {
    return dayParts(date, timeZone);
  } catch {
    return dayParts(date, DEFAULT_TIMEZONE);
  }
}

/** The store day `days` before `key`. Days are YYYY-MM-DD, so they sort as text. */
export function daysBefore(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export type DateFormat = "short" | "long" | "numeric";

/**
 * The date at the top of every page, exactly as the old app's formatStoreDate(): "Tue, Oct 13",
 * "Tuesday, Oct 13" or "Tue, 10/13" at the store. A time zone that is not valid falls back to
 * Manila, short.
 */
export function formatStoreDate(
  date: Date = new Date(),
  timeZone: string = DEFAULT_TIMEZONE,
  dateFormat: string = "short",
): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: dateFormat === "long" ? "long" : "short",
      month: dateFormat === "numeric" ? "numeric" : "short",
      day: "numeric",
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: DEFAULT_TIMEZONE,
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(date);
  }
}
