// The demo's version of every repository: the same functions the real Merx screens call, on the
// data in demoStore.ts. An owner and a cashier may see and do here what they may in the real app.
import { barcodeForms } from "../../domain/barcodes";
import type { ReportSale } from "../../domain/reports";
import { normalizeSukiSettings } from "../../domain/suki";
import {
  sameName,
  type ArchivedItem,
  type ArchiveKind,
  type ArchiveRepository,
  type DeleteOutcome,
} from "../archive";
import type { AuthRepository, SignedInUser } from "../auth";
import type { CheckoutRepository } from "../checkout";
import { failure } from "../failure";
import type { Repositories } from "../index";
import type { InventoryRepository } from "../inventory";
import { onKeysChanged, readJson, removeKey, writeJson } from "../local/browserStore";
import { createCheckoutDevice } from "../local/localCheckout";
import { createDeviceSettings } from "../local/localSettings";
import type { ReportsRepository } from "../reports";
import {
  createNotifier,
  type ImportSectionResult,
  type ProductsImport,
  type SettingsRepository,
} from "../settings";
import type { StaffRepository } from "../staff";
import type { CardKind, SukiRepository } from "../suki";
import type { Failure, ReadResult, WriteResult } from "../types";
import { importRows } from "./demoImport";
import {
  categoryName,
  change,
  checkProductRoom,
  expectedCash,
  money,
  moveStock,
  newId,
  onDataChanged,
  onSale,
  PRODUCT_LIMIT,
  read,
  Refused,
  returnItems,
  sell,
  SESSION_KEY,
  type Sale,
  type Shift,
  type State,
  type StoredProduct,
} from "./demoStore";

const ok = <T>(value: T): ReadResult<T> => ({ ok: true, value, skipped: 0 });
const now = () => new Date().toISOString();
const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
const DUPLICATE = "Another record already has this name, barcode or email.";
const WHAT_CHANGED = "That record was not found.";

// WHO IS SIGNED IN --------------------------------------------------------------------------------

type Session = { username: string; at: string };
const readSession = (storage: Storage): Session | null => {
  const raw = readJson(storage, SESSION_KEY);
  const value = raw.status === "ok" ? (raw.value as Partial<Session> | null) : null;
  return typeof value?.username === "string" && typeof value.at === "string"
    ? { username: value.username, at: value.at }
    : null;
};
/** This tab's own sign-in, or the one kept by "Remember me". */
const session = () => readSession(sessionStorage) ?? readSession(localStorage);

function me(): SignedInUser | null {
  const signedIn = session();
  const person = read().staff.find((entry) => entry.username === signedIn?.username);
  if (!signedIn || !person?.active || (person.since && signedIn.at < person.since)) return null;
  return { username: person.username, name: person.name, role: person.role };
}

const notAllowed = failure("not-allowed");
async function asAnyone<T>(work: (user: SignedInUser) => T | Failure): Promise<T | Failure> {
  const user = me();
  return user ? work(user) : notAllowed;
}
async function asOwner<T>(work: (user: SignedInUser) => T | Failure): Promise<T | Failure> {
  return asAnyone((user) => (user.role === "owner" ? work(user) : notAllowed));
}
/** A change that gives nothing back. */
function write(work: (state: State) => void): WriteResult {
  const done = change(work);
  return done.ok ? { ok: true } : done;
}
function changed<T>(work: (state: State) => T): ReadResult<T> {
  const done = change(work);
  return done.ok ? ok(done.value) : done;
}

const inUse = (state: State) =>
  state.categories.filter((entry) => !entry.archivedAt && !entry.removed);
const productsOnSale = (state: State) => state.products.filter(onSale).sort(byName);
function find<T extends { id: string }>(list: T[], id: string, message = WHAT_CHANGED): T {
  const found = list.find((entry) => entry.id === id);
  if (!found) throw new Refused(message, "not-found");
  return found;
}

