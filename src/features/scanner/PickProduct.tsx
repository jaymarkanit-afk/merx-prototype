// "Which product is this?" (2026-12-25): many products are in Merx without a barcode, so an owner
// can give a scanned one to the product it is on, instead of adding the product twice.
import { useEffect, useState } from "react";
import { Icon } from "../../app/icons";
import { useRepositories } from "../../app/repositories";
import { sameBarcode } from "../../domain/barcodes";
import { formatPeso } from "../../domain/money";
import { matchesSearch } from "../../domain/productSearch";
import { unitLabel } from "../../domain/units";
import { measuredUnit } from "../../domain/checkout";
import type { InventoryProduct } from "../../repositories";

const priceOf = (product: InventoryProduct) =>
  measuredUnit(product.unit)
    ? `${formatPeso(product.price)} / ${unitLabel(product.unit)}`
    : formatPeso(product.price);
const hasBarcode = (product: InventoryProduct) => product.barcode.trim() !== "";

export function PickProduct({
  code,
  asking,
  onAsk,
  onBack,
  onSaved,
}: {
  code: string;
  /** "Save this barcode to this product?" is open. */
  asking: boolean;
  onAsk: () => void;
  onBack: () => void;
  onSaved: (barcode: string, productId: string) => void;
}) {
  const { inventory } = useRepositories();
  const [products, setProducts] = useState<InventoryProduct[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<InventoryProduct | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void inventory.load().then((result) => {
      if (!live) return;
      if (result.ok) setProducts(result.value.products);
      else setMessage(result.message);
    });
    return () => {
      live = false;
    };
  }, [inventory]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onBack();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onBack]);

  const searching = query.trim() !== "";
  // A product that already has a barcode shows only when it is searched, after the others.
  const shown = (products ?? [])
    .filter((product) => (searching ? matchesSearch(product.name, query) : !hasBarcode(product)))
    .sort((a, b) => Number(hasBarcode(a)) - Number(hasBarcode(b)));

  /** Only the barcode changes: everything else is sent as it is in Merx at this moment. */
  async function save(id: string): Promise<string | null> {
    const latest = await inventory.load();
    if (!latest.ok) return latest.message;
    const product = latest.value.products.find((entry) => entry.id === id);
    if (!product) return "This product is not in Merx anymore. Go back and pick another one.";
    if (hasBarcode(product)) return "This product already has a barcode now.";
    const holder = latest.value.products.find((entry) => sameBarcode(entry.barcode, code));
    if (holder) return `This barcode is already used by ${holder.name}.`;
    // An old product may have none, and Merx saves no product without its cost (2026-12-04).
    if (product.costPrice === null)
      return "This product has no cost yet. Add its cost in Inventory first.";
    const result = await inventory.saveProduct({ ...product, barcode: code });
    return result.ok ? null : result.message;
  }
  async function saveBarcode() {
    if (!picked || busy) return;
    setBusy(true);
    setMessage(null);
    const problem = await save(picked.id).catch(() => "The barcode was not saved. Try again.");
    setBusy(false);
    if (problem) setMessage(problem);
    else onSaved(code, picked.id);
  }

  const open = asking && picked;
  return (
    <div className="scan-pick" role="dialog" aria-modal="true" aria-labelledby="scanPickTitle">
      <div className="scan-pick-page" inert={Boolean(open)}>
        <div className="scan-pick-head">
          <div>
            <h2 id="scanPickTitle">Which product is this?</h2>
            <span className="scan-code">{code}</span>
          </div>
          <button type="button" aria-label="Back to the camera" onClick={onBack}>
            <Icon name="close" size={20} strokeWidth={3} />
          </button>
        </div>
        <label className="scan-pick-search">
          <Icon name="search" size={20} />
          <input
            type="search"
            aria-label="Search your products"
            placeholder="Search your products..."
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {message && !open && (
          <p className="scan-pick-problem" role="alert">
            {message}
          </p>
        )}
        {!products && !message && <p>Loading your products...</p>}
        {products && (
          <>
            <p className="scan-pick-label">{searching ? "Found" : "Products without a barcode"}</p>
            <ul>
              {shown.map((product) => (
                <li key={product.id}>
                  <button
                    type="button"
                    disabled={hasBarcode(product)}
                    onClick={() => {
                      setPicked(product);
                      setMessage(null);
                      onAsk();
                    }}
                  >
                    <span>
                      {product.name}
                      {hasBarcode(product) && <small>Already has a barcode</small>}
                    </span>
                    <b>{priceOf(product)}</b>
                  </button>
                </li>
              ))}
            </ul>
            {!shown.length && (
              <p>
                {searching
                  ? "No product found. Try another word."
                  : "Every product already has a barcode."}
              </p>
            )}
          </>
        )}
      </div>
      {open && (
        <>
          <div className="scan-pick-shade" />
          <section className="scan-sheet is-new" aria-label="Save the barcode">
            <h3>Save this barcode to this product?</h3>
            <div className="scan-picked">
              <span>{picked.name}</span>
              <b>{priceOf(picked)}</b>
              <span className="scan-code">{code}</span>
            </div>
            {message && (
              <p className="scan-pick-problem" role="alert">
                {message}
              </p>
            )}
            <div className="scan-sheet-actions">
              <button
                type="button"
                className="scan-primary"
                disabled={busy}
                aria-busy={busy}
                onClick={() => void saveBarcode()}
              >
                {busy ? "SAVING..." : "SAVE BARCODE"}
              </button>
              <button type="button" className="scan-secondary" disabled={busy} onClick={onBack}>
                GO BACK
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
