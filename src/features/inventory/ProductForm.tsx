// Inventory's Add Product and Edit Product form, also opened from the camera in Checkout when an
// owner scans a barcode that is not in the store (decided 2026-12-25), so it is the same form.
import { lazy, Suspense, useRef, useState, type FormEvent } from "react";
import { useCameraScanner } from "../../app/cameraScanner";
import { Icon } from "../../app/icons";
import { OptionalPart } from "../../app/OptionalPart";
import { sameBarcode } from "../../domain/barcodes";
import { formatPeso } from "../../domain/money";
import { BARCODE_HINT, productErrors } from "../../domain/productForm";
import { formatQuantity, unitLabel, UNITS, UNIT_RULES } from "../../domain/units";
import type { InventoryData, InventoryProduct } from "../../repositories";

// SCAN beside Barcode (2026-12-25): loaded only while the camera scanner is switched on.
const FormScanner = lazy(() =>
  import("../scanner/FormScanner").then((module) => ({ default: module.FormScanner })),
);
const SCANNER_STOPPED = "The scanner stopped. You can still type the number.";
/** Under Barcode on a phone or tablet, until the camera reads a number. */
const SCAN_HINT = "Tap SCAN, or type the number.";

/** "per piece", "per kg", "per L": what the cost and stock of a product are counted in. */
function perUnit(unit: string) {
  const rule = UNIT_RULES[unit as keyof typeof UNIT_RULES];
  return unit === "piece" || !rule ? "piece" : rule.shortLabel;
}