function createAuth(): AuthRepository {
  const changes = createNotifier();
  const clear = () => {
    removeKey(sessionStorage, SESSION_KEY);
    removeKey(localStorage, SESSION_KEY);
  };
  return {
    async current() {
      const signedIn = session();
      if (!signedIn) return ok({ status: "signed-out" });
      const user = me();
      if (user) return ok({ status: "signed-in", user });
      clear();
      return ok({
        status: "signed-out",
        message: read().staff.find((entry) => entry.username === signedIn.username)?.active
          ? "Your password was changed. Sign in with the new one."
          : "Your access was removed. Ask the owner to add you back.",
      });
    },
    remembersSignIn: () => readSession(localStorage) !== null,
    async signInWithPassword({ username, password, remember }) {
      const typed = username.trim().toLowerCase();
      const person = read().staff.find((entry) => entry.username === typed);
      if (!person || person.password !== password) {
        return failure("rejected", "Wrong username or password.");
      }
      if (!person.active) {
        return failure("not-allowed", "Your access was removed. Ask the owner to add you back.");
      }
      clear();
      const saved = writeJson(remember ? localStorage : sessionStorage, SESSION_KEY, {
        username: person.username,
        at: now(),
      });
      if (saved.ok) changes.notify();
      return saved;
    },
    async signOut() {
      clear();
      return { ok: true };
    },
    subscribe(listener) {
      const stopHere = changes.subscribe(listener);
      const stopOthers = onKeysChanged([SESSION_KEY], listener);
      // Their access may have been removed in another tab.
      const stopData = onDataChanged(listener);
      return () => {
        stopHere();
        stopOthers();
        stopData();
      };
    },
  };
}

function createStaff(): StaffRepository {
  const cashier = (state: State, username: string) => {
    const person = state.staff.find((entry) => entry.username === username);
    if (!person) throw new Refused("This person is not on the staff list.", "not-found");
    if (person.role !== "cashier") {
      throw new Refused("Owners cannot be added, changed, removed or reset here.", "not-allowed");
    }
    return person;
  };
  return {
    list: () =>
      asOwner(() =>
        ok(
          read().staff.map(({ username, name, role, active }) => ({
            username,
            name,
            role,
            active,
          })),
        ),
      ),
    save: (username, active) =>
      asOwner(() =>
        write((state) => {
          cashier(state, username).active = active;
        }),
      ),
    requests: () => asOwner(() => ok([])),
    decide: () =>
      asOwner(() =>
        failure("not-found", "This request was already decided. The list is up to date now."),
      ),
    resetPassword: (username, password) =>
      asOwner(() =>
        write((state) => {
          Object.assign(cashier(state, username), { password, since: now() });
        }),
      ),
    storeCode: () => asOwner(() => ok(read().storeCode)),
    newStoreCode: () =>
      asOwner(() =>
        changed((state) => {
          const letters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
          state.storeCode = [...crypto.getRandomValues(new Uint8Array(8))]
            .map((byte) => letters[byte % letters.length])
            .join("");
          return state.storeCode;
        }),
      ),
  };
}

// CHECKOUT ----------------------------------------------------------------------------------------

