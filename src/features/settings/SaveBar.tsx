export type SaveStatus = { text: string; error: boolean };

/**
 * The bottom of a page whose settings are saved with Save. While something changed it shows
 * "You have changes that aren't saved." with Undo and Save (Save sends the page's form). Then it
 * says "Saved", or why saving failed, and what was typed stays. It stays in sight while scrolling.
 */
export function SaveBar({
  form,
  dirty,
  status,
  statusId,
  onUndo,
}: {
  form: string;
  dirty: boolean;
  status: SaveStatus;
  statusId: string;
  onUndo: () => void;
}) {
  return (
    <div className="st-save">
      {/* Always on the page, even empty, so a screen reader hears each new message. */}
      <p
        className={`settings-status st-status${status.error ? " settings-status-error" : ""}`}
        id={statusId}
        role="status"
        aria-live="polite"
      >
        {status.text}
      </p>
      {dirty && (
        <div className="st-bar">
          <span>You have changes that aren't saved.</span>
          <span className="st-bar-actions">
            <button className="st-bar-undo" type="button" onClick={onUndo}>
              Undo
            </button>
            <button className="st-bar-save" type="submit" form={form}>
              Save
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
