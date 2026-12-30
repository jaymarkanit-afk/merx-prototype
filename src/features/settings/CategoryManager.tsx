import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import type { ConfirmQuestion } from "../../app/ConfirmDialog";
import { iconTooltip } from "../../app/iconTooltip";
import type { SettingsCategory, SettingsRepository, WriteResult } from "../../repositories";
import { CATEGORY_ICONS, iconUrl } from "../inventory/icons";
import { categoryCount, plural } from "./words";

const ICON_PATHS = {
  up: <path d="m6 14 6-6 6 6" />,
  down: <path d="m6 10 6 6 6-6" />,
  rename: (
    <>
      <path d="m4 16.5V20h3.5L18 9.5 14.5 6 4 16.5Z" />
      <path d="m13 7.5 3.5 3.5" />
    </>
  ),
  delete: <path d="M5 7h14M10 11v6M14 11v6M9 7l1-2h4l1 2m-9 0 1 13h8l1-13" />,
};
const actionIcon = (name: keyof typeof ICON_PATHS) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {ICON_PATHS[name]}
  </svg>
);

// Keeps Tab and Shift+Tab inside the open box, as the old keepCategoryFocus.
function keepFocus(event: globalThis.KeyboardEvent, box: HTMLElement | null) {
  if (event.key !== "Tab" || !box) return;
  const focusable = [
    ...box.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), summary, [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((element) => element.offsetParent !== null);
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  if (!first || !last) return;
  if (!box.contains(document.activeElement)) {
    event.preventDefault();
    first.focus();
  } else if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/** The old Manage categories box, and the Move products before deleting box on top of it. */
export function CategoryManager({
  categories,
  settings,
  ask,
  onChanged,
  onClose,
}: {
  categories: SettingsCategory[];
  settings: SettingsRepository;
  ask: (question: ConfirmQuestion) => Promise<boolean>;
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<{ text: string; error: boolean }>({
    text: "",
    error: false,
  });
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const [rowError, setRowError] = useState<{ id: string; text: string } | null>(null);
  const [deleting, setDeleting] = useState<SettingsCategory | null>(null);
  const [moveTo, setMoveTo] = useState("");
  const [dragOver, setDragOver] = useState<string | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const deleteDialog = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const moveSelect = useRef<HTMLSelectElement>(null);
  const deleteOpener = useRef<HTMLElement | null>(null);
  const statusTimer = useRef<number | undefined>(undefined);
  const renameCancelled = useRef(false);
  const deletingRef = useRef(deleting);
  const closeRef = useRef(onClose);
  useEffect(() => {
    deletingRef.current = deleting;
    closeRef.current = onClose;
  });

  const lower = query.trim().toLowerCase();
  const visible = categories.filter((category) => category.name.toLowerCase().includes(lower));

  function flash(text: string, error = false) {
    setStatus({ text, error });
    window.clearTimeout(statusTimer.current);
    if (text) {
      statusTimer.current = window.setTimeout(() => setStatus({ text: "", error }), 1500);
    }
  }
  useEffect(() => () => window.clearTimeout(statusTimer.current), []);

  async function done(result: WriteResult, success = "Saved") {
    await onChanged();
    if (result.ok) flash(success);
    else flash(result.message, true);
    return result.ok;
  }

  function closeDelete() {
    setDeleting(null);
    // After Move & Delete that row is gone, so focus goes back to the search box instead.
    const back = deleteOpener.current?.isConnected ? deleteOpener.current : search.current;
    back?.focus();
    deleteOpener.current = null;
  }

  // The page behind stays still while the box is open; focus starts in the search box.
  useEffect(() => {
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    search.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => {
      // The move box is on top: Escape cancels it only, and Tab stays inside it.
      if (deletingRef.current) {
        if (event.key === "Escape") {
          event.preventDefault();
          setDeleting(null);
          const back = deleteOpener.current?.isConnected ? deleteOpener.current : search.current;
          back?.focus();
          return;
        }
        keepFocus(event, deleteDialog.current);
        return;
      }
      if (event.key === "Escape") {
        closeRef.current();
        return;
      }
      keepFocus(event, dialog.current);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, []);

  useEffect(() => {
    if (deleting) moveSelect.current?.focus();
  }, [deleting]);

  async function move(category: SettingsCategory, step: number) {
    if (lower) {
      flash("Clear search to reorder.", true);
      return;
    }
    const ids = categories.map((entry) => entry.id);
    const from = ids.indexOf(category.id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= ids.length) return;
    ids.splice(to, 0, ids.splice(from, 1)[0] ?? "");
    await done(await settings.reorderCategories(ids));
  }

  function startRename(category: SettingsCategory) {
    renameCancelled.current = false;
    setRenaming({ id: category.id, value: category.name });
  }

  async function saveRename(category: SettingsCategory, value: string) {
    const name = value.trim();
    if (!name) {
      setRowError({ id: category.id, text: "Category names cannot be empty." });
      return;
    }
    const duplicate = categories.some(
      (entry) => entry.id !== category.id && entry.name.toLowerCase() === name.toLowerCase(),
    );
    if (duplicate) {
      setRowError({ id: category.id, text: "That category name already exists." });
      return;
    }
    setRenaming(null);
    setRowError(null);
    if (name === category.name) {
      flash("Saved");
      return;
    }
    await done(await settings.renameCategory(category.id, name));
  }

  async function remove(category: SettingsCategory, opener: HTMLElement) {
    if (category.products > 0) {
      deleteOpener.current = opener;
      setMoveTo(categories.find((entry) => entry.id !== category.id)?.id ?? "");
      setDeleting(category);
      return;
    }
    const confirmed = await ask({
      title: `Delete the ${category.name} category?`,
      message: "It has no products, so none will be moved.",
      confirmLabel: "Delete category",
      cancelLabel: "Keep category",
      tone: "danger",
    });
    if (confirmed) await done(await settings.deleteCategory(category.id, null));
  }

  function onDrop(event: DragEvent, target: SettingsCategory) {
    setDragOver(null);
    const source = event.dataTransfer.getData("text/plain");
    if (!source || source === target.id || lower) return;
    event.preventDefault();
    const ids = categories.map((entry) => entry.id);
    const from = ids.indexOf(source);
    const to = ids.indexOf(target.id);
    if (from < 0 || to < 0) return;
    ids.splice(to, 0, ids.splice(from, 1)[0] ?? "");
    void settings.reorderCategories(ids).then((result) => done(result));
  }

  const others = deleting ? categories.filter((entry) => entry.id !== deleting.id) : [];

  return (
    <>
      <div
        className="settings-modal category-management-modal"
        id="categoryManagementModal"
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div
          ref={dialog}
          className="settings-dialog category-management-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="categoryManagementTitle"
        >
          <div className="category-management-dialog-header">
            <div>
              <div className="eyebrow">CATEGORY MANAGEMENT</div>
              <h2 id="categoryManagementTitle">Manage categories</h2>
              <small id="categoryManagementModalSummary">{categoryCount(categories.length)}</small>
            </div>
            <button
              className="dialog-close settings-button-ghost"
              id="closeCategoryManagement"
              type="button"
              aria-label="Close category management"
              onClick={onClose}
            >
              ×
            </button>
          </div>
          <div className="category-management-toolbar">
            <label className="category-management-search">
              <span className="sr-only">Search categories</span>
              <span className="category-management-search-icon" aria-hidden="true"></span>
              <input
                ref={search}
                id="categoryManagementSearch"
                type="search"
                placeholder="Search categories…"
                autoComplete="off"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button
                className="settings-button-ghost"
                id="clearCategoryManagementSearch"
                type="button"
                aria-label="Clear category search"
                hidden={!query}
                onClick={() => {
                  setQuery("");
                  search.current?.focus();
                }}
              >
                ×
              </button>
            </label>
            <small id="categoryManagementReorderNote" hidden={!lower}>
              Clear search to reorder.
            </small>
          </div>
          <div
            id="categoryManagementList"
            className="category-management-list"
            aria-label="Categories"
          >
            {visible.map((category) => {
              const index = categories.indexOf(category);
              const editing = renaming?.id === category.id;
              const error = rowError?.id === category.id ? rowError.text : "";
              return (
                <div
                  key={category.id}
                  className={`category-management-row${dragOver === category.id ? " is-drag-over" : ""}`}
                  data-category={category.name}
                  draggable={!lower}
                  onDragStart={(event) => {
                    if (lower) {
                      event.preventDefault();
                      return;
                    }
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", category.id);
                  }}
                  onDragOver={(event) => {
                    if (lower) return;
                    event.preventDefault();
                    setDragOver(category.id);
                  }}
                  onDragLeave={() => setDragOver(null)}
                  onDrop={(event) => onDrop(event, category)}
                >
                  <div className="category-management-main">
                    <img
                      src={iconUrl(category.iconId)}
                      alt=""
                      className="category-management-icon"
                    />
                    <span className="category-management-details">
                      {editing ? (
                        <input
                          className="category-management-edit"
                          type="text"
                          maxLength={60}
                          autoFocus
                          onFocus={(event) => event.target.select()}
                          value={renaming.value}
                          aria-label={`Rename category ${category.name}`}
                          aria-invalid={error ? "true" : undefined}
                          onChange={(event) =>
                            setRenaming({ id: category.id, value: event.target.value })
                          }
                          onBlur={(event) => {
                            // Escape removes the box, which can blur it; that is not a save.
                            if (renameCancelled.current) return;
                            void saveRename(category, event.target.value);
                          }}
                          onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              event.currentTarget.blur();
                            }
                            if (event.key === "Escape") {
                              event.preventDefault();
                              event.stopPropagation();
                              event.nativeEvent.stopImmediatePropagation();
                              renameCancelled.current = true;
                              setRenaming(null);
                              setRowError(null);
                            }
                          }}
                        />
                      ) : (
                        <button
                          type="button"
                          className="category-management-name"
                          data-category-action="rename"
                          aria-label={`Rename category ${category.name}`}
                          onClick={() => startRename(category)}
                        >
                          {category.name}
                        </button>
                      )}
                      <small className="category-management-count">
                        {plural(category.products, "product", "products")}
                      </small>
                    </span>
                  </div>
                  <details className="category-management-edit-panel">
                    <summary>Edit category</summary>
                    <details className="category-management-icon-editor">
                      <summary>Change category icon</summary>
                      <div
                        className="category-management-icon-picker"
                        aria-label={`Choose icon for ${category.name}`}
                      >
                        <small className="category-management-icon-label">
                          Choose category icon
                        </small>
                        {Object.entries(CATEGORY_ICONS).map(([id, icon]) => {
                          const selected = id === category.iconId;
                          return (
                            <button
                              key={id}
                              ref={iconTooltip}
                              type="button"
                              className={`category-icon-option${selected ? " is-selected" : ""}`}
                              data-category-icon={id}
                              data-category={category.name}
                              data-label={icon.label}
                              title={icon.label}
                              aria-label={icon.label}
                              aria-pressed={selected}
                              onClick={() =>
                                void settings
                                  .setCategoryIcon(category.id, id)
                                  .then((result) => done(result, "Icon saved"))
                              }
                            >
                              <img src={icon.url} alt={icon.label} />
                            </button>
                          );
                        })}
                      </div>
                    </details>
                    <div className="category-management-actions">
                      <button
                        className="settings-button-ghost"
                        type="button"
                        data-category-action="up"
                        aria-label="Move category up"
                        disabled={index === 0}
                        onClick={() => void move(category, -1)}
                      >
                        {actionIcon("up")}
                      </button>
                      <button
                        className="settings-button-ghost"
                        type="button"
                        data-category-action="down"
                        aria-label="Move category down"
                        disabled={index === categories.length - 1}
                        onClick={() => void move(category, 1)}
                      >
                        {actionIcon("down")}
                      </button>
                      <button
                        className="settings-button-ghost"
                        type="button"
                        data-category-action="rename"
                        aria-label="Rename category"
                        onClick={() => startRename(category)}
                      >
                        {actionIcon("rename")}
                      </button>
                      <button
                        className="settings-button-ghost"
                        type="button"
                        data-category-action="delete"
                        aria-label="Delete category"
                        onClick={(event) => void remove(category, event.currentTarget)}
                      >
                        {actionIcon("delete")}
                      </button>
                    </div>
                  </details>
                  <small className="category-management-error" role="alert" hidden={!error}>
                    {error}
                  </small>
                </div>
              );
            })}
          </div>
          <div
            id="categoryManagementEmpty"
            className="category-management-empty"
            hidden={visible.length > 0}
          >
            <span className="category-management-empty-icon" aria-hidden="true">
              ⌕
            </span>
            <span>No categories found. Try a different name.</span>
          </div>
          <div className="category-management-footer">
            <div
              className={`category-management-modal-status${status.error ? " is-error" : ""}`}
              id="categoryManagementStatus"
              role="status"
              aria-live="polite"
            >
              {status.text}
            </div>
            <div className="settings-dialog-actions">
              <button
                className="settings-button-primary"
                id="doneCategoryManagement"
                type="button"
                onClick={onClose}
              >
                DONE
              </button>
            </div>
          </div>
        </div>
      </div>
      <div
        className="settings-modal category-delete-modal"
        id="categoryDeleteModal"
        hidden={!deleting}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDelete();
        }}
      >
        <div
          ref={deleteDialog}
          className="settings-dialog"
          role="dialog"
          aria-modal="true"
          aria-labelledby="categoryDeleteTitle"
        >
          <div className="dialog-heading">
            <div>
              <div className="eyebrow">CATEGORY MANAGEMENT</div>
              <h2 id="categoryDeleteTitle">Move products before deleting</h2>
            </div>
            <button
              className="dialog-close settings-button-ghost"
              id="closeCategoryDelete"
              type="button"
              aria-label="Close"
              onClick={closeDelete}
            >
              ×
            </button>
          </div>
          <p id="categoryDeleteCopy">
            {deleting
              ? `${plural(deleting.products, "product", "products")} belong to ${deleting.name}. Choose another category so they are not orphaned.`
              : ""}
          </p>
          <label className="category-move-field">
            Move products to
            <select
              ref={moveSelect}
              id="categoryMoveTarget"
              value={moveTo}
              disabled={others.length === 0}
              onChange={(event) => setMoveTo(event.target.value)}
            >
              {others.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
          <div className="settings-dialog-actions">
            <button
              className="settings-button-secondary"
              id="cancelCategoryDelete"
              type="button"
              onClick={closeDelete}
            >
              CANCEL
            </button>
            <button
              className="settings-button-danger"
              id="confirmCategoryDelete"
              type="button"
              onClick={() => {
                if (!deleting || !moveTo) return;
                void settings.deleteCategory(deleting.id, moveTo).then(async (result) => {
                  await onChanged();
                  if (!result.ok) {
                    flash(result.message, true);
                    return;
                  }
                  closeDelete();
                  flash("Saved");
                });
              }}
            >
              MOVE &amp; DELETE
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
