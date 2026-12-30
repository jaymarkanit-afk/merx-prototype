import checkoutCss from "../../../css/checkout.css?inline";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import logo from "../../../Icons/grocery-store.png";
import { AppShell } from "../../app/AppShell";
import { STORE } from "../../config/store";
import { useAuth } from "../../app/auth";
import { useCameraScanner } from "../../app/cameraScanner";
import { useOfflineStatus } from "../../app/offline";
import { cardOwners, useCardReader } from "../../app/cards/useCardReader";
import { ConfirmDialog, type ConfirmQuestion } from "../../app/ConfirmDialog";
import { FormDialog } from "../../app/FormDialog";
import { OptionalPart } from "../../app/OptionalPart";
import { useRepositories } from "../../app/repositories";
import { matchesSearch, startsWithSearch } from "../../domain/productSearch";
import { usePageStyle } from "../../app/usePageStyle";
import {
  cartTotal,
  centavos,
  isNonCashOverpaid,
  lineAmount,
  measure,
  measuredUnit,
  parseMeasureValue,
  floorQuantity,
  refreshCart,
  roundMoney,
  sellableStock,
  stockLimitMessage,
  tendered,
  type CartItem,
  type PaymentMethod,
} from "../../domain/checkout";
import { barcodeForms, sameBarcode } from "../../domain/barcodes";
import { formatPeso as peso } from "../../domain/money";
import {
  balance,
  canRedeem,
  cardLabels,
  displayPoints,
  maxRedeemAmount,
  usablePoints,
  type SukiCustomer,
  type SukiSettings,
} from "../../domain/suki";
import { formatQuantity, roundQuantity, unitLabel } from "../../domain/units";
import type {
  CheckoutData,
  CheckoutDraft,
  CheckoutProduct,
  OfflineReviewSale,
  Register,
} from "../../repositories";
import { categoryAccent, iconUrl } from "../inventory/icons";
import type { ScanResult } from "./scanResult";

// SCAN and the camera (2026-12-25): loaded only while the camera scanner is switched on. The page
// gives it one function that takes the number, and works without it.
const CheckoutScanner = lazy(() =>
  import("../scanner/CheckoutScanner").then((module) => ({ default: module.CheckoutScanner })),
);

type Vars = CSSProperties & Record<`--${string}`, string>;
type Toast = { id: number; message: string; type: "error" | "success" };
type Measuring = {
  product: CheckoutProduct;
  editId: string | null;
  mode: "quantity" | "amount";
  value: string;
};
type ShiftCashDialog = {
  mode: "open" | "close";
  value: string;
  registerId?: string;
  error: string;
  saving: boolean;
};

const MAX_HELD_CARTS = 10;
const NEW_REGISTER = "new";
const NFC_TEXT = "Tap the customer's NFC card to apply rewards.";
const SCANNER_HELP = "Click the search box, then scan. Press Enter if your scanner does not.";
const OUT_OF_STOCK = "This product is out of stock and cannot be sold.";
const METHODS: PaymentMethod[] = ["cash", "card", "gcash", "split"];

/** The old restoreCheckoutDraft(): a saved cart at today's prices and stock. */
function draftItems(draft: CheckoutDraft, products: CheckoutProduct[]) {
  let adjusted = 0;
  const items: CartItem[] = [];
  for (const saved of draft.items) {
    const product = products.find((entry) =>
      saved.productId ? entry.id === saved.productId : entry.name === saved.name,
    );
    if (!product) {
      adjusted += 1;
      continue;
    }
    const unit = product.unit;
    const stock = Math.max(0, sellableStock(product));
    let quantity: number;
    let inputValue = saved.inputValue ?? "";
    if (saved.amountMode) {
      const exact = saved.lineTotal !== undefined;
      const amount = exact ? Number(saved.lineTotal) : parseMeasureValue(saved.inputValue);
      const samePrice = product.price === Number(saved.priceAtSave);
      if (amount === null || product.price <= 0) quantity = 0;
      else if (exact && samePrice) quantity = roundQuantity(Number(saved.quantity), unit);
      else quantity = floorQuantity(amount / product.price, unit);
      inputValue = amount === null ? "" : String(amount);
    } else {
      quantity = roundQuantity(Number(saved.quantity), unit);
    }
    const clamped = Math.min(quantity, stock);
    if (
      clamped <= 0 ||
      clamped !== quantity ||
      unit !== saved.unit ||
      product.price !== Number(saved.priceAtSave)
    )
      adjusted += 1;
    if (clamped <= 0) continue;
    items.push({
      productId: product.id,
      name: product.name,
      price: product.price,
      quantity: clamped,
      unit,
      amountMode: Boolean(saved.amountMode),
      inputValue,
      lineTotal: roundMoney(
        saved.amountMode && clamped === quantity
          ? Number(inputValue || 0)
          : clamped * product.price,
      ),
    });
  }
  return { items, adjusted };
}

