import type { ReportProduct, ReportSale, ReportShift } from "../domain/reports";
import type { ReadResult, Subscribe, WriteResult } from "./types";

/** Everything the Reports page works from. */
export type ReportData = {
  sales: ReportSale[];
  products: ReportProduct[];
  lowStockThreshold: number;
  timezone: string;
  currentShift: ReportShift | null;
  /** Every open shift this person may see, newest first: all of them for an owner. */
  openShifts: ReportShift[];
};

export type ReturnReason =
  "Customer returned" | "Wrong item" | "Damaged" | "Cashier mistake" | "Other";
export type ReturnLine = { saleItemId: string; quantity: number };

/**
 * The data behind Reports. Every version keeps these meanings:
 * - sales are oldest first, in the old app's shape, and include voided and refunded ones; the
 *   security rules decide which a person may see (a cashier: only their own).
 * - currentShift is the open shift this person may see that opened last, or null.
 * - costs a person may not see come back as null, so profit leaves them out.
 * - returnSale() returns some or all of a sale's items (owners only, within 72 hours). The
 *   money comes out of the sale's own shift while it is open, otherwise out of this person's own
 *   open shift. Returning everything that is left voids the sale.
 */
export interface ReportsRepository {
  /** `since`: only sales from this moment on, or every sale when null or left out. */
  load(options?: { since: string | null }): Promise<ReadResult<ReportData>>;
  returnSale(
    saleId: string,
    items: ReturnLine[],
    reason: ReturnReason,
    note?: string,
  ): Promise<WriteResult>;
  subscribe: Subscribe;
}
