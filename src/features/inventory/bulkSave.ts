import { roundQuantity } from "../../domain/units";
import type { InventoryProduct } from "../../repositories";

/** What saving changes for one product. Stock is the new total the owner typed. */
export type BulkChange = {
  id: string;
  category: string;
  costPrice: number | null;
  price: number;
  stock: number;
};

// The fields that, if another till or page changed them, make this editor out of date.
const version = (product: InventoryProduct) =>
  JSON.stringify([
    product.name,
    product.category,
    product.costPrice,
    product.price,
    product.stock,
    product.unit,
    product.barcode,
  ]);

/**
 * Saves the bulk edit: each product's details, and each new stock total as a counted change from
 * the stock the editor opened with, never as a new total. Refuses if any product changed since.
 */
export async function saveBulkChanges(
  current: InventoryProduct[],
  opened: InventoryProduct[],
  changes: BulkChange[],
  save: (product: InventoryProduct) => Promise<{ ok: boolean; message?: string }>,
  adjust: (id: string, delta: number) => Promise<{ ok: boolean; message?: string }>,
): Promise<{ ok: true; count: number } | { ok: false; message: string }> {
  for (const before of opened) {
    const now = current.find((product) => product.id === before.id);
    if (!now || version(now) !== version(before)) {
      return {
        ok: false,
        message: `${before.name} changed in inventory while this editor was open. Close and reopen Bulk edit to load its current values.`,
      };
    }
  }
  let count = 0;
  for (const change of changes) {
    const before = opened.find((product) => product.id === change.id);
    if (!before) continue;
    const details =
      change.category !== before.category ||
      change.price !== before.price ||
      change.costPrice !== before.costPrice;
    if (details) {
      const saved = await save({
        ...before,
        category: change.category,
        price: change.price,
        costPrice: change.costPrice,
      });
      if (!saved.ok) return { ok: false, message: `${before.name}: ${saved.message ?? ""}` };
    }
    const delta = roundQuantity(change.stock - before.stock, before.unit);
    if (delta) {
      const moved = await adjust(before.id, delta);
      if (!moved.ok) return { ok: false, message: `${before.name}: ${moved.message ?? ""}` };
    }
    if (details || delta) count += 1;
  }
  return { ok: true, count };
}