function createCheckout(): CheckoutRepository {
  const openShiftOf = (state: State, username: string) =>
    state.shifts.filter((entry) => entry.by === username && !entry.closedAt).at(-1);
  const shiftView = ({ id, openedAt, openingCash }: Shift) => ({ id, openedAt, openingCash });
  return {
    load: () =>
      asAnyone((user) => {
        const state = read();
        const shift = openShiftOf(state, user.username);
        return ok({
          products: productsOnSale(state).map((product) => ({
            id: product.id,
            name: product.name,
            category: categoryName(state, product.categoryId),
            unit: product.unit,
            price: product.price,
            // A cashier sees only whether any is left, never the count.
            stock: user.role === "owner" ? product.stock : null,
            inStock: product.stock > 0,
            barcode: product.barcode,
          })),
          categories: inUse(state).map(({ name, icon }) => ({ name, iconId: icon })),
          blockOutOfStockSales: state.store.blockOutOfStockSales,
          timezone: state.store.timezone,
          shift: shift ? shiftView(shift) : null,
        });
      }),
    sell: (sale) =>
      asAnyone((user) =>
        changed((state) => {
          const made = sell(state, sale, user.username);
          return { receiptNo: made.receiptNo, totalDue: made.due, change: made.change };
        }),
      ),
    registers: () =>
      asAnyone((user) => {
        const state = read();
        return ok(
          state.registers
            .filter((entry) => entry.active)
            .sort(byName)
            .map(({ id, name }) => {
              const busy = state.shifts.find(
                (shift) =>
                  shift.registerId === id && !shift.closedAt && shift.by !== user.username,
              );
              const person = state.staff.find((entry) => entry.username === busy?.by);
              return {
                id,
                name,
                busyBy: busy ? (person?.name ?? busy.by) : null,
                busyShiftId: busy && user.role === "owner" ? busy.id : null,
              };
            }),
        );
      }),
    addRegister: (name) =>
      asOwner(() =>
        changed((state) => {
          const register = { id: newId(), name: name.trim(), active: true };
          if (state.registers.some((entry) => sameName(entry.name, name))) {
            throw new Refused(DUPLICATE);
          }
          state.registers.push(register);
          return { id: register.id, name: register.name };
        }),
      ),
    openShift: (openingCash, registerId) =>
      asAnyone((user) => {
        if (!registerId) return failure("not-found", "Choose this device's register first.");
        return changed((state) => {
          if (!state.registers.some((entry) => entry.id === registerId && entry.active)) {
            throw new Refused("This register is not set up or is turned off.", "not-found");
          }
          if (state.shifts.some((entry) => entry.registerId === registerId && !entry.closedAt)) {
            throw new Refused("This register already has an open shift.");
          }
          const shift: Shift = {
            id: newId(),
            registerId,
            by: user.username,
            openedAt: now(),
            openingCash,
          };
          state.shifts.push(shift);
          return shiftView(shift);
        });
      }),
    closeShift: (shiftId, countedCash) =>
      asAnyone((user) =>
        changed((state) => {
          const shift = state.shifts.find((entry) => entry.id === shiftId && !entry.closedAt);
          if (!shift || (shift.by !== user.username && user.role !== "owner")) {
            throw new Refused("This shift is not open. Open a shift before selling.");
          }
          const expected = expectedCash(state, shift);
          shift.closedAt = now();
          shift.countedCash = countedCash;
          return { expected, counted: countedCash, variance: money(countedCash - expected) };
        }),
      ),
    // The demo always sells at once, so nothing ever waits to be sent or checked.
    offlineReviews: async () => ok([]),
    markOfflineReviewed: async () => ({ ok: true }),
    device: createCheckoutDevice(localStorage),
    subscribe: onDataChanged,
  };
}

// REPORTS -----------------------------------------------------------------------------------------

