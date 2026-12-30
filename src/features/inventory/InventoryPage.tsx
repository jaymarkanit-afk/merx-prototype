import inventoryCss from "../../../css/inventory.css?inline";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import { useSearchParams } from "react-router";
import { AppShell } from "../../app/AppShell";
import { useAuth } from "../../app/auth";
import { iconTooltip } from "../../app/iconTooltip";
import { useRepositories } from "../../app/repositories";
import { matchesSearch, startsWithSearch } from "../../domain/productSearch";
import { categoryErrors } from "../../domain/productForm";
import { atProductLimit, isLimitReachedText, limitReachedText } from "../../domain/productLimit";
import { ArchivedPrompt } from "../../app/ArchivedPrompt";
import type { ArchiveKind, ArchivedItem } from "../../repositories";
import { usePageStyle } from "../../app/usePageStyle";
import { formatPeso } from "../../domain/money";
import { formatQuantity, roundQuantity, unitLabel, unitDecimals } from "../../domain/units";
import type {
  InventoryData,
  InventoryProduct,
  ReadResult,
  StockHistoryEntry,
  StockReason,
} from "../../repositories";
import { CATEGORY_ICONS, categoryAccent, iconUrl } from "./icons";
import { BulkEdit } from "./BulkEdit";
import { ProductForm } from "./ProductForm";
import { ProductLimitDialog, ProductLimitLine } from "./ProductLimit";
import { saveBulkChanges, type BulkChange } from "./bulkSave";

type Vars = CSSProperties & Record<`--${string}`, string>;
type Filter = "all" | "low" | "out" | "expiring";
type Sort = "name" | "category" | "stock" | "price" | "value" | "expiry";
const FILTERS: Filter[] = ["all", "low", "out", "expiring"];
// The old reason list, and the reason each is kept as.
const ADJUST_REASONS: [string, StockReason][] = [
  ["Delivery", "delivery"],
  ["Damaged", "damage"],
  ["Expired", "damage"],
  ["Manual count correction", "count"],
  ["Other", "correction"],
];

type Box =
  | {
      kind: "product";
      product: InventoryProduct | null;
      category: string;
      /** From the lookup: what it found, and a new barcode to start a product with. */
      status?: string;
      barcode?: string;
    }
  | { kind: "category" }
  | { kind: "adjust"; products: InventoryProduct[] }
  | { kind: "bulk"; products: InventoryProduct[] }
  | {
      kind: "history";
      product: InventoryProduct;
      entries: StockHistoryEntry[] | null;
      error: string;
    }
  | { kind: "delete"; product: InventoryProduct };

