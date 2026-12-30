// Settings, Import: brings an old backup's rows into the demo's data, by the real app's rules.
// It only ever works on a copy of the data (demoStore.ts, change()).
import type {
  ImportCategoryRow,
  ImportCustomerRow,
  ImportProductRow,
  ImportSaleRow,
  ImportSection,
} from "../../domain/oldAppImport";
import { sameName } from "../archive";
import type { ImportSectionResult } from "../settings";
import { checkProductRoom, money, moveStock, newId, onSale, type State } from "./demoStore";

const CARD = /^[A-Z0-9 :._-]{4,32}$/;

function categoryId(state: State, name: string, icon = "bread"): string {
  const wanted = name.trim() || "Others";
  const known = state.categories.find(
    (entry) => !entry.archivedAt && !entry.removed && sameName(entry.name, wanted),
  );
  if (known) return known.id;
  const id = newId();
  state.categories.push({ id, name: wanted, icon });
  return id;
}

/** `limited`: each new product must fit the store's limit. */
export function importRows(
  state: State,
  section: ImportSection,
  rows: unknown[],
  by: string,
  limited = true,
): ImportSectionResult {
  const result: ImportSectionResult = { section, added: 0, existing: 0, skipped: 0, warnings: [] };
  const seen = (kind: string, key: string) => state.imported[`${kind}:${key}`];
  const remember = (kind: string, key: string, id: string) => {
    state.imported[`${kind}:${key}`] = id;
  };
  const warn = (key: string, message: string) => result.warnings.push({ key, message });

  const work = {
    categories(row: ImportCategoryRow) {
      const before = state.categories.length;
      categoryId(state, row.name, row.icon);
      return state.categories.length > before;
    },
    products(row: ImportProductRow) {
      if (seen("product", row.key)) return false;
      const known = state.products.find(
        (entry) => onSale(entry) && sameName(entry.name, row.name),
      );
      if (known) {
        remember("product", row.key, known.id);
        return false;
      }
      if (limited) checkProductRoom(state);
      let barcode = row.barcode ?? "";
      if (barcode && state.products.some((entry) => onSale(entry) && entry.barcode === barcode)) {
        warn(
          row.key,
          `${row.name}: barcode ${barcode} is already on another product, so it was left off`,
        );
        barcode = "";
      }
      const product = {
        id: newId(),
        name: row.name,
        categoryId: categoryId(state, row.category),
        unit: row.unit,
        price: row.price,
        cost: row.cost,
        stock: 0,
        barcode,
        restockMin: row.restockMin ?? null,
        expiryDate: row.expiry ?? null,
      };
      state.products.push(product);
      if (row.stock) moveStock(state, product, row.stock, "import", "Imported from the old app");
      remember("product", row.key, product.id);
      return true;
    },
    customers(row: ImportCustomerRow) {
      if (seen("customer", row.key)) return false;
      const cardOwner = (code: string | undefined) =>
        code
          ? state.customers.find((entry) => entry.usb === code || entry.nfc === code)
          : undefined;
      const known = cardOwner(row.nfc) ?? cardOwner(row.usb);
      if (known) {
        remember("customer", row.key, known.id);
        return false;
      }
      const cards: { nfc?: string; usb?: string } = {};
      for (const kind of ["nfc", "usb"] as const) {
        const code = row[kind];
        if (!code) continue;
        if (CARD.test(code)) cards[kind] = code;
        else {
          warn(row.key, `${row.name}: card ${code} is not a valid card code, so it was left off`);
        }
      }
      const id = newId();
      const at = row.pointsDate ?? new Date().toISOString();
      state.customers.push({
        id,
        name: row.name,
        phone: row.phone,
        joined: row.joined,
        points: row.points,
        active: row.active,
        ...cards,
        ledger: row.points
          ? [{ kind: "import", delta: row.points, earned: row.points, at }]
          : [],
      });
      remember("customer", row.key, id);
      return true;
    },
    sales(row: ImportSaleRow) {
      if (seen("sale", row.key)) return false;
      const now = new Date().toISOString();
      if (Date.parse(row.date) > Date.now()) throw new Error("the sale has no valid date");
      let shiftId = seen("shift", "old-app");
      if (!shiftId) {
        const registerId = newId();
        shiftId = newId();
        state.registers.push({ id: registerId, name: "Old app", active: false });
        state.shifts.push({
          id: shiftId,
          registerId,
          by,
          openedAt: row.date,
          openingCash: 0,
          closedAt: now,
          countedCash: 0,
        });
        remember("shift", "old-app", shiftId);
      }
      const customerId = (row.customerKey && seen("customer", row.customerKey)) || null;
      const saleId = newId();
      const items = row.items.map((line, index) => {
        let productId =
          (line.productKey && seen("product", line.productKey)) ||
          state.products.find((entry) => onSale(entry) && sameName(entry.name, line.name))?.id ||
          seen("placeholder", line.name.toLowerCase());
        if (!productId) {
          // A product that is only in old sales is kept in the Archive.
          productId = newId();
          state.products.push({
            id: productId,
            name: line.name,
            categoryId: categoryId(state, line.category),
            unit: line.unit,
            price: line.price,
            cost: null,
            stock: 0,
            barcode: "",
            restockMin: null,
            expiryDate: null,
            archivedAt: now,
          });
          remember("placeholder", line.name.toLowerCase(), productId);
        }
        return {
          id: `${saleId}-${index + 1}`,
          productId,
          name: line.name,
          category: line.category,
          unit: line.unit,
          price: line.price,
          quantity: line.quantity,
          lineTotal: line.lineTotal,
          cost: line.cost,
        };
      });
      const tendered = Math.max(row.cashGiven ?? row.cash, row.cash);
      state.sales.push({
        id: saleId,
        receiptNo: Math.max(0, ...state.sales.map((entry) => entry.receiptNo)) + 1,
        shiftId,
        by,
        customerId,
        at: row.date,
        subtotal: row.subtotal,
        reward: row.reward,
        due: money(row.subtotal - row.reward),
        tendered,
        change: money(tendered - row.cash),
        paid: { cash: row.cash, card: row.card, gcash: row.gcash },
        earned: customerId ? row.pointsEarned : 0,
        spent: customerId ? row.pointsSpent : 0,
        ...(row.voided
          ? {
              voided: {
                at: row.voidedAt ?? row.date,
                by,
                reason: row.voidReason || "Voided in the old app",
              },
            }
          : {}),
        items,
        returns: [],
      });
      remember("sale", row.key, saleId);
      return true;
    },
  };

  for (const row of rows) {
    const add = work[section] as (row: unknown) => boolean;
    try {
      if (add(row)) result.added += 1;
      else result.existing += 1;
    } catch (error) {
      if (!(error instanceof Error) || error.name === "Refused") throw error;
      const { key, name } = row as { key?: string; name?: string };
      result.skipped += 1;
      warn(key ?? name ?? "", `${name ?? key ?? ""}: ${error.message}`);
    }
  }
  return result;
}