function reportSale(sale: Sale, owner: boolean): ReportSale {
  const total = (of: (entry: Sale["returns"][number]) => number) =>
    sale.returns.reduce((all, entry) => all + of(entry), 0);
  const left = (value: number, back: number) => Math.max(0, money(value - back));
  const back = (itemId: string, of: "quantity" | "lineTotal") =>
    total((entry) =>
      entry.items
        .filter((item) => item.itemId === itemId)
        .reduce((all, item) => all + item[of], 0),
    );
  const used = (["cash", "card", "gcash"] as const).filter((method) => sale.paid[method] > 0);
  return {
    id: sale.id,
    transactionNumber: `#${sale.receiptNo}`,
    date: sale.at,
    items: sale.items.map((item) => ({
      saleItemId: item.id,
      productId: item.productId,
      name: item.name,
      category: item.category,
      unit: item.unit,
      price: item.price,
      quantity: Math.max(0, Number((item.quantity - back(item.id, "quantity")).toFixed(3))),
      quantitySold: item.quantity,
      lineTotal: left(item.lineTotal, back(item.id, "lineTotal")),
      lineTotalSold: item.lineTotal,
      costPrice: owner ? item.cost : null,
    })),
    total: left(
      sale.subtotal,
      total((entry) => entry.gross),
    ),
    originalTotal: sale.subtotal,
    rewardUsed: left(
      sale.reward,
      total((entry) => entry.reward),
    ),
    originalRewardUsed: sale.reward,
    paymentMethod: used.length > 1 ? "split" : (used[0] ?? "cash"),
    payments: {
      cash: left(
        sale.paid.cash,
        total((entry) => entry.out.cash),
      ),
      card: left(
        sale.paid.card,
        total((entry) => entry.out.card),
      ),
      gcash: left(
        sale.paid.gcash,
        total((entry) => entry.out.gcash),
      ),
    },
    cashGiven: sale.tendered,
    change: sale.change,
    status: sale.voided ? "voided" : "completed",
    shiftId: sale.shiftId,
    ...(sale.voided
      ? {
          voidedAt: sale.voided.at,
          ...(owner ? { voidedBy: sale.voided.by } : {}),
          voidReason: sale.voided.reason,
        }
      : {}),
    returns: sale.returns.map((entry) => ({
      id: entry.id,
      returnedAt: entry.at,
      ...(owner ? { returnedBy: entry.by } : {}),
      reason: entry.reason,
      note: entry.note,
      fullReturn: entry.full,
      shiftId: entry.shiftId,
      cashOut: entry.out.cash,
      cardOut: entry.out.card,
      gcashOut: entry.out.gcash,
      grossAmount: entry.gross,
      rewardAmount: entry.reward,
      items: entry.items.map(({ itemId, quantity }) => {
        const item = sale.items.find((one) => one.id === itemId);
        return { saleItemId: itemId, name: item?.name ?? "Item", unit: item?.unit, quantity };
      }),
    })),
  };
}

function createReports(): ReportsRepository {
  return {
    load: (options) =>
      asAnyone((user) => {
        const state = read();
        const owner = user.role === "owner";
        const since = options?.since ? Date.parse(options.since) : null;
        const openShifts = state.shifts
          .filter((shift) => !shift.closedAt && (owner || shift.by === user.username))
          .sort((a, b) => b.openedAt.localeCompare(a.openedAt))
          .map((shift) => ({
            id: shift.id,
            openedAt: shift.openedAt,
            openingCash: shift.openingCash,
            closedAt: null,
            closingCash: null,
            register: state.registers.find((entry) => entry.id === shift.registerId)?.name ?? "",
          }));
        return ok({
          sales: state.sales
            .filter(
              (sale) =>
                (owner || sale.by === user.username) &&
                (since === null || Date.parse(sale.at) >= since),
            )
            .sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.receiptNo - b.receiptNo)
            .map((sale) => reportSale(sale, owner)),
          products: productsOnSale(state).map((product) => ({
            id: product.id,
            name: product.name,
            category: categoryName(state, product.categoryId),
            price: product.price,
            stock: owner ? product.stock : 0,
            restockMin: product.restockMin,
            expiryDate: product.expiryDate,
          })),
          lowStockThreshold: state.store.lowStockThreshold,
          timezone: state.store.timezone,
          currentShift: openShifts[0] ?? null,
          openShifts,
        });
      }),
    returnSale: (saleId, items, reason, note = "") =>
      asOwner((user) =>
        write((state) => returnItems(state, saleId, items, reason, note.trim(), user.username)),
      ),
    subscribe: onDataChanged,
  };
}

// SUKI --------------------------------------------------------------------------------------------

const LEDGER_TYPES = {
  sale: "Purchase",
  reverse: "Sale voided",
  expire: "Points expired",
  correction: "Points corrected",
  import: "Imported",
};

