// What the Settings exports put in each sheet and table, exactly as the old js/settings-export.js.
// Plain functions only: the page turns these rows into an Excel or PDF file.
import type { ReportSale } from "./reports";
import { storeDateString } from "./dates";
import { soldName } from "./productSearch";

export type ExportData = "sales" | "products" | "customers";
export type ExportRange = "today" | "last7" | "month" | "all" | "custom";
export type ExportSettings = {
  timezone: string;
  dateFormat: string;
  lowStockThreshold: number;
  storeName: string;
};
export type ExportProduct = {
  id: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  costPrice: number | null;
};
export type ExportCustomer = {
  name: string;
  phone?: string;
  joined?: string | null;
  nfcId?: string;
};
type Cell = string | number | null;

const roundMoney = (value: number) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

/** The old safeSpreadsheetText: text that a spreadsheet would run as a formula gets a quote. */
export function safeSpreadsheetText(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

/** The old shareReceived: the part of a sale paid in money, not in Suki reward. */
function shareReceived(sale: ReportSale): number {
  const total = Number(sale.total);
  const reward = Number(sale.rewardUsed);
  if (!(total > 0) || !(reward > 0)) return 1;
  return Math.max(0, total - reward) / total;
}

/**
 * The old reportSales: sales in the range, by the store's day. Voided sales are left out, and so
 * are refunded ones, which the old app did not have.
 */
export function salesInRange(
  sales: ReportSale[],
  range: ExportRange,
  from: string,
  to: string,
  timezone: string,
  now = new Date(),
): ReportSale[] {
  const today = storeDateString(now, timezone);
  return sales.filter((sale) => {
    if (sale.status === "voided" || sale.status === "refunded") return false;
    const date = new Date(sale.date);
    if (Number.isNaN(date.getTime())) return false;
    const key = storeDateString(date, timezone);
    if (range === "all") return true;
    if (range === "today") return key === today;
    if (range === "last7") {
      const cutoff = new Date(now);
      cutoff.setDate(cutoff.getDate() - 6);
      return key >= storeDateString(cutoff, timezone) && key <= today;
    }
    if (range === "month") return key.slice(0, 7) === today.slice(0, 7);
    if (!from || !to) return false;
    return key >= from && key <= to;
  });
}

export function rangeLabel(range: ExportRange, from: string, to: string): string {
  return {
    today: "Today",
    last7: "Last 7 days",
    month: "This month",
    all: "All time",
    custom: `${from || "—"} to ${to || "—"}`,
  }[range];
}

/** The old formatExportDateTime. */
export function exportDateTime(value: unknown, settings: ExportSettings): string {
  const date = new Date(value as string);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: settings.timezone,
    year: "numeric",
    month: settings.dateFormat === "numeric" ? "2-digit" : "short",
    day: "2-digit",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

/** The old formatExportDate: the store date of a day, in the store's date format. */
export function exportDate(value: unknown, settings: ExportSettings): string {
  if (!value) return "";
  const date = new Date(value as string);
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: settings.timezone,
      weekday: settings.dateFormat === "long" ? "long" : "short",
      month: settings.dateFormat === "numeric" ? "numeric" : "short",
      day: "numeric",
    }).format(date);
  } catch {
    return "";
  }
}

const shortReceiptId = (value: unknown) => {
  const text = String(value || "");
  return text ? text.slice(-8).toUpperCase() : "—";
};

type Transaction = {
  date: string;
  id: string;
  receipt: string;
  items: number;
  total: number;
  cash: number | null;
  change: number | null;
  profit: number | null;
};

/** The old salesRows: one row per sale, newest first, and one per item. */
export function salesRows(
  sales: ReportSale[],
  products: ExportProduct[],
  settings: ExportSettings,
) {
  const byName = new Map(products.map((product) => [product.name, product]));
  const byId = new Map(products.map((product) => [product.id, product]));
  const transactions: Transaction[] = [];
  const items: Cell[][] = [];
  const sorted = [...sales].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  for (const sale of sorted) {
    const saleItems = Array.isArray(sale.items) ? sale.items : [];
    const rewardShare = 1 - shareReceived(sale);
    let profit = 0;
    let complete = saleItems.length > 0;
    for (const item of saleItems) {
      const quantity = Number(item.quantity) || 0;
      const price = Number(item.price) || 0;
      const product =
        (item.productId ? byId.get(item.productId) : undefined) ?? byName.get(item.name);
      const recorded = "costPrice" in item ? item.costPrice : product?.costPrice;
      const cost = recorded === null || recorded === undefined ? Number.NaN : Number(recorded);
      const hasCost = Number.isFinite(cost);
      if (!hasCost) complete = false;
      // A Suki reward is not money received, so it comes off the profit.
      const itemProfit = (price - cost) * quantity - price * quantity * rewardShare;
      if (hasCost) profit += itemProfit;
      items.push([
        safeSpreadsheetText(sale.id || ""),
        exportDateTime(sale.date, settings),
        safeSpreadsheetText(soldName(item.name || "", product?.name)),
        safeSpreadsheetText(product?.category || item.category || ""),
        quantity,
        price,
        quantity * price,
        hasCost ? cost : "—",
        hasCost ? itemProfit : "—",
      ]);
    }
    const paid = (value: unknown) =>
      value === null || value === undefined || !Number.isFinite(Number(value))
        ? null
        : Number(value);
    transactions.push({
      date: exportDateTime(sale.date, settings),
      id: safeSpreadsheetText(sale.id || ""),
      receipt: shortReceiptId(sale.id),
      items: saleItems.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
      total: rewardShare
        ? roundMoney((Number(sale.total) || 0) * shareReceived(sale))
        : Number(sale.total) || 0,
      cash: paid(sale.cashGiven),
      change: paid(sale.change),
      profit: complete ? profit : null,
    });
  }
  return { transactions, items };
}

