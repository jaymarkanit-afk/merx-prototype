// Everything the Reports page shows, worked out exactly as the old js/reports.js does.
// Plain functions only: no React and no data access. The page draws what computeReport() returns.
// Sales and products are in the old app's shape.
import { daysBefore, storeDateString } from "./dates";
import { formatPeso as peso } from "./money";
import { soldName } from "./productSearch";

export type ReportItem = {
  saleItemId?: string;
  productId?: string;
  name: string;
  category?: string;
  unit?: string;
  price: number;
  quantity: number;
  quantitySold?: number;
  lineTotal?: number;
  lineTotalSold?: number;
  costPrice?: number | null;
};

export type ReportReturn = {
  id: string;
  returnedAt: string;
  returnedBy?: string;
  reason: string;
  note?: string;
  fullReturn: boolean;
  shiftId: string;
  cashOut: number;
  cardOut: number;
  gcashOut: number;
  grossAmount: number;
  rewardAmount: number;
  items: { saleItemId: string; name: string; unit?: string; quantity: number }[];
};

export type ReturnDialogItem = {
  saleItemId: string;
  name: string;
  unit: string;
  quantity: number;
  quantitySold: number;
  lineTotal: number;
  lineTotalSold: number;
};

export type ReturnDialogData = {
  id: string;
  transactionNumber: string;
  date: string;
  originalTotal: number;
  originalReward: number;
  returnedGross: number;
  returnedReward: number;
  items: ReturnDialogItem[];
};

export type ReportSale = {
  id: string;
  transactionNumber?: string;
  date: string;
  items: ReportItem[];
  total: number;
  originalTotal?: number;
  rewardUsed?: number;
  originalRewardUsed?: number;
  paymentMethod?: string;
  payments?: { cash?: number; card?: number; gcash?: number };
  cashGiven?: number | null;
  change?: number | null;
  /** "voided" and "refunded" sales are reversed: listed, never counted. */
  status?: string;
  shiftId?: string;
  note?: string;
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
  voidPinChecked?: boolean;
  returns?: ReportReturn[];
};

export type ReportProduct = {
  id: string;
  name: string;
  category?: string;
  price: number;
  stock: number;
  restockMin?: number | null;
  expiryDate?: string | null;
};

export type ReportShift = {
  id: string;
  openedAt: string;
  openingCash: number;
  closedAt?: string | null;
  closingCash?: number | null;
  /** The register's name, shown instead of the shift's long id. */
  register?: string;
};

export type ReportPeriod = "today" | "7" | "30" | "all" | "custom";

export type ReportFilters = {
  period: ReportPeriod;
  category: string;
  product: string;
  from: string;
  to: string;
};

export type ReportInput = {
  sales: ReportSale[];
  products: ReportProduct[];
  lowStockThreshold: number;
  timezone: string;
  currentShift: ReportShift | null;
  /** Every open shift this person may see, newest first. Defaults to the current shift only. */
  openShifts?: ReportShift[];
  now: Date;
  filters: ReportFilters;
  /** False for a cashier: no cost or profit anywhere. */
  showProfit: boolean;
};

export const CATEGORY_ORDER = ["Beverages", "Instant Food", "Snacks", "Dairy", "Other"];
export const CATEGORY_COLORS: Record<string, string> = {
  Beverages: "var(--category-blue)",
  "Instant Food": "var(--category-red)",
  Snacks: "var(--category-gold)",
  Dairy: "var(--category-green)",
  Other: "var(--category-other)",
};
const colorOf = (category: string) =>
  CATEGORY_COLORS[category] ?? CATEGORY_COLORS.Other ?? "var(--category-other)";

export type Trend = "up" | "down" | "flat" | "";
export type Note = { text: string; trend: Trend };
export type DonutSlice = {
  category: string;
  color: string;
  start: number;
  end: number;
  percent: number;
};
export type Donut = {
  total: string;
  slices: DonutSlice[];
  /** Where each slice's percentage sits, in percent of the chart. */
  labels: { text: string; left: number; top: number }[];
  emptyLegend: string;
};
export type LineChart = {
  points: string;
  labels: { day: string; value: string; transactions?: number }[];
};
export type PeriodChart = {
  axis: string[];
  columns: { label: string; value: number; stack: { height: number; color: string }[] }[];
  points: string;
  metric: "revenue" | "transactions";
};
export type ProfitRow = {
  name: string;
  units: number;
  revenue: number;
  cost: number;
  profit: number;
  margin: number | null;
  hasKnown: boolean;
  knownUnits: number;
  unknownUnits: number;
};