function createSuki(): SukiRepository {
  const giveCard = (state: State, customerId: string, code: string, kind: CardKind) => {
    const customer = find(state.customers, customerId);
    if (state.customers.some((entry) => entry.usb === code || entry.nfc === code)) {
      throw new Refused("This card is already registered to another customer.");
    }
    if (customer[kind]) {
      throw new Refused("This customer already has a card of this kind. Remove it first.");
    }
    customer[kind] = code;
  };
  return {
    load: () =>
      asAnyone((user) => {
        const state = read();
        const { store } = state;
        return ok({
          customers: state.customers
            .filter((entry) => !entry.archivedAt)
            .sort(byName)
            .map((customer) => ({
              id: customer.id,
              name: customer.name,
              phone: customer.phone,
              joined: customer.joined,
              nfcId: customer.nfc ?? "",
              ...(customer.usb ? { cardCode: customer.usb } : {}),
              stamps: customer.points,
              active: customer.active,
              history: customer.ledger.map((entry) => {
                const sale = state.sales.find(
                  (one) =>
                    one.id === entry.saleId && (user.role === "owner" || one.by === user.username),
                );
                return {
                  date: entry.at,
                  type: LEDGER_TYPES[entry.kind],
                  stampsEarned: entry.earned,
                  pointsChange: entry.delta,
                  ...(entry.saleId ? { saleId: entry.saleId } : {}),
                  ...(sale ? { purchaseTotal: sale.due, rewardUsed: sale.reward } : {}),
                };
              }),
            })),
          settings: normalizeSukiSettings({
            enabled: store.sukiEnabled,
            pesosPerPoint: store.sukiPesosPerPoint,
            pesoValue: store.sukiPesoValue,
            minPointsToRedeem: store.sukiMinPointsToRedeem,
            expiryMode: store.sukiPointsExpiry,
            expiryDays: store.sukiPointsExpiryDays,
          }),
        });
      }),
    add: (customer) =>
      asAnyone(() => {
        const added = write((state) => {
          state.customers.push({
            id: customer.id,
            name: customer.name,
            phone: customer.phone,
            joined: customer.joined,
            points: 0,
            active: true,
            ledger: [],
          });
        });
        if (!added.ok) return added;
        // The customer is kept even if a card is refused; the page says which card failed.
        for (const { code, kind } of customer.cards ?? []) {
          const linked = write((state) => giveCard(state, customer.id, code, kind));
          if (!linked.ok) return linked;
        }
        return { ok: true };
      }),
    addCard: (customerId, code, kind) =>
      asAnyone(() => write((state) => giveCard(state, customerId, code, kind))),
    removeCard: (customerId, kind) =>
      asOwner(() =>
        write((state) => {
          delete find(state.customers, customerId)[kind];
        }),
      ),
    archive: (customerId) =>
      asOwner(() =>
        write((state) => {
          find(state.customers, customerId).archivedAt = now();
        }),
      ),
    subscribe: onDataChanged,
  };
}

// INVENTORY ---------------------------------------------------------------------------------------

const REASONS: Record<string, string> = {
  sale: "Sale",
  void: "Void",
  refund: "Refund",
  delivery: "Delivery",
  count: "Manual count correction",
  damage: "Damaged",
  correction: "Other",
  import: "Import",
  initial: "Initial stock",
};
const SOURCES: Record<string, string> = {
  sale: "Checkout",
  void: "Void",
  refund: "Refund",
  import: "Import",
};

const barcodeOwner = (state: State, code: string, except: string) =>
  code
    ? state.products.find(
        (entry) =>
          onSale(entry) && entry.id !== except && barcodeForms(code).includes(entry.barcode),
      )
    : undefined;

