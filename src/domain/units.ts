// Units of sale. Plain functions only.

export const UNIT_RULES = {
  piece: { label: "piece", shortLabel: "pc", decimals: 0 },
  kg: { label: "kilogram", shortLabel: "kg", decimals: 3 },
  g: { label: "gram", shortLabel: "g", decimals: 0 },
  L: { label: "liter", shortLabel: "L", decimals: 3 },
  mL: { label: "milliliter", shortLabel: "mL", decimals: 0 },
  pack: { label: "pack", shortLabel: "pack", decimals: 0 },
} as const;

export type Unit = keyof typeof UNIT_RULES;
export const UNITS = Object.keys(UNIT_RULES) as Unit[];

export function normalizeUnit(value: unknown): Unit {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(UNIT_RULES, value)
    ? (value as Unit)
    : "piece";
}

export const unitDecimals = (unit: unknown) => UNIT_RULES[normalizeUnit(unit)].decimals;
export const unitLabel = (unit: unknown) => UNIT_RULES[normalizeUnit(unit)].shortLabel;

export function roundQuantity(value: unknown, unit: unknown = "piece"): number {
  const factor = 10 ** unitDecimals(unit);
  return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
}

/** "0.5 kg", "12 pc": the amount with no trailing zeros, and the unit's short label. */
export function formatQuantity(value: unknown, unit: unknown = "piece"): string {
  const normalized = normalizeUnit(unit);
  const formatted = roundQuantity(value, normalized)
    .toFixed(unitDecimals(normalized))
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "");
  return `${formatted} ${UNIT_RULES[normalized].shortLabel}`;
}