const numericValue = (value: unknown, fallback = 0) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
};
const roundMoney = (value: number) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const isKnownCost = (value: unknown) => {
  if (value === null || value === undefined || value === "") return false;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0;
};
// The part of a sale that was paid in money. A Suki reward is a discount shared across its items.
const shareReceived = (sale: ReportSale) => {
  const total = Number(sale.total);
  const reward = Number(sale.rewardUsed);
  if (!(total > 0) || !(reward > 0)) return 1;
  return Math.max(0, total - reward) / total;
};
const isReversed = (sale: ReportSale) => sale.status === "voided" || sale.status === "refunded";

const percentageDelta = (current: number, previous: number) => {
  if (previous === 0) return current === 0 ? 0 : 100;
  return ((current - previous) / previous) * 100;
};
function trendNote(current: number, previous: number, label: string): Note {
  if (previous === 0 && current > 0) return { text: "No sales yesterday", trend: "up" };
  if (current === previous) return { text: `0% vs yesterday ${label}`, trend: "flat" };
  const delta = percentageDelta(current, previous);
  return {
    text: `${delta >= 0 ? "▲" : "▼"} ${Math.abs(delta).toFixed(0)}% vs yesterday ${label}`,
    trend: delta >= 0 ? "up" : "down",
  };
}

const weekday = (date: Date) => date.toLocaleDateString("en-US", { weekday: "short" });