export function CheckoutPage() {
  usePageStyle("checkout-page", checkoutCss);
  const { checkout, suki: sukiRepo, settings } = useRepositories();
  const { state } = useAuth();
  const { online, queue, syncing, error: offlineError, markOffline } = useOfflineStatus();
  const owner = state?.status === "signed-in" && state.user.role === "owner";
  const deviceStore = checkout.device;
  const [data, setData] = useState<CheckoutData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reviewSales, setReviewSales] = useState<OfflineReviewSale[]>([]);
  const [customers, setCustomers] = useState<SukiCustomer[]>([]);
  const [rules, setRules] = useState<SukiSettings | null>(null);
  const [device, setDevice] = useState({ registerId: "", registerName: "REGISTER 01" });
  // The register chooser, open while a shift waits for this device to pick its register.
  // A register with someone else's shift open cannot be picked; an owner may close that shift.
  const [choosing, setChoosing] = useState<{
    registers: Register[];
    picked: string;
    answer: (register: Register | null) => void;
    countedCash: string;
    closing: boolean;
    error: string;
  } | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState({ text: SCANNER_HELP, error: false });
  const [measuring, setMeasuring] = useState<Measuring | null>(null);
  const [amountGiven, setAmountGiven] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [cardGiven, setCardGiven] = useState("0");
  const [rewardAmount, setRewardAmount] = useState("0");
  const [selectedSukiId, setSelectedSukiId] = useState("");
  // How the customer was chosen. A reward needs their card, or the owner choosing them.
  const [sukiBy, setSukiBy] = useState<"card" | "owner" | "">("");
  const [scanText, setScanText] = useState({ text: NFC_TEXT, error: false });
  const [scanButton, setScanButton] = useState("Tap Suki's Card");
  const [waiting, setWaiting] = useState(false);
  const [unknownCard, setUnknownCard] = useState("");
  const [attachTo, setAttachTo] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [draftSaved, setDraftSaved] = useState({ key: "", ok: true });
  const [favorites, setFavorites] = useState<string[]>(() => deviceStore.readList("favorites"));
  const [recent, setRecent] = useState<string[]>(() => deviceStore.readList("recent"));
  // The RECENT bar is drawn with the products, on load and after a sale, as the old page did.
  const [recentShown, setRecentShown] = useState<string[]>(() => deviceStore.readList("recent"));
  const [question, setQuestion] = useState<{
    question: ConfirmQuestion;
    answer: (yes: boolean) => void;
  } | null>(null);
  const [shiftCashDialog, setShiftCashDialog] = useState<ShiftCashDialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => new Date());
  const search = useRef<HTMLInputElement>(null);
  const measureInput = useRef<HTMLInputElement>(null);
  const measureReturn = useRef<HTMLElement | null>(null);
  const closeConfirm = useRef<HTMLButtonElement>(null);
  const restored = useRef(false);
  const saleId = useRef<string | null>(null);
  const toastId = useRef(0);
  const camera = useCameraScanner();
  const cancelRef = useRef<() => void>(() => undefined);

  const toast = useCallback((message: string, type: Toast["type"] = "error") => {
    toastId.current += 1;
    const id = toastId.current;
    setToasts((list) => [...list, { id, message, type }]);
    window.setTimeout(() => setToasts((list) => list.filter((entry) => entry.id !== id)), 4000);
  }, []);

  const ask = (next: ConfirmQuestion) =>
    new Promise<boolean>((resolve) => {
      setQuestion({
        question: next,
        answer: (yes) => {
          setQuestion(null);
          resolve(yes);
        },
      });
    });

  // Puts a saved cart, its customer and its payment on the page.
  function applyDraft(draft: CheckoutDraft, products: CheckoutProduct[]) {
    const { items, adjusted } = draftItems(draft, products);
    setCart(items);
    // A cashier's customer comes back only if their card chose them.
    const byCard = draft.sukiByCard === true;
    setSelectedSukiId(byCard || owner ? draft.selectedSukiId || "" : "");
    setSukiBy(draft.selectedSukiId ? (byCard ? "card" : owner ? "owner" : "") : "");
    setRewardAmount(draft.rewardAmount || "0");
    setAmountGiven(draft.amountGiven || "");
    setCardGiven(draft.cardGiven || "0");
    setMethod(METHODS.includes(draft.paymentMethod) ? draft.paymentMethod : "cash");
    return { items, adjusted };
  }

  const applyDraftRef = useRef(applyDraft);
  useEffect(() => {
    applyDraftRef.current = applyDraft;
  });

  // LOADING ------------------------------------------------------------------------------------
  const loadSuki = useCallback(async () => {
    const result = await sukiRepo.load();
    if (!result.ok) return;
    setRules(result.value.settings);
    setCustomers(result.value.customers);
  }, [sukiRepo]);

  const loadOfflineReviews = useCallback(async () => {
    if (!owner || !online) return;
    const result = await checkout.offlineReviews();
    if (result.ok) setReviewSales(result.value);
    else toast(result.message);
  }, [checkout, online, owner, toast]);

  async function markOfflineReviewed(saleId: string) {
    const result = await checkout.markOfflineReviewed(saleId);
    if (!result.ok) {
      toast(result.message);
      return;
    }
    await loadOfflineReviews();
  }

  const reload = useCallback(async () => {
    const result = await checkout.load();
    if (!result.ok) {
      setLoadError(result.message);
      return null;
    }
    setLoadError(null);
    setData(result.value);
    setRecentShown(deviceStore.readList("recent"));
    return result.value;
  }, [checkout, deviceStore]);

  useEffect(() => {
    if (!owner || !online) return;
    let active = true;
    void checkout.offlineReviews().then((result) => {
      if (!active) return;
      if (result.ok) setReviewSales(result.value);
      else toast(result.message);
    });
    return () => {
      active = false;
    };
  }, [checkout, online, owner, toast, queue.length, syncing]);

  useEffect(() => {
    let live = true;
    void Promise.all([checkout.load(), settings.brand()]).then(([result, brand]) => {
      if (!live) return;
      if (brand.ok)
        setDevice({ registerId: brand.value.registerId, registerName: brand.value.registerName });
      if (!result.ok) {
        setLoadError(result.message);
        return;
      }
      setData(result.value);
      // The old restoreCheckoutDraft(): the cart this device was working on, at today's prices.
      const draft = deviceStore.readDraft();
      if (draft) {
        const { adjusted } = applyDraftRef.current(draft, result.value.products);
        if (adjusted)
          toast(
            `${adjusted} item${adjusted === 1 ? "" : "s"} were adjusted because stock or prices changed.`,
          );
      }
      restored.current = true;
    });
    void sukiRepo.load().then((result) => {
      if (!live || !result.ok) return;
      setRules(result.value.settings);
      setCustomers(result.value.customers);
    });
    return () => {
      live = false;
    };
  }, [checkout, settings, sukiRepo, deviceStore, toast, owner]);

  // Another till or page changed products: the cart follows, as the old page did.
  useEffect(
    () =>
      checkout.subscribe(() => {
        void reload().then((fresh) => {
          if (!fresh) return;
          setCart((items) => {
            const ids = new Set(fresh.products.map((product) => product.id));
            const kept = items.filter((item) => ids.has(item.productId));
            if (kept.length !== items.length)
              toast("The product list changed. Removed unavailable items from the cart.");
            return kept.map((item) => ({
              ...item,
              name:
                fresh.products.find((product) => product.id === item.productId)?.name ?? item.name,
            }));
          });
        });
      }),
    [checkout, reload, toast],
  );

  const products = useMemo(() => data?.products ?? [], [data]);

  // The old storage listener: another tab of this browser saved a different cart, so this tab
  // follows it. Never while a sale is being saved, and never to an empty cart over this one.
  const latest = useRef({ busy, cart, products });
  useEffect(() => {
    latest.current = { busy, cart, products };
  });
  useEffect(
    () =>
      deviceStore.onDraftChanged(() => {
        const { busy: saving, cart: mine, products: list } = latest.current;
        const draft = deviceStore.readDraft();
        if (saving || !draft || !list.length) return;
        const { items } = draftItems(draft, list);
        const lines = (entries: CartItem[]) =>
          JSON.stringify(entries.map((item) => [item.productId, item.quantity, lineAmount(item)]));
        if (!items.length && mine.length) return;
        if (lines(items) === lines(mine)) return;
        applyDraftRef.current(draft, list);
        // The cashier was confirming a different cart.
        setConfirming(false);
        toast("Cart updated in another tab.", "success");
      }),
    [deviceStore, toast],
  );
  const activeCustomers = customers.filter((customer) => customer.active);
  const withoutCard = customers
    .filter((customer) => !customer.cardCode)
    .sort((a, b) => a.name.localeCompare(b.name));
  const block = data?.blockOutOfStockSales !== false;
  const sukiOn = rules?.enabled === true;

  // PAYMENT ------------------------------------------------------------------------------------
  const total = cartTotal(cart);
  const suki =
    customers.find((customer) => customer.id === selectedSukiId && customer.active) ?? null;
  const points = suki && rules ? usablePoints(suki, rules) : 0;
  const mayRedeem = sukiBy === "card" || owner;
  const redeemable =
    online &&
    mayRedeem &&
    Boolean(suki && rules) &&
    canRedeem(points, rules as SukiSettings) &&
    maxRedeemAmount(points, total, rules as SukiSettings) > 0;
  const requested = Number(rewardAmount || 0);
  const rewardUsed =
    online &&
    mayRedeem &&
    suki &&
    rules &&
    canRedeem(points, rules) &&
    Number.isFinite(requested) &&
    requested >= 0
      ? roundMoney(Math.min(requested, maxRedeemAmount(points, total, rules)))
      : 0;
  const cashRequired = Math.max(total - rewardUsed, 0);
  const paid = Number(amountGiven);
  const card = Number(cardGiven);
  const validCash = Number.isFinite(paid) && paid >= 0;
  const validCard = Number.isFinite(card) && card >= 0;
  const received = method === "split" ? paid + card : paid;
  const validPayment = amountGiven !== "" && validCash && validCard && received >= 0;
  const overpaid = validPayment && isNonCashOverpaid(method, paid, card, cashRequired);
  const change =
    validPayment && !overpaid ? Math.max(centavos(received) - centavos(cashRequired), 0) / 100 : 0;
  const insufficient = validPayment && centavos(received) < centavos(cashRequired);
  const invalidPayment = amountGiven !== "" && (!validCash || !validCard);
  const paymentError = insufficient
    ? `Need ${peso(cashRequired)} cash after rewards.`
    : invalidPayment
      ? "Enter a valid cash amount."
      : overpaid
        ? "Card and GCash payments cannot be more than the amount due."
        : "";
  const sellDisabled =
    !cart.length ||
    insufficient ||
    invalidPayment ||
    overpaid ||
    !validPayment ||
    busy ||
    (!online && (method !== "cash" || rewardUsed > 0));

  // DRAFT --------------------------------------------------------------------------------------
  const draftKey = JSON.stringify([
    cart,
    selectedSukiId,
    sukiBy,
    rewardAmount,
    method,
    amountGiven,
    cardGiven,
  ]);
  useEffect(() => {
    if (!restored.current) return;
    const timer = window.setTimeout(() => {
      const draft: CheckoutDraft | null = cart.length
        ? {
            version: 1,
            updatedAt: new Date().toISOString(),
            items: cart.map((item) => ({
              productId: item.productId,
              name: item.name,
              priceAtSave: Number(item.price),
              quantity: item.quantity,
              lineTotal: item.lineTotal,
              unit: item.unit || "piece",
              amountMode: Boolean(item.amountMode),
              inputValue: item.inputValue ?? "",
            })),
            selectedSukiId,
            sukiByCard: sukiBy === "card",
            rewardAmount,
            paymentMethod: method,
            amountGiven,
            cardGiven,
          }
        : null;
      const result = deviceStore.saveDraft(draft);
      setDraftSaved({ key: draftKey, ok: result.ok });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    cart,
    selectedSukiId,
    sukiBy,
    rewardAmount,
    method,
    amountGiven,
    cardGiven,
    deviceStore,
    draftKey,
  ]);
  // "Saving..." until this cart is saved, as the old page.
  const draftStatus =
    draftSaved.key === draftKey
      ? draftSaved.ok
        ? { text: cart.length ? "Draft saved" : "", error: false }
        : { text: "Could not save draft", error: true }
      : { text: cart.length ? "Saving..." : "", error: false };

  // SUKI CARDS ---------------------------------------------------------------------------------
  function selectByCard(customer: SukiCustomer) {
    setSelectedSukiId(customer.id);
    setSukiBy("card");
    setRewardAmount("0");
    setUnknownCard("");
    setScanButton("Suki Card Selected");
    setScanText({ text: `${customer.name} selected.`, error: false });
  }
  // The next customer starts with nobody selected.
  function clearCustomer() {
    setSelectedSukiId("");
    setSukiBy("");
    setUnknownCard("");
    setScanButton("Tap Suki's Card");
    setScanText({ text: NFC_TEXT, error: false });
  }
  // A USB card does what a phone tap does. At Checkout only a registered card gets here: any
  // other code is a barcode.
  const cards = useCardReader(customers, (_code, customer) => {
    if (customer && rules?.enabled) selectByCard(customer);
  });
  useEffect(() => {
    // Without Web NFC the page can only say what the USB reader last did.
    if (cards.nfc) return;
    cards.reader.onStatus(({ title, help }) =>
      setScanText((current) =>
        current.text.endsWith(" selected.") ? current : { text: `${title}. ${help}`, error: false },
      ),
    );
  }, [cards.nfc, cards.reader]);

  async function scanCard() {
    if (!cards.nfc) {
      setUnknownCard("");
      setWaiting(true);
      setScanButton("Waiting...");
      setScanText({ text: "Waiting for a card. Tap it on the reader now.", error: false });
      const cancelled = { value: false };
      cancelRef.current = () => {
        cancelled.value = true;
        cards.reader.cancelCapture();
      };
      const code = await cards.reader.arm();
      setWaiting(false);
      setScanButton("Tap Suki's Card");
      if (!code) {
        setScanText({
          text: cancelled.value ? "Cancelled." : "No card was read. Press the button to try again.",
          error: false,
        });
        return;
      }
      const owners = cardOwners(customers, code);
      const found = owners.length === 1 ? owners[0] : undefined;
      if (found) {
        selectByCard(found);
        return;
      }
      setUnknownCard(code);
      setAttachTo(withoutCard[0]?.id ?? "");
      setScanText({ text: `Card ${code}`, error: false });
      return;
    }
    setScanButton("Scanning...");
    setScanText({ text: "Hold the Suki card near the back of your phone.", error: false });
    await cards.scanNfc(
      (nfcId) => {
        const found = customers.find((customer) => customer.nfcId === nfcId);
        if (!found) {
          setSelectedSukiId("");
          setSukiBy("");
          setScanButton("Tap Suki's Card");
          setScanText({ text: "No Suki found for this card.", error: true });
          toast("No Suki found for this card.");
          return;
        }
        selectByCard(found);
        setScanText({ text: "Suki card detected.", error: false });
      },
      (message) => {
        setScanButton("Tap Suki's Card");
        setScanText({ text: message, error: true });
      },
    );
  }

  async function attachCard() {
    const result = await sukiRepo.addCard(attachTo, unknownCard, "usb");
    if (!result.ok) {
      toast(result.message);
      return;
    }
    const fresh = await sukiRepo.load();
    if (!fresh.ok) return;
    setCustomers(fresh.value.customers);
    const attached = fresh.value.customers.find((customer) => customer.id === attachTo);
    if (attached) selectByCard(attached);
  }

  // CART ---------------------------------------------------------------------------------------
  function remember(productId: string) {
    const next = [productId, ...recent.filter((id) => id !== productId)].slice(0, 8);
    setRecent(next);
    const result = deviceStore.saveList("recent", next);
    if (!result.ok) toast(result.message);
  }

  /** Why this product cannot go into the cart now, or null: the same for a tap and a scan. */
  function cannotAdd(product: CheckoutProduct): string | null {
    if (!block) return null;
    if (measuredUnit(product.unit)) return sellableStock(product) <= 0 ? OUT_OF_STOCK : null;
    const quantity = cart.find((item) => item.productId === product.id)?.quantity ?? 0;
    if (quantity < sellableStock(product)) return null;
    return product.stock === 0 || product.stock === null
      ? OUT_OF_STOCK
      : `Only ${product.stock} unit${product.stock === 1 ? "" : "s"} available.`;
  }

  // `quiet`: the camera shows the message on its own sheet instead of a toast.
  function openMeasure(product: CheckoutProduct, editId: string | null = null, quiet = false) {
    if (block && sellableStock(product) <= 0) {
      if (!quiet) toast(OUT_OF_STOCK);
      setStatus({
        text: `${product.name}: no stock available.`,
        error: true,
      });
      return false;
    }
    const editing = editId ? cart.find((item) => item.productId === editId) : undefined;
    measureReturn.current = editId ? null : (document.activeElement as HTMLElement | null);
    setMeasuring({
      product,
      editId,
      mode: editing?.amountMode ? "amount" : "quantity",
      value: editing ? String(editing.inputValue || editing.quantity) : "",
    });
    window.setTimeout(() => measureInput.current?.focus(), 0);
    return true;
  }

  function closeMeasure() {
    setMeasuring(null);
    measureReturn.current?.focus();
    measureReturn.current = null;
  }

  function addProduct(product: CheckoutProduct, quiet = false): "added" | "measure" | false {
    if (measuredUnit(product.unit)) return openMeasure(product, null, quiet) ? "measure" : false;
    const existing = cart.find((item) => item.productId === product.id);
    const problem = cannotAdd(product);
    if (problem) {
      if (!quiet) toast(problem);
      setStatus({
        text: `${product.name}: no more stock available for this cart.`,
        error: true,
      });
      return false;
    }
    setCart((items) =>
      existing
        ? items.map((item) =>
            item.productId === product.id ? { ...item, quantity: item.quantity + 1 } : item,
          )
        : [
            ...items,
            { productId: product.id, name: product.name, price: product.price, quantity: 1 },
          ],
    );
    remember(product.id);
    return "added";
  }

  const measured = measuring
    ? measure(
        measuring.mode,
        measuring.value,
        measuring.product,
        measuring.editId
          ? 0
          : (cart.find((item) => item.productId === measuring.product.id)?.quantity ?? 0),
        block,
      )
    : null;

  function addMeasured() {
    if (!measuring || !measured || measured.error || measured.quantity === null) return;
    const { product, editId, mode } = measuring;
    const unit = product.unit;
    const quantity = measured.quantity;
    const lineTotal = measured.lineTotal;
    setCart((items) => {
      const existing = items.find((item) => item.productId === (editId ?? product.id));
      const item: CartItem =
        existing && !editId
          ? { ...existing }
          : {
              productId: product.id,
              name: product.name,
              price: product.price,
              quantity: 0,
              unit,
              lineTotal: 0,
            };
      if (editId) {
        item.quantity = quantity;
        item.lineTotal = lineTotal;
      } else {
        item.quantity = roundQuantity(item.quantity + quantity, unit);
        item.lineTotal = roundMoney((item.lineTotal ?? 0) + lineTotal);
      }
      item.unit = unit;
      // A line built from several additions keeps its running total, not the last entry.
      item.amountMode = mode === "amount" || (!editId && Boolean(item.amountMode));
      item.inputValue = String(item.amountMode ? item.lineTotal : item.quantity);
      const rest = items.filter((entry) => entry.productId !== item.productId);
      // A new or edited line goes last, as the old cart Map does after delete and set.
      return existing && !editId
        ? items.map((entry) => (entry.productId === item.productId ? item : entry))
        : [...rest, item];
    });
    if (!editId) remember(product.id);
    closeMeasure();
  }

  function step(productId: string, delta: 1 | -1) {
    const item = cart.find((entry) => entry.productId === productId);
    if (!item) return;
    if (delta > 0) {
      const product = products.find((entry) => entry.id === productId);
      if (!product) return;
      if (block && item.quantity >= sellableStock(product)) {
        toast(stockLimitMessage(product));
        return;
      }
    }
    setCart((items) =>
      item.quantity <= 1 && delta < 0
        ? items.filter((entry) => entry.productId !== productId)
        : items.map((entry) =>
            entry.productId === productId ? { ...entry, quantity: entry.quantity + delta } : entry,
          ),
    );
  }

  // SCANNING AND SEARCH ------------------------------------------------------------------------
  /**
   * One barcode, from a USB scanner or the camera: the same rules for both. The 12- and 13-digit
   * forms of one barcode are the same barcode (2026-12-25). `quiet`: no toast, for the camera.
   */
  function takeBarcode(barcode: string, quiet = false, fresh?: CheckoutProduct[]): ScanResult {
    // Barcodes stay text, so codes that start with zero keep it.
    const matches = (fresh ?? products).filter((product) => sameBarcode(product.barcode, barcode));
    if (matches.length !== 1) {
      const message =
        matches.length > 1
          ? "This barcode belongs to multiple products. Correct it in Inventory."
          : "This barcode is not registered. Add it to a product in Inventory.";
      setStatus({ text: message, error: true });
      return { kind: matches.length > 1 ? "many" : "unknown", message };
    }
    const product = matches[0] as CheckoutProduct;
    const problem = cannotAdd(product);
    const result = addProduct(product, quiet);
    if (!result) return { kind: "blocked", product, message: problem ?? OUT_OF_STOCK };
    if (result === "measure") {
      setStatus({
        text: `Enter the quantity or amount for ${product.name}.`,
        error: false,
      });
      return { kind: "measure", product };
    }
    const quantity = (cart.find((item) => item.productId === product.id)?.quantity ?? 0) + 1;
    setStatus({
      text: `Added ${product.name}. Quantity: ${quantity}.`,
      error: false,
    });
    return { kind: "added", product };
  }

  const scannerStopped = () => toast("The scanner stopped. You can still tap or type products.");

  // A USB scanner types the barcode into the search box, then Enter.
  function scan() {
    const barcode = query.trim();
    if (!barcode) return;
    const result = takeBarcode(barcode);
    if (result.kind !== "added" && result.kind !== "measure") {
      search.current?.select();
      return;
    }
    setQuery("");
    if (result.kind === "measure") {
      measureReturn.current = search.current;
      return;
    }
    search.current?.focus({ preventScroll: true });
  }

  const rawQuery = query.trim();
  // The 12- and 13-digit forms of a typed barcode find the same product (2026-12-25).
  const [queryBarcode = "", queryTwin = ""] = barcodeForms(rawQuery);
  const lower = rawQuery.toLowerCase();
  const groups = useMemo(() => {
    const names = [
      ...(data?.categories.map((category) => category.name) ?? []),
      ...products.map((product) => product.category),
    ].filter(
      (name, index, all) =>
        all.indexOf(name) === index && products.some((product) => product.category === name),
    );
    return names.map((name) => ({
      name,
      iconId: data?.categories.find((category) => category.name === name)?.iconId,
      products: products
        .filter((product) => product.category === name)
        .sort((a, b) => {
          const an = a.name.toLowerCase();
          const bn = b.name.toLowerCase();
          const rank = (text: string) => (lower && text.startsWith(lower) ? 0 : 1);
          return rank(an) - rank(bn) || an.localeCompare(bn);
        }),
    }));
  }, [data, products, lower]);
  const startsOrBarcode = (product: CheckoutProduct) =>
    startsWithSearch(product.name, lower) ||
    (queryBarcode !== "" &&
      (product.barcode === queryBarcode || (queryTwin !== "" && product.barcode === queryTwin)));
  const visibleCount = products.filter(
    (product) => startsOrBarcode(product) || matchesSearch(product.name, lower),
  ).length;
  // A cart line's name as people see it: with its product's size ("Coke 1L").
  const shownItem = (item: { name: string; productId?: string }) => item.name;
  const recentProducts = recentShown
    .map((id) => products.find((product) => product.id === id))
    .filter((product): product is CheckoutProduct => Boolean(product))
    .slice(0, 5);

  function toggleFavorite(id: string) {
    const next = favorites.includes(id)
      ? favorites.filter((entry) => entry !== id)
      : [...favorites, id];
    const result = deviceStore.saveList("favorites", next);
    if (!result.ok) {
      toast(result.message);
      return;
    }
    setFavorites(next);
  }

  // SHIFT ---------------------------------------------------------------------------------------
  // This device's register: the one it chose before, or one picked now. The owner may add one.
  async function deviceRegister(): Promise<string | null> {
    const list = await checkout.registers();
    if (!list.ok) {
      toast(list.message);
      return null;
    }
    const known = list.value.find((register) => register.id === device.registerId);
    if (known && !known.busyBy) return known.id;
    // Someone else left a shift open on this device's register (20261211000001): say who, and
    // let this person pick a free register instead of failing on "already has an open shift".
    if (known?.busyBy)
      toast(`${known.name} is in use by ${known.busyBy}. Choose another register.`);
    const free = list.value.find((register) => !register.busyBy);
    const chosen = await new Promise<Register | null>((answer) =>
      setChoosing({
        registers: list.value,
        picked: free?.id ?? (owner ? NEW_REGISTER : ""),
        answer,
        countedCash: "",
        closing: false,
        error: "",
      }),
    );
    if (!chosen) return null;
    const saved = await settings.saveDevice({ registerId: chosen.id, registerName: chosen.name });
    if (!saved.ok) {
      toast(saved.message);
      return null;
    }
    setDevice({ registerId: chosen.id, registerName: chosen.name });
    return chosen.id;
  }

  async function pickRegister() {
    if (!choosing) return;
    const { registers, picked, answer } = choosing;
    if (picked === NEW_REGISTER) {
      const added = await checkout.addRegister(device.registerName);
      if (!added.ok) {
        toast(added.message);
        return;
      }
      setChoosing(null);
      answer(added.value);
      return;
    }
    const register = registers.find((entry) => entry.id === picked);
    if (register?.busyBy) return;
    setChoosing(null);
    answer(register ?? null);
  }

  /** An owner closes the shift someone else left open on the picked register. */
  async function closeBusyShift() {
    if (!choosing || choosing.closing) return;
    const register = choosing.registers.find((entry) => entry.id === choosing.picked);
    if (!register?.busyShiftId) return;
    const counted = choosing.countedCash.trim() === "" ? Number.NaN : Number(choosing.countedCash);
    if (!Number.isFinite(counted) || counted < 0) {
      setChoosing({ ...choosing, error: "Enter the cash counted in the drawer." });
      return;
    }
    setChoosing({ ...choosing, closing: true, error: "" });
    const closed = await checkout.closeShift(register.busyShiftId, roundMoney(counted));
    if (!closed.ok) {
      setChoosing({ ...choosing, closing: false, error: closed.message });
      return;
    }
    const list = await checkout.registers();
    setChoosing({
      ...choosing,
      registers: list.ok
        ? list.value
        : choosing.registers.map((entry) =>
            entry.id === register.id ? { ...entry, busyBy: null, busyShiftId: null } : entry,
          ),
      countedCash: "",
      closing: false,
      error: "",
    });
    toast(
      `${register.busyBy}'s shift on ${register.name} is closed. Variance: ${peso(closed.value.variance)}.`,
      "success",
    );
  }

  // The old ensureCurrentShift(): a sale with no shift open opens one with ₱0.00.
  async function ensureShift(): Promise<string | null> {
    if (data?.shift) return data.shift.id;
    if (!online) {
      toast("Offline checkout requires a shift that was already open.");
      return null;
    }
    const registerId = await deviceRegister();
    if (!registerId) return null;
    const opened = await checkout.openShift(0, registerId);
    if (!opened.ok) {
      toast(opened.message);
      return null;
    }
    toast("A new shift was opened with ₱0.00 opening cash.", "success");
    void reload();
    return opened.value.id;
  }

  async function manageShift() {
    if (!online) {
      toast("Needs internet to open or close a shift.");
      return;
    }
    const shift = data?.shift;
    if (!shift) {
      const registerId = await deviceRegister();
      if (!registerId) return;
      setShiftCashDialog({ mode: "open", value: "0", registerId, error: "", saving: false });
      return;
    }
    if (cart.length) {
      toast("Hold or complete the current cart before closing the shift.");
      return;
    }
    setShiftCashDialog({ mode: "close", value: "", error: "", saving: false });
  }

  async function submitShiftCash(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const dialog = shiftCashDialog;
    if (!dialog || dialog.saving) return;
    const amount = dialog.value.trim() === "" ? Number.NaN : Number(dialog.value);
    if (!Number.isFinite(amount) || amount < 0) {
      setShiftCashDialog({ ...dialog, error: "Enter a valid cash amount." });
      return;
    }
    setShiftCashDialog({ ...dialog, saving: true });
    if (dialog.mode === "open") {
      if (!dialog.registerId) {
        setShiftCashDialog({
          ...dialog,
          saving: false,
          error: "Choose a register before opening a shift.",
        });
        return;
      }
      const result = await checkout.openShift(roundMoney(amount), dialog.registerId);
      if (!result.ok) {
        setShiftCashDialog({ ...dialog, saving: false, error: result.message });
        return;
      }
      setShiftCashDialog(null);
      await reload();
      toast("Shift opened.", "success");
      return;
    }
    if (!data?.shift) {
      setShiftCashDialog({
        ...dialog,
        saving: false,
        error: "The open shift could not be found. Refresh Checkout and try again.",
      });
      return;
    }
    const result = await checkout.closeShift(data.shift.id, roundMoney(amount));
    if (!result.ok) {
      setShiftCashDialog({ ...dialog, saving: false, error: result.message });
      return;
    }
    setShiftCashDialog(null);
    await reload();
    toast(
      `Shift closed. Expected cash: ${peso(result.value.expected)}. Variance: ${peso(result.value.variance)}.`,
      "success",
    );
  }

  // CONFIRM AND SELL ---------------------------------------------------------------------------
  // The old stopIfCartChanged(): today's products and prices go on the cart first.
  function cartChanged() {
    const { items, changed } = refreshCart(cart, products);
    if (!changed) return false;
    setCart(items);
    setConfirming(false);
    toast("Products or prices changed. Check the cart and the new total.");
    return true;
  }

  function openConfirmation() {
    if (!cart.length || cartChanged() || sellDisabled) return;
    setConfirmError("");
    setConfirming(true);
    window.setTimeout(() => closeConfirm.current?.focus(), 0);
  }

  async function completeSale() {
    setConfirming(false);
    if (busy || cartChanged()) return;
    if (suki && !suki.active) {
      toast("This Suki customer is inactive.");
      return;
    }
    if (block) {
      for (const item of cart) {
        const product = products.find((entry) => entry.id === item.productId);
        if (product && item.quantity > sellableStock(product)) {
          toast(
            product.stock === null
              ? `${product.name} is out of stock.`
              : `Only ${formatQuantity(product.stock, product.unit)} of ${product.name} is available.`,
          );
          return;
        }
      }
    }
    setBusy(true);
    const shiftId = await ensureShift();
    if (!shiftId) {
      setBusy(false);
      return;
    }
    // The same id is sent again after a dropped connection, so the sale is never made twice.
    saleId.current ??= crypto.randomUUID();
    const result = await checkout.sell({
      id: saleId.current,
      shiftId,
      lines: cart.map((item) =>
        measuredUnit(item.unit) && item.amountMode
          ? {
              productId: item.productId,
              mode: "amount",
              value: Number(item.lineTotal),
              expectedPrice: item.price,
            }
          : {
              productId: item.productId,
              mode: "quantity",
              value: item.quantity,
              expectedPrice: item.price,
            },
      ),
      payment: tendered(method, paid, card),
      customerId: suki?.id ?? null,
      reward: rewardUsed,
    });
    setBusy(false);
    if (!result.ok) {
      if (result.reason !== "offline") saleId.current = null;
      toast(`The sale could not be saved. ${result.message}`);
      await reload();
      return;
    }
    saleId.current = null;
    const updatedOfflineData =
      result.value.queuedOffline && data
        ? {
            ...data,
            products: data.products.map((product) => {
              const sold = cart.reduce(
                (quantity, item) =>
                  item.productId === product.id ? quantity + item.quantity : quantity,
                0,
              );
              // A cashier's copy has no count to take the sale off; the server checks stock.
              return sold && product.stock !== null
                ? { ...product, stock: roundQuantity(product.stock - sold, product.unit) }
                : product;
            }),
          }
        : null;
    if (updatedOfflineData) setData(updatedOfflineData);
    const clearedDraft = deviceStore.saveDraft(null);
    if (!clearedDraft.ok) {
      toast(`Sale saved, but the saved cart could not be cleared. ${clearedDraft.message}`);
    }
    setCart([]);
    setAmountGiven("");
    setCardGiven("0");
    setMethod("cash");
    setRewardAmount("0");
    clearCustomer();
    setQuery("");
    await Promise.all([result.value.queuedOffline ? Promise.resolve() : reload(), loadSuki()]);
    setStatus({
      text: result.value.queuedOffline
        ? "Offline sale saved. It will sync when the internet returns."
        : "Sale complete. Ready to scan the next product.",
      error: false,
    });
    if (result.value.queuedOffline) {
      markOffline();
      toast("Offline sale saved to this device.", "success");
    }
    search.current?.focus({ preventScroll: true });
  }

  // HOLD AND RESUME ----------------------------------------------------------------------------
  function holdCart() {
    if (!cart.length) return;
    const held = deviceStore.readHeld();
    if (held.length >= MAX_HELD_CARTS) {
      toast(`${MAX_HELD_CARTS} carts are already held. Resume one before holding another.`);
      return;
    }
    const result = deviceStore.saveHeld([
      { id: `HOLD-${Date.now()}`, createdAt: new Date().toISOString(), items: cart },
      ...held,
    ]);
    if (!result.ok) {
      toast(result.message);
      return;
    }
    setCart([]);
    clearCustomer();
    setRewardAmount("0");
    setAmountGiven("");
    setCardGiven("0");
    toast("Cart held. Use RESUME CART to restore it.", "success");
  }

  async function resumeCart() {
    const held = deviceStore.readHeld();
    const [next, ...remaining] = held;
    if (!next) {
      toast("There are no held carts.");
      return;
    }
    if (
      cart.length &&
      !(await ask({
        title: "Replace the current cart?",
        message:
          "The held cart will take its place, and the items in the current cart will be removed.",
        details: "To keep them, hold this cart first.",
        confirmLabel: "Replace cart",
        cancelLabel: "Keep current cart",
        tone: "danger",
      }))
    )
      return;
    const result = deviceStore.saveHeld(remaining);
    if (!result.ok) {
      toast(result.message);
      return;
    }
    const items = next.items.map((item) => {
      const product = products.find((entry) =>
        item.productId ? entry.id === item.productId : entry.name === item.name,
      );
      const productId = product?.id || item.productId || item.name;
      return { ...item, productId, name: product?.name || item.name };
    });
    const refreshed = refreshCart(items, products);
    setCart(refreshed.items);
    if (refreshed.changed) {
      toast(
        `Held cart restored. ${refreshed.changed} item${refreshed.changed === 1 ? " was" : "s were"} updated because products or prices changed.`,
      );
    } else toast("Held cart restored.", "success");
  }

  // KEYS ---------------------------------------------------------------------------------------
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keys.current = (event) => {
      if (measuring) {
        if (event.key === "Escape") closeMeasure();
        return;
      }
      if (confirming && event.key === "Escape") {
        setConfirming(false);
        return;
      }
      if (event.ctrlKey && event.key.toLowerCase() === "enter") {
        event.preventDefault();
        if (!sellDisabled) openConfirmation();
      }
      if (event.key === "/" && document.activeElement !== search.current) {
        event.preventDefault();
        search.current?.focus();
      }
    };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keys.current(event);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    search.current?.focus({ preventScroll: true });
  }, []);

  const receiptDate = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        timeZone: data?.timezone ?? "Asia/Manila",
        month: "numeric",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
      }).format(now),
    [data?.timezone, now],
  );

  const unitOf = (item: CartItem) => item.unit ?? "piece";

  return (
    <AppShell active="checkout">
      <main className="workspace">
        {(!online || queue.length > 0 || offlineError) && (
          <section aria-live="polite" className="offline-status" role="status">
            <strong>
              {!online
                ? `Offline, ${queue.length} sales waiting`
                : syncing
                  ? `Syncing ${queue.length} offline sales`
                  : queue.length
                    ? `${queue.length} offline sales waiting`
                    : "Offline data could not be refreshed"}
            </strong>
            {offlineError && <p>{offlineError}</p>}
            {queue
              .filter((sale) => sale.lastError)
              .map((sale) => (
                <p key={sale.sale.id}>
                  Sale {sale.sale.id}: {sale.lastError}
                </p>
              ))}
          </section>
        )}
        <div className={`search-wrap${camera.on ? " has-scan" : ""}`}>
          <span aria-hidden="true">⌕</span>
          <input
            ref={search}
            id="search"
            type="search"
            placeholder={
              !camera.on
                ? "Search products or scan a barcode..."
                : camera.tiny
                  ? "Search..."
                  : "Search products..."
            }
            aria-label="Search products or scan a barcode"
            aria-describedby="barcodeStatus"
            name="mini-mart-product-search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event: ReactKeyboardEvent<HTMLInputElement>) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.stopPropagation();
                if (!event.repeat) scan();
              }
            }}
          />
          {camera.on && (
            <OptionalPart onFailed={scannerStopped}>
              <Suspense fallback={null}>
                <CheckoutScanner
                  ready={Boolean(data)}
                  owner={owner}
                  products={products}
                  cart={cart}
                  total={total}
                  block={block}
                  measuring={Boolean(measuring)}
                  searchBox={search}
                  takeBarcode={takeBarcode}
                  onStep={step}
                  onReload={reload}
                  onStopped={scannerStopped}
                />
              </Suspense>
            </OptionalPart>
          )}
          <p
            id="barcodeStatus"
            className={`barcode-status${status.error ? " is-error" : ""}`}
            role="status"
            aria-live="polite"
            // With SCAN, the line about a USB scanner is not shown; its messages still are.
            hidden={camera.on && status.text === SCANNER_HELP}
          >
            {status.text}
          </p>
        </div>

        {loadError && (
          <p className="payment-error" role="alert">
            {loadError}
          </p>
        )}

        <section className="products" id="products" aria-label="Products">
          {recentProducts.length > 0 && (
            <div className="checkout-recent-products">
              <span>RECENT</span>
              {recentProducts.map((product) => (
                <button
                  key={product.id}
                  type="button"
                  data-recent-product={product.id}
                  onClick={() => addProduct(product)}
                >
                  {product.name}
                </button>
              ))}
            </div>
          )}
          {groups.map((group) => {
            const isOpen = open.has(group.name);
            const toggle = () =>
              setOpen((current) => {
                const next = new Set(current);
                if (next.has(group.name)) next.delete(group.name);
                else next.add(group.name);
                return next;
              });
            return [
              <div
                key={`category-${group.name}`}
                className="checkout-category"
                // The old page hides with an inline style, which its CSS cannot override.
                style={
                  {
                    "--accent": categoryAccent(group.name),
                    display: group.products.some(startsOrBarcode) ? undefined : "none",
                  } as Vars
                }
                data-category={group.name}
                data-open={String(isOpen)}
                tabIndex={0}
                role="button"
                aria-expanded={isOpen}
                onClick={toggle}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    toggle();
                  }
                }}
              >
                <span className="category-toggle">
                  <img src={iconUrl(group.iconId)} alt="" />
                </span>
                <strong>{group.name}</strong>
                <small>{`${group.products.length} products`}</small>
                <b>＋</b>
              </div>,
              ...group.products.map((product) => {
                const match = startsOrBarcode(product) || matchesSearch(product.name, lower);
                const favorite = favorites.includes(product.id);
                const add = () => addProduct(product);
                return (
                  <article
                    key={product.id}
                    className="product"
                    style={
                      {
                        "--accent": categoryAccent(product.category),
                        display: match && (isOpen || lower.length > 0) ? undefined : "none",
                      } as Vars
                    }
                    data-category={product.category}
                    data-name={product.name}
                    data-product-id={product.id}
                    data-barcode={product.barcode}
                    data-price={product.price}
                    data-stock={product.stock ?? undefined}
                    data-unit={product.unit}
                    tabIndex={0}
                    role="button"
                    aria-label={`Add ${product.name} to cart`}
                    onClick={add}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key !== "Enter" && event.key !== " ") return;
                      event.preventDefault();
                      add();
                    }}
                  >
                    <div className="product-head">
                      <span className="product-icon">
                        <img src={iconUrl(group.iconId)} alt="" />
                      </span>
                      <span className="category">{product.category.toUpperCase()}</span>
                    </div>
                    <h2>
                      {product.name}
                      <button
                        type="button"
                        className={`product-favorite${favorite ? " is-favorite" : ""}`}
                        data-favorite={product.id}
                        aria-label={`${favorite ? "Remove from" : "Add to"} favorites`}
                        onClick={(event) => {
                          event.stopPropagation();
                          toggleFavorite(product.id);
                        }}
                      >
                        ★
                      </button>
                    </h2>
                    <p className="price">
                      {measuredUnit(product.unit)
                        ? `${peso(product.price)} / ${unitLabel(product.unit)}`
                        : peso(product.price)}
                    </p>
                    <span className="stock">
                      {product.stock === null
                        ? product.inStock
                          ? "In stock"
                          : "Out of stock"
                        : measuredUnit(product.unit)
                          ? `${formatQuantity(product.stock, product.unit)} left`
                          : `${product.stock} left`}
                    </span>
                  </article>
                );
              }),
            ];
          })}
          <div
            className="empty-results"
            id="emptyResults"
            style={{ display: visibleCount ? "none" : "block" }}
          >
            {!online && !data
              ? "No offline data yet. Connect once to download products"
              : "No products found."}
          </div>
        </section>

        <section className="receipt" aria-label="Shopping cart">
          <div className="receipt-top">
            <div className="receipt-title">▣ {STORE.name.toUpperCase()}</div>
            <div className="receipt-date" id="receiptDate">
              {receiptDate}
            </div>
          </div>
          <div
            className="cart-empty"
            id="cartEmpty"
            style={{ display: cart.length ? "none" : "grid" }}
          >
            <div className="cart-icon">
              <img src={logo} alt="Shopping cart" />
            </div>
            <div>Cart is empty</div>
          </div>
          <div
            className="cart-items"
            id="cartItems"
            style={{ display: cart.length ? "block" : "none" }}
          >
            {cart.map((item) => {
              const isMeasured = measuredUnit(item.unit);
              return (
                <div
                  key={item.productId}
                  className="cart-row"
                  data-measured={String(isMeasured)}
                  data-edit={item.productId}
                  onClick={(event) => {
                    if (!isMeasured || (event.target as HTMLElement).closest("[data-remove]"))
                      return;
                    const product = products.find((entry) => entry.id === item.productId);
                    if (product) openMeasure(product, item.productId);
                  }}
                >
                  <span>
                    {shownItem(item)}
                    <small>
                      {isMeasured
                        ? `${formatQuantity(item.quantity, unitOf(item))} x ${peso(item.price)}/${unitLabel(unitOf(item))}`
                        : `${item.quantity} x ${peso(item.price)}`}
                    </small>
                  </span>
                  <span>
                    <strong>{peso(lineAmount(item))}</strong>
                    {!isMeasured && (
                      <span
                        className="cart-quantity-controls"
                        aria-label={`Quantity for ${shownItem(item)}`}
                      >
                        <button
                          type="button"
                          className="cart-quantity-button"
                          data-decrement={item.productId}
                          aria-label={`Decrease ${shownItem(item)} quantity`}
                          onClick={() => step(item.productId, -1)}
                        >
                          −
                        </button>
                        <span className="cart-quantity">{item.quantity}</span>
                        <button
                          type="button"
                          className="cart-quantity-button"
                          data-increment={item.productId}
                          aria-label={`Increase ${shownItem(item)} quantity`}
                          onClick={() => step(item.productId, 1)}
                        >
                          +
                        </button>
                      </span>
                    )}
                    <button
                      type="button"
                      className="remove"
                      data-remove={item.productId}
                      aria-label={`Remove ${shownItem(item)}`}
                      onClick={() =>
                        setCart((items) =>
                          items.filter((entry) => entry.productId !== item.productId),
                        )
                      }
                    >
                      x
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
          <div
            className={`checkout-draft-status${draftStatus.error ? " is-error" : ""}`}
            id="checkoutDraftStatus"
            role="status"
            aria-live="polite"
          >
            {draftStatus.text}
          </div>
          <div className="total" id="total" hidden={!cart.length}>
            <span> TOTAL </span>
            <strong id="totalAmount">{peso(total)}</strong>
          </div>

          <div className="payment-panel" id="paymentPanel" hidden={!cart.length}>
            {sukiOn && (
              <div id="checkoutSukiPanel" style={{ margin: "12px 0" }}>
                <div className="checkout-suki-heading">Suki Rewards</div>
                <button
                  id="checkoutSukiScanButton"
                  className="checkout-suki-scan-button"
                  type="button"
                  disabled={waiting || scanButton === "Scanning..."}
                  onClick={() => void scanCard()}
                >
                  {scanButton}
                </button>
                <small
                  id="checkoutSukiScanStatus"
                  className={`checkout-suki-scan-status${scanText.error ? " is-error" : ""}`}
                  role="status"
                  aria-live="polite"
                >
                  {scanText.text}
                </small>
                <button
                  id="checkoutUsbCancel"
                  className="checkout-secondary-button"
                  type="button"
                  hidden={!waiting}
                  onClick={() => cancelRef.current()}
                >
                  Cancel
                </button>
                <div id="checkoutUsbUnknown" hidden={!unknownCard}>
                  <strong>Card not registered</strong>
                  <select
                    id="checkoutUsbCustomer"
                    aria-label="Attach it to"
                    value={attachTo}
                    onChange={(event) => setAttachTo(event.target.value)}
                  >
                    {withoutCard.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.name}
                      </option>
                    ))}
                  </select>
                  <button
                    id="checkoutUsbAttach"
                    className="checkout-secondary-button"
                    type="button"
                    onClick={() => void attachCard()}
                  >
                    Attach to customer
                  </button>
                </div>
                {owner && (
                  // Not on the old page: the owner may choose a customer with no card at hand.
                  <select
                    id="checkoutSukiCustomer"
                    className="checkout-payment-select"
                    aria-label="Suki customer"
                    value={suki?.id ?? ""}
                    onChange={(event) => {
                      setSelectedSukiId(event.target.value);
                      setSukiBy(event.target.value ? "owner" : "");
                      setRewardAmount("0");
                    }}
                  >
                    <option value="">No Suki customer</option>
                    {activeCustomers.map((customer) => (
                      <option key={customer.id} value={customer.id}>
                        {customer.phone ? `${customer.name} · ${customer.phone}` : customer.name}
                      </option>
                    ))}
                  </select>
                )}
                <div id="checkoutSukiInfo" style={{ marginTop: 8, fontSize: ".9rem" }}>
                  {suki && rules ? (
                    <>
                      <strong>{suki.name}</strong>
                      <br />
                      Stamps: {displayPoints(suki, rules)}/{rules.maxPoints} points
                      <br />
                      Reward balance: {peso(balance(suki, rules))}
                      <br />
                      {cardLabels(suki).join(" · ")}
                    </>
                  ) : (
                    "No Suki customer selected."
                  )}
                </div>
                <div id="checkoutRewardControls" hidden={!redeemable} style={{ marginTop: 8 }}>
                  <label htmlFor="rewardAmount" style={{ display: "block", marginBottom: 6 }}>
                    Reward amount to use
                  </label>
                  <input
                    id="rewardAmount"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    max={rules && suki ? maxRedeemAmount(points, total, rules) : undefined}
                    style={{ width: "100%", padding: 10, borderRadius: 8 }}
                    value={rewardAmount}
                    onChange={(event) => setRewardAmount(event.target.value)}
                  />
                  <small>
                    Minimum {rules?.minPointsToRedeem ?? 0} points. Maximum redeemable value is
                    shown above.
                  </small>
                </div>
              </div>
            )}

            <label htmlFor="amountGiven"> CUSTOMER GIVES </label>
            <div className="payment-input-wrap">
              <span> ₱ </span>
              <input
                id="amountGiven"
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                inputMode="decimal"
                value={amountGiven}
                onChange={(event) => setAmountGiven(event.target.value)}
              />
            </div>
            <label htmlFor="paymentMethod"> PAYMENT METHOD </label>
            <select
              id="paymentMethod"
              className="checkout-payment-select"
              value={method}
              onChange={(event) => {
                const next = event.target.value as PaymentMethod;
                if (!online && next !== "cash") return;
                setMethod(next);
                if (next !== "split") setCardGiven("0");
              }}
            >
              <option value="cash">Cash</option>
              <option value="card" disabled={!online}>
                Card
              </option>
              <option value="gcash" disabled={!online}>
                GCash
              </option>
              <option value="split" disabled={!online}>
                Split payment
              </option>
            </select>
            <div
              className="split-payment-fields"
              id="splitPaymentFields"
              hidden={method !== "split"}
            >
              <label htmlFor="cardGiven"> CARD / GCASH </label>
              <div className="payment-input-wrap">
                <span> ₱ </span>
                <input
                  id="cardGiven"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={cardGiven}
                  onChange={(event) => setCardGiven(event.target.value)}
                />
              </div>
            </div>
            <div className="change-row">
              <span> CHANGE </span>
              <strong id="changeAmount">{peso(change)}</strong>
            </div>
            <p className="payment-error" id="paymentError" hidden={!paymentError}>
              {paymentError}
            </p>
          </div>

          <div className="checkout-register-controls" aria-label="Register shift controls">
            <div>
              <div className="eyebrow">REGISTER SHIFT</div>
              <p>Record the cash in the drawer before selling.</p>
            </div>
            <button
              className="checkout-shift-button"
              id="shiftButton"
              type="button"
              disabled={!data || !online}
              onClick={() => void manageShift()}
            >
              {data?.shift ? "CLOSE SHIFT" : "OPEN SHIFT"}
            </button>
          </div>

          {owner && online && (
            <section aria-labelledby="offlineReviewTitle" className="offline-review-list">
              <h2 id="offlineReviewTitle">Offline sales to review</h2>
              {reviewSales.length === 0 ? (
                <p>No offline sales need review.</p>
              ) : (
                <ul>
                  {reviewSales.map((sale) => (
                    <li key={sale.id}>
                      <strong>
                        {sale.receiptNo === null ? "Sale" : `Receipt #${sale.receiptNo}`} ·{" "}
                        {peso(sale.totalDue)}
                      </strong>
                      <span>
                        {sale.reviewReasons
                          .map((reason) =>
                            reason === "price_changed"
                              ? "Price changed"
                              : reason === "stock_negative"
                                ? "Stock went below zero"
                                : reason === "product_archived"
                                  ? "Product was archived"
                                  : "Suki customer inactive",
                          )
                          .join(", ")}
                      </span>
                      <button type="button" onClick={() => void markOfflineReviewed(sale.id)}>
                        Mark reviewed
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <div className="checkout-actions">
            <button
              className="checkout-secondary-button"
              id="holdCartButton"
              type="button"
              disabled={!cart.length}
              onClick={holdCart}
            >
              HOLD CART
            </button>
            <button
              className="checkout-secondary-button"
              id="resumeCartButton"
              type="button"
              onClick={() => void resumeCart()}
            >
              RESUME CART
            </button>
            <button
              className="sell-button"
              id="sellButton"
              type="button"
              disabled={sellDisabled}
              onClick={openConfirmation}
            >
              SELL
            </button>
          </div>
        </section>
      </main>

      {measuring && measured && (
        <div
          className="measure-modal"
          id="measureModal"
          onClick={(event) => {
            if (event.target === event.currentTarget) closeMeasure();
          }}
        >
          <section
            className="measure-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="measureTitle"
          >
            <div className="measure-dialog-header">
              <div>
                <div className="eyebrow">MEASURED PRODUCT</div>
                <h2 id="measureTitle">Sell by weight</h2>
                <p id="measureProductSummary">
                  {`${measuring.product.name} — ${peso(measuring.product.price)} / ${unitLabel(measuring.product.unit)}`}
                </p>
              </div>
              <button
                id="closeMeasureModal"
                className="measure-close"
                type="button"
                aria-label="Close sell by weight"
                onClick={closeMeasure}
              >
                ×
              </button>
            </div>
            <p className="measure-stock" id="measureStock">
              {measuring.product.stock === null
                ? measuring.product.inStock
                  ? "In stock"
                  : "Out of stock"
                : `${formatQuantity(measuring.product.stock, measuring.product.unit)} left`}
            </p>
            <div className="measure-mode" role="group" aria-label="Selling mode">
              {(["quantity", "amount"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={`measure-mode-button${measuring.mode === mode ? " is-active" : ""}`}
                  data-measure-mode={mode}
                  onClick={() => setMeasuring({ ...measuring, mode })}
                >
                  {mode === "quantity" ? "By weight" : "By amount"}
                </button>
              ))}
            </div>
            <label className="measure-input-label" htmlFor="measureValue" id="measureInputLabel">
              {measuring.mode === "amount" ? "Amount" : "Quantity"}
            </label>
            <div className="measure-input-wrap">
              <span id="measureInputPrefix">{measuring.mode === "amount" ? "₱" : ""}</span>
              <input
                ref={measureInput}
                id="measureValue"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={measuring.value}
                aria-invalid={Boolean(measured.error)}
                onChange={(event) => setMeasuring({ ...measuring, value: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addMeasured();
                  }
                }}
              />
              <span id="measureInputUnit">
                {measuring.mode === "amount" ? "" : unitLabel(measuring.product.unit)}
              </span>
            </div>
            <p className="measure-error" id="measureError" role="alert" hidden={!measured.error}>
              {measured.error}
            </p>
            <p
              className="measure-warning"
              id="measureWarning"
              role="status"
              hidden={!measured.warning}
            >
              {measured.warning}
            </p>
            <div className="measure-result">
              <span id="measureResultLabel">
                {measuring.mode === "amount" ? "Quantity" : "Price"}
              </span>
              <strong id="measureResult">
                {measured.quantity !== null
                  ? measuring.mode === "amount"
                    ? formatQuantity(measured.quantity, measuring.product.unit)
                    : peso(measured.lineTotal)
                  : peso(0)}
              </strong>
            </div>
            <div className="measure-quick-picks" id="measureQuickPicks">
              {(measuring.mode === "amount"
                ? [10, 20, 50, 100].map((value) => ({ label: peso(value), value }))
                : [0.25, 0.5, 0.75, 1].map((value) => ({
                    label: formatQuantity(value, measuring.product.unit),
                    value,
                  }))
              ).map((pick) => (
                <button
                  key={pick.value}
                  type="button"
                  data-measure-pick={pick.value}
                  onClick={() => setMeasuring({ ...measuring, value: String(pick.value) })}
                >
                  {pick.label}
                </button>
              ))}
            </div>
            <div className="measure-actions">
              <button
                type="button"
                className="measure-cancel"
                id="cancelMeasureModal"
                onClick={closeMeasure}
              >
                CANCEL
              </button>
              <button
                type="button"
                className="measure-add"
                id="addMeasuredToCart"
                disabled={Boolean(measured.error) || measured.quantity === null}
                onClick={addMeasured}
              >
                ADD TO CART
              </button>
            </div>
          </section>
        </div>
      )}

      {confirming && (
        <div
          className="checkout-confirm-modal"
          id="checkoutConfirmModal"
          onClick={(event) => {
            if (event.target === event.currentTarget) setConfirming(false);
          }}
        >
          <section
            className="checkout-confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkoutConfirmTitle"
          >
            <div className="checkout-confirm-heading">
              <div>
                <div className="eyebrow">CHECKOUT REVIEW</div>
                <h2 id="checkoutConfirmTitle">Confirm sale</h2>
              </div>
              <button
                ref={closeConfirm}
                className="checkout-confirm-close"
                id="closeCheckoutConfirm"
                type="button"
                aria-label="Close confirmation"
                onClick={() => setConfirming(false)}
              >
                ×
              </button>
            </div>
            <div className="checkout-confirm-items" id="checkoutConfirmItems">
              {cart.map((item) => (
                <div key={item.productId} className="checkout-confirm-item">
                  <span>
                    {shownItem(item)} <small>{`×${item.quantity}`}</small>
                  </span>
                  <strong>{peso(lineAmount(item))}</strong>
                </div>
              ))}
            </div>
            <div className="checkout-confirm-summary">
              <span>
                Subtotal <strong id="confirmSubtotal">{peso(total)}</strong>
              </span>
              <span>
                Reward used <strong id="confirmReward">{peso(rewardUsed)}</strong>
              </span>
              <span>
                Cash received <strong id="confirmCash">{peso(received)}</strong>
              </span>
              <span>
                Change{" "}
                <strong id="confirmChange">{peso(Math.max(received - cashRequired, 0))}</strong>
              </span>
            </div>
            <div className="checkout-confirm-total">
              <span>AMOUNT DUE</span>
              <strong id="confirmDue">{peso(cashRequired)}</strong>
            </div>
            <p className="checkout-confirm-error" id="checkoutConfirmError" hidden={!confirmError}>
              {confirmError}
            </p>
            <div className="checkout-confirm-actions">
              <button
                className="checkout-confirm-back"
                id="cancelCheckoutConfirm"
                type="button"
                onClick={() => setConfirming(false)}
              >
                GO BACK
              </button>
              <button
                className="checkout-confirm-complete"
                id="confirmCheckoutSale"
                type="button"
                disabled={busy}
                onClick={() => void completeSale()}
              >
                COMPLETE SALE
              </button>
            </div>
          </section>
        </div>
      )}

      {choosing && (
        <div className="checkout-confirm-modal" id="registerChooser">
          <section
            className="checkout-confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="registerChooserTitle"
          >
            <div className="checkout-confirm-heading">
              <div>
                <div className="eyebrow">REGISTER SHIFT</div>
                <h2 id="registerChooserTitle">Choose this device's register</h2>
              </div>
            </div>
            <p>Each device sells on its own register. This device keeps the one you choose.</p>
            <label htmlFor="registerChoice">Register</label>
            <select
              id="registerChoice"
              className="checkout-payment-select"
              value={choosing.picked}
              onChange={(event) => setChoosing({ ...choosing, picked: event.target.value })}
            >
              {choosing.registers.map((register) => (
                <option
                  key={register.id}
                  value={register.id}
                  disabled={Boolean(register.busyBy) && !owner}
                >
                  {register.busyBy
                    ? `${register.name} (in use by ${register.busyBy})`
                    : register.name}
                </option>
              ))}
              {owner && (
                <option value={NEW_REGISTER}>{`New register: ${device.registerName}`}</option>
              )}
            </select>
            {!choosing.registers.length && !owner && (
              <p className="checkout-confirm-error">No register is set up yet. Ask the owner.</p>
            )}
            {Boolean(choosing.registers.length) && !choosing.picked && !owner && (
              <p className="checkout-confirm-error">
                Every register is in use. Ask the owner to close a shift or add a register.
              </p>
            )}
            {(() => {
              const busy = choosing.registers.find(
                (register) => register.id === choosing.picked && register.busyBy,
              );
              if (!busy) return null;
              return (
                <div className="register-busy">
                  <p>
                    {busy.busyBy} has a shift open on {busy.name}. Close it with the cash counted in
                    the drawer, or choose another register.
                  </p>
                  <label htmlFor="busyCountedCash">Cash counted in the drawer</label>
                  <input
                    id="busyCountedCash"
                    className="checkout-payment-select"
                    inputMode="decimal"
                    value={choosing.countedCash}
                    onChange={(event) =>
                      setChoosing({ ...choosing, countedCash: event.target.value, error: "" })
                    }
                  />
                  <button
                    type="button"
                    className="checkout-confirm-back"
                    disabled={choosing.closing || !busy.busyShiftId}
                    onClick={() => void closeBusyShift()}
                  >
                    {choosing.closing ? "CLOSING…" : `CLOSE ${busy.busyBy?.toUpperCase()}'S SHIFT`}
                  </button>
                </div>
              );
            })()}
            {choosing.error && (
              <p className="checkout-confirm-error" role="alert">
                {choosing.error}
              </p>
            )}
            <div className="checkout-confirm-actions">
              <button
                className="checkout-confirm-back"
                type="button"
                onClick={() => {
                  const { answer } = choosing;
                  setChoosing(null);
                  answer(null);
                }}
              >
                CANCEL
              </button>
              <button
                className="checkout-confirm-complete"
                type="button"
                disabled={
                  !choosing.picked ||
                  Boolean(
                    choosing.registers.find((register) => register.id === choosing.picked)?.busyBy,
                  )
                }
                onClick={() => void pickRegister()}
              >
                USE THIS REGISTER
              </button>
            </div>
          </section>
        </div>
      )}
      {shiftCashDialog && (
        <FormDialog
          title={shiftCashDialog.mode === "open" ? "Open shift" : "Close shift"}
          onClose={() => setShiftCashDialog(null)}
          className="checkout-shift-form"
        >
          <form className="app-form-dialog-body" onSubmit={(event) => void submitShiftCash(event)}>
            <p>
              {shiftCashDialog.mode === "open"
                ? "Enter the starting cash in the drawer."
                : "Enter the counted cash. The system calculates expected cash from sales and returns."}
            </p>
            <label className="app-form-label" htmlFor="shiftCashAmount">
              {shiftCashDialog.mode === "open" ? "Opening cash" : "Counted closing cash"}
            </label>
            <div className="app-form-input-wrap">
              <span aria-hidden="true">₱</span>
              <input
                autoFocus
                className="app-form-input"
                id="shiftCashAmount"
                inputMode="decimal"
                min="0"
                name="amount"
                onChange={(event) =>
                  setShiftCashDialog({ ...shiftCashDialog, value: event.target.value, error: "" })
                }
                step="0.01"
                type="number"
                value={shiftCashDialog.value}
              />
            </div>
            {shiftCashDialog.error && (
              <p className="app-form-error" role="alert">
                {shiftCashDialog.error}
              </p>
            )}
            <div className="confirm-dialog-actions">
              <button
                className="confirm-dialog-button is-cancel"
                disabled={shiftCashDialog.saving}
                onClick={() => setShiftCashDialog(null)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="confirm-dialog-button is-confirm"
                disabled={shiftCashDialog.saving}
                type="submit"
              >
                {shiftCashDialog.saving
                  ? "Saving…"
                  : shiftCashDialog.mode === "open"
                    ? "Open shift"
                    : "Close shift"}
              </button>
            </div>
          </form>
        </FormDialog>
      )}
      {toasts.map((entry) => (
        <div key={entry.id} className={`checkout-toast checkout-toast-${entry.type}`} role="status">
          {entry.message}
        </div>
      ))}
      {question && <ConfirmDialog question={question.question} onAnswer={question.answer} />}
    </AppShell>
  );
}
