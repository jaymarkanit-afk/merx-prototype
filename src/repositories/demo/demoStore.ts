// The demo's data: one record in this browser's storage, and the rules for changing it.
// Nothing here uses the internet.
import { DEFAULT_TIMEZONE, storeDateString } from "../../domain/dates";
import { limitReachedText } from "../../domain/productLimit";
import { DEFAULT_SUKI_SETTINGS } from "../../domain/suki";
import type { NewSale } from "../checkout";
import { failure } from "../failure";
import { STORAGE_PREFIX } from "../keys";
import { onKeysChanged, writeJson } from "../local/browserStore";
import type { ReturnLine } from "../reports";
import { DEFAULT_STORE_SETTINGS, type StoreSettings } from "../settings";
import type { Role } from "../auth";
import type { Failure, FailureReason, WriteResult } from "../types";
import {
  DAYS_OF_SALES,
  DEMO_ACCOUNTS,
  DEMO_CATEGORIES,
  DEMO_PRODUCTS,
  DEMO_REGISTERS,
  DEMO_STORE_CODE,
  DEMO_SUKI,
} from "./demoData";

const KEY = `${STORAGE_PREFIX}data`;
export const SESSION_KEY = `${STORAGE_PREFIX}session`;
const VERSION = 1;
export const PRODUCT_LIMIT = 250;

export type Money = { cash: number; card: number; gcash: number };
export type Category = { id: string; name: string; icon: string; archivedAt?: string; removed?: true };
export type StoredProduct = {
  id: string;
  name: string;
  categoryId: string;
  unit: string;
  price: number;
  cost: number | null;
  stock: number;
  barcode: string;
  restockMin: number | null;
  expiryDate: string | null;
  archivedAt?: string;
  /** Deleted permanently, but past sales still name it. */
  removed?: true;
};
export type LedgerEntry = {
  kind: "sale" | "reverse" | "expire" | "correction" | "import";
  delta: number;
  earned: number;
  at: string;
  saleId?: string;
};
export type Customer = {
  id: string;
  name: string;
  phone: string;
  joined: string | null;
  points: number;
  active: boolean;
  usb?: string;
  nfc?: string;
  ledger: LedgerEntry[];
  archivedAt?: string;
  removed?: true;
};
export type SaleItem = {
  id: string;
  productId: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  quantity: number;
  lineTotal: number;
  cost: number | null;
};
export type SaleReturn = {
  id: string;
  shiftId: string;
  at: string;
  by: string;
  reason: string;
  note: string;
  full: boolean;
  gross: number;
  reward: number;
  out: Money;
  earned: number;
  spent: number;
  items: { itemId: string; quantity: number; lineTotal: number }[];
};
export type Sale = {
  id: string;
  receiptNo: number;
  shiftId: string;
  by: string;
  customerId: string | null;
  at: string;
  subtotal: number;
  reward: number;
  due: number;
  tendered: number;
  change: number;
  paid: Money;
  earned: number;
  spent: number;
  voided?: { at: string; by: string; reason: string };
  items: SaleItem[];
  returns: SaleReturn[];
};
export type Movement = {
  productId: string;
  delta: number;
  after: number;
  reason: string;
  note: string;
  saleId?: string;
  at: string;
};
export type Shift = {
  id: string;
  registerId: string;
  by: string;
  openedAt: string;
  openingCash: number;
  closedAt?: string;
  countedCash?: number;
};
export type Staff = {
  username: string;
  password: string;
  name: string;
  role: Role;
  active: boolean;
  /** Sign-ins from before this ended, when the owner reset the password. */
  since?: string;
};
export type State = {
  version: number;
  /** The store day the sample was made. Until something changes, it is made again each new day. */
  madeOn: string;
  touched: boolean;
  categories: Category[];
  products: StoredProduct[];
  customers: Customer[];
  sales: Sale[];
  movements: Movement[];
  registers: { id: string; name: string; active: boolean }[];
  shifts: Shift[];
  staff: Staff[];
  store: StoreSettings;
  storeCode: string;
  /** Rows already brought in from an old backup, so importing again adds nothing twice. */
  imported: Record<string, string>;
};

/** A rule said no. change() turns it into the message the screen shows. */
export class Refused extends Error {
  readonly reason: FailureReason;
  constructor(message: string, reason: FailureReason = "rejected") {
    super(message);
    this.name = "Refused";
    this.reason = reason;
  }
}