export function computeReport(input: ReportInput) {
  const { products, filters, now, showProfit } = input;
  const productsById = new Map(products.map((product) => [product.id, product]));
  const threshold = (product?: ReportProduct) => {
    const configured = Number(product?.restockMin);
    return Number.isFinite(configured) && configured > 0
      ? configured
      : Number(input.lowStockThreshold) || 0;
  };
  const LOW_STOCK_THRESHOLD = threshold();
  // An old item may hold its name as productId. Any other unknown id is a deleted product.
  const productForItem = (item: ReportItem) => {
    if (item.productId && productsById.has(item.productId))
      return productsById.get(item.productId) ?? null;
    if (item.productId && item.productId !== item.name) return null;
    return products.find((product) => product.name === item.name) ?? null;
  };
  // Reports show today's name. An item with no product is grouped by the name it sold under.
  // A size is part of the name (20261212000001): "Coke 1L" and "Coke 1.5L" are two products.
  const shownName = (product: ReportProduct) => product.name;
  const itemLabel = (item: ReportItem) => {
    const product = productForItem(item);
    return product ? shownName(product) : item.name;
  };
  // A product's current category, so a renamed category keeps its past sales together (the old
  // app renamed them in every sale). A product no longer on sale keeps the name it sold under.
  const categoryForItem = (item: ReportItem) =>
    productForItem(item)?.category || item.category || "Other";
  const itemPrice = (item: ReportItem) =>
    numericValue(item.lineTotal, numericValue(item.price) * numericValue(item.quantity));
  const itemReceived = (sale: ReportSale, item: ReportItem) =>
    itemPrice(item) * shareReceived(sale);
  const itemsForReport = (sale: ReportSale) =>
    (sale.items || []).filter(
      (item) =>
        (filters.category === "all" || categoryForItem(item) === filters.category) &&
        (filters.product === "all" || productForItem(item)?.id === filters.product),
    );
  const todayKey = storeDateString(now, input.timezone);
  // The store day of a sale, or "" for a sale with no usable date: All time only.
  const saleDay = (sale: ReportSale) => {
    const date = new Date(sale.date);
    return Number.isNaN(date.getTime()) ? "" : storeDateString(date, input.timezone);
  };
  const saleMatchesReport = (sale: ReportSale) => {
    const key = saleDay(sale);
    const period = filters.period;
    if (period === "today" && key !== todayKey) return false;
    if ((period === "7" || period === "30") && key < daysBefore(todayKey, Number(period) - 1))
      return false;
    if (
      period === "custom" &&
      ((filters.from && key < filters.from) || (filters.to && key > filters.to))
    ) {
      return false;
    }
    return itemsForReport(sale).length > 0;
  };
  const orderedEntries = <T>(map: Map<string, T>): [string, T][] =>
    [
      ...CATEGORY_ORDER.filter((category) => map.has(category)),
      ...[...map.keys()]
        .filter((category) => !CATEGORY_ORDER.includes(category))
        .sort((a, b) => a.localeCompare(b)),
    ].map((category) => [category, map.get(category) as T]);
  const isLow = (product: ReportProduct) => product.stock <= threshold(product);

  const allSales = input.sales.filter((sale) => !isReversed(sale));
  const sales = allSales.filter(saleMatchesReport);
  const lowStockProductNames = new Set(products.filter(isLow).map(shownName));

  const periodLabel =
    filters.period === "today"
      ? "Today"
      : filters.period === "all"
        ? "All time"
        : filters.period === "custom"
          ? "Custom range"
          : `Last ${filters.period} days`;
  const metricLabel = (metric: string) =>
    periodLabel === "Today" ? `Today's ${metric}` : `${periodLabel} ${metric}`;

  // Units and money per category and per product.
  const itemCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();
  const categoryRevenue = new Map<string, number>();
  sales.forEach((sale) =>
    itemsForReport(sale).forEach((item) => {
      itemCounts.set(
        itemLabel(item),
        (itemCounts.get(itemLabel(item)) || 0) + numericValue(item.quantity),
      );
      const category = categoryForItem(item);
      categoryCounts.set(
        category,
        (categoryCounts.get(category) || 0) + numericValue(item.quantity),
      );
      categoryRevenue.set(
        category,
        (categoryRevenue.get(category) || 0) + itemReceived(sale, item),
      );
    }),
  );

  const overview = new Map<
    string,
    { units: number; revenue: number; stock: number; lowStock: number }
  >();
  products.forEach((product) => {
    const category = product.category || "Other";
    const current = overview.get(category) || {
      units: categoryCounts.get(category) || 0,
      revenue: categoryRevenue.get(category) || 0,
      stock: 0,
      lowStock: 0,
    };
    current.stock += numericValue(product.stock);
    if (numericValue(product.stock) <= threshold(product)) current.lowStock += 1;
    overview.set(category, current);
  });
  categoryCounts.forEach((units, category) => {
    if (!overview.has(category)) {
      overview.set(category, {
        units,
        revenue: categoryRevenue.get(category) || 0,
        stock: 0,
        lowStock: 0,
      });
    }
  });
  // Trends cover their own days, so only the category and product filters apply.
  const trendSales = allSales.filter((sale) => itemsForReport(sale).length > 0);
  const salesByDay = new Map<string, ReportSale[]>();
  trendSales.forEach((sale) => {
    const key = saleDay(sale);
    salesByDay.set(key, [...(salesByDay.get(key) || []), sale]);
  });
  const trendDays = [...Array(7)].map((_, index) => {
    const key = daysBefore(todayKey, 6 - index);
    // Noon, so the day's name is the same on any computer.
    return { key, date: new Date(`${key}T12:00:00`) };
  });
  const sumReceived = (list: ReportSale[]) =>
    list.reduce(
      (sum, sale) =>
        sum + itemsForReport(sale).reduce((total, item) => total + itemReceived(sale, item), 0),
      0,
    );
  const sumUnits = (list: ReportSale[], only?: (item: ReportItem) => boolean) =>
    list.reduce(
      (sum, sale) =>
        sum +
        itemsForReport(sale).reduce(
          (total, item) => total + (!only || only(item) ? numericValue(item.quantity) : 0),
          0,
        ),
      0,
    );
  const trendStats = trendDays.map((day) => {
    const daySales = salesByDay.get(day.key) || [];
    return {
      day,
      revenue: sumReceived(daySales),
      transactions: daySales.length,
      items: sumUnits(daySales),
      lowStockItemSales: sumUnits(daySales, (item) => lowStockProductNames.has(itemLabel(item))),
    };
  });
  const todayStats = trendStats[trendStats.length - 1];
  const yesterdayStats = trendStats[trendStats.length - 2];

  const productsSold = sumUnits(sales);
  const scopedRevenue = sumReceived(sales);
  const scopedTransactions = sales.length;
  const isToday = filters.period === "today";

  // Inventory.
  const lowStockProducts = products.filter(isLow).sort((a, b) => a.stock - b.stock);
  const expiryLimit = new Date(now);
  expiryLimit.setHours(23, 59, 59, 999);
  expiryLimit.setDate(expiryLimit.getDate() + 30);
  const outOfStock = products.filter((product) => numericValue(product.stock) <= 0);
  const expiring = products.filter((product) => {
    if (!product.expiryDate) return false;
    const expiry = new Date(`${product.expiryDate}T23:59:59`);
    return expiry >= now && expiry <= expiryLimit;
  });
  const lowStockRow = (product: ReportProduct) => ({
    name: shownName(product),
    detail: `${product.category ?? ""} · ${peso(product.price)} per unit`,
    amount: `${product.stock} left`,
  });

  // Top products: most units, then most recently sold, then by name.
  const lastSold = new Map<string, number>();
  sales.forEach((sale) => {
    const time = new Date(sale.date).getTime();
    itemsForReport(sale).forEach((item) => {
      if (time > (lastSold.get(itemLabel(item)) || 0)) lastSold.set(itemLabel(item), time);
    });
  });
  const top = [...itemCounts.entries()]
    .sort((first, second) => {
      const difference = second[1] - first[1];
      if (difference !== 0) return difference;
      const recent = (lastSold.get(second[0]) || 0) - (lastSold.get(first[0]) || 0);
      if (recent !== 0) return recent;
      return first[0].localeCompare(second[0]);
    })
    .slice(0, 5);
  const maxSold = Math.max(...top.map(([, quantity]) => quantity), 1);
  const topProducts = top.map(([name, quantity], index) => ({
    rank: index + 1,
    name,
    quantity,
    fill: Math.round((quantity / maxSold) * 100),
  }));

  function donut(
    map: Map<string, number>,
    total: number,
    totalText: string,
    emptyLegend: string,
  ): Donut {
    let position = 0;
    let labelPosition = 0;
    const entries = orderedEntries(map);
    const slices = entries.map(([category, amount]) => {
      const start = position;
      position += total ? (amount / total) * 100 : 0;
      return {
        category,
        color: colorOf(category),
        start,
        end: position,
        percent: total ? Math.round((amount / total) * 100) : 0,
      };
    });
    const labels = entries.map(([, amount]) => {
      const percentage = total ? (amount / total) * 100 : 0;
      const angle = (((labelPosition + percentage / 2) * 3.6 - 90) * Math.PI) / 180;
      labelPosition += percentage;
      return {
        text: `${Math.round(percentage)}%`,
        left: 50 + Math.cos(angle) * 38,
        top: 50 + Math.sin(angle) * 38,
      };
    });
    return {
      total: totalText,
      slices: total ? slices : slices.map((slice) => ({ ...slice })),
      labels,
      emptyLegend,
    };
  }
  const categoryTotal = [...categoryCounts.values()].reduce((sum, value) => sum + value, 0);
  const categoryDonut = donut(categoryCounts, categoryTotal, String(categoryTotal), "No sales");

  const trendValues = trendStats.map((entry) => entry.revenue);
  const salesTrendLabels = trendDays.map((day, index) => ({
    day: weekday(day.date),
    value: peso(trendStats[index]?.revenue ?? 0),
    transactions: trendStats[index]?.transactions ?? 0,
  }));

  function periodChart(
    buckets: ReportSale[][],
    labels: string[],
    metric: "revenue" | "transactions",
  ): PeriodChart {
    const values =
      metric === "transactions"
        ? buckets.map((bucket) => ({ Transactions: bucket.length }) as Record<string, number>)
        : buckets.map((bucket) => {
            const totals: Record<string, number> = {};
            bucket.forEach((sale) =>
              itemsForReport(sale).forEach((item) => {
                const category = categoryForItem(item);
                totals[category] = (totals[category] || 0) + itemReceived(sale, item);
              }),
            );
            return totals;
          });
    const totals = values.map((value) =>
      Object.values(value).reduce((sum, amount) => sum + amount, 0),
    );
    const maxValue = Math.max(...totals, 1);
    const chartMax =
      metric === "transactions" ? Math.max(4, Math.ceil(maxValue / 4) * 4) : maxValue;
    const ticks =
      metric === "transactions"
        ? [chartMax, chartMax * 0.75, chartMax * 0.5, chartMax * 0.25, 0]
        : [maxValue, maxValue * 0.75, maxValue * 0.5, maxValue * 0.25, 0];
    return {
      metric,
      axis:
        metric === "transactions"
          ? ticks.map((value) => Math.round(value).toString())
          : ticks.map((value) => peso(value).replace(".00", "")),
      columns: values.map((value, index) => ({
        label: labels[index] ?? "",
        value: totals[index] ?? 0,
        stack: Object.entries(value).map(([category, amount]) => ({
          height: (amount / chartMax) * 125,
          color:
            metric === "transactions"
              ? "var(--chart-1)"
              : (CATEGORY_COLORS[category] ?? "var(--category-other)"),
        })),
      })),
      points: totals
        .map(
          (value, index) =>
            `${((index + 0.5) / buckets.length) * 100},${138 - (value / chartMax) * 125}`,
        )
        .join(" "),
    };
  }
  const weekly = periodChart(
    trendDays.map((day) => salesByDay.get(day.key) || []),
    trendDays.map((day) => weekday(day.date)),
    "transactions",
  );
  const [year, month] = todayKey.split("-").map(Number) as [number, number];
  const months = [...Array(6)].map((_, index) => new Date(year, month - 1 - (5 - index), 1, 12));
  const inMonth = (sale: ReportSale, when: Date) => {
    const [saleYear, saleMonth] = saleDay(sale).split("-").map(Number);
    return saleYear === when.getFullYear() && saleMonth === when.getMonth() + 1;
  };
  const monthly = periodChart(
    months.map((when) => trendSales.filter((sale) => inMonth(sale, when))),
    months.map((when) => when.toLocaleDateString("en-US", { month: "short", year: "2-digit" })),
    "revenue",
  );

  // Inventory bars, one per category.
  const inventoryGroups = new Map<
    string,
    { total: number; products: ReportProduct[]; lowItems: string[] }
  >();
  products.forEach((product) => {
    const key = product.category ?? "";
    const current = inventoryGroups.get(key) || { total: 0, products: [], lowItems: [] };
    current.total += numericValue(product.stock);
    current.products.push(product);
    if (isLow(product)) current.lowItems.push(shownName(product));
    inventoryGroups.set(key, current);
  });
  const orderedInventory = orderedEntries(inventoryGroups);
  const maxStock = Math.max(...orderedInventory.map(([, values]) => values.total), 1);
  const inventory = orderedInventory.map(([category, values]) => ({
    category,
    total: values.total,
    lowCount: values.lowItems.length,
    height: Math.max((values.total / maxStock) * 100, 4),
    threshold: Math.min((LOW_STOCK_THRESHOLD / maxStock) * 100, 100),
    color: colorOf(category),
    lowProducts: values.products
      .filter(isLow)
      .sort((a, b) => a.stock - b.stock)
      .map(lowStockRow),
  }));

  // Recent sales: every sale in the period, newest first, reversed ones marked.
  const recentSales = input.sales
    .filter(saleMatchesReport)
    .reverse()
    .map((sale) => {
      const items = itemsForReport(sale)
        .map(
          (item) =>
            `${soldName(item.name, productForItem(item)?.name)} x${item.quantitySold ?? item.quantity}`,
        )
        .join(", ");
      const total = itemsForReport(sale).reduce((sum, item) => sum + itemReceived(sale, item), 0);
      const label = sale.status === "refunded" ? "REFUNDED" : "VOIDED";
      const reversedNote = isReversed(sale)
        ? `${sale.status === "refunded" ? "Refunded" : "Voided"}${sale.voidedBy ? ` by ${sale.voidedBy}` : ""}${sale.voidedAt ? ` on ${new Date(sale.voidedAt).toLocaleString()}` : ""}${sale.voidPinChecked ? " (PIN checked)" : ""}${sale.voidReason ? `: ${sale.voidReason}` : ""}`
        : "";
      const returnsNote = (sale.returns ?? []).map((entry) => {
        const returnedItems = entry.items
          .map((item) => `${item.name} x${item.quantity}`)
          .join(", ");
        const returnedBy = entry.returnedBy ? `by ${entry.returnedBy}` : "by owner";
        const returnedAt = new Date(entry.returnedAt).toLocaleString();
        return `${entry.fullReturn ? "Returned" : "Partly returned"}: ${returnedItems} · ${returnedBy} · ${returnedAt} · ${entry.reason}${entry.note ? ` — ${entry.note}` : ""}`;
      });
      const soldAt = new Date(sale.date).getTime();
      const returnWindowClosed =
        !Number.isFinite(soldAt) || now.getTime() - soldAt > 72 * 60 * 60 * 1000;
      return {
        id: sale.id,
        header: `${sale.transactionNumber || String(sale.id || "SALE").slice(0, 8)} · ${new Date(sale.date).toLocaleString()}${isReversed(sale) ? ` · ${label}` : ""}`,
        details: `${items} · ${sale.paymentMethod || "cash"}`,
        note: sale.note ?? "",
        reversedNote,
        returnsNote,
        total: peso(total),
        reversed: isReversed(sale),
        returnWindowClosed: sale.status === "completed" && returnWindowClosed,
        canReturn:
          sale.status === "completed" &&
          !returnWindowClosed &&
          sale.items.some((item) => item.quantity > 0),
        returnInfo: {
          id: sale.id,
          transactionNumber: sale.transactionNumber || String(sale.id || "SALE").slice(0, 8),
          date: sale.date,
          originalTotal: sale.originalTotal ?? sale.total,
          originalReward: sale.originalRewardUsed ?? sale.rewardUsed ?? 0,
          returnedGross: (sale.returns ?? []).reduce((sum, entry) => sum + entry.grossAmount, 0),
          returnedReward: (sale.returns ?? []).reduce((sum, entry) => sum + entry.rewardAmount, 0),
          items: sale.items.flatMap((item) =>
            item.quantity > 0 && item.saleItemId
              ? [
                  {
                    saleItemId: item.saleItemId,
                    name: soldName(item.name, productForItem(item)?.name),
                    unit: item.unit ?? "piece",
                    quantity: item.quantity,
                    quantitySold: item.quantitySold ?? item.quantity,
                    lineTotal: item.lineTotal ?? item.price * item.quantity,
                    lineTotalSold:
                      item.lineTotalSold ?? item.lineTotal ?? item.price * item.quantity,
                  },
                ]
              : [],
          ),
        },
      };
    });

  // Cash that stayed in the drawer, worked out from the change wherever the sale has it.
  const saleCashKept = (sale: ReportSale) => {
    if (sale.paymentMethod && sale.paymentMethod !== "cash" && sale.paymentMethod !== "split")
      return 0;
    const known = (value: unknown) =>
      value !== null && value !== undefined && Number.isFinite(Number(value));
    if (known(sale.cashGiven) && known(sale.change))
      return roundMoney(Number(sale.cashGiven) - Number(sale.change));
    return numericValue(
      sale.payments?.cash,
      roundMoney(numericValue(sale.total) * shareReceived(sale)),
    );
  };
  const summarize = (shift: ReportShift) => {
    const shiftSales = allSales.filter((sale) => sale.shiftId === shift.id);
    const refunds = input.sales
      .filter((sale) => !(sale.status === "voided" && sale.shiftId === shift.id))
      .flatMap((sale) => sale.returns ?? [])
      .filter((entry) => entry.shiftId === shift.id)
      .reduce((sum, entry) => sum + entry.cashOut, 0);
    const cashSales = shiftSales.reduce((sum, sale) => sum + saleCashKept(sale), 0) - refunds;
    const expected = numericValue(shift.openingCash) + cashSales;
    const counted = shift.closedAt ? numericValue(shift.closingCash) : null;
    const variance = counted === null ? null : counted - expected;
    return {
      id: shift.id,
      label: shift.register || shift.id,
      openingCash: peso(shift.openingCash),
      cashSales: peso(cashSales),
      expected: peso(expected),
      counted: counted === null ? "Open" : peso(counted),
      variance: variance === null ? "—" : peso(variance),
      varianceClass: variance === null ? "" : variance < 0 ? "is-negative" : "is-positive",
      footer: `${shiftSales.length} completed transaction(s) in this shift · Opened ${new Date(shift.openedAt).toLocaleString()}`,
    };
  };
  // The old page had one till, so one shift. Now each open shift has its own summary.
  const shifts = (input.openShifts ?? (input.currentShift ? [input.currentShift] : [])).map(
    summarize,
  );
  const shiftSummary = input.currentShift ? summarize(input.currentShift) : null;
  const paymentTotals = sales.reduce(
    (totals, sale) => {
      const payments = sale.payments || {};
      const method = sale.paymentMethod || "cash";
      const reportTotal = itemsForReport(sale).reduce((sum, item) => sum + itemPrice(item), 0);
      const scope = numericValue(sale.total) > 0 ? reportTotal / numericValue(sale.total) : 0;
      if (method === "split") {
        totals.cash += numericValue(payments.cash, saleCashKept(sale)) * scope;
        totals.card += numericValue(payments.card) * scope;
        totals.gcash += numericValue(payments.gcash) * scope;
      } else if (method === "cash") {
        totals.cash += numericValue(payments.cash, saleCashKept(sale)) * scope;
      } else if (method === "card" || method === "gcash") {
        totals[method] +=
          numericValue(payments[method], numericValue(sale.total) * shareReceived(sale)) * scope;
      }
      return totals;
    },
    { cash: 0, card: 0, gcash: 0 },
  );

  // Profit, from the cost recorded at sale time.
  const lineEconomics = (sale: ReportSale, item: ReportItem) => {
    const quantity = Number(item.quantity) || 0;
    const gross = itemPrice(item);
    const revenue = gross * shareReceived(sale);
    if (!isKnownCost(item.costPrice))
      return { quantity, revenue, cost: null, profit: null, known: false as const };
    const costPrice = Number(item.costPrice);
    return {
      quantity,
      revenue,
      cost: costPrice * quantity,
      profit: revenue - costPrice * quantity,
      known: true as const,
    };
  };
  const economicsFor = (list: ReportSale[]) => {
    let profit = 0;
    let revenue = 0;
    let knownUnits = 0;
    let unknownUnits = 0;
    list.forEach((sale) =>
      itemsForReport(sale).forEach((item) => {
        const row = lineEconomics(sale, item);
        if (row.known) {
          profit += row.profit;
          revenue += row.revenue;
          knownUnits += row.quantity;
        } else {
          unknownUnits += row.quantity;
        }
      }),
    );
    return {
      profit,
      revenue,
      margin: revenue ? (profit / revenue) * 100 : null,
      unknownUnits,
      hasKnown: knownUnits > 0,
    };
  };
  const allProfit = economicsFor(sales);
  const profitNote = allProfit.unknownUnits
    ? `Excludes ${allProfit.unknownUnits} sold unit${allProfit.unknownUnits === 1 ? "" : "s"} with no cost data`
    : "Based on cost recorded at sale time";
  const todayProfit = economicsFor(sales);
  const yesterdayProfit = economicsFor(salesByDay.get(yesterdayStats?.day.key ?? "") || []);
  let profitMetric: { value: string; note: Note };
  if (!scopedTransactions) {
    profitMetric = { value: peso(0), note: { text: "No sales today", trend: "flat" } };
  } else if (!todayProfit.hasKnown) {
    profitMetric = { value: "—", note: { text: "No cost data", trend: "flat" } };
  } else {
    const marginLabel =
      todayProfit.margin === null
        ? "No revenue"
        : `${todayProfit.margin.toFixed(0)}% overall margin`;
    const delta = percentageDelta(
      todayProfit.profit,
      yesterdayProfit.hasKnown ? yesterdayProfit.profit : 0,
    );
    let note: Note;
    if (!yesterdayProfit.hasKnown) note = { text: marginLabel, trend: "" };
    else if (todayProfit.profit === yesterdayProfit.profit)
      note = { text: `${marginLabel} · 0% vs yesterday`, trend: "flat" };
    else {
      note = {
        text: `${marginLabel} · ${delta >= 0 ? "▲" : "▼"} ${Math.abs(delta).toFixed(0)}% vs yesterday`,
        trend: delta >= 0 ? "up" : "down",
      };
    }
    profitMetric = { value: peso(todayProfit.profit), note };
  }
  const profitTrendValues = trendDays.map((day) => {
    const stats = economicsFor(salesByDay.get(day.key) || []);
    return stats.hasKnown ? stats.profit : 0;
  });
  const chartValues = showProfit ? [...trendValues, ...profitTrendValues] : trendValues;
  const chartMin = Math.min(0, ...chartValues);
  const chartMax = Math.max(1, ...chartValues);
  const linePoints = (values: number[]) =>
    values
      .map((value, index) => {
        const y = 16 + ((chartMax - value) / (chartMax - chartMin)) * 116;
        return `${(index / 6) * 100},${y}`;
      })
      .join(" ");
  const salesTrend: LineChart = {
    points: linePoints(trendValues),
    labels: salesTrendLabels,
  };
  const profitTrend: LineChart = {
    points: linePoints(profitTrendValues),
    labels: trendDays.map((day, index) => ({
      day: weekday(day.date),
      value: peso(profitTrendValues[index] ?? 0),
    })),
  };
  const profitByCategory = new Map<string, number>();
  const unknownProfitByCategory = new Map<string, number>();
  sales.forEach((sale) =>
    itemsForReport(sale).forEach((item) => {
      const row = lineEconomics(sale, item);
      const category = categoryForItem(item);
      if (!row.known) {
        unknownProfitByCategory.set(
          category,
          (unknownProfitByCategory.get(category) ?? 0) + row.quantity,
        );
        return;
      }
      profitByCategory.set(category, (profitByCategory.get(category) || 0) + row.profit);
    }),
  );
  const profitTotal = [...profitByCategory.values()].reduce((sum, value) => sum + value, 0);
  const profitDonut = donut(
    profitByCategory,
    profitTotal,
    profitTotal ? peso(profitTotal).replace(".00", "") : "0",
    "No cost data",
  );
  const categories = orderedEntries(overview).map(([category, values]) => {
    const categoryProfit = profitByCategory.get(category);
    const unknownProfitUnits = unknownProfitByCategory.get(category) ?? 0;
    return {
      category,
      color: colorOf(category),
      revenue: peso(values.revenue),
      units: values.units,
      stock: values.stock,
      lowStock: values.lowStock,
      status: categoryCounts.has(category) ? "Active" : "No sales",
      unitShare: categoryTotal
        ? Math.round(((categoryCounts.get(category) ?? 0) / categoryTotal) * 100)
        : 0,
      revenueShare: scopedRevenue ? Math.round((values.revenue / scopedRevenue) * 100) : 0,
      ...(showProfit
        ? {
            profit:
              categoryProfit !== undefined
                ? peso(categoryProfit)
                : unknownProfitUnits
                  ? "Unknown"
                  : "—",
            profitShare:
              profitDonut.slices.find((slice) => slice.category === category)?.percent ?? 0,
          }
        : {}),
    };
  });
  const profitGroups = new Map<string, ProfitRow & { knownRevenue: number }>();
  sales.forEach((sale) =>
    itemsForReport(sale).forEach((item) => {
      const key = productForItem(item)?.id ?? `name:${item.name}`;
      const current = profitGroups.get(key) || {
        name: itemLabel(item),
        units: 0,
        revenue: 0,
        knownRevenue: 0,
        cost: 0,
        profit: 0,
        margin: null,
        hasKnown: false,
        knownUnits: 0,
        unknownUnits: 0,
      };
      const row = lineEconomics(sale, item);
      current.units += row.quantity;
      current.revenue += row.revenue;
      if (row.known) {
        current.knownRevenue += row.revenue;
        current.cost += row.cost;
        current.profit += row.profit;
        current.knownUnits += row.quantity;
      } else {
        current.unknownUnits += row.quantity;
      }
      profitGroups.set(key, current);
    }),
  );
  const profitRows: ProfitRow[] = [...profitGroups.values()].map(({ knownRevenue, ...row }) => ({
    ...row,
    hasKnown: row.knownUnits > 0,
    margin: knownRevenue ? (row.profit / knownRevenue) * 100 : null,
  }));

  return {
    filters,
    showProfit,
    labels: {
      revenue: metricLabel("Revenue"),
      sales: metricLabel("Sales"),
      products: `${periodLabel} Products Sold`,
      profit: metricLabel("Profit"),
    },
    metrics: {
      revenue: peso(scopedRevenue),
      sales: scopedTransactions,
      productsSold,
      lowStock: lowStockProducts.length,
    },
    notes: {
      revenue: trendNote(scopedRevenue, isToday ? (yesterdayStats?.revenue ?? 0) : 0, "revenue"),
      sales: trendNote(
        scopedTransactions,
        isToday ? (yesterdayStats?.transactions ?? 0) : 0,
        "transactions",
      ),
      products: trendNote(productsSold, isToday ? (yesterdayStats?.items ?? 0) : 0, "items sold"),
      lowStock: trendNote(
        todayStats?.lowStockItemSales ?? 0,
        yesterdayStats?.lowStockItemSales ?? 0,
        "low-stock sales",
      ),
    },
    categories,
    categoryNames: [...new Set(products.map((product) => product.category || "Other"))].sort(),
    productOptions: [...products]
      .sort((a, b) => shownName(a).localeCompare(shownName(b)))
      .map((product) => ({ id: product.id, name: shownName(product) })),
    alerts: {
      outOfStock: outOfStock.length,
      lowStock: lowStockProducts.length,
      expiring: expiring.length,
    },
    lowStockList: lowStockProducts.map(lowStockRow),
    salesTrend,
    categoryDonut,
    weekly,
    monthly,
    topProducts,
    inventory,
    recentSales,
    shift: shiftSummary,
    shifts,
    payments: paymentTotals,
    profit: showProfit
      ? {
          note: profitNote,
          metric: profitMetric,
          trend: profitTrend,
          donut: profitDonut,
          rows: profitRows,
        }
      : null,
  };
}

