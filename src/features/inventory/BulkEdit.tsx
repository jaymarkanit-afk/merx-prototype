import { useEffect, useState, type FormEvent } from "react";
import { roundQuantity, unitDecimals, unitLabel } from "../../domain/units";
import type { InventoryProduct } from "../../repositories";
import type { BulkChange } from "./bulkSave";

const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** One row of the editor: the values as typed. */
type Row = { category: string; cost: string; price: string; stock: string };

/** The old Bulk edit box (js/inventory-bulk.js). */
export function BulkEdit({
  products,
  categories,
  busy,
  onClose,
  onSave,
}: {
  products: InventoryProduct[];
  categories: string[];
  busy: boolean;
  onClose: () => void;
  /** Returns "" when saved, or the reason it was not. */
  onSave: (changes: BulkChange[]) => Promise<string>;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    products.map((product) => ({
      category: product.category,
      cost: product.costPrice === null ? "" : String(product.costPrice),
      price: String(product.price),
      stock: String(product.stock),
    })),
  );
  const [common, setCommon] = useState({
    category: "",
    cost: "",
    price: "",
    stock: "",
  });
  const [message, setMessage] = useState({ text: "", error: false });
  const [lossAsked, setLossAsked] = useState(false);
  const [lossOk, setLossOk] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // The old numberValue: a non-negative number with the decimals the field allows.
  function read(text: string, field: "cost" | "price" | "stock", product: InventoryProduct) {
    const raw = text.trim();
    if (field === "cost" && !raw && product.costPrice === null) return null;
    const decimals = field === "stock" ? unitDecimals(product.unit) : 2;
    const pattern = decimals === 0 ? /^\d+$/ : new RegExp(`^\\d+(?:\\.\\d{1,${decimals}})?$`);
    const value = Number(raw);
    if (raw === "" || !pattern.test(raw) || !Number.isFinite(value) || value < 0) {
      const label =
        field === "stock"
          ? `stock in ${unitLabel(product.unit)}`
          : field === "cost"
            ? "cost"
            : "sell price";
      throw new Error(
        `${product.name}: enter a non-negative ${label}${decimals ? ` with up to ${decimals} decimal places` : " as a whole number"}.`,
      );
    }
    return field === "stock" ? roundQuantity(value, product.unit) : roundMoney(value);
  }

  function apply() {
    const fields = (["category", "cost", "price", "stock"] as const).filter(
      (field) => common[field] !== "",
    );
    if (!fields.length) {
      setMessage({ text: "Enter at least one common value to apply.", error: true });
      return;
    }
    try {
      const next = rows.map((row, index) => {
        const product = products[index] as InventoryProduct;
        const updated = { ...row };
        for (const field of fields) {
          if (field === "category") {
            updated.category = common.category;
            continue;
          }
          const value = read(common[field], field, product) ?? 0;
          updated[field] = String(value);
        }
        return updated;
      });
      // Filled only after every selected row accepts the common values.
      setRows(next);
      setLossAsked(false);
      setLossOk(false);
      setMessage({
        text: "Values applied to the rows. Review them, then save your changes.",
        error: false,
      });
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const changes: BulkChange[] = [];
      const losses: string[] = [];
      rows.forEach((row, index) => {
        const product = products[index] as InventoryProduct;
        if (!categories.includes(row.category))
          throw new Error(`${product.name}: choose an existing category.`);
        const change = {
          id: product.id,
          category: row.category,
          costPrice: read(row.cost, "cost", product),
          price: read(row.price, "price", product) ?? 0,
          stock: read(row.stock, "stock", product) ?? 0,
        };
        const changed =
          change.category !== product.category ||
          change.costPrice !== product.costPrice ||
          change.price !== product.price ||
          change.stock !== product.stock;
        if (changed) changes.push(change);
        if (
          change.costPrice !== null &&
          change.price < change.costPrice &&
          (change.price !== product.price || change.costPrice !== product.costPrice)
        )
          losses.push(product.name);
      });
      if (!changes.length) {
        setMessage({ text: "No changes to save.", error: false });
        return;
      }
      setLossAsked(losses.length > 0);
      if (losses.length && !lossOk) {
        setMessage({
          text: `${losses.length} product${losses.length === 1 ? "" : "s"} will sell below cost. Check the confirmation below to continue.`,
          error: true,
        });
        return;
      }
      const problem = await onSave(changes);
      if (problem) setMessage({ text: problem, error: true });
    } catch (error) {
      setMessage({ text: (error as Error).message, error: true });
    }
  }

  const edit = (index: number, field: keyof Row, value: string) => {
    setRows((current) =>
      current.map((row, at) => (at === index ? { ...row, [field]: value } : row)),
    );
    setLossAsked(false);
    setLossOk(false);
    setMessage({ text: "", error: false });
  };
  const count = products.length;
  const plural = count === 1 ? "" : "s";

  return (
    <div
      className="modal-backdrop"
      id="bulkEditModal"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="product-modal bulk-edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulkEditTitle"
      >
        <div className="modal-header">
          <div>
            <div className="eyebrow">INVENTORY</div>
            <h2 id="bulkEditTitle">{`Bulk edit ${count} product${plural}`}</h2>
          </div>
          <button
            className="modal-close"
            id="closeBulkEdit"
            type="button"
            aria-label="Close bulk editor"
            onClick={onClose}
          >
            ×
          </button>
        </div>
        <p className="bulk-help">
          Edit each row, or fill in common values below and apply them to every selected row. Review
          before saving.
        </p>
        <form id="bulkEditForm" noValidate onSubmit={(event) => void submit(event)}>
          <fieldset className="bulk-common">
            <legend>Common values (optional)</legend>
            <label>
              Category
              <select
                id="bulkCategory"
                value={common.category}
                onChange={(event) => setCommon({ ...common, category: event.target.value })}
              >
                <option value="">Keep each category</option>
                {categories.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Cost
              <input
                id="bulkCost"
                type="number"
                min="0"
                step="0.01"
                placeholder="Keep current"
                value={common.cost}
                onChange={(event) => setCommon({ ...common, cost: event.target.value })}
              />
            </label>
            <label>
              Sell price
              <input
                id="bulkPrice"
                type="number"
                min="0"
                step="0.01"
                placeholder="Keep current"
                value={common.price}
                onChange={(event) => setCommon({ ...common, price: event.target.value })}
              />
            </label>
            <label>
              Stock
              <input
                id="bulkStock"
                type="number"
                min="0"
                step="0.001"
                placeholder="Keep current"
                value={common.stock}
                onChange={(event) => setCommon({ ...common, stock: event.target.value })}
              />
            </label>
            <button id="applyBulkValues" className="bulk-secondary" type="button" onClick={apply}>
              Apply to rows
            </button>
          </fieldset>
          <p className="bulk-help">
            Stock uses the unit shown on each row. Blank common values leave that column unchanged.
            A new stock total is saved as a counted change.
          </p>
          <div
            className="bulk-table-wrap"
            tabIndex={0}
            role="region"
            aria-label="Selected products to edit"
          >
            <table className="bulk-edit-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Category</th>
                  <th>Cost</th>
                  <th>Sell price</th>
                  <th>Total stock</th>
                </tr>
              </thead>
              <tbody id="bulkEditRows">
                {rows.map((row, index) => {
                  const product = products[index] as InventoryProduct;
                  const unit = unitLabel(product.unit);
                  return (
                    <tr key={product.id} data-bulk-index={index}>
                      <th scope="row">
                        {product.name}
                        <small>{unit}</small>
                      </th>
                      <td>
                        <select
                          data-field="category"
                          aria-label={`Category for ${product.name}`}
                          value={row.category}
                          onChange={(event) => edit(index, "category", event.target.value)}
                        >
                          {categories.map((name) => (
                            <option key={name} value={name}>
                              {name}
                            </option>
                          ))}
                        </select>
                      </td>
                      {(
                        [
                          ["cost", "Cost", "0.01"],
                          ["price", "Sell price", "0.01"],
                          [
                            "stock",
                            `Total stock in ${unit}`,
                            String(10 ** -unitDecimals(product.unit)),
                          ],
                        ] as const
                      ).map(([field, label, step]) => (
                        <td key={field}>
                          <input
                            data-field={field}
                            type="number"
                            min="0"
                            step={step}
                            aria-label={`${label} for ${product.name}`}
                            value={row[field]}
                            onChange={(event) => edit(index, field, event.target.value)}
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p
            className={`bulk-message${message.error ? " is-error" : ""}`}
            id="bulkEditMessage"
            role="status"
            hidden={!message.text}
          >
            {message.text}
          </p>
          <label className="loss-confirm" id="bulkLossConfirmField" hidden={!lossAsked}>
            <input
              id="bulkLossConfirm"
              type="checkbox"
              checked={lossOk}
              onChange={(event) => setLossOk(event.target.checked)}
            />
            <span>I understand that the changed prices will sell some products below cost.</span>
          </label>
          <div className="modal-actions">
            <button className="modal-cancel" id="cancelBulkEdit" type="button" onClick={onClose}>
              CANCEL
            </button>
            <button className="modal-save" id="saveBulkEdit" type="submit" disabled={busy}>
              {`SAVE ${count} PRODUCT${plural.toUpperCase()}`}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