export const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const quantity = (value: number) => Math.round((value + Number.EPSILON) * 1000) / 1000;
const decimalsOf = (unit: string) => (unit === "kg" || unit === "L" ? 3 : 0);
const fits = (value: number, decimals: number) =>
  Math.abs(value * 10 ** decimals - Math.round(value * 10 ** decimals)) < 1e-6;
const sum = <T>(list: T[], of: (entry: T) => number) => list.reduce((all, one) => all + of(one), 0);
export const newId = () => crypto.randomUUID();
export const onSale = (product: StoredProduct) => !product.archivedAt;
export const categoryName = (state: State, id: string) =>
  state.categories.find((entry) => entry.id === id)?.name ?? "Others";

// STOCK AND POINTS --------------------------------------------------------------------------------

export function moveStock(
  state: State,
  product: StoredProduct,
  delta: number,
  reason: string,
  note = "",
  saleId?: string,
  at = new Date().toISOString(),
) {
  product.stock = quantity(product.stock + delta);
  state.movements.push({
    productId: product.id,
    delta,
    after: product.stock,
    reason,
    note,
    at,
    ...(saleId ? { saleId } : {}),
  });
}

/** The customer's points now. Points that have expired are taken off first. */
function settlePoints(state: State, customer: Customer, at: string): number {
  if (state.store.sukiPointsExpiry === "days" && customer.points > 0) {
    const last = customer.ledger.filter((entry) => entry.earned > 0).at(-1)?.at ?? customer.joined;
    const until = last ? Date.parse(last) + state.store.sukiPointsExpiryDays * 86_400_000 : null;
    if (until !== null && until <= Date.parse(at)) {
      customer.ledger.push({ kind: "expire", delta: -customer.points, earned: 0, at });
      customer.points = 0;
    }
  }
  return customer.points;
}

// SELLING -----------------------------------------------------------------------------------------

/** Records a sale, as the till's rules say. Every total is worked out here, not by the screen. */
export function sell(state: State, sale: NewSale, by: string, at = new Date().toISOString()): Sale {
  const known = state.sales.find((entry) => entry.id === sale.id);
  if (known) return known;
  const shift = state.shifts.find((entry) => entry.id === sale.shiftId);
  if (!shift || shift.closedAt || shift.by !== by) {
    throw new Refused("This shift is not open. Open a shift before selling.");
  }
  const rules = state.store;
  const sold = sale.lines.map((line) => {
    const product = state.products.find((entry) => entry.id === line.productId && onSale(entry));
    if (!product) {
      throw new Refused("A product in the cart is no longer on sale. Check the cart.", "not-found");
    }
    if (line.expectedPrice !== product.price) {
      throw new Refused(
        `The price of ${product.name} changed. Check the cart and the new total.`,
      );
    }
    const decimals = decimalsOf(product.unit);
    const byAmount = line.mode === "amount";
    const amount = byAmount
      ? Math.floor((line.value / product.price) * 10 ** decimals + 1e-6) / 10 ** decimals
      : line.value;
    if (!(amount > 0) || !fits(line.value, byAmount ? 2 : decimals)) {
      throw new Refused("That quantity is not allowed for this unit.");
    }
    return {
      product,
      quantity: amount,
      lineTotal: byAmount ? line.value : money(amount * product.price),
    };
  });
  const subtotal = money(sum(sold, (line) => line.lineTotal));

  const customer = sale.customerId
    ? state.customers.find((entry) => entry.id === sale.customerId && entry.active)
    : undefined;
  if (sale.customerId && !customer) throw new Refused("This Suki customer is inactive.");
  const most = DEFAULT_SUKI_SETTINGS.maxPoints;
  const usable = customer ? Math.min(settlePoints(state, customer, at), most) : 0;
  let spent = 0;
  if (sale.reward > 0) {
    if (
      !customer ||
      !rules.sukiEnabled ||
      usable < rules.sukiMinPointsToRedeem ||
      sale.reward > Math.min(money(usable * rules.sukiPesoValue), subtotal)
    ) {
      throw new Refused("This reward cannot be used. Check the customer's points.");
    }
    spent = Math.ceil(money(sale.reward / rules.sukiPesoValue));
  }
  const due = money(subtotal - sale.reward);
  const earned =
    customer && rules.sukiEnabled
      ? Math.min(Math.floor(due / rules.sukiPesosPerPoint), Math.max(0, most - usable))
      : 0;

  const { cash, card, gcash } = sale.payment;
  if (money(card + gcash) > due) {
    throw new Refused("Card and GCash payments cannot be more than the amount due.");
  }
  const change = money(cash + card + gcash - due);
  if (change < 0) throw new Refused("Payment is less than the amount due.");

  const made: Sale = {
    id: sale.id,
    receiptNo: Math.max(0, ...state.sales.map((entry) => entry.receiptNo)) + 1,
    shiftId: shift.id,
    by,
    customerId: customer?.id ?? null,
    at,
    subtotal,
    reward: sale.reward,
    due,
    tendered: cash,
    change,
    paid: { cash: money(cash - change), card, gcash },
    earned,
    spent,
    items: sold.map((line, index) => ({
      id: `${sale.id}-${index + 1}`,
      productId: line.product.id,
      name: line.product.name,
      category: categoryName(state, line.product.categoryId),
      unit: line.product.unit,
      price: line.product.price,
      quantity: line.quantity,
      lineTotal: line.lineTotal,
      cost: line.product.cost,
    })),
    returns: [],
  };
  for (const line of sold) {
    moveStock(state, line.product, -line.quantity, "sale", "", sale.id, at);
    if (rules.blockOutOfStockSales && line.product.stock < 0) {
      throw new Refused(`There is not enough stock of ${line.product.name}.`);
    }
  }
  if (customer && (earned || spent)) {
    customer.points += earned - spent;
    customer.ledger.push({ kind: "sale", delta: earned - spent, earned, at, saleId: sale.id });
  }
  state.sales.push(made);
  return made;
}

