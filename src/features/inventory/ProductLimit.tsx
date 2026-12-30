import { FormDialog } from "../../app/FormDialog";
import { EACH_COUNTS_ONCE, productLimitLine, type ProductLimit } from "../../domain/productLimit";
import "./productLimit.css";

/** "150 of 250 products", a warning from 90%. */
export function ProductLimitLine({ limit }: { limit: ProductLimit }) {
  const { text, warning } = productLimitLine(limit);
  return (
    <div className={warning ? "product-limit is-warning" : "product-limit"} id="productLimit">
      <p className="product-limit-count" role="status">
        {text}
      </p>
      <p>{EACH_COUNTS_ONCE}</p>
    </div>
  );
}

/** Shown instead of the product form when the store is at its limit. */
export function ProductLimitDialog({ text, onClose }: { text: string; onClose: () => void }) {
  return (
    <FormDialog title="Product limit" onClose={onClose}>
      <div className="app-form-dialog-body">
        <p>{text}</p>
        <div className="confirm-dialog-actions">
          <button className="confirm-dialog-button is-confirm" type="button" onClick={onClose}>
            OK
          </button>
        </div>
      </div>
    </FormDialog>
  );
}