export type Sheet = {
  name: string;
  rows: Cell[][];
  widths: number[];
  /** Columns shown as pesos, and as a percent, on every row after the header. */
  money: number[];
  percent: number[];
  /** How many rows after the header the money format reaches. */
  moneyRows: number;
};

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** The old reportWorkbook, as sheets of rows. */
export function exportSheets(
  data: ExportData,
  records: { sales: ReportSale[]; products: ExportProduct[]; customers: ExportCustomer[] },
  settings: ExportSettings,
): Sheet[] {
  if (data === "sales") {
    const { transactions, items } = salesRows(records.sales, records.products, settings);
    const payment = transactions.some((sale) => sale.cash !== null || sale.change !== null);
    const headers: Cell[] = ["Date & Time", "Transaction ID", "Items", "Total"];
    if (payment) headers.push("Cash", "Change");
    headers.push("Profit");
    const rows = transactions.map((sale): Cell[] => [
      sale.date,
      sale.id,
      sale.items,
      sale.total,
      ...(payment ? [sale.cash ?? "—", sale.change ?? "—"] : []),
      sale.profit ?? "—",
    ]);
    const totals: Cell[] = [
      "TOTAL",
      "",
      sum(transactions.map((sale) => sale.items)),
      sum(transactions.map((sale) => sale.total)),
    ];
    if (payment) {
      totals.push(
        transactions.every((sale) => sale.cash !== null)
          ? sum(transactions.map((sale) => sale.cash ?? 0))
          : "—",
        transactions.every((sale) => sale.change !== null)
          ? sum(transactions.map((sale) => sale.change ?? 0))
          : "—",
      );
    }
    totals.push(
      transactions.every((sale) => sale.profit !== null)
        ? sum(transactions.map((sale) => sale.profit ?? 0))
        : "—",
    );
    return [
      {
        name: "Sales",
        rows: [headers, ...rows, totals],
        widths: payment ? [22, 28, 10, 16, 16, 14, 16] : [22, 28, 10, 16, 16],
        money: [3, ...(payment ? [4, 5] : []), payment ? 6 : 4],
        percent: [],
        moneyRows: transactions.length + 1,
      },
      {
        name: "Items",
        rows: [
          [
            "Transaction ID",
            "Date & Time",
            "Product",
            "Category",
            "Quantity",
            "Unit Price",
            "Line Total",
            "Cost",
            "Profit",
          ],
          ...items,
        ],
        widths: [28, 22, 28, 18, 12, 16, 16, 14, 16],
        money: [5, 6, 7, 8],
        percent: [],
        moneyRows: items.length,
      },
    ];
  }
  if (data === "products") {
    const threshold = Number(settings.lowStockThreshold) || 0;
    const rows = records.products.map((product): Cell[] => {
      const cost = product.costPrice === null ? Number.NaN : Number(product.costPrice);
      const price = Number(product.price) || 0;
      return [
        safeSpreadsheetText(product.name || ""),
        safeSpreadsheetText(product.category || ""),
        Number.isFinite(cost) ? cost : null,
        price,
        Number.isFinite(cost) && price ? (price - cost) / price : null,
        Number(product.stock) || 0,
        Number(product.stock) <= threshold ? "Yes" : "No",
      ];
    });
    return [
      {
        name: "Products",
        rows: [["Name", "Category", "Cost", "Price", "Margin %", "Stock", "Low Stock"], ...rows],
        widths: [30, 18, 14, 14, 14, 12, 14],
        money: [2, 3],
        percent: [4],
        moneyRows: rows.length,
      },
    ];
  }
  const rows = records.customers.map((customer): Cell[] => [
    safeSpreadsheetText(customer.name || ""),
    safeSpreadsheetText(customer.phone || ""),
    exportDate(customer.joined, settings),
    customer.nfcId ? "Yes" : "No",
  ]);
  return [
    {
      name: "Customers",
      rows: [["Name", "Phone", "Date Joined", "Linked Card"], ...rows],
      widths: [28, 18, 18, 16],
      money: [],
      percent: [],
      moneyRows: rows.length,
    },
  ];
}

/** The old file names: the store name with letters and digits only, the kind and the store day. */
export function exportFileName(
  storeName: string,
  kind: ExportData | "inventoryHistory",
  extension: string,
  timezone: string,
  now = new Date(),
): string {
  const labels = {
    sales: "Sales",
    products: "Products",
    customers: "Customers",
    inventoryHistory: "Inventory_History",
  };
  const name = String(storeName || "Merx").replace(/[^a-z0-9]/gi, "");
  return `${name || "Merx"}_${labels[kind]}_${storeDateString(now, timezone)}.${extension}`;
}