/**
 * Returns some or all of a sale's items. Returning everything that is left voids the sale. The
 * money comes out of the sale's own shift while it is open, otherwise out of this person's.
 */
export function returnItems(
  state: State,
  saleId: string,
  lines: ReturnLine[],
  reason: string,
  note: string,
  by: string,
  at = new Date().toISOString(),
) {
  const sale = state.sales.find((entry) => entry.id === saleId);
  if (!sale) throw new Refused("That sale was not found.", "not-found");
  if (Date.parse(sale.at) < Date.parse(at) - 72 * 3_600_000) {
    throw new Refused("This sale is outside the 72-hour return window.");
  }
  if (sale.voided) throw new Refused("This sale was already voided or refunded.");
  const own = state.shifts.find((entry) => entry.id === sale.shiftId);
  const ownOpen = Boolean(own && !own.closedAt);
  const shift = ownOpen
    ? own
    : state.shifts.filter((entry) => entry.by === by && !entry.closedAt).at(-1);
  if (!shift) {
    throw new Refused(
      "This sale's shift is closed, so it is a refund. Open a shift first; the cash is paid out of it.",
    );
  }
  const before = (itemId: string, of: "quantity" | "lineTotal") =>
    sum(sale.returns, (entry) =>
      sum(
        entry.items.filter((item) => item.itemId === itemId),
        (item) => item[of],
      ),
    );
  const wanted = lines.filter((line) => line.quantity > 0);
  if (!wanted.length) throw new Refused("Choose at least one valid item quantity to return.");
  const items = wanted.map((line) => {
    const item = sale.items.find((entry) => entry.id === line.saleItemId);
    if (!item) {
      throw new Refused(
        "An item on this sale could not be found. Reload and try again.",
        "not-found",
      );
    }
    if (!fits(line.quantity, decimalsOf(item.unit))) {
      throw new Refused("Enter a quantity allowed for this product's unit.");
    }
    const left = quantity(item.quantity - before(item.id, "quantity"));
    if (line.quantity > left) {
      throw new Refused("The return quantity is more than what remains on this sale.");
    }
    const lineTotal =
      line.quantity === left
        ? money(item.lineTotal - before(item.id, "lineTotal"))
        : money((item.lineTotal * line.quantity) / item.quantity);
    return { item, itemId: item.id, quantity: line.quantity, lineTotal };
  });
  const remaining = sum(sale.items, (item) => item.quantity - before(item.id, "quantity"));
  const full = quantity(sum(items, (item) => item.quantity)) === quantity(remaining);

  const gross = money(sum(items, (item) => item.lineTotal));
  const grossBefore = sum(sale.returns, (entry) => entry.gross);
  const rewardBefore = sum(sale.returns, (entry) => entry.reward);
  const rewardTarget = full
    ? sale.reward
    : sale.subtotal > 0
      ? money((sale.reward * (grossBefore + gross)) / sale.subtotal)
      : 0;
  const reward = money(rewardTarget - rewardBefore);
  const share = sale.due > 0 ? (grossBefore + gross - rewardTarget) / sale.due : 0;
  const out = { cash: 0, card: 0, gcash: 0 };
  for (const method of ["cash", "card", "gcash"] as const) {
    const target = full ? sale.paid[method] : money(sale.paid[method] * share);
    out[method] = money(target - sum(sale.returns, (entry) => entry.out[method]));
  }
  // A voided sale is no longer counted in its open shift, so its cash is not taken out twice.
  if (full && ownOpen) out.cash = 0;

  const earned =
    (full ? sale.earned : Math.floor(sale.earned * share + 1e-9)) -
    sum(sale.returns, (entry) => entry.earned);
  const spent =
    (full
      ? sale.spent
      : sale.reward > 0
        ? Math.floor((sale.spent * rewardTarget) / sale.reward + 1e-9)
        : 0) - sum(sale.returns, (entry) => entry.spent);

  sale.returns.push({
    id: newId(),
    shiftId: shift.id,
    at,
    by,
    reason,
    note,
    full,
    gross,
    reward,
    out,
    earned,
    spent,
    items: items.map(({ itemId, quantity: count, lineTotal }) => ({
      itemId,
      quantity: count,
      lineTotal,
    })),
  });
  const why = note ? `${reason}: ${note}` : reason;
  for (const { item, quantity: count } of items) {
    const product = state.products.find((entry) => entry.id === item.productId);
    if (product) {
      moveStock(state, product, count, full && ownOpen ? "void" : "refund", why, sale.id, at);
    }
  }
  const customer = state.customers.find((entry) => entry.id === sale.customerId);
  if (customer && (earned > 0 || spent > 0)) {
    const now = settlePoints(state, customer, at);
    const next = Math.max(0, now + spent - earned);
    customer.ledger.push({ kind: "reverse", delta: next - now, earned: 0, at, saleId: sale.id });
    customer.points = next;
  }
  if (full) sale.voided = { at, by, reason: why };
}

