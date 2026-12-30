import { useState } from "react";
import type { ArchivedItem } from "../repositories/archive";
import { FormDialog } from "./FormDialog";

/**
 * Shown when something is about to be made with the name of an archived one. An archived name
 * never blocks a new item: Restore brings the old one back, Create new goes ahead.
 */
export function ArchivedPrompt({
  item,
  onRestore,
  onCreateNew,
  onClose,
}: {
  item: ArchivedItem;
  /** Resolves to an error message, or null once restored. */
  onRestore: () => Promise<string | null>;
  onCreateNew: () => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const when = new Date(item.archivedAt);
  const date = Number.isNaN(when.getTime())
    ? ""
    : ` on ${when.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" })}`;

  return (
    <FormDialog
      title="This one is archived. Restore it?"
      onClose={onClose}
      className="archived-prompt"
    >
      <div className="app-form-dialog-body">
        <p>
          {`"${item.name}" was archived${date}. Restore it, or create a new one with the same name.`}
        </p>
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
            className="confirm-dialog-button is-cancel"
            type="button"
            disabled={busy}
            onClick={onCreateNew}
          >
            Create new
          </button>
          <button
            className="confirm-dialog-button is-confirm"
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              setError("");
              void onRestore().then((problem) => {
                if (problem) {
                  setError(problem);
                  setBusy(false);
                }
              });
            }}
          >
            Restore
          </button>
        </div>
      </div>
    </FormDialog>
  );
}
