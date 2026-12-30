import type { ProductLimit } from "../domain/productLimit";
import type { ReadResult, Subscribe, WriteResult } from "./types";

/** Why someone changed a stock count by hand. */
export type StockReason = "delivery" | "count" | "damage" | "correction";

export type InventoryProduct = {
  id: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  /** null when unknown, or hidden from a cashier. */
  costPrice: number | null;
  stock: number;
  barcode: string;
  restockMin: number | null;
  expiryDate: string | null;
};

export type InventoryCategory = {
  name: string;
  iconId: string;
};

export type InventoryData = {
  products: InventoryProduct[];
  categories: InventoryCategory[];
  lowStockThreshold: number;
  /** How many products the store has and may have. Left out for a
   *  cashier. */
  productLimit?: ProductLimit;
};

/** One stock change, in the old app's shape for the stock history box. */
export type StockHistoryEntry = {
  adjustment: number;
  previousStock: number;
  stockAfter: number;
  reason: string;
  date: string;
  reference: string;
};

/** One stock change for the inventory history export, in the old export's columns. */
export type HistoryExportRow = {
  date: string;
  product: string;
  previousStock: number;
  adjustment: number;
  stockAfter: number;
  reason: string;
  source: string;
  reference: string;
};

/**
 * Inventory. Every version keeps these meanings:
 * - load() gives every product on sale with its stock; cost is null where this person may not see
 *   it (a cashier). Categories are in the store's order.
 * - saveProduct() adds or changes a product. Stock is the starting count for a new product only;
 *   after that, adjustStock() changes it by an amount. Owners only.
 * - archive() takes a product off sale; its sales and stock history stay. Owners only.
 * - history() gives the last 20 stock changes of a product, newest first. Owners only.
 * - allHistory() gives every stock change of every product, oldest first. Owners only.
 */
export interface InventoryRepository {
  load(): Promise<ReadResult<InventoryData>>;
  saveProduct(product: InventoryProduct): Promise<WriteResult>;
  adjustStock(id: string, delta: number, reason: StockReason, note: string): Promise<WriteResult>;
  archive(id: string): Promise<WriteResult>;
  addCategory(category: InventoryCategory): Promise<WriteResult>;
  history(id: string): Promise<ReadResult<StockHistoryEntry[]>>;
  allHistory(): Promise<ReadResult<HistoryExportRow[]>>;
  subscribe: Subscribe;
}