function createInventory(): InventoryRepository {
  const historyRow = (state: State, entry: State["movements"][number]) => ({
    adjustment: entry.delta,
    previousStock: Number((entry.after - entry.delta).toFixed(3)),
    stockAfter: entry.after,
    reason: [REASONS[entry.reason] ?? entry.reason, entry.note].filter(Boolean).join(" · "),
    date: entry.at,
    reference: entry.saleId ?? "",
    product: state.products.find((product) => product.id === entry.productId)?.name ?? "",
    source: SOURCES[entry.reason] ?? "Inventory",
  });
  return {
    load: () =>
      asAnyone((user) => {
        const state = read();
        const owner = user.role === "owner";
        const products = productsOnSale(state);
        return ok({
          products: products.map((product) => ({
            id: product.id,
            name: product.name,
            category: categoryName(state, product.categoryId),
            unit: product.unit,
            price: product.price,
            costPrice: owner ? product.cost : null,
            stock: owner ? product.stock : 0,
            barcode: product.barcode,
            restockMin: product.restockMin,
            expiryDate: product.expiryDate,
          })),
          categories: inUse(state).map(({ name, icon }) => ({ name, iconId: icon })),
          lowStockThreshold: state.store.lowStockThreshold,
          ...(owner ? { productLimit: { products: products.length, limit: PRODUCT_LIMIT } } : {}),
        });
      }),
    saveProduct: (product) =>
      asOwner(() =>
        write((state) => {
          const name = product.name.trim();
          const barcode = product.barcode.trim();
          const old = state.products.find((entry) => entry.id === product.id);
          if (old && !onSale(old)) throw new Refused(WHAT_CHANGED, "not-found");
          const twin = barcodeOwner(state, barcode, product.id);
          if (twin) throw new Refused(`This barcode is already used by ${twin.name}.`);
          if (
            state.products.some(
              (entry) => onSale(entry) && entry.id !== product.id && sameName(entry.name, name),
            )
          ) {
            throw new Refused(DUPLICATE);
          }
          if (old && old.unit !== product.unit) {
            throw new Refused(
              "A product's unit cannot change once it exists. Add a new product instead.",
            );
          }
          let category = inUse(state).find((entry) => sameName(entry.name, product.category));
          if (!category) {
            category = { id: newId(), name: product.category.trim() || "Others", icon: "bread" };
            state.categories.push(category);
          }
          const values = {
            name,
            categoryId: category.id,
            unit: product.unit,
            price: product.price,
            cost: product.costPrice,
            barcode,
            restockMin: product.restockMin,
            expiryDate: product.expiryDate,
          };
          if (old) {
            Object.assign(old, values);
            return;
          }
          checkProductRoom(state);
          const added: StoredProduct = { id: product.id || newId(), stock: 0, ...values };
          state.products.push(added);
          if (product.stock > 0) moveStock(state, added, product.stock, "initial");
        }),
      ),
    adjustStock: (id, delta, reason, note) =>
      asOwner(() =>
        write((state) => {
          const product = find(state.products.filter(onSale), id);
          if (product.stock + delta < 0) throw new Refused("There is not enough stock.");
          moveStock(state, product, delta, reason, note.trim());
        }),
      ),
    archive: (id) =>
      asOwner(() =>
        write((state) => {
          find(state.products, id).archivedAt = now();
        }),
      ),
    addCategory: ({ name, iconId }) =>
      asOwner(() =>
        write((state) => {
          if (inUse(state).some((entry) => sameName(entry.name, name))) {
            throw new Refused(DUPLICATE);
          }
          state.categories.push({ id: newId(), name: name.trim(), icon: iconId });
        }),
      ),
    history: (id) =>
      asOwner(() => {
        const state = read();
        return ok(
          state.movements
            .filter((entry) => entry.productId === id)
            .slice(-20)
            .reverse()
            .map((entry) => historyRow(state, entry)),
        );
      }),
    allHistory: () =>
      asOwner(() => {
        const state = read();
        return ok(state.movements.map((entry) => historyRow(state, entry)));
      }),
    subscribe: onDataChanged,
  };
}

// SETTINGS ----------------------------------------------------------------------------------------

/** Ends a preview: change() then keeps nothing. */
class Preview<T> extends Error {
  readonly value: T;
  constructor(value: T) {
    super("preview");
    this.value = value;
  }
}
function previewOr<T>(dryRun: (value: T) => boolean, work: (state: State) => T): ReadResult<T> {
  try {
    return changed((state) => {
      const value = work(state);
      if (dryRun(value)) throw new Preview(value);
      return value;
    });
  } catch (error) {
    if (error instanceof Preview) return ok(error.value as T);
    throw error;
  }
}

