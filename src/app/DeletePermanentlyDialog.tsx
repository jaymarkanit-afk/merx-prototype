import { useState, type FormEvent } from "react";
import { sameName, type ArchiveKind } from "../repositories/archive";
import { FormDialog } from "./FormDialog";

const WHAT: Record<ArchiveKind, string> = {
  customer: "Suki",
  product: "product",
  category: "category",
};
const EXPLAIN: Record<ArchiveKind, string> = {
  customer:
    "If this Suki never bought anything, they are deleted. If they did, their name, phone and card are erased and their past sales stay.",
  product:
    "If this product was never sold and never had stock, it is deleted. Otherwise it is hidden for good and its past sales stay.",
  category:
    "If no product ever used this category, it is deleted. Otherwise it is hidden for good and its past sales stay.",
};

/**
 * Delete permanently, confirmed by typing the item's name. It cannot be undone, so the Delete
 * button stays off until the name matches (capitals and spaces aside).
 */
export function DeletePermanentlyDialog({
  kind,
  name,
  onClose,
  onDelete,
}: {
  kind: ArchiveKind;
  name: string;
  onClose: () => void;
  /** Resolves to an error message, or null once deleted. */
  onDelete: (typed: string) => Promise<string | null>;
}) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const matches = sameName(typed, name);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!matches || busy) return;
    setBusy(true);
    setError("");
    const problem = await onDelete(typed);
    if (problem) {
      setError(problem);
      setBusy(false);
    }
  }

  return (
    <FormDialog
      title={`Delete ${name} permanently?`}
      onClose={onClose}
      className="delete-forever-dialog"
    >
      <form className="app-form-dialog-body" onSubmit={(event) => void submit(event)}>
        <p>{EXPLAIN[kind]} This cannot be undone.</p>
        <label className="app-form-label" htmlFor="deleteForeverName">
          Type the {WHAT[kind]}'s name, {name}, to confirm
        </label>
        <div className="app-form-input-wrap">
          <input
            autoFocus
            autoComplete="off"
            className="app-form-input"
            id="deleteForeverName"
            onChange={(event) => setTyped(event.target.value)}
            value={typed}
          />
        </div>
        {error && (
          <p className="app-form-error" role="alert">
            {error}
          </p>
        )}
        <div className="confirm-dialog-actions">
          <button className="confirm-dialog-button is-cancel" type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            className="confirm-dialog-button modal-delete"
            type="submit"
            disabled={!matches || busy}
          >
            {busy ? "Deleting…" : "Delete permanently"}
          </button>
        </div>
      </form>
    </FormDialog>
  );
}