export function InventoryPage() {
  usePageStyle("inventory-page", inventoryCss);
  const { inventory, archive } = useRepositories();
  const { state } = useAuth();
  const owner = state?.status === "signed-in" && state.user.role === "owner";
  const [params] = useSearchParams();
  const [data, setData] = useState<InventoryData | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>(() => {
    const asked = params.get("filter") as Filter | null;
    return asked && FILTERS.includes(asked) ? asked : "all";
  });
  const [sort, setSort] = useState<Sort>("name");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [box, setBox] = useState<Box | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState("");
  // Something about to be made with the name of an archived one: offer to restore it instead.
  const [archivedPrompt, setArchivedPrompt] = useState<{
    item: ArchivedItem;
    createNew: () => Promise<unknown>;
  } | null>(null);
  // The last stock change made here, so UNDO LAST can take it back as an opposite change.
  const [lastAdjustment, setLastAdjustment] = useState<{ id: string; delta: number }[] | null>(
    null,
  );
  const [lastUsedCategory, setLastUsedCategory] = useState("");
  // At the product limit: what is shown instead of a new product.
  const [limitText, setLimitText] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const apply = useCallback((result: ReadResult<InventoryData>) => {
    if (result.ok) {
      setData(result.value);
      setNow(Date.now());
    } else setMessage(result.message);
  }, []);
  const reload = useCallback(async () => apply(await inventory.load()), [inventory, apply]);
  useEffect(() => {
    let live = true;
    const load = () => {
      void inventory.load().then((result) => {
        if (live) apply(result);
      });
    };
    load();
    const unsubscribe = inventory.subscribe(load);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [inventory, apply]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setBox(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const view = useMemo(() => {
    if (!data) return null;
    const { products } = data;
    const rawQuery = query.trim();
    const lower = rawQuery.toLowerCase();
    const threshold = (product: InventoryProduct) =>
      product.restockMin && product.restockMin > 0 ? product.restockMin : data.lowStockThreshold;
    // As the old page: "today" and "30 days from now" are UTC dates.
    const today = new Date(now).toISOString().slice(0, 10);
    const in30 = new Date(now + 30 * 86400000).toISOString().slice(0, 10);
    const filterMatch = (product: InventoryProduct) =>
      filter === "all" ||
      (filter === "low" && product.stock <= threshold(product)) ||
      (filter === "out" && product.stock <= 0) ||
      (filter === "expiring" &&
        Boolean(product.expiryDate) &&
        (product.expiryDate ?? "") >= today &&
        (product.expiryDate ?? "") <= in30);
    const startsOrBarcode = (product: InventoryProduct) =>
      startsWithSearch(product.name, lower) || (rawQuery !== "" && product.barcode === rawQuery);
    const names = [
      ...data.categories.map((category) => category.name),
      ...products.map((product) => product.category),
    ].filter((name, index, all) => all.indexOf(name) === index);
    if (sort === "category") names.sort((a, b) => a.localeCompare(b));
    const compareProducts = (a: InventoryProduct, b: InventoryProduct) => {
      const rank = (product: InventoryProduct) =>
        lower && startsWithSearch(product.name, lower) ? 0 : 1;
      const searchOrder = rank(a) - rank(b);
      if (searchOrder) return searchOrder;

      let order = 0;
      switch (sort) {
        case "stock":
          order = a.stock - b.stock;
          break;
        case "price":
          order = a.price - b.price;
          break;
        case "value":
          if (a.costPrice === null && b.costPrice !== null) return 1;
          if (a.costPrice !== null && b.costPrice === null) return -1;
          order = b.stock * (b.costPrice ?? 0) - a.stock * (a.costPrice ?? 0);
          break;
        case "expiry": {
          const expiryA = a.expiryDate ?? "";
          const expiryB = b.expiryDate ?? "";
          if (!expiryA && expiryB) return 1;
          if (expiryA && !expiryB) return -1;
          order = expiryA.localeCompare(expiryB);
          break;
        }
        case "name":
        case "category":
          break;
      }
      return order || a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    };
    const groups = names.map((name) => {
      const inGroup = products.filter((product) => product.category === name).sort(compareProducts);
      const isOpen = open.has(name) || lower.length > 0;
      const rows = inGroup.map((product) => ({
        product,
        match:
          filterMatch(product) && (startsOrBarcode(product) || matchesSearch(product.name, lower)),
      }));
      return {
        name,
        category: data.categories.find((category) => category.name === name),
        count: inGroup.length,
        isOpen,
        // A category with no products still shows in the full list, so a new or emptied one
        // can be found (and filled with ＋ Add product). A search or a stock filter hides it,
        // as it has nothing to match. The old page hid it always, which made a category that
        // exists look missing when Create Category refused its name.
        shown:
          inGroup.some((product) => startsOrBarcode(product) && filterMatch(product)) ||
          (inGroup.length === 0 && !lower && !rawQuery && filter === "all"),
        rows: rows.map((row) => ({ ...row, shown: row.match && isOpen })),
      };
    });
    const visible = groups.reduce(
      (sum, group) => sum + group.rows.filter((row) => row.match).length,
      0,
    );
    const totalCost = products.reduce(
      (sum, product) => sum + product.stock * (product.costPrice ?? 0),
      0,
    );
    const hasUnknownStockCost = products.some(
      (product) => product.stock !== 0 && product.costPrice === null,
    );
    const totalRetail = products.reduce(
      (sum, product) => sum + Number(product.stock || 0) * Number(product.price || 0),
      0,
    );
    return {
      groups,
      visible,
      summary: owner
        ? `${products.length} products · Cost value ${hasUnknownStockCost ? "unknown" : formatPeso(totalCost)} · Retail value ${formatPeso(totalRetail)}`
        : `${products.length} products · Retail value ${formatPeso(totalRetail)}`,
    };
  }, [data, query, filter, open, owner, now, sort]);

  async function unlessArchived(kind: ArchiveKind, name: string, create: () => Promise<unknown>) {
    const found = await archive.findArchived(kind, name);
    if (found.ok && found.value) {
      setArchivedPrompt({ item: found.value, createNew: create });
      return;
    }
    await create();
  }

  async function run(work: Promise<{ ok: boolean; message?: string }>) {
    setBusy(true);
    setMessage(null);
    const result = await work;
    setBusy(false);
    if (!result.ok) {
      const text = result.message ?? "That did not work.";
      // Another device took the last place: say so over the form, and show the new count.
      if (isLimitReachedText(text)) {
        setLimitText(text);
        await reload();
      } else setMessage(text);
      return false;
    }
    setBox(null);
    await reload();
    return true;
  }

  // Stock changes for one or several products. Each is a change, never a new total.
  async function adjustMany(
    products: InventoryProduct[],
    delta: number,
    reason: StockReason,
    note: string,
  ) {
    setBusy(true);
    setMessage(null);
    const done: { id: string; delta: number }[] = [];
    for (const product of products) {
      const result = await inventory.adjustStock(product.id, delta, reason, note);
      if (!result.ok) {
        setMessage(`${product.name}: ${result.message}`);
        break;
      }
      done.push({ id: product.id, delta });
    }
    setBusy(false);
    if (done.length) setLastAdjustment(done);
    if (done.length === products.length) setBox(null);
    await reload();
  }

  async function undoLast() {
    if (!lastAdjustment) return;
    setBusy(true);
    setMessage(null);
    for (const { id, delta } of lastAdjustment) {
      const result = await inventory.adjustStock(id, -delta, "correction", "Undo");
      if (!result.ok) {
        setMessage(result.message);
        break;
      }
    }
    setBusy(false);
    setLastAdjustment(null);
    await reload();
  }

  /** Opens the form for a new product, unless the store is at its limit. */
  function openNewProduct(category: string, scanned: { status?: string; barcode?: string } = {}) {
    if (data?.productLimit && atProductLimit(data.productLimit)) {
      setLimitText(limitReachedText(data.productLimit.limit));
      return;
    }
    setBox({ kind: "product", product: null, category, ...scanned });
  }

  const saveBulk = (
    current: InventoryProduct[],
    opened: InventoryProduct[],
    changes: BulkChange[],
  ) =>
    saveBulkChanges(
      current,
      opened,
      changes,
      (product) => inventory.saveProduct(product),
      (id, delta) => inventory.adjustStock(id, delta, "count", "Bulk edit"),
    );

  function toggleSelected(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function openHistory(product: InventoryProduct) {
    setBox({ kind: "history", product, entries: null, error: "" });
    const result = await inventory.history(product.id);
    setBox({
      kind: "history",
      product,
      entries: result.ok ? result.value : [],
      error: result.ok ? "" : result.message,
    });
  }

  if (!data || !view) {
    return (
      <AppShell active="inventory">
        <main className="workspace">
          {message ? (
            <p role="alert">{message}</p>
          ) : (
            <p className="inventory-loading">Loading inventory…</p>
          )}
        </main>
      </AppShell>
    );
  }

  const columns = owner ? 7 : 5;
  const ids = new Set(data.products.map((product) => product.id));
  const chosen = data.products.filter((product) => selected.has(product.id) && ids.has(product.id));
  const visibleIds = view.groups.flatMap((group) =>
    group.rows.filter((entry) => entry.shown).map((entry) => entry.product.id),
  );
  const visibleChosen = visibleIds.filter((id) => selected.has(id)).length;
  const outside = chosen.length - visibleChosen;
  return (
    <AppShell active="inventory">
      <main className="workspace">
        <div className="inventory-toolbar">
          <div className="inventory-heading">
            <span>◇</span> PRODUCTS (<span id="productCount">{view.visible}</span>)
          </div>
          {owner && (
            <div className="inventory-toolbar-actions">
              <button
                className="create-category"
                id="createCategory"
                type="button"
                onClick={() => setBox({ kind: "category" })}
              >
                ＋ CREATE CATEGORY
              </button>
              <button
                className="add-product"
                id="createProduct"
                type="button"
                onClick={() => openNewProduct(lastUsedCategory || data.categories[0]?.name || "")}
              >
                ＋ CREATE PRODUCT
              </button>
            </div>
          )}
        </div>
        <div className="inventory-summary" id="inventorySummary" aria-live="polite">
          {view.summary}
        </div>
        {owner && data.productLimit && <ProductLimitLine limit={data.productLimit} />}
        <div className="search-wrap">
          <span aria-hidden="true">⌕</span>
          <input
            id="inventorySearch"
            type="search"
            placeholder="Type the start of a name or scan a barcode..."
            aria-label="Search inventory"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="inventory-view-toolbar">
          <label>
            View
            <select
              id="inventoryFilter"
              value={filter}
              onChange={(event) => setFilter(event.target.value as Filter)}
            >
              <option value="all">All products</option>
              <option value="low">Low stock</option>
              <option value="out">Out of stock</option>
              <option value="expiring">Expiring soon</option>
            </select>
          </label>
          <label>
            Sort
            <select
              id="inventorySort"
              value={sort}
              onChange={(event) => setSort(event.target.value as Sort)}
            >
              <option value="name">Name</option>
              <option value="category">Category</option>
              <option value="stock">Stock</option>
              <option value="price">Price</option>
              {owner && <option value="value">Stock value</option>}
              <option value="expiry">Expiry date</option>
            </select>
          </label>
        </div>
        {owner && (
          <div className="bulk-toolbar" aria-label="Product selection">
            <p id="selectionSummary" role="status">
              {chosen.length
                ? `${chosen.length} selected${outside ? ` · ${outside} outside the current view` : ""}`
                : "Select products to edit together."}
            </p>
            <div className="bulk-toolbar-actions">
              <button
                id="clearProductSelection"
                className="bulk-secondary"
                type="button"
                disabled={!chosen.length}
                onClick={() => setSelected(new Set())}
              >
                Clear selection
              </button>
              <button
                id="editSelectedProducts"
                className="bulk-primary"
                type="button"
                disabled={!chosen.length}
                onClick={() => setBox({ kind: "bulk", products: chosen })}
              >
                {`Bulk edit (${chosen.length})`}
              </button>
            </div>
          </div>
        )}
        <p className="inventory-notice" id="inventoryNotice" role="status" hidden={!notice}>
          {notice}
        </p>
        {message && (
          <p className="inventory-notice" role="alert">
            {message}
          </p>
        )}
        <div className="inventory-table-wrap">
          <table className="inventory-table">
            <thead>
              <tr>
                <th className="select-column">
                  {owner ? (
                    <label className="select-products-label">
                      <input
                        id="selectVisibleProducts"
                        type="checkbox"
                        aria-label="Select all visible products"
                        disabled={!visibleIds.length}
                        checked={visibleIds.length > 0 && visibleChosen === visibleIds.length}
                        ref={(element) => {
                          if (element)
                            element.indeterminate =
                              visibleChosen > 0 && visibleChosen < visibleIds.length;
                        }}
                        onChange={(event) => {
                          const on = event.target.checked;
                          setSelected((current) => {
                            const next = new Set(current);
                            visibleIds.forEach((id) => (on ? next.add(id) : next.delete(id)));
                            return next;
                          });
                        }}
                      />{" "}
                      Name
                    </label>
                  ) : (
                    "Name"
                  )}
                </th>
                <th>Category</th>
                {owner && <th>Cost</th>}
                <th>Price</th>
                <th>Stock</th>
                <th>Expiry</th>
                {owner && <th>Actions</th>}
              </tr>
            </thead>
            <tbody id="inventoryRows">
              {view.groups.map((group) => [
                <tr
                  key={`group-${group.name}`}
                  className="category-group"
                  style={
                    {
                      "--accent": categoryAccent(group.name),
                      display: group.shown ? "" : "none",
                    } as Vars
                  }
                  data-category={group.name}
                  data-open={String(open.has(group.name))}
                  tabIndex={0}
                  aria-expanded={open.has(group.name)}
                  onClick={() =>
                    setOpen((current) => {
                      const next = new Set(current);
                      if (next.has(group.name)) next.delete(group.name);
                      else next.add(group.name);
                      return next;
                    })
                  }
                >
                  <td colSpan={columns}>
                    <span>
                      <img src={iconUrl(group.category?.iconId)} alt="" />
                    </span>
                    <strong>{group.name}</strong>
                    <small>{`${group.count} products`}</small>
                    {owner && (
                      <button
                        type="button"
                        className="category-add-product"
                        aria-label={`Add product to ${group.name}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          openNewProduct(group.name);
                        }}
                      >
                        ＋ Add product
                      </button>
                    )}
                    <b>＋</b>
                  </td>
                </tr>,
                ...group.rows.map(({ product, shown }) => {
                  const stock =
                    product.unit === "piece"
                      ? String(roundQuantity(product.stock, "piece"))
                      : formatQuantity(product.stock, product.unit);
                  const stockClass =
                    product.stock <= 0
                      ? "is-out"
                      : product.stock <= data.lowStockThreshold
                        ? "is-low"
                        : "";
                  return (
                    <tr
                      key={product.id}
                      className={selected.has(product.id) ? "is-selected" : undefined}
                      data-product={product.name}
                      data-product-id={product.id}
                      data-category={product.category}
                      tabIndex={0}
                      style={{ display: shown ? "" : "none" }}
                    >
                      <td>
                        {owner && (
                          <label className="select-products-label">
                            <input
                              className="product-select"
                              type="checkbox"
                              data-select-product={product.id}
                              aria-label={`Select ${product.name}`}
                              checked={selected.has(product.id)}
                              onChange={() => toggleSelected(product.id)}
                            />
                          </label>
                        )}
                        <span>{product.name}</span>
                      </td>
                      <td>
                        <span
                          className="category-label"
                          style={{ "--accent": categoryAccent(product.category) } as Vars}
                        >
                          <img src={iconUrl(group.category?.iconId)} alt="" />
                          {product.category}
                        </span>
                      </td>
                      {owner && (
                        <td className="inventory-price">
                          {product.costPrice !== null ? formatPeso(product.costPrice) : "—"}
                        </td>
                      )}
                      <td className="inventory-price">
                        {`${formatPeso(product.price)}${product.unit === "piece" ? "" : ` / ${unitLabel(product.unit)}`}`}
                      </td>
                      <td className={`inventory-stock ${stockClass}`}>
                        {stock}
                        {stockClass === "is-low" ? (
                          <>
                            {" "}
                            <small>LOW</small>
                          </>
                        ) : stockClass === "is-out" ? (
                          <>
                            {" "}
                            <small>OUT</small>
                          </>
                        ) : null}
                      </td>
                      <td className="inventory-expiry">
                        {product.expiryDate ? product.expiryDate : "—"}
                      </td>
                      {owner && (
                        <td className="row-actions">
                          <button
                            className="adjust-action"
                            type="button"
                            onClick={() => setBox({ kind: "adjust", products: [product] })}
                          >
                            ＋ Stock
                          </button>
                          <button
                            className="history-action"
                            type="button"
                            onClick={() => void openHistory(product)}
                          >
                            ▤ History
                          </button>
                          <button
                            className="edit-action"
                            type="button"
                            onClick={() =>
                              setBox({ kind: "product", product, category: product.category })
                            }
                          >
                            ♢ Edit
                          </button>
                          <button
                            className="delete-action"
                            type="button"
                            onClick={() => setBox({ kind: "delete", product })}
                          >
                            ♧ Delete
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                }),
              ])}
            </tbody>
          </table>
          <div
            className="no-products"
            id="noProducts"
            style={{ display: view.visible === 0 ? "block" : "none" }}
          >
            No products found.
          </div>
        </div>
        {owner && (chosen.length > 0 || lastAdjustment) && (
          <div className="inventory-bulk-bar" id="inventoryBulkBar">
            <strong>
              <span id="selectedProductCount">{chosen.length}</span> selected
            </strong>
            <button
              id="adjustSelectedStock"
              type="button"
              disabled={!chosen.length}
              onClick={() => setBox({ kind: "adjust", products: chosen })}
            >
              ADJUST STOCK
            </button>
            <button
              id="undoStockAdjustment"
              type="button"
              disabled={!lastAdjustment || busy}
              onClick={() => void undoLast()}
            >
              UNDO LAST
            </button>
          </div>
        )}
      </main>

      {box?.kind === "adjust" && (
        <AdjustStock
          products={box.products}
          busy={busy}
          onClose={() => setBox(null)}
          onSave={(delta, reason, note) => void adjustMany(box.products, delta, reason, note)}
        />
      )}
      {box?.kind === "bulk" && (
        <BulkEdit
          products={box.products}
          categories={data.categories.map((category) => category.name)}
          busy={busy}
          onClose={() => setBox(null)}
          onSave={async (changes) => {
            setBusy(true);
            setMessage(null);
            // Saved values must still match what the editor opened with.
            const fresh = await inventory.load();
            const result = fresh.ok
              ? await saveBulk(fresh.value.products, box.products, changes)
              : { ok: false as const, message: fresh.message };
            setBusy(false);
            if (!result.ok) return result.message;
            setBox(null);
            setSelected(new Set());
            setNotice(`Updated ${result.count} product${result.count === 1 ? "" : "s"}.`);
            await reload();
            return "";
          }}
        />
      )}
      {box?.kind === "history" && (
        <div className="modal-backdrop" id="stockHistoryModal">
          <section
            className="product-modal stock-history-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="stockHistoryTitle"
          >
            <div className="modal-header">
              <div>
                <div className="eyebrow">INVENTORY</div>
                <h2 id="stockHistoryTitle">{`${box.product.name} history`}</h2>
              </div>
              <button
                className="modal-close"
                type="button"
                aria-label="Close stock history"
                onClick={() => setBox(null)}
              >
                ×
              </button>
            </div>
            <div className="stock-history-list" id="stockHistoryList">
              {box.error ? (
                <p className="modal-help">{box.error}</p>
              ) : !box.entries ? (
                <p className="modal-help">Loading…</p>
              ) : box.entries.length ? (
                box.entries.map((entry, index) => (
                  <div className="stock-history-row" key={index}>
                    <span>
                      <strong>{`${entry.adjustment > 0 ? "+" : ""}${entry.adjustment}`}</strong>{" "}
                      {entry.reason}
                    </span>
                    <small>
                      {`${entry.previousStock} → ${entry.stockAfter} · ${new Date(entry.date).toLocaleString()}${entry.reference ? ` · ${entry.reference}` : ""}`}
                    </small>
                  </div>
                ))
              ) : (
                <p className="modal-help">No stock changes recorded yet.</p>
              )}
            </div>
          </section>
        </div>
      )}
      {box?.kind === "delete" && (
        <div className="modal-backdrop delete-modal-backdrop" id="deleteProductModal">
          <section
            className="product-modal delete-product-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="deleteProductTitle"
          >
            <div className="modal-header">
              <div>
                <div className="eyebrow">INVENTORY</div>
                <h2 id="deleteProductTitle">Delete product?</h2>
              </div>
              <button
                className="modal-close"
                type="button"
                aria-label="Close delete confirmation"
                onClick={() => setBox(null)}
              >
                ×
              </button>
            </div>
            <p className="delete-modal-copy">
              {`${box.product.name} moves to Settings, Archive, where you can restore it. Its past sales and stock history stay.`}
            </p>
            <div className="modal-actions">
              <button className="modal-cancel" type="button" onClick={() => setBox(null)}>
                CANCEL
              </button>
              <button
                className="modal-delete"
                type="button"
                disabled={busy}
                onClick={() => void run(inventory.archive(box.product.id))}
              >
                DELETE PRODUCT
              </button>
            </div>
          </section>
        </div>
      )}
      {box?.kind === "product" && (
        <ProductForm
          key={`${box.product?.id ?? "new"}-${box.barcode ?? ""}`}
          product={box.product}
          category={box.category}
          data={data}
          busy={busy}
          lookupStatus={box.status ?? ""}
          newBarcode={box.barcode ?? ""}
          onOpen={(product, status, barcode) =>
            product
              ? setBox({
                  kind: "product",
                  product,
                  category: product.category,
                  status,
                  ...(barcode ? { barcode } : {}),
                })
              : openNewProduct(box.category, { status, ...(barcode ? { barcode } : {}) })
          }
          onClose={() => setBox(null)}
          onSave={async (product) => {
            const save = async () => {
              if (await run(inventory.saveProduct(product))) setLastUsedCategory(product.category);
            };
            // Only a new product can clash with an archived one.
            if (box.product) await save();
            else await unlessArchived("product", product.name, save);
          }}
        />
      )}
      {box?.kind === "category" && (
        <CategoryForm
          names={data.categories.map((category) => category.name)}
          busy={busy}
          onClose={() => setBox(null)}
          onSave={(category) =>
            void unlessArchived("category", category.name, () =>
              run(inventory.addCategory(category)),
            )
          }
        />
      )}
      {limitText && <ProductLimitDialog text={limitText} onClose={() => setLimitText("")} />}
      {archivedPrompt && (
        <ArchivedPrompt
          item={archivedPrompt.item}
          onClose={() => setArchivedPrompt(null)}
          onCreateNew={() => {
            const create = archivedPrompt.createNew;
            setArchivedPrompt(null);
            void create();
          }}
          onRestore={async () => {
            const { item } = archivedPrompt;
            const result = await archive.restore(item.kind, item.id);
            if (!result.ok) return result.message;
            setArchivedPrompt(null);
            setBox(null);
            setNotice(
              `${item.name} is back${result.value.categoryRestored ? `, with its category ${item.detail}` : ""}.`,
            );
            await reload();
            return null;
          }}
        />
      )}
    </AppShell>
  );
}

function AdjustStock({
  products,
  busy,
  onClose,
  onSave,
}: {
  products: InventoryProduct[];
  busy: boolean;
  onClose: () => void;
  onSave: (delta: number, reason: StockReason, note: string) => void;
}) {
  const [action, setAction] = useState<"add" | "remove">("add");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("Delivery");
  const [error, setError] = useState("");
  const product = products[0] as InventoryProduct;
  const units = new Set(products.map((entry) => entry.unit));
  const decimals = Math.min(...products.map((entry) => unitDecimals(entry.unit)));

  function save() {
    if (units.size > 1) {
      setError("Select products with the same unit for one stock adjustment.");
      return;
    }
    const amount = Number(quantity);
    if (!Number.isFinite(amount) || amount <= 0 || roundQuantity(amount, product.unit) !== amount) {
      setError(
        decimals
          ? `Type an amount above 0, up to ${decimals} decimals.`
          : "Type a whole number above 0.",
      );
      return;
    }
    const delta = action === "add" ? amount : -amount;
    const short = products.find((entry) => entry.stock + delta < 0);
    if (short) {
      setError(
        products.length > 1
          ? `${short.name} cannot go below zero stock.`
          : "There is not enough stock to remove that much.",
      );
      return;
    }
    const mapped = ADJUST_REASONS.find(([label]) => label === reason)?.[1] ?? "correction";
    onSave(delta, mapped, reason === "Expired" || reason === "Other" ? reason : "");
  }

  return (
    <div className="modal-backdrop" id="stockAdjustmentModal">
      <section
        className="product-modal stock-adjustment-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="stockAdjustmentTitle"
      >
        <div className="modal-header">
          <div>
            <div className="eyebrow">INVENTORY</div>
            <h2 id="stockAdjustmentTitle">Adjust stock</h2>
          </div>
          <button
            className="modal-close"
            type="button"
            aria-label="Close stock adjustment"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <p className="modal-help" id="stockAdjustmentProducts">
          {products.length > 1
            ? `${products.length} products: ${products.map((entry) => entry.name).join(", ")}`
            : `${product.name}: ${formatQuantity(product.stock, product.unit)} now`}
        </p>
        <div className="stock-adjustment-fields">
          <label>
            Action
            <select
              id="stockAdjustmentAction"
              value={action}
              onChange={(event) => setAction(event.target.value as "add" | "remove")}
            >
              <option value="add">Add stock</option>
              <option value="remove">Remove stock</option>
            </select>
          </label>
          <label>
            Quantity
            <input
              id="stockAdjustmentQuantity"
              type="number"
              min="0.001"
              step={decimals ? 1 / 10 ** decimals : 1}
              inputMode="decimal"
              placeholder="0"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </label>
          <label>
            Reason
            <select
              id="stockAdjustmentReason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            >
              {ADJUST_REASONS.map(([label]) => (
                <option key={label}>{label}</option>
              ))}
            </select>
          </label>
        </div>
        <small className="field-error" id="stockAdjustmentError">
          {error}
        </small>
        <div className="modal-actions">
          <button className="modal-cancel" type="button" onClick={onClose}>
            CANCEL
          </button>
          <button
            className="modal-save"
            id="saveStockAdjustment"
            type="button"
            disabled={busy}
            onClick={save}
          >
            SAVE ADJUSTMENT
          </button>
        </div>
      </section>
    </div>
  );
}

function CategoryForm({
  names,
  busy,
  onClose,
  onSave,
}: {
  names: string[];
  busy: boolean;
  onClose: () => void;
  onSave: (category: { name: string; iconId: string }) => void;
}) {
  // Nothing is chosen for the person: name and icon start empty. A category has no unit since
  // 2026-12-04 (20261214000001): each product has its own.
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("");
  const errors = categoryErrors({ name, icon }, names);
  const valid = Object.keys(errors).length === 0;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    onSave({ name: name.trim(), iconId: icon });
  }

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
            <h2 id="categoryModalTitle">Create Category</h2>
          </div>
          <button className="modal-close" type="button" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <form id="categoryForm" noValidate onSubmit={submit}>
          <label>
            Category name
            <input
              id="categoryName"
              type="text"
              placeholder="e.g. Bakery"
              required
              aria-invalid={Boolean(errors.name)}
              aria-describedby="categoryNameError"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <small className="field-error category-error" id="categoryNameError">
            {errors.name ?? ""}
          </small>
          <div
            className="category-icon-picker"
            id="categoryIconPicker"
            role="group"
            aria-labelledby="categoryIconLabel"
            aria-describedby="categoryIconError"
          >
            <span className="picker-label" id="categoryIconLabel">
              Category icon
            </span>
            <div className="icon-options">
              {Object.entries(CATEGORY_ICONS).map(([id, entry]) => (
                <button
                  key={id}
                  ref={iconTooltip}
                  type="button"
                  className={`icon-option${icon === id ? " selected" : ""}`}
                  data-icon={id}
                  data-label={entry.label}
                  aria-label={entry.label}
                  aria-pressed={icon === id}
                  onClick={() => setIcon(id)}
                >
                  <img src={entry.url} alt={entry.label} />
                </button>
              ))}
            </div>
            <small className="field-error category-error" id="categoryIconError">
              {errors.icon ?? ""}
            </small>
          </div>
          <div className="modal-actions">
            <button className="modal-cancel" type="button" onClick={onClose}>
              CANCEL
            </button>
            <button className="modal-save" type="submit" disabled={busy || !valid}>
              CREATE CATEGORY
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
