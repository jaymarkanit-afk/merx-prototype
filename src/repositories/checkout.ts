import type { CartItem, PaymentMethod } from "../domain/checkout";
import type { ReadResult, Subscribe, WriteResult } from "./types";

export type CheckoutProduct = {
  id: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  /** The count, for owners. null for cashiers, who never see it (decided 2026-12-04). */
  stock: number | null;
  /** Whether any is left. Cashiers get only this. An offline cache from before it has none. */
  inStock?: boolean;
  barcode: string;
};

export type Register = {
  id: string;
  name: string;
  /** Who else has a shift open on it, or null when it is free for this person. */
  busyBy?: string | null;
  /** That shift, for owners only, so they can close it. */
  busyShiftId?: string | null;
};

export type CheckoutShift = { id: string; openedAt: string; openingCash: number };

export type CheckoutData = {
  products: CheckoutProduct[];
  /** Category names in the store's order, with their icon. */
  categories: { name: string; iconId: string }[];
  blockOutOfStockSales: boolean;
  timezone: string;
  /** This person's own open shift, or null. */
  shift: CheckoutShift | null;
};

/** One line of a sale. The till never sends a total. */
export type SaleLine = {
  productId: string;
  mode: "quantity" | "amount";
  value: number;
  expectedPrice: number;
};

export type NewSale = {
  /** Made by the till, so a retry after a dropped connection can never sell twice. */
  id: string;
  shiftId: string;
  lines: SaleLine[];
  payment: { cash: number; card: number; gcash: number };
  customerId: string | null;
  reward: number;
};

export type SaleReceipt = {
  receiptNo: number | null;
  totalDue: number;
  change: number;
  queuedOffline?: boolean;
};

export type OfflineReviewSale = {
  id: string;
  receiptNo: number | null;
  soldAt: string;
  tillSoldAt: string | null;
  totalDue: number;
  reviewReasons: string[];
};

export type ShiftClosed = { expected: number; counted: number; variance: number };

/** The cart kept on this device, in the old app's draft shape. */
export type CheckoutDraft = {
  version: 1;
  updatedAt: string;
  items: (Omit<CartItem, "price"> & { priceAtSave: number })[];
  selectedSukiId: string;
  /** Not in the old draft: true when the customer's card chose them. */
  sukiByCard?: boolean;
  rewardAmount: string;
  paymentMethod: PaymentMethod;
  amountGiven: string;
  cardGiven: string;
};

export type HeldCart = { id: string; createdAt: string; items: CartItem[] };

/** What this device keeps for Checkout, under the old app's keys. */
export interface CheckoutDevice {
  readDraft(): CheckoutDraft | null;
  saveDraft(draft: CheckoutDraft | null): WriteResult;
  readHeld(): HeldCart[];
  saveHeld(carts: HeldCart[]): WriteResult;
  readList(list: "favorites" | "recent"): string[];
  saveList(list: "favorites" | "recent", ids: string[]): WriteResult;
  /** Calls the listener when another tab of this browser saves a different cart. */
  onDraftChanged(listener: () => void): () => void;
}

/**
 * Checkout. Every version keeps these meanings:
 * - load() gives the products on sale with their stock, and this person's open shift.
 * - sell() records a sale on an open shift of this person. The store works out every total
 *   and refuses a price that changed, a payment that is short, or stock that ran out.
 * - registers() lists the active registers, each with who else has a shift open on it;
 *   addRegister() adds one (owners only).
 * - openShift() opens a shift on a register; closeShift() closes it with the counted cash, and
 *   only then says what was expected.
 */
export interface CheckoutRepository {
  load(): Promise<ReadResult<CheckoutData>>;
  sell(sale: NewSale): Promise<ReadResult<SaleReceipt>>;
  registers(): Promise<ReadResult<Register[]>>;
  addRegister(name: string): Promise<ReadResult<Register>>;
  openShift(openingCash: number, registerId: string): Promise<ReadResult<CheckoutShift>>;
  closeShift(shiftId: string, countedCash: number): Promise<ReadResult<ShiftClosed>>;
  offlineReviews(): Promise<ReadResult<OfflineReviewSale[]>>;
  markOfflineReviewed(saleId: string): Promise<WriteResult>;
  device: CheckoutDevice;
  subscribe: Subscribe;
}
