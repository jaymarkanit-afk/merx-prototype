// Shared money rules. Plain functions only: no React and no data access.

const PESO = new Intl.NumberFormat("en-PH", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Shows an amount in pesos, such as ₱1,234.50, exactly as the old app's formatCurrency() does.
 * Anything that is not a finite number shows as ₱0.00, and a negative amount as ₱-50.00.
 */
export function formatPeso(value: unknown): string {
  const amount = Number(value);
  return `₱${PESO.format(Number.isFinite(amount) ? amount : 0)}`;
}
