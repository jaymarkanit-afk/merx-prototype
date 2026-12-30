// Reads the old app's backup file (Settings, Data & Backup, "Download backup") and turns it into
// the rows repositories/demo/demoImport.ts takes. Pure: no storage, no network.
//
// Payments are rebuilt from the total, the reward
// and any card part (the old payments.cash is not trusted); points keep the date they were last
// earned; a sale line that names no product keeps its name. Rows that cannot be imported are
// listed with the reason and left out, and nothing in the file is changed.

export const OLD_BACKUP_FORMAT = "MiniMartPOS backup";
export const OLD_BACKUP_MAX_VERSION = 2;
/** The old app capped files at 2 MB in its own import; a backup can be larger, so allow 20. */
export const OLD_BACKUP_MAX_BYTES = 20 * 1024 * 1024;

export type ImportSection = "categories" | "products" | "customers" | "sales";
export const IMPORT_SECTIONS: ImportSection[] = ["categories", "products", "customers", "sales"];

export type ImportCategoryRow = { name: string; icon?: string; unit?: string };
export type ImportProductRow = {
  key: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  cost: number | null;
  stock: number;
  barcode?: string;
  restockMin?: number;
  expiry?: string;
};
export type ImportCustomerRow = {
  key: string;
  name: string;
  phone: string;
  joined: string | null;
  points: number;
  pointsDate: string | null;
  rewardBalance?: number;
  active: boolean;
  nfc?: string;
  usb?: string;
};
export type ImportSaleLine = {
  productKey?: string;
  name: string;
  category: string;
  unit: string;
  price: number;
  quantity: number;
  lineTotal: number;
  cost: number | null;
};
export type ImportSaleRow = {
  key: string;
  date: string;
  customerKey?: string;
  subtotal: number;
  reward: number;
  cash: number;
  card: number;
  gcash: number;
  cashGiven?: number;
  pointsEarned: number;
  pointsSpent: number;
  voided: boolean;
  voidedAt?: string;
  voidReason?: string;
  items: ImportSaleLine[];
};
export type ImportRows = {
  categories: ImportCategoryRow[];
  products: ImportProductRow[];
  customers: ImportCustomerRow[];
  sales: ImportSaleRow[];
};
export type ImportProblem = { section: ImportSection; row: string; message: string };
export type ParsedBackup =
  | { ok: true; rows: ImportRows; problems: ImportProblem[]; exportedAt: string | null }
  | { ok: false; message: string };

const UNITS = ["piece", "pack", "kg", "g", "L", "mL"];
const MEASURED = ["kg", "L"];

type Raw = Record<string, unknown>;
const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
/** A finite number, or null. Numbers stored as text by older versions count too. */
const num = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const unitOf = (value: unknown) => {
  const unit = text(value);
  if (UNITS.includes(unit)) return unit;
  const lower = unit.toLowerCase();
  return UNITS.find((entry) => entry.toLowerCase() === lower) ?? "piece";
};
const isQuantity = (value: number, unit: string) =>
  value > 0 && value === Number(value.toFixed(MEASURED.includes(unit) ? 3 : 0));