/** What the drawer should hold. */
export function expectedCash(state: State, shift: Shift): number {
  return money(
    shift.openingCash +
      sum(
        state.sales.filter((sale) => sale.shiftId === shift.id && !sale.voided),
        (sale) => sale.paid.cash,
      ) -
      sum(state.sales, (sale) =>
        sum(
          sale.returns.filter((entry) => entry.shiftId === shift.id),
          (entry) => entry.out.cash,
        ),
      ),
  );
}

export function checkProductRoom(state: State) {
  if (state.products.filter(onSale).length >= PRODUCT_LIMIT) {
    throw new Refused(limitReachedText(PRODUCT_LIMIT));
  }
}

// THE SAMPLE --------------------------------------------------------------------------------------

/** The same numbers every time, so the sample always looks alike. */
function dice(seed: number) {
  let at = seed;
  return () => {
    at = (at * 1664525 + 1013904223) % 4294967296;
    return at / 4294967296;
  };
}

/** A made-up 13-digit barcode. Ones starting with 20 are for a store's own use, never a real brand. */
function barcode(n: number): string {
  const digits = `2000000${String(n).padStart(5, "0")}`;
  const total = [...digits].reduce((all, digit, at) => all + Number(digit) * (at % 2 ? 3 : 1), 0);
  return `${digits}${(10 - (total % 10)) % 10}`;
}

