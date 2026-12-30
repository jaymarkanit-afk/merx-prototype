// Checkout money and quantity rules, exactly as the old js/checkout.js. Plain functions only.
import { formatQuantity, roundQuantity, unitDecimals } from "./units";

export const MEASURED_UNITS = ["kg", "g", "L", "mL"];
export const measuredUnit = (unit: unknown) => MEASURED_UNITS.includes(String(unit));

export const roundMoney = (value: number) =>
  Math.round((Number(value) + Number.EPSILON) * 100) / 100;

/** A line in the cart, in the old app's shape. */
export type CartItem = {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  unit?: string;
  /** Measured lines only: what the customer pays, such as ₱20 of rice. */
  lineTotal?: number;
  amountMode?: boolean;
  inputValue?: string;
};

/** Only measured items can differ from price times quantity, such as ₱20 of rice. */
export function lineAmount(item: CartItem): number {
  return measuredUnit(item.unit) && item.lineTotal !== undefined
    ? Number(item.lineTotal)
    : Number(item.price) * Number(item.quantity);
}

export function cartTotal(items: CartItem[]): number {
  return roundMoney(items.reduce((sum, item) => sum + lineAmount(item), 0));
}

/** A typed amount: digits, with a comma or a dot. Anything else is null. */
export function parseMeasureValue(value: unknown): number | null {
  const text = String(value || "")
    .trim()
    .replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

/** Rounds a quantity down to what the unit allows, so an amount never buys more than it pays. */
export function floorQuantity(value: number, unit: unknown): number {
  const scale = 10 ** unitDecimals(unit);
  return Math.floor((value + Number.EPSILON) * scale) / scale;
}

/** Money compared in whole centavos, so ₱1.15 + ₱4.06 is exactly ₱5.21. */
export const centavos = (value: unknown) => Math.round(Number(value) * 100);

export type PaymentMethod = "cash" | "card" | "gcash" | "split";

/** Change only ever comes from cash, so a card or GCash payment must not exceed what is due. */
export function isNonCashOverpaid(
  method: PaymentMethod,
  paid: number,
  card: number,
  due: number,
): boolean {
  const nonCash = method === "split" ? card : method === "cash" ? 0 : paid;
  return centavos(nonCash) > centavos(due);
}

/** What the customer handed over, split by kind. */
export function tendered(method: PaymentMethod, paid: number, card: number) {
  return {
    cash: method === "cash" || method === "split" ? roundMoney(paid) : 0,
    card: method === "card" ? roundMoney(paid) : method === "split" ? roundMoney(card) : 0,
    gcash: method === "gcash" ? roundMoney(paid) : 0,
  };
}

export type MeasureResult = {
  quantity: number | null;
  lineTotal: number;
  error: string;
  warning: string;
};

/** A product as checkout sees it: owners get the count, cashiers only whether any is left. */
export type StockInfo = { stock: number | null; inStock?: boolean };

/**
 * How much of a product the till may put in the cart. Owners: the count. Cashiers never see the
 * count (decided 2026-12-04), so it is unlimited while in stock and 0 when not; payment still
 * refuses selling more than is left.
 */
export function sellableStock(product: StockInfo): number {
  if (product.stock !== null && Number.isFinite(Number(product.stock))) {
    return Number(product.stock);
  }
  return product.inStock ? Number.POSITIVE_INFINITY : 0;
}

/** "Only 3 units available." for owners; cashiers are told it is out of stock, never a count. */
export function stockLimitMessage(product: StockInfo): string {
  const left = sellableStock(product);
  if (left <= 0 || product.stock === null) return "This product is out of stock.";
  return `Only ${left} unit${left === 1 ? "" : "s"} available.`;
}

/**
 * The old updateMeasuredPreview(): what a typed weight or amount sells, or why it cannot.
 * `inCart` is what this product already has in the cart (0 when editing that line).
 */
export function measure(
  mode: "quantity" | "amount",
  typed: string,
  product: { price: number; unit: string } & StockInfo,
  inCart: number,
  blockOutOfStock: boolean,
): MeasureResult {
  const { unit } = product;
  const inputDecimals = mode === "amount" ? 2 : unitDecimals(unit);
  const entered = parseMeasureValue(typed);
  let quantity: number | null = null;
  let lineTotal = 0;
  let error = "";
  let warning = "";
  if (entered === null && typed.trim()) {
    error = "Enter a valid number using digits, a comma, or a dot.";
  } else if (entered !== null) {
    const decimalPart = String(typed).replace(",", ".").split(".")[1] || "";
    if (decimalPart.length > inputDecimals) {
      error = `This input allows up to ${inputDecimals} decimal places.`;
    } else if (entered <= 0) {
      error = "Enter an amount greater than zero.";
    } else if (mode === "amount" && Number(product.price) <= 0) {
      error = "This product needs a price before it can be sold by amount.";
    } else if (mode === "amount") {
      quantity = floorQuantity(entered / Number(product.price), unit);
      lineTotal = roundMoney(entered);
      if (quantity <= 0) error = "That amount is too small for one unit.";
    } else {
      quantity = roundQuantity(entered, unit);
      lineTotal = roundMoney(quantity * product.price);
    }
  }
  const limit = sellableStock(product);
  if (!error && quantity !== null && product.stock === null && limit <= 0) {
    // A cashier: say it is out of stock, never how much is left.
    if (blockOutOfStock) error = "This product is out of stock.";
    else warning = "Warning: this product is out of stock.";
    return { quantity, lineTotal, error, warning };
  }
  const available = Number.isFinite(limit)
    ? roundQuantity(Math.max(0, limit - inCart), unit)
    : Number.POSITIVE_INFINITY;
  if (!error && quantity !== null && quantity > available) {
    if (blockOutOfStock) error = `Only ${formatQuantity(available, unit)} left to add.`;
    else warning = "Warning: this quantity is above available stock.";
  }
  return { quantity, lineTotal, error, warning };
}

// Rounding can leave a weighed line this far under price times quantity.
const LINE_TOTAL_TOLERANCE = 0.05;

/**
 * The old refreshCartFromProducts(): puts today's products and prices on the cart. A held cart,
 * a draft or another till can leave an old price, a removed product or an impossible quantity.
 * Returns the new cart and how many lines changed.
 */
export function refreshCart(
  items: CartItem[],
  products: { id: string; name: string; price: number; unit: string }[],
): { items: CartItem[]; changed: number } {
  const byId = new Map(products.map((product) => [product.id, product]));
  let changed = 0;
  const next: CartItem[] = [];
  for (const original of items) {
    const item = { ...original };
    const product = byId.get(item.productId);
    const unit = product?.unit ?? "piece";
    const quantity = Number(item.quantity);
    const price = Number(product?.price);
    if (
      !product ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity !== roundQuantity(quantity, unit)
    ) {
      changed += 1;
      continue;
    }
    item.quantity = quantity;
    item.name = product.name;
    const oldPrice = Number(item.price);
    const priceChanged = oldPrice !== price;
    item.price = price;
    if (!measuredUnit(unit)) {
      if (priceChanged) changed += 1;
      next.push(item);
      continue;
    }
    item.unit = unit;
    const lineTotal = Number(item.lineTotal);
    const tooLow =
      !Number.isFinite(lineTotal) || lineTotal < quantity * oldPrice - LINE_TOTAL_TOLERANCE;
    if (!priceChanged && !tooLow) {
      next.push(item);
      continue;
    }
    changed += 1;
    if (priceChanged && !tooLow && item.amountMode && price > 0) {
      // Sold by amount: the customer still pays that amount, for a different quantity.
      item.quantity = floorQuantity(lineTotal / price, unit);
      if (item.quantity > 0) next.push(item);
      continue;
    }
    item.amountMode = false;
    item.lineTotal = roundMoney(quantity * price);
    item.inputValue = String(quantity);
    next.push(item);
  }
  return { items: next, changed };
}
