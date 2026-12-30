// Checkout's SCAN button and everything the camera does there (2026-12-25), apart from the page:
// the numbers it reads go to the one function Checkout gives it, the same as a USB scanner's. If
// anything here fails, the camera closes and Checkout goes on with the same cart.
import "./scanButton.css";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../app/icons";
import { OptionalPart } from "../../app/OptionalPart";
import { barcodeForms } from "../../domain/barcodes";
import {
  measuredUnit,
  sellableStock,
  stockLimitMessage,
  type CartItem,
} from "../../domain/checkout";
import { formatPeso as peso } from "../../domain/money";
import { unitLabel } from "../../domain/units";
import type { CheckoutProduct } from "../../repositories";
import type { ScanResult } from "../checkout/scanResult";
import { beep, startSound } from "./beeps";
import type { ScanView } from "./CheckoutScan";
import { LateScreen } from "./LateScreen";
import { FIRST_HINT, NEXT_HINT } from "./hints";
import type { ItemSheetProps } from "./ScanSheets";
import { useScanLayer } from "./useScanLayer";

const loadCheckoutScan = () => import("./CheckoutScan").then((module) => module.CheckoutScan);

/** How many screens deep each one is, so closing goes back past all of them. */
const DEPTH: Record<ScanView, number> = { camera: 1, form: 2, pick: 2, save: 3 };

export type CheckoutScannerProps = {
  ready: boolean;
  owner: boolean;
  products: CheckoutProduct[];
  cart: CartItem[];
  total: number;
  /** Products without stock cannot be sold. */
  block: boolean;
  /** "Sell by weight" is open. */
  measuring: boolean;
  searchBox: RefObject<HTMLInputElement | null>;
  /** The same for the camera as for a USB scanner. `fresh`: the products as they are now. */
  takeBarcode: (barcode: string, quiet: boolean, fresh?: CheckoutProduct[]) => ScanResult;
  /** The cart's own minus and plus. */
  onStep: (productId: string, delta: 1 | -1) => void;
  /** Reads the products again, after one was saved. */
  onReload: () => Promise<{ products: CheckoutProduct[] } | null>;
  /** Tells the person the scanner stopped. */
  onStopped: () => void;
};