export type Report = ReturnType<typeof computeReport>;

export type ProfitSort = {
  key: "name" | "units" | "revenue" | "cost" | "profit" | "margin";
  dir: "asc" | "desc";
};

/** The profit table's order, as the old page sorts it. */
export function sortProfitRows(rows: ProfitRow[], sort: ProfitSort): ProfitRow[] {
  return [...rows].sort((first, second) => {
    const key = sort.key;
    if (
      (key === "profit" || key === "cost" || key === "margin") &&
      first.hasKnown !== second.hasKnown
    ) {
      return first.hasKnown ? -1 : 1;
    }
    let result = 0;
    if (key === "name") result = first.name.localeCompare(second.name);
    else result = (first[key] ?? -Infinity) - (second[key] ?? -Infinity);
    if (result === 0) result = first.name.localeCompare(second.name);
    return sort.dir === "asc" ? result : -result;
  });
}

/**
 * The first moment a report needs sales from, or null when it needs every sale (All time, or a
 * custom range with no start). The monthly chart always shows this month and the five before it,
 * and the 7-day charts and the comparison with yesterday fall inside that. The moment is a day
 * early in UTC, so it is before the store's day starts in any time zone.
 */
export function reportSince(filters: ReportFilters, now: Date, timezone: string): string | null {
  if (filters.period === "all") return null;
  if (filters.period === "custom" && !filters.from) return null;
  const [year, month] = storeDateString(now, timezone).split("-").map(Number) as [number, number];
  const monthsBack = new Date(Date.UTC(year, month - 1 - 5, 1)).toISOString().slice(0, 10);
  const start =
    filters.period === "custom" && filters.from < monthsBack ? filters.from : monthsBack;
  return `${daysBefore(start, 1)}T00:00:00.000Z`;
}
