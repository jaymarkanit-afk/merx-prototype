import { useState, type FormEvent } from "react";
import { FormDialog } from "../../app/FormDialog";
import { formatPeso } from "../../domain/money";
import type { ReturnDialogData } from "../../domain/reports";
import type { ReturnLine, ReturnReason } from "../../repositories/reports";

const REASONS: ReturnReason[] = [
  "Customer returned",
  "Wrong item",
  "Damaged",
  "Cashier mistake",
  "Other",
];
const roundMoney = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100;
const isMeasured = (unit: string) => unit === "kg" || unit === "L";

export function ReturnSaleDialog({
  sale,
  onClose,
  onSubmit,
}: {
  sale: ReturnDialogData;
  onClose: () => void;
  onSubmit: (items: ReturnLine[], reason: ReturnReason, note: string) => Promise<string | null>;
}) {
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<ReturnReason | null>(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const items = sale.items.map((item) => ({
    ...item,
    selectedQuantity: Math.min(item.quantity, Math.max(0, quantities[item.saleItemId] ?? 0)),
  }));
  const selected: ReturnLine[] = items
    .filter((item) => item.selectedQuantity > 0)
    .map(({ saleItemId, selectedQuantity }) => ({
      saleItemId,
      quantity: selectedQuantity,
    }));
  const returnedGross = items.reduce((sum, item) => {
    if (!item.selectedQuantity) return sum;
    const gross =
      item.selectedQuantity === item.quantity
        ? item.lineTotal
        : roundMoney((item.lineTotalSold * item.selectedQuantity) / item.quantitySold);
    return sum + gross;
  }, 0);
  const fullReturn =
    items.length > 0 && items.every((item) => item.selectedQuantity === item.quantity);
  const cumulativeGross = sale.returnedGross + returnedGross;
  const rewardTarget = fullReturn
    ? sale.originalReward - sale.returnedReward
    : sale.originalTotal > 0
      ? roundMoney((sale.originalReward * cumulativeGross) / sale.originalTotal) -
        sale.returnedReward
      : 0;
  const refundTotal = Math.max(0, roundMoney(returnedGross - rewardTarget));
  const paid = roundMoney(sale.originalTotal - sale.originalReward);

  function setQuantity(saleItemId: string, unit: string, remaining: number, wanted: number) {
    const picked = Number.isFinite(wanted) ? Math.min(remaining, Math.max(0, wanted)) : 0;
    setQuantities((current) => ({
      ...current,
      [saleItemId]: Number(picked.toFixed(isMeasured(unit) ? 3 : 0)),
    }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason || !selected.length || saving) return;
    setSaving(true);
    setError("");
    const message = await onSubmit(selected, reason, note.trim());
    if (message) {
      setError(message);
      setSaving(false);
    }
  }

  return (
    <FormDialog
      title={`Return sale ${sale.transactionNumber}`}
      onClose={onClose}
      className="return-sale-dialog"
    >
      <form className="app-form-dialog-body return-form" onSubmit={(event) => void submit(event)}>
        <p className="return-sale-date">
          {new Date(sale.date).toLocaleString()} · Paid {formatPeso(paid)}
          {sale.returnedGross > 0 &&
            ` · Already returned ${formatPeso(roundMoney(sale.returnedGross - sale.returnedReward))}`}
        </p>
        <fieldset className="return-items">
          <legend>Choose quantity to return</legend>
          <button
            className="return-select-all"
            onClick={() =>
              setQuantities(
                Object.fromEntries(sale.items.map((item) => [item.saleItemId, item.quantity])),
              )
            }
            type="button"
          >
            Select everything
          </button>
          {items.map((item, index) => {
            const alreadyReturned = item.quantitySold - item.quantity;
            const quantity = item.selectedQuantity;
            const step = isMeasured(item.unit) ? 0.1 : 1;
            const change = (wanted: number) =>
              setQuantity(item.saleItemId, item.unit, item.quantity, wanted);
            return (
              <div className="return-item-row" key={item.saleItemId}>
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    Sold {item.quantitySold} {item.unit} · returned {alreadyReturned} · remaining{" "}
                    {item.quantity}
                  </small>
                </span>
                <span className="return-stepper">
                  <button
                    aria-label={`One less ${item.name}`}
                    disabled={quantity <= 0}
                    onClick={() => change(quantity - step)}
                    type="button"
                  >
                    −
                  </button>
                  <input
                    autoFocus={index === 0}
                    aria-label={`Quantity to return ${item.name}`}
                    inputMode={isMeasured(item.unit) ? "decimal" : "numeric"}
                    max={item.quantity}
                    min="0"
                    onChange={(event) => change(Number(event.target.value))}
                    step={isMeasured(item.unit) ? "0.001" : "1"}
                    type="number"
                    value={quantity}
                  />
                  <button
                    aria-label={`One more ${item.name}`}
                    disabled={quantity >= item.quantity}
                    onClick={() => change(quantity + step)}
                    type="button"
                  >
                    +
                  </button>
                </span>
              </div>
            );
          })}
        </fieldset>
        <fieldset className="return-reason">
          <legend>
            Reason <span aria-hidden="true">*</span>
          </legend>
          <div className="return-reason-options">
            {REASONS.map((option) => (
              <button
                aria-pressed={reason === option}
                className={reason === option ? "is-selected" : ""}
                key={option}
                onClick={() => setReason(option)}
                type="button"
              >
                {option}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="app-form-label" htmlFor="returnNote">
          Optional note
        </label>
        <textarea
          className="app-form-textarea"
          id="returnNote"
          maxLength={200}
          onChange={(event) => setNote(event.target.value)}
          value={note}
        />
        <div className="return-refund-total" aria-live="polite">
          <span>Refund total</span>
          <strong>{formatPeso(refundTotal)}</strong>
        </div>
        {error && (
          <p className="app-form-error" role="alert">
            {error}
          </p>
        )}
        <div className="confirm-dialog-actions">
          <button
            className="confirm-dialog-button is-cancel"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            Cancel
          </button>
          <button
            className="confirm-dialog-button is-confirm"
            disabled={saving || !selected.length || !reason}
            type="submit"
          >
            {saving ? "Saving…" : "Confirm return"}
          </button>
        </div>
      </form>
    </FormDialog>
  );
}
