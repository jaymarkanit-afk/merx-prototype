// Suki Rewards rules, exactly as the old js/suki-rules.js and the card helpers in js/utils.js.
// Plain functions only: no React and no data access. The store's settings are passed in.

export type SukiSettings = {
  enabled: boolean;
  pesosPerPoint: number;
  pesoValue: number;
  minPointsToRedeem: number;
  expiryMode: "days" | "none";
  expiryDays: number;
  /** Most points a customer can earn or spend. The old app's MAX_POINTS. */
  maxPoints: number;
};

export const DEFAULT_SUKI_SETTINGS: SukiSettings = {
  enabled: true,
  pesosPerPoint: 20,
  pesoValue: 1,
  minPointsToRedeem: 10,
  expiryMode: "none",
  expiryDays: 90,
  maxPoints: 40,
};

export type SukiHistoryEntry = {
  date?: string;
  type?: string;
  purchaseTotal?: number;
  stampsEarned?: number;
  rewardUsed?: number;
  pointsChange?: number;
  saleId?: string;
};

export type SukiCustomer = {
  id: string;
  name: string;
  phone?: string;
  joined?: string | null;
  nfcId?: string;
  cardCode?: string;
  stamps: number;
  active: boolean;
  history: SukiHistoryEntry[];
};

const roundMoney = (value: number) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

/** The old normalizedSukiSettings: settings that are missing or out of range fall back. */
export function normalizeSukiSettings(
  raw: Partial<Record<keyof SukiSettings, unknown>> = {},
): SukiSettings {
  const positive = (value: unknown, fallback: number) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : fallback;
  };
  const nonNegativeInteger = (value: unknown, fallback: number) => {
    const number = Number(value);
    return Number.isInteger(number) && number >= 0 ? number : fallback;
  };
  return {
    enabled: raw.enabled !== false,
    pesosPerPoint: positive(raw.pesosPerPoint, 20),
    pesoValue: positive(raw.pesoValue, 1),
    minPointsToRedeem: nonNegativeInteger(raw.minPointsToRedeem, 10),
    expiryMode: raw.expiryMode === "days" ? "days" : "none",
    expiryDays: positive(raw.expiryDays, 90),
    maxPoints: positive(raw.maxPoints, 40),
  };
}

export function pointsEarned(totalAmount: unknown, rules: SukiSettings): number {
  const amount = Number(totalAmount);
  if (!rules.enabled || !Number.isFinite(amount) || amount <= 0) return 0;
  return Math.max(0, Math.floor(amount / rules.pesosPerPoint));
}

export function pesoValueOfPoints(points: unknown, rules: SukiSettings): number {
  const amount = Number(points);
  if (!rules.enabled || !Number.isFinite(amount) || amount <= 0) return 0;
  return roundMoney(amount * rules.pesoValue);
}

export function canRedeem(points: unknown, rules: SukiSettings): boolean {
  const amount = Number(points);
  return rules.enabled && Number.isFinite(amount) && amount >= rules.minPointsToRedeem;
}

export function expiryDate(
  pointsEntry: Date | string | null | undefined,
  rules: SukiSettings,
): Date | null {
  if (rules.expiryMode !== "days") return null;
  // No earn history and no joined date means no expiry: missing data never removes points.
  if (pointsEntry === null || pointsEntry === undefined) return null;
  const entryDate = new Date(pointsEntry);
  if (Number.isNaN(entryDate.getTime())) return null;
  const date = new Date(entryDate);
  date.setDate(date.getDate() + rules.expiryDays);
  return date;
}

export function isExpired(
  pointsEntry: Date | string | null | undefined,
  rules: SukiSettings,
  now = new Date(),
): boolean {
  const date = expiryDate(pointsEntry, rules);
  return Boolean(date && date.getTime() <= new Date(now).getTime());
}