export function makeSample(now = new Date()): State {
  const roll = dice(20260101);
  const pick = <T>(list: T[]): T => list[Math.floor(roll() * list.length)] as T;
  const id = (kind: number, n: number) =>
    `de300000-0000-4000-8${String(kind).padStart(3, "0")}-${String(n).padStart(12, "0")}`;
  const today = storeDateString(now, DEFAULT_TIMEZONE);
  // Manila is UTC+8 all year.
  const midnight = Date.parse(`${today}T00:00:00+08:00`);
  const day = 86_400_000;
  const dayOf = (daysAgo: number) =>
    storeDateString(new Date(midnight - daysAgo * day + day / 2), DEFAULT_TIMEZONE);
  const start = new Date(midnight - (DAYS_OF_SALES + 1) * day + 7 * 3_600_000).toISOString();

  const state: State = {
    version: VERSION,
    madeOn: today,
    touched: false,
    categories: DEMO_CATEGORIES.map((entry, n) => ({ id: id(1, n + 1), ...entry })),
    products: [],
    customers: DEMO_SUKI.map((entry, n) => {
      const joined = dayOf(entry.joinedDaysAgo);
      return {
        id: id(3, n + 1),
        name: entry.name,
        phone: entry.phone,
        joined,
        points: entry.points,
        active: true,
        ...(entry.usb ? { usb: entry.usb } : {}),
        ...(entry.nfc ? { nfc: entry.nfc } : {}),
        ledger: entry.points
          ? [{ kind: "import", delta: entry.points, earned: entry.points, at: `${joined}T04:00:00.000Z` }]
          : [],
      };
    }),
    sales: [],
    movements: [],
    registers: DEMO_REGISTERS.map((name, n) => ({ id: id(4, n + 1), name, active: true })),
    shifts: [],
    staff: DEMO_ACCOUNTS.map((account) => ({ ...account, active: true })),
    store: { ...DEFAULT_STORE_SETTINGS },
    storeCode: DEMO_STORE_CODE,
    imported: {},
  };
  const ENOUGH = 100_000;
  state.products = DEMO_PRODUCTS.map((entry, n) => ({
    id: id(2, n + 1),
    name: entry.name,
    categoryId: state.categories.find((category) => category.name === entry.category)?.id ?? "",
    unit: entry.unit ?? "piece",
    price: entry.price,
    cost: entry.cost,
    stock: ENOUGH,
    barcode: barcode(n + 1),
    restockMin: entry.restockMin ?? null,
    expiryDate: entry.expiresInDays ? dayOf(-entry.expiresInDays) : null,
  }));

  let sales = 0;
  const makeSale = (shift: Shift, at: number, returning = false) => {
    const chosen = new Set<StoredProduct>();
    const count = 1 + Math.floor(roll() * 4);
    while (chosen.size < count) chosen.add(pick(state.products));
    const lines = [...chosen].map((product) => {
      return {
        productId: product.id,
        mode: "quantity" as const,
        value: product.unit === "kg" ? pick([0.5, 1, 1.5, 2, 3]) : 1 + Math.floor(roll() * 3),
        expectedPrice: product.price,
      };
    });
    const subtotal = money(
      sum(lines, (line) => line.value * line.expectedPrice),
    );
    const customer = !returning && roll() < 0.22 ? pick(state.customers) : null;
    const reward =
      customer && customer.points >= 20 && roll() < 0.6
        ? Math.min(20, Math.floor(subtotal / 2))
        : 0;
    const due = money(subtotal - reward);
    const way = roll();
    const cash = [20, 50, 100, 200, 500, 1000, 2000].find((bill) => bill >= due) ?? Math.ceil(due);
    sales += 1;
    return sell(
      state,
      {
        id: id(5, sales),
        shiftId: shift.id,
        lines,
        payment: {
          cash: way < 0.74 ? cash : 0,
          card: way >= 0.9 ? due : 0,
          gcash: way >= 0.74 && way < 0.9 ? due : 0,
        },
        customerId: customer?.id ?? null,
        reward,
      },
      shift.by,
      new Date(at).toISOString(),
    );
  };

  const people = ["cashier", "owner"];
  for (let ago = DAYS_OF_SALES - 1; ago >= 0; ago -= 1) {
    const from = midnight - ago * day;
    // Today's sales are never in the future, whatever time the demo is opened.
    const opens = ago ? from + 7 * 3_600_000 : Math.max(from, Math.min(from + 7 * 3_600_000, now.getTime() - 2 * 3_600_000));
    const closes = ago ? from + 20 * 3_600_000 : now.getTime() - 60_000;
    const shifts = people.map((by, n): Shift => ({
      id: id(6, (DAYS_OF_SALES - ago) * 10 + n),
      registerId: state.registers[by === "owner" ? 0 : 1]?.id ?? "",
      by,
      openedAt: new Date(opens + n * 1000).toISOString(),
      openingCash: by === "owner" ? 1500 : 800,
    }));
    state.shifts.push(...shifts);
    const count = 8 + Math.floor(roll() * 7);
    for (let n = 0; n < count; n += 1) {
      const at = opens + ((closes - opens) * (n + 0.2 + roll() * 0.6)) / count;
      const shift = shifts[roll() < 0.6 ? 0 : 1] as Shift;
      const wrong = n === 2 && [0, 1, 9, 17].includes(ago);
      const sale = makeSale(shift, at, wrong);
      if (!wrong) continue;
      const back = new Date(Math.min(at + 240_000, closes)).toISOString();
      const all = sale.items.map((item) => ({ saleItemId: item.id, quantity: item.quantity }));
      // Yesterday one item came back; the others were voided.
      if (ago === 1 && all.length > 1) {
        returnItems(state, sale.id, all.slice(0, 1), "Customer returned", "", "owner", back);
      } else returnItems(state, sale.id, all, "Cashier mistake", "", "owner", back);
    }
    if (!ago) continue;
    for (const shift of shifts) {
      shift.countedCash = expectedCash(state, shift);
      shift.closedAt = new Date(closes + 600_000).toISOString();
    }
  }
  // Each product started with what was sold plus what is left today.
  state.products.forEach((product, n) => {
    const extra = quantity((DEMO_PRODUCTS[n]?.stock ?? 0) - product.stock);
    product.stock = DEMO_PRODUCTS[n]?.stock ?? 0;
    for (const entry of state.movements) {
      if (entry.productId === product.id) entry.after = quantity(entry.after + extra);
    }
  });
  const initial = state.products.map((product): Movement => {
    const sold = sum(
      state.movements.filter((entry) => entry.productId === product.id),
      (entry) => entry.delta,
    );
    const first = quantity(product.stock - sold);
    return { productId: product.id, delta: first, after: first, reason: "initial", note: "", at: start };
  });
  state.movements = [...initial.filter((entry) => entry.delta > 0), ...state.movements];
  return state;
}