const isoDate = (value: unknown): string | null => {
  const raw = text(value);
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const dayOf = (value: unknown): string | null => {
  const raw = text(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const iso = isoDate(raw);
  return iso ? iso.slice(0, 10) : null;
};
const productKey = (product: Raw) =>
  text(product.id) || (text(product.name) ? `name:${text(product.name).toLowerCase()}` : "");

/** The date a customer last earned points, else when they joined: what the old app's expiry used. */
function pointsDate(customer: Raw): string | null {
  const history = Array.isArray(customer.history) ? customer.history.filter(isRecord) : [];
  const earned = history
    .filter((entry) => (num(entry.stampsEarned) ?? 0) > 0)
    .map((entry) => isoDate(entry.date))
    .filter((date): date is string => date !== null)
    .sort();
  return earned.at(-1) ?? isoDate(customer.joined);
}

export function parseOldBackup(fileText: string): ParsedBackup {
  let document: unknown;
  try {
    document = JSON.parse(fileText);
  } catch {
    return {
      ok: false,
      message: "This file is not a backup from the old app: it could not be read.",
    };
  }
  if (!isRecord(document) || document.format !== OLD_BACKUP_FORMAT) {
    return { ok: false, message: "This file is not a backup from the old app." };
  }
  const version = document.version;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return { ok: false, message: "This backup's version number is not valid." };
  }
  if (version > OLD_BACKUP_MAX_VERSION) {
    return { ok: false, message: "This backup was made by a newer version of the old app." };
  }
  if (!isRecord(document.data)) return { ok: false, message: "This backup has no data section." };
  const data = document.data;
  const list = (name: string) => (Array.isArray(data[name]) ? (data[name] as unknown[]) : []);
  const problems: ImportProblem[] = [];
  const problem = (section: ImportSection, row: string, message: string) =>
    problems.push({ section, row, message });

  // CATEGORIES: the old list, plus every product's category, so none is lost.
  const icons = isRecord(data.categoryIcons) ? data.categoryIcons : {};
  const units = isRecord(data.categoryUnits) ? data.categoryUnits : {};
  const categoryNames = new Map<string, string>();
  const addCategory = (name: string) => {
    if (name && !categoryNames.has(name.toLowerCase())) categoryNames.set(name.toLowerCase(), name);
  };
  list("categories").forEach((name) => addCategory(text(name)));
  list("products").forEach((product) => isRecord(product) && addCategory(text(product.category)));
  const categories: ImportCategoryRow[] = [];
  for (const name of categoryNames.values()) {
    if (name.length > 60) {
      problem("categories", name, "The name is longer than 60 characters.");
      continue;
    }
    const icon = text(icons[name]);
    const unit = text(units[name]);
    categories.push({
      name,
      ...(/^[A-Za-z]{1,30}$/.test(icon) ? { icon } : {}),
      ...(UNITS.includes(unit) ? { unit } : {}),
    });
  }

  // PRODUCTS
  const products: ImportProductRow[] = [];
  const productKeys = new Set<string>();
  const productNames = new Set<string>();
  list("products").forEach((entry, index) => {
    const label = isRecord(entry) && text(entry.name) ? text(entry.name) : `Product ${index + 1}`;
    if (!isRecord(entry)) return problem("products", label, "The record could not be read.");
    const name = text(entry.name);
    const key = productKey(entry);
    const price = num(entry.price);
    const cost = num(entry.costPrice);
    const unit = unitOf(entry.unit);
    const barcode = text(entry.barcode);
    if (!name || name.length > 80)
      return problem("products", label, "The name must be 1 to 80 characters.");
    if (productKeys.has(key))
      return problem("products", label, "This product id is in the file twice.");
    if (productNames.has(name.toLowerCase()))
      return problem("products", label, "Another product in the file has the same name.");
    if (price === null || price < 0 || price > 1_000_000 || money(price) !== price)
      return problem("products", label, "The price is not a valid amount.");
    if (cost !== null && (cost < 0 || cost > 1_000_000))
      return problem("products", label, "The cost is not a valid amount.");
    productKeys.add(key);
    productNames.add(name.toLowerCase());
    const restockMin = num(entry.restockMin);
    const expiry = dayOf(entry.expiryDate);
    products.push({
      key,
      name,
      category: text(entry.category).slice(0, 60) || "Others",
      unit,
      price,
      cost: cost === null ? null : money(cost),
      stock: Number((num(entry.stock) ?? 0).toFixed(MEASURED.includes(unit) ? 3 : 0)),
      ...(/^[!-~]{1,64}$/.test(barcode) ? { barcode } : {}),
      ...(restockMin !== null && restockMin >= 0 ? { restockMin } : {}),
      ...(expiry ? { expiry } : {}),
    });
  });

  // SUKI CUSTOMERS
  const customers: ImportCustomerRow[] = [];
  const customerKeys = new Set<string>();
  list("customers").forEach((entry, index) => {
    const label = isRecord(entry) && text(entry.name) ? text(entry.name) : `Customer ${index + 1}`;
    if (!isRecord(entry)) return problem("customers", label, "The record could not be read.");
    const key = text(entry.id);
    const name = text(entry.name);
    if (!key) return problem("customers", label, "The customer has no id.");
    if (customerKeys.has(key))
      return problem("customers", label, "This customer id is in the file twice.");
    if (!name || name.length > 80)
      return problem("customers", label, "The name must be 1 to 80 characters.");
    customerKeys.add(key);
    const balance = num(entry.rewardBalance);
    const nfc = text(entry.nfcId).toUpperCase();
    const usb = text(entry.cardCode).toUpperCase();
    customers.push({
      key,
      name,
      phone: text(entry.phone).slice(0, 20),
      joined: dayOf(entry.joined),
      points: Math.max(0, Math.floor(num(entry.stamps) ?? 0)),
      pointsDate: pointsDate(entry),
      ...(balance !== null && balance >= 0 && "rewardBalance" in entry
        ? { rewardBalance: money(balance) }
        : {}),
      active: entry.active !== false,
      ...(nfc ? { nfc } : {}),
      ...(usb ? { usb } : {}),
    });
  });

  // SALES
  const sales: ImportSaleRow[] = [];
  const saleKeys = new Set<string>();
  list("sales").forEach((entry, index) => {
    const label =
      isRecord(entry) && (text(entry.transactionNumber) || text(entry.id))
        ? text(entry.transactionNumber) || text(entry.id)
        : `Sale ${index + 1}`;
    if (!isRecord(entry)) return problem("sales", label, "The record could not be read.");
    const key = text(entry.id) || text(entry.transactionNumber);
    const date = isoDate(entry.date);
    if (!key) return problem("sales", label, "The sale has no id.");
    if (saleKeys.has(key)) return problem("sales", label, "This sale id is in the file twice.");
    if (!date) return problem("sales", label, "The sale has no valid date.");
    const items: ImportSaleLine[] = [];
    const rawItems = Array.isArray(entry.items) ? entry.items : [];
    for (const raw of rawItems) {
      if (!isRecord(raw)) continue;
      const unit = unitOf(raw.unit);
      const price = num(raw.price);
      const quantity = num(raw.quantity);
      const name = text(raw.name);
      if (!name || price === null || price < 0 || quantity === null || !isQuantity(quantity, unit))
        return problem(
          "sales",
          label,
          `An item (${name || "no name"}) has no valid price or quantity.`,
        );
      const lineTotal = money(num(raw.lineTotal) ?? price * quantity);
      const cost = num(raw.costPrice);
      const key = text(raw.productId);
      items.push({
        ...(key ? { productKey: key } : {}),
        name: name.slice(0, 80),
        category: text(raw.category).slice(0, 60) || "Others",
        unit,
        price: money(price),
        quantity,
        lineTotal,
        cost: cost !== null && cost >= 0 ? money(cost) : null,
      });
    }
    if (!items.length) return problem("sales", label, "The sale has no items.");
    const subtotal = money(
      num(entry.total) ?? items.reduce((sum, item) => sum + item.lineTotal, 0),
    );
    const reward = money(Math.min(Math.max(num(entry.rewardUsed) ?? 0, 0), subtotal));
    const due = money(subtotal - reward);
    const payments = isRecord(entry.payments) ? entry.payments : {};
    const method = text(entry.paymentMethod) || "cash";
    let card = 0;
    let gcash = 0;
    if (method === "card") card = due;
    else if (method === "gcash") gcash = due;
    else if (method === "split") {
      card = money(Math.min(Math.max(num(payments.card) ?? 0, 0), due));
      gcash = money(Math.min(Math.max(num(payments.gcash) ?? 0, 0), money(due - card)));
    }
    const cash = money(due - card - gcash);
    const cashGiven = num(entry.cashGiven);
    saleKeys.add(key);
    sales.push({
      key,
      date,
      ...(text(entry.sukiId) ? { customerKey: text(entry.sukiId) } : {}),
      subtotal,
      reward,
      cash,
      card,
      gcash,
      ...(cash > 0 && cashGiven !== null && cashGiven >= cash
        ? { cashGiven: money(cashGiven) }
        : {}),
      pointsEarned: Math.max(0, Math.floor(num(entry.pointsEarned) ?? 0)),
      pointsSpent: Math.max(0, Math.floor(num(entry.pointsSpent) ?? 0)),
      voided: entry.status === "voided",
      ...(entry.status === "voided" && isoDate(entry.voidedAt)
        ? { voidedAt: isoDate(entry.voidedAt) as string }
        : {}),
      ...(entry.status === "voided" && text(entry.voidReason)
        ? { voidReason: text(entry.voidReason).slice(0, 200) }
        : {}),
      items,
    });
  });
  sales.sort((a, b) => a.date.localeCompare(b.date));

  return {
    ok: true,
    rows: { categories, products, customers, sales },
    problems,
    exportedAt: isoDate(document.exportedAt),
  };
}

/** Splits rows into smaller parts. */
export function chunks<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < rows.length; at += size) out.push(rows.slice(at, at + size));
  return out;
}