function createSettings(): SettingsRepository {
  const device = createDeviceSettings(localStorage);
  const changes = createNotifier();
  // A change that the top of the page or another part of this page shows.
  const andTell = async (work: (state: State) => void) => {
    const done = await asOwner(() => write(work));
    if (done.ok) changes.notify();
    return done;
  };
  return {
    load: () =>
      asAnyone(() => {
        const state = read();
        return ok({
          store: { ...state.store },
          device: device.get(),
          categories: inUse(state).map(({ id, name, icon }) => ({
            id,
            name,
            iconId: icon,
            products: state.products.filter((entry) => onSale(entry) && entry.categoryId === id)
              .length,
          })),
        });
      }),
    async brand() {
      const { timezone, dateFormat } = read().store;
      return ok({ timezone, dateFormat, ...device.get() });
    },
    device: device.get,
    saveStore: (update) =>
      andTell((state) => {
        Object.assign(state.store, update);
      }),
    async saveDevice(update) {
      const result = device.save(update);
      if (result.ok) changes.notify();
      return result;
    },
    renameCategory: (id, name) =>
      andTell((state) => {
        if (inUse(state).some((entry) => entry.id !== id && sameName(entry.name, name))) {
          throw new Refused(DUPLICATE);
        }
        find(state.categories, id).name = name.trim();
      }),
    setCategoryIcon: (id, iconId) =>
      andTell((state) => {
        find(state.categories, id).icon = iconId;
      }),
    reorderCategories: (ids) =>
      andTell((state) => {
        const listed = inUse(state);
        if (ids.length !== listed.length || !listed.every((entry) => ids.includes(entry.id))) {
          throw new Refused("The category list changed. Reload and try again.");
        }
        const others = state.categories.filter((entry) => !ids.includes(entry.id));
        state.categories = [...ids.map((id) => find(state.categories, id)), ...others];
      }),
    deleteCategory: (id, moveTo) =>
      andTell((state) => {
        const category = find(state.categories, id);
        const inside = state.products.filter((entry) => onSale(entry) && entry.categoryId === id);
        if (inside.length && !moveTo) {
          throw new Refused("Move this category's products to another category first.");
        }
        if (moveTo && (moveTo === id || !inUse(state).some((entry) => entry.id === moveTo))) {
          throw new Refused("Choose another category to move the products to.");
        }
        for (const product of inside) product.categoryId = moveTo ?? id;
        category.archivedAt = now();
      }),
    renameRegister: (id, name) =>
      andTell((state) => {
        if (state.registers.some((entry) => entry.id !== id && sameName(entry.name, name))) {
          throw new Refused(DUPLICATE);
        }
        find(state.registers, id).name = name.trim();
      }),
    importOldApp: (section, rows, dryRun) =>
      asOwner((user) =>
        previewOr<ImportSectionResult>(
          () => dryRun,
          (state) => importRows(state, section, rows, user.username),
        ),
      ),
    importOldProducts: (categories, products, dryRun) =>
      asOwner((user) =>
        previewOr<ProductsImport | null>(
          (done) => dryRun || Boolean(done?.over),
          (state) => {
            const before = state.products.filter(onSale).length;
            const added = {
              categories: importRows(state, "categories", categories, user.username),
              products: importRows(state, "products", products, user.username, false),
            };
            const after = state.products.filter(onSale).length;
            return {
              ...added,
              over:
                after > PRODUCT_LIMIT && after > before
                  ? {
                      limit: PRODUCT_LIMIT,
                      added: after - before,
                      left: Math.max(PRODUCT_LIMIT - before, 0),
                    }
                  : null,
            };
          },
        ),
      ),
    subscribe(listener) {
      const stopHere = changes.subscribe(listener);
      const stopOthers = onDataChanged(listener);
      return () => {
        stopHere();
        stopOthers();
      };
    },
  };
}

// ARCHIVE -----------------------------------------------------------------------------------------