// READING AND SAVING ------------------------------------------------------------------------------

let last: { text: string; state: State } | null = null;

/** The demo's data. Read it, never change it: change() does that. */
export function read(): State {
  let text: string | null = null;
  try {
    text = localStorage.getItem(KEY);
  } catch {
    // Storage blocked: the demo works until the page closes.
  }
  if (last && (text === null || text === last.text) && fresh(last.state)) return last.state;
  if (text !== null) {
    try {
      const saved = JSON.parse(text) as State;
      if (saved.version === VERSION && fresh(saved)) {
        last = { text, state: saved };
        return saved;
      }
    } catch {
      // Damaged: start again with the sample.
    }
  }
  const state = makeSample();
  keep(state);
  return state;
}

const fresh = (state: State) =>
  state.touched || state.madeOn === storeDateString(new Date(), DEFAULT_TIMEZONE);

function keep(state: State): WriteResult {
  const saved = writeJson(localStorage, KEY, state);
  if (saved.ok || saved.reason === "unavailable") last = { text: JSON.stringify(state), state };
  return saved.ok || saved.reason === "unavailable" ? { ok: true } : saved;
}

/** Changes a copy, then saves it. When a rule says no, or it cannot be saved, nothing changes. */
export function change<T>(work: (state: State) => T): { ok: true; value: T } | Failure {
  try {
    const state = structuredClone(read());
    const value = work(state);
    state.touched = true;
    const saved = keep(state);
    return saved.ok ? { ok: true, value } : saved;
  } catch (error) {
    if (error instanceof Refused) return failure(error.reason, error.message);
    throw error;
  }
}

/** Hears changes made in another tab. */
export const onDataChanged = (listener: () => void) => onKeysChanged([KEY], listener);

/** Brings back the first sample data and settings. Whoever is signed in stays signed in. */
export function resetDemo() {
  last = null;
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(STORAGE_PREFIX) && key !== SESSION_KEY) localStorage.removeItem(key);
    }
  } catch {
    // Storage blocked: there is nothing kept.
  }
}