export function ProductForm({
  product,
  category,
  data,
  busy,
  lookupStatus,
  newBarcode,
  onOpen,
  onClose,
  onSave,
}: {
  product: InventoryProduct | null;
  category: string;
  data: InventoryData;
  busy: boolean;
  lookupStatus: string;
  newBarcode: string;
  /** Opens the form again for a found product, or for a new one with a scanned barcode. */
  onOpen: (product: InventoryProduct | null, status: string, barcode?: string) => void;
  onClose: () => void;
  onSave: (product: InventoryProduct) => void;
}) {
  // The old "Find a product or scan a barcode" box (js/inventory.js findLookupProduct).
  const [lookup, setLookup] = useState("");
  const [status, setStatus] = useState({ text: lookupStatus, error: false });
  const lookupQuery = lookup.trim();
  const matches = lookupQuery
    ? data.products
        .filter(
          (entry) =>
            entry.name.toLowerCase().startsWith(lookupQuery.toLowerCase()) ||
            entry.barcode.trim() === lookupQuery,
        )
        .sort((a, b) => a.name.localeCompare(b.name))
    : [];
  const found = (entry: InventoryProduct) =>
    onOpen(
      entry,
      `Found ${entry.name} in ${entry.category}. You are editing this existing product. Stock changes through ＋ Stock.`,
    );
  const startWithBarcode = (code: string) =>
    onOpen(
      null,
      "New barcode captured. Enter the product name, sell price and stock, then save.",
      code,
    );
  function findLookup() {
    if (!lookupQuery) return;
    const byCode = data.products.filter((entry) => entry.barcode.trim() === lookupQuery);
    if (byCode.length > 1) {
      setStatus({
        text: "This barcode belongs to multiple products. Correct their barcodes before using it.",
        error: true,
      });
      return;
    }
    if (byCode[0]) return found(byCode[0]);
    const exact = matches.find((entry) => entry.name.toLowerCase() === lookupQuery.toLowerCase());
    if (exact) return found(exact);
    if (matches.length === 1 && matches[0]) return found(matches[0]);
    if (!matches.length && /^[^\s]+$/.test(lookupQuery) && /\d/.test(lookupQuery))
      return startWithBarcode(lookupQuery);
    setStatus({
      text: matches.length
        ? `${matches.length} matching product${matches.length === 1 ? "" : "s"}. Choose one to edit it.`
        : "No matching product. Use this as a new barcode, or enter the product details below.",
      error: false,
    });
  }
  const [fields, setFields] = useState({
    category: product?.category ?? category,
    name: product?.name ?? "",
    barcode: product?.barcode ?? newBarcode,
    // An old product's unknown cost is blank, so it must be filled in before saving (2026-12-04).
    cost:
      product?.costPrice === null || product?.costPrice === undefined
        ? ""
        : String(product.costPrice),
    price: product ? String(product.price) : "",
    stock: product ? String(product.stock) : "",
    // The product's own unit; a new product starts at "piece" (a category has none since 2026-12-04).
    unit: product?.unit ?? "piece",
    restockMin:
      product?.restockMin === null || product?.restockMin === undefined
        ? ""
        : String(product.restockMin),
    expiryDate: product?.expiryDate ?? "",
  });
  const set = (key: keyof typeof fields) => (event: { target: { value: string } }) =>
    setFields((current) => ({ ...current, [key]: event.target.value }));

  // The camera fills in the number, with "Scanned" under it. Everything typed stays.
  const { on: canScan } = useCameraScanner();
  const barcodeBox = useRef<HTMLInputElement>(null);
  const [scanned, setScanned] = useState(false);
  const [stopped, setStopped] = useState(false);
  const showScanned = scanned && fields.barcode.trim() !== "";
  // Every rule, worked out as the person types: Save stays off until there are none (2026-12-04).
  const errors = productErrors(fields, {
    isNew: !product,
    others: data.products.filter((entry) => entry.id !== product?.id),
  });
  const valid = Object.keys(errors).length === 0;
  const fieldError = (field: keyof typeof errors, id: string) => (
    <small className="field-error" id={id}>
      {errors[field] ?? ""}
    </small>
  );

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    onSave({
      id: product?.id ?? crypto.randomUUID(),
      name: fields.name.trim(),
      category: fields.category,
      unit: fields.unit,
      price: Number(fields.price),
      costPrice: Number(fields.cost),
      stock: product ? product.stock : Number(fields.stock),
      barcode: fields.barcode.trim(),
      restockMin: fields.restockMin.trim() === "" ? null : Number(fields.restockMin),
      expiryDate: fields.expiryDate || null,
    });
  }

  const unit = UNIT_RULES[fields.unit as keyof typeof UNIT_RULES] ? fields.unit : "piece";
  const barcodeInput = (
    <input
      ref={barcodeBox}
      id="productBarcode"
      type="text"
      inputMode="text"
      autoComplete="off"
      autoCorrect="off"
      autoCapitalize="off"
      spellCheck={false}
      aria-invalid={Boolean(errors.barcode)}
      aria-describedby="productBarcodeHint productBarcodeError"
      className={showScanned ? "is-scanned" : undefined}
      value={fields.barcode}
      onChange={(event) => {
        setScanned(false);
        set("barcode")(event);
      }}
      onKeyDown={(event) => {
        // A scanner types the code, then Enter: go on to the price, do not save yet.
        if (event.key === "Enter") {
          event.preventDefault();
          document.getElementById("productPrice")?.focus();
        }
      }}
    />
  );
  return (
    <div className="modal-backdrop" id="categoryModal">
      <section
        className="product-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="categoryModalTitle"
      >
        <div className="modal-header">
          <div>
            <div className="eyebrow">INVENTORY</div>
            <h2 id="categoryModalTitle">{product ? "Edit Product" : "Add Product"}</h2>
          </div>
          <button className="modal-close" type="button" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <form id="categoryForm" noValidate onSubmit={submit}>
          <label>
            Product name
            <input
              id="productName"
              type="text"
              required
              aria-invalid={Boolean(errors.name)}
              aria-describedby="productNameHint productNameError"
              value={fields.name}
              onChange={set("name")}
            />
            <small className="field-help" id="productNameHint">
              Include the size in the name if needed, e.g. Coke 1L or Rice 5kg.
            </small>
            {fieldError("name", "productNameError")}
          </label>
          <label>
            Category
            <select
              id="productCategory"
              required
              aria-invalid={Boolean(errors.category)}
              aria-describedby="productCategoryError"
              value={fields.category}
              onChange={set("category")}
            >
              {!fields.category && <option value="">Choose a category</option>}
              {data.categories.map((entry) => (
                <option key={entry.name}>{entry.name}</option>
              ))}
            </select>
            {fieldError("category", "productCategoryError")}
          </label>
          <label className="barcode-field">
            Barcode
            {canScan ? (
              <div className="scan-field-row">
                {barcodeInput}
                <OptionalPart onFailed={() => setStopped(true)}>
                  <Suspense fallback={null}>
                    <FormScanner
                      barcodeBox={barcodeBox}
                      inStore={(code) =>
                        data.products.some((entry) => sameBarcode(entry.barcode, code))
                      }
                      onNumber={(code) => {
                        setFields((current) => ({ ...current, barcode: code }));
                        setScanned(true);
                        setStopped(false);
                      }}
                      onStopped={() => setStopped(true)}
                    />
                  </Suspense>
                </OptionalPart>
              </div>
            ) : (
              barcodeInput
            )}
            {showScanned ? (
              <small className="scan-field-scanned" id="productBarcodeHint" role="status">
                <Icon name="check" size={18} strokeWidth={3} />
                Scanned
              </small>
            ) : (
              <small className="field-help" id="productBarcodeHint">
                {!canScan ? BARCODE_HINT : stopped ? SCANNER_STOPPED : SCAN_HINT}
              </small>
            )}
            {fieldError("barcode", "productBarcodeError")}
          </label>
          <label>
            Sell Price (₱)
            <input
              id="productPrice"
              type="number"
              min="0.01"
              step="0.01"
              required
              aria-invalid={Boolean(errors.price)}
              aria-describedby="productPriceError"
              value={fields.price}
              onChange={set("price")}
            />
            {fieldError("price", "productPriceError")}
          </label>
          <div className="modal-fields">
            <label>
              <span>{`Cost per ${perUnit(unit)} (₱)`}</span>
              <input
                id="productCost"
                type="number"
                min="0.01"
                step="0.01"
                required
                aria-invalid={Boolean(errors.cost)}
                aria-describedby="productCostError"
                value={fields.cost}
                onChange={set("cost")}
              />
              {fieldError("cost", "productCostError")}
            </label>
            <label>
              <span>Unit</span>
              <select
                id="productUnit"
                required
                aria-invalid={Boolean(errors.unit)}
                aria-describedby="productUnitError"
                value={fields.unit}
                onChange={set("unit")}
                disabled={Boolean(product)}
              >
                {!fields.unit && <option value="">Choose a unit</option>}
                {UNITS.map((entry) => (
                  <option key={entry} value={entry}>
                    {UNIT_RULES[entry].label}
                  </option>
                ))}
              </select>
              {fieldError("unit", "productUnitError")}
            </label>
          </div>
          {!product && (
            <label>
              {`Starting stock (${unitLabel(unit)})`}
              <input
                id="productStock"
                type="number"
                min="0"
                step={UNIT_RULES[unit as keyof typeof UNIT_RULES].decimals ? "0.001" : "1"}
                required
                aria-invalid={Boolean(errors.stock)}
                aria-describedby="productStockError"
                value={fields.stock}
                onChange={set("stock")}
              />
              {fieldError("stock", "productStockError")}
            </label>
          )}
          <details className="product-more-details">
            <summary>More details</summary>
            <section
              className="product-lookup"
              id="productLookupSection"
              aria-labelledby="productLookupLabel"
            >
              <label id="productLookupLabel" htmlFor="productLookup">
                Find a product or scan a barcode
              </label>
              <input
                id="productLookup"
                type="search"
                placeholder="Start typing a name, or scan here"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                aria-describedby="productLookupHelp productLookupStatus"
                aria-controls="productLookupResults"
                value={lookup}
                onChange={(event) => {
                  setLookup(event.target.value);
                  setStatus({ text: "", error: false });
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    findLookup();
                  }
                }}
              />
              <p className="field-help" id="productLookupHelp">
                Choose an existing product to edit it. Scan a new barcode to start a new product.
              </p>
              <ul
                className="lookup-results"
                id="productLookupResults"
                aria-label="Matching products"
                hidden={!matches.length}
              >
                {matches.map((entry) => (
                  <li key={entry.id}>
                    <button type="button" onClick={() => found(entry)}>
                      <strong>{entry.name}</strong>
                      <small>
                        {`${entry.category} · ${formatPeso(entry.price)} / ${unitLabel(entry.unit)} · ${formatQuantity(entry.stock, entry.unit)} in stock`}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
              <p
                className={`lookup-status${status.error ? " is-error" : ""}`}
                id="productLookupStatus"
                role="status"
              >
                {status.text}
              </p>
              <button
                className="bulk-secondary"
                id="useLookupBarcode"
                type="button"
                hidden={!lookupQuery || matches.length > 0}
                onClick={() => startWithBarcode(lookupQuery)}
              >
                Use as new barcode
              </button>
            </section>
            <div className="modal-fields" id="productFields">
              <label>
                <span>Restock minimum (optional)</span>
                <input
                  id="productRestockMin"
                  type="number"
                  min="0"
                  value={fields.restockMin}
                  onChange={set("restockMin")}
                />
              </label>
              <label>
                <span>Expiry date (optional)</span>
                <input
                  id="productExpiry"
                  type="date"
                  value={fields.expiryDate}
                  onChange={set("expiryDate")}
                />
              </label>
            </div>
          </details>
          <div className="modal-actions">
            <button className="modal-cancel" type="button" onClick={onClose}>
              CANCEL
            </button>
            <button className="modal-save" type="submit" disabled={busy || !valid}>
              {product ? "SAVE CHANGES" : "ADD PRODUCT"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