export function maxRedeemAmount(points: unknown, cartTotal: unknown, rules: SukiSettings): number {
  const total = Number(cartTotal);
  if (!canRedeem(points, rules) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.min(pesoValueOfPoints(points, rules), roundMoney(total));
}

export function pointsEntryDate(
  suki: Pick<SukiCustomer, "history" | "joined"> | null | undefined,
): Date | null {
  const dates = (Array.isArray(suki?.history) ? suki.history : [])
    .filter((entry) => Number(entry.stampsEarned) > 0 && entry.date)
    .map((entry) => new Date(entry.date ?? ""))
    .filter((date) => !Number.isNaN(date.getTime()));
  const joined = new Date(suki?.joined || "");
  return (
    dates.sort((first, second) => second.getTime() - first.getTime())[0] ||
    (Number.isNaN(joined.getTime()) ? null : joined)
  );
}

/** Points a peso amount costs, rounded up so a reward is never underpaid. */
export function pointsForPesos(amount: unknown, rules: SukiSettings): number {
  const pesos = Number(amount);
  if (!Number.isFinite(pesos) || pesos <= 0) return 0;
  return Math.ceil(Math.round((pesos / rules.pesoValue) * 1e6) / 1e6);
}

// Entries before applyPointsChange have no pointsChange, so theirs is worked out.
export function entryPoints(
  entry: SukiHistoryEntry | null | undefined,
  rules: SukiSettings,
): number {
  const change = Number(entry?.pointsChange);
  if (Number.isFinite(change)) return change;
  return (Number(entry?.stampsEarned) || 0) - pointsForPesos(entry?.rewardUsed, rules);
}

/** What screens show: stored points, or zero once they have expired. Over the cap is shown in full. */
export function displayPoints(suki: SukiCustomer, rules: SukiSettings, now = new Date()): number {
  return isExpired(pointsEntryDate(suki), rules, now) ? 0 : Number(suki?.stamps) || 0;
}

export function usablePoints(suki: SukiCustomer, rules: SukiSettings, now = new Date()): number {
  const points = Number(suki?.stamps);
  if (!Number.isFinite(points) || points <= 0 || isExpired(pointsEntryDate(suki), rules, now))
    return 0;
  return Math.max(0, Math.min(rules.maxPoints, points));
}

/** The balance is never stored. It is always worked out from the points. */
export function balance(suki: SukiCustomer, rules: SukiSettings, now = new Date()): number {
  return pesoValueOfPoints(usablePoints(suki, rules, now), rules);
}

export function isReadyToRedeem(
  suki: SukiCustomer,
  rules: SukiSettings,
  now = new Date(),
): boolean {
  return (
    suki.active && canRedeem(usablePoints(suki, rules, now), rules) && balance(suki, rules, now) > 0
  );
}

export const cardEnding = (code: unknown) => String(code).slice(-4);
export const hasCard = (customer: Partial<SukiCustomer> | null | undefined) =>
  Boolean(customer?.cardCode || customer?.nfcId);

/** What every screen says about a customer's cards. */
export function cardLabels(customer: Partial<SukiCustomer> | null | undefined): string[] {
  const labels: string[] = [];
  if (customer?.cardCode) labels.push(`USB card ····${cardEnding(customer.cardCode)}`);
  if (customer?.nfcId) labels.push("Phone NFC card");
  return labels.length ? labels : ["No card"];
}

/** The same cards with their full numbers, for the Card Information box. */
export function cardSerials(customer: Partial<SukiCustomer> | null | undefined): string[] {
  const lines: string[] = [];
  if (customer?.cardCode) lines.push(`USB card ${customer.cardCode}`);
  if (customer?.nfcId) lines.push(`Phone NFC card ${customer.nfcId}`);
  return lines.length ? lines : ["No NFC card linked"];
}

/** The old formatDate on Suki Rewards: "Nov 27, 2026", the text itself if unreadable, or a dash. */
export function formatSukiDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

const NAME = /^[\p{L}]+(?:[.'-][\p{L}]+)*\.?(?: +[\p{L}]+(?:[.'-][\p{L}]+)*\.?)*$/u;

/** The Add Suki form's checks, as the old validateSukiFields. The phone is kept without its 0. */
export function checkSukiFields(name: string, phone: string) {
  const cleanName = name.trim();
  const cleanPhone = phone.trim();
  const normalizedPhone =
    cleanPhone.length === 11 && cleanPhone.startsWith("09") ? cleanPhone.slice(1) : cleanPhone;
  return {
    name: cleanName,
    phone: normalizedPhone,
    validName: NAME.test(cleanName),
    validPhone: normalizedPhone === "" || /^9\d{9}$/.test(normalizedPhone),
  };
}

/** The old normalizeCardCode (js/utils.js): a USB card code, or "" if it cannot be one. */
export function normalizeCardCode(value: unknown): string {
  const code = String(value ?? "")
    .trim()
    .toUpperCase();
  return /^[A-Z0-9 :._-]{4,32}$/.test(code) ? code : "";
}

/** The old normalizeNfcId (js/nfc.js): a phone-read NFC serial number in one spelling. */
export function normalizeNfcId(value: unknown): string {
  if (!value) return "";
  return String(value).trim().toUpperCase().replace(/-/g, ":").replace(/\s+/g, "");
}