export function CheckoutScanner({
  ready,
  owner,
  products,
  cart,
  total,
  block,
  measuring,
  searchBox,
  takeBarcode,
  onStep,
  onReload,
  onStopped,
}: CheckoutScannerProps) {
  const layer = useScanLayer<ScanView>("scanner");
  const opener = useRef<HTMLButtonElement>(null);
  const [item, setItem] = useState<{ productId: string; message: string | null } | null>(null);
  const [newCode, setNewCode] = useState<{ code: string; problem: string | null } | null>(null);
  const [check, setCheck] = useState(0);
  const [added, setAdded] = useState(false);
  // The last number: still in front of the camera, it does not count again.
  const [lastCode, setLastCode] = useState<string | null>(null);
  // A product sold by weight, while its window is open, with its line in the cart before it.
  const [weighing, setWeighing] = useState<{ productId: string; before?: CartItem } | null>(null);
  /** Something failed: nothing of the camera shows until the next tap on SCAN. */
  const [stopped, setStopped] = useState(false);
  const [wasMeasuring, setWasMeasuring] = useState(measuring);
  // Where to go once the camera is closed; SCAN otherwise.
  const leaveTo = useRef<"cart" | "search" | null>(null);
  const wasOpen = useRef(false);

  // How deep it is open now, also for work that began before.
  const depth = useRef(0);
  useLayoutEffect(() => {
    depth.current = layer.value ? DEPTH[layer.value] : 0;
  });

  /** The camera closes, the cart stays, and Checkout says so. */
  function stop() {
    if (depth.current) layer.close(depth.current);
    depth.current = 0;
    setNewCode(null);
    setWeighing(null);
    setStopped(true);
    onStopped();
  }
  /** What a tap or a number does; a failure in it stops only the scanner. */
  const safely = (work: () => void | Promise<void>) => {
    try {
      void Promise.resolve(work()).catch(stop);
    } catch {
      stop();
    }
  };

  // The window of a product sold by weight closed: the sheet shows it if it went into the cart.
  if (measuring !== wasMeasuring) {
    setWasMeasuring(measuring);
    if (!measuring && weighing) {
      setWeighing(null);
      const line = cart.find((entry) => entry.productId === weighing.productId);
      if (line && line !== weighing.before) {
        setItem({ productId: weighing.productId, message: null });
        setAdded(true);
      }
    }
  }

  const codes = useMemo(
    () => new Set(products.flatMap((product) => barcodeForms(product.barcode))),
    [products],
  );

  function open() {
    // In the tap itself, so the beeps also play on an iPhone.
    startSound();
    setStopped(false);
    setItem(null);
    setNewCode(null);
    setAdded(false);
    setLastCode(null);
    layer.open("camera");
  }

  function take(code: string, fresh?: CheckoutProduct[]) {
    setLastCode(code);
    const result = takeBarcode(code, true, fresh);
    if (!("product" in result)) {
      beep("low");
      setNewCode({ code, problem: result.kind === "many" ? result.message : null });
      return;
    }
    const productId = result.product.id;
    if (result.kind === "blocked") {
      beep("low");
      setItem({ productId, message: result.message });
      return;
    }
    beep("good");
    setCheck((count) => count + 1);
    if (result.kind === "measure") {
      const before = cart.find((entry) => entry.productId === productId);
      setWeighing({ productId, ...(before && { before }) });
      return;
    }
    setItem({ productId, message: null });
    setAdded(true);
  }

  /** The barcode now belongs to a product: back at the camera, with the product in the cart. */
  async function saved(barcode: string, productId?: string) {
    setNewCode(null);
    setLastCode(barcode);
    if (depth.current > 1) layer.close(depth.current - 1);
    const fresh = await onReload();
    // If the products cannot be read again now, the one just picked is known here already.
    const now =
      fresh?.products ??
      products.map((entry) => (entry.id === productId ? { ...entry, barcode } : entry));
    take(barcode, now);
  }

  // GO TO CART scrolls to the cart and TYPE THE NUMBER goes to the search box; any other way out
  // goes back to SCAN.
  useEffect(() => {
    if (layer.value) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const to = leaveTo.current;
    leaveTo.current = null;
    if (to === "cart") document.querySelector(".receipt")?.scrollIntoView({ block: "start" });
    else if (to === "search") searchBox.current?.focus();
    else opener.current?.focus({ preventScroll: true });
  }, [layer.value, searchBox]);

  // The last product scanned, as it is in the cart now.
  const product = item && products.find((entry) => entry.id === item.productId);
  const line = item && cart.find((entry) => entry.productId === item.productId);
  const weighed = Boolean(product && measuredUnit(product.unit));
  const quantity = line?.quantity ?? 0;

  // The cart's own limits.
  function more() {
    if (!item || !product) return;
    if (line && block && line.quantity >= sellableStock(product)) {
      setItem({ ...item, message: stockLimitMessage(product) });
      return;
    }
    if (line) {
      onStep(product.id, 1);
      setItem({ ...item, message: null });
      return;
    }
    const result = takeBarcode(product.barcode, true);
    setItem({ ...item, message: result.kind === "blocked" ? result.message : null });
  }
  function less() {
    if (!item) return;
    onStep(item.productId, -1);
    setItem({ ...item, message: null });
  }

  const inCart = cart.reduce(
    (count, entry) => count + (measuredUnit(entry.unit) ? 1 : entry.quantity),
    0,
  );
  const tag = !line
    ? "REMOVED FROM THE CART"
    : !weighed && quantity > 1
      ? `NOW ${quantity} IN THE CART`
      : "ADDED TO THE CART";
  const sheet: ItemSheetProps | null =
    item && product
      ? {
          tag: item.message ?? tag,
          tone: item.message ? "problem" : line ? "added" : "removed",
          name: product.name,
          price: weighed
            ? `${peso(product.price)} / ${unitLabel(product.unit)}`
            : peso(product.price),
          quantity: weighed ? null : quantity,
          count: `${inCart} item${inCart === 1 ? "" : "s"} in the cart`,
          total: peso(total),
          onLess: () => safely(less),
          onMore: () => safely(more),
          onGoToCart: () => {
            leaveTo.current = "cart";
            layer.close();
          },
        }
      : null;

  return (
    <>
      <button
        ref={opener}
        type="button"
        className="scan-open-button"
        id="scanButton"
        disabled={!ready}
        onClick={() => safely(open)}
      >
        <Icon name="scan" size={23} />
        SCAN
      </button>
      {layer.value &&
        !stopped &&
        createPortal(
          <OptionalPart onFailed={stop}>
            <LateScreen
              load={loadCheckoutScan}
              onFailed={stop}
              screen={{
                view: layer.value,
                owner: owner,
                item: sheet,
                newCode: newCode?.code ?? null,
                problem: newCode?.problem ?? null,
                hint: added ? NEXT_HINT : FIRST_HINT,
                reading: !newCode && !measuring,
                covered: measuring,
                check: check,
                lastCode: lastCode,
                inStore: (code) => codes.has(code),
                onCode: (code) => safely(() => take(code)),
                onClose: () => layer.close(),
                onType: () => {
                  leaveTo.current = "search";
                  // In the tap itself, so the phone's keyboard opens.
                  searchBox.current?.focus();
                  layer.close();
                },
                onFailed: stop,
                onKeepScanning: () => setNewCode(null),
                onOpen: layer.open,
                onBack: () => {
                  if (layer.value !== "save") setNewCode(null);
                  layer.close();
                },
                onSaved: (barcode, productId) => safely(() => saved(barcode, productId)),
              }}
            />
          </OptionalPart>,
          document.body,
        )}
    </>
  );
}