function createArchive(): ArchiveRepository {
  const listOf = (state: State, kind: ArchiveKind) =>
    kind === "customer"
      ? state.customers
      : kind === "product"
        ? state.products
        : state.categories;
  const archived = (state: State, kind: ArchiveKind): ArchivedItem[] =>
    listOf(state, kind)
      .filter((entry) => entry.archivedAt && !entry.removed)
      .map((entry) => ({
        kind,
        id: entry.id,
        name: entry.name,
        detail:
          "phone" in entry
            ? entry.phone
            : "categoryId" in entry
              ? categoryName(state, entry.categoryId)
              : "",
        archivedAt: entry.archivedAt ?? "",
      }))
      .sort((a, b) => b.archivedAt.localeCompare(a.archivedAt));
  const taken = (name: string) =>
    new Refused(
      `Something named ${name} is in use now. Rename one of them, then restore this one.`,
    );
  const inArchive = (state: State, kind: ArchiveKind, id: string) => {
    if (!archived(state, kind).some((entry) => entry.id === id)) {
      throw new Refused("This is no longer in the Archive. Refresh the page.", "not-found");
    }
  };
  const restoreCategory = (state: State, id: string) => {
    const category = find(state.categories, id);
    if (!category.archivedAt) return false;
    if (inUse(state).some((entry) => sameName(entry.name, category.name))) {
      throw taken(category.name);
    }
    delete category.archivedAt;
    delete category.removed;
    return true;
  };
  return {
    list: () =>
      asOwner(() => {
        const state = read();
        return ok({
          customers: archived(state, "customer"),
          products: archived(state, "product"),
          categories: archived(state, "category"),
        });
      }),
    restore: (kind, id) =>
      asOwner(() =>
        changed((state) => {
          inArchive(state, kind, id);
          if (kind === "category") {
            restoreCategory(state, id);
            return { categoryRestored: false };
          }
          if (kind === "customer") {
            const customer = find(state.customers, id);
            delete customer.archivedAt;
            if (customer.points) {
              customer.ledger.push({
                kind: "correction",
                delta: -customer.points,
                earned: 0,
                at: now(),
              });
              customer.points = 0;
            }
            return { categoryRestored: false };
          }
          const product = find(state.products, id);
          if (state.products.some((entry) => onSale(entry) && sameName(entry.name, product.name))) {
            throw taken(product.name);
          }
          if (barcodeOwner(state, product.barcode, id)) {
            throw new Refused(
              `Another product uses barcode ${product.barcode} now. Change one of them, then restore this one.`,
            );
          }
          checkProductRoom(state);
          delete product.archivedAt;
          return { categoryRestored: restoreCategory(state, product.categoryId) };
        }),
      ),
    deleteForever: (kind, id, confirmName) =>
      asOwner(() =>
        changed((state): DeleteOutcome => {
          inArchive(state, kind, id);
          const item = find<{ id: string; name: string }>(listOf(state, kind), id);
          if (!sameName(item.name, confirmName)) {
            throw new Refused(
              "The name you typed does not match. Type it exactly to confirm.",
            );
          }
          if (kind === "customer") {
            if (!state.sales.some((sale) => sale.customerId === id)) {
              state.customers = state.customers.filter((entry) => entry.id !== id);
              return "deleted";
            }
            const customer = find(state.customers, id);
            delete customer.usb;
            delete customer.nfc;
            Object.assign(customer, {
              name: "Removed customer",
              phone: "",
              points: 0,
              active: false,
              removed: true,
            });
            return "anonymized";
          }
          if (kind === "product") {
            const used =
              state.sales.some((sale) => sale.items.some((entry) => entry.productId === id)) ||
              state.movements.some((entry) => entry.productId === id);
            if (used) {
              find(state.products, id).removed = true;
              return "hidden";
            }
            state.products = state.products.filter((entry) => entry.id !== id);
            return "deleted";
          }
          if (state.products.some((entry) => entry.categoryId === id)) {
            find(state.categories, id).removed = true;
            return "hidden";
          }
          state.categories = state.categories.filter((entry) => entry.id !== id);
          return "deleted";
        }),
      ),
    findArchived: (kind, name) =>
      asOwner(() => ok(archived(read(), kind).find((item) => sameName(item.name, name)) ?? null)),
  };
}

export function createDemoRepositories(): Repositories {
  return {
    auth: createAuth(),
    staff: createStaff(),
    reports: createReports(),
    suki: createSuki(),
    inventory: createInventory(),
    settings: createSettings(),
    checkout: createCheckout(),
    archive: createArchive(),
  };
}
