import { useCallback, useEffect, useMemo, useState } from "react";
import { deleteOutcomeText } from "../../app/archiveText";
import { DeletePermanentlyDialog } from "../../app/DeletePermanentlyDialog";
import { useRepositories } from "../../app/repositories";
import type { ArchiveData, ArchiveKind, ArchivedItem } from "../../repositories";

type Tab = { kind: ArchiveKind; key: keyof ArchiveData; label: string; empty: string };
const TAB: Record<ArchiveKind, Tab> = {
  customer: { kind: "customer", key: "customers", label: "Sukis", empty: "No archived Sukis." },
  product: { kind: "product", key: "products", label: "Products", empty: "No archived products." },
  category: {
    kind: "category",
    key: "categories",
    label: "Categories",
    empty: "No archived categories.",
  },
};
const TABS = [TAB.customer, TAB.product, TAB.category];
type Status = { text: string; error: boolean };

const archivedOn = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" });
};

/**
 * Settings, Archive: archived Sukis, products and categories, to restore or delete for good. The
 * page's title and line (sections.ts) say what it is; this is the card under them.
 */
export function ArchivePanel() {
  const { archive } = useRepositories();
  const [data, setData] = useState<ArchiveData | null>(null);
  const [tab, setTab] = useState<ArchiveKind>("customer");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<Status>({ text: "", error: false });
  const [busy, setBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<ArchivedItem | null>(null);

  // Loads again whenever something is restored or deleted.
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((count) => count + 1), []);
  useEffect(() => {
    let live = true;
    void archive.list().then((result) => {
      if (!live) return;
      if (result.ok) setData(result.value);
      else setStatus({ text: result.message, error: true });
    });
    return () => {
      live = false;
    };
  }, [archive, version]);

  const current = TAB[tab];
  const items = useMemo(() => {
    const all = data?.[current.key] ?? [];
    const lower = query.trim().toLowerCase();
    return lower
      ? all.filter((item) => `${item.name} ${item.detail}`.toLowerCase().includes(lower))
      : all;
  }, [data, current, query]);

  async function restore(item: ArchivedItem) {
    setBusy(item.id);
    setStatus({ text: "", error: false });
    const result = await archive.restore(item.kind, item.id);
    setBusy(null);
    if (!result.ok) {
      setStatus({ text: result.message, error: true });
      return;
    }
    const extra =
      item.kind === "customer"
        ? " Their points start again at 0."
        : result.value.categoryRestored
          ? ` Its category ${item.detail} was restored too.`
          : "";
    setStatus({ text: `${item.name} is back.${extra}`, error: false });
    load();
  }

  return (
    <div className="st-card archive-section" id="archivePanel">
      <div className="archive-tabs" role="tablist" aria-label="Archive">
        {TABS.map((entry) => (
          <button
            key={entry.kind}
            type="button"
            role="tab"
            id={`archiveTab-${entry.kind}`}
            aria-selected={tab === entry.kind}
            aria-controls="archiveList"
            className={`archive-tab${tab === entry.kind ? " is-active" : ""}`}
            onClick={() => setTab(entry.kind)}
          >
            {entry.label} <span className="archive-count">{data?.[entry.key].length ?? 0}</span>
          </button>
        ))}
      </div>
      <label className="archive-search">
        <span className="sr-only">Search the archive</span>
        <input
          type="search"
          placeholder={`Search archived ${current.label.toLowerCase()}`}
          aria-label="Search the archive"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      <div
        className={`settings-status${status.error ? " settings-status-error" : ""}`}
        role="status"
        aria-live="polite"
      >
        {status.text}
      </div>
      <ul
        className="archive-list"
        id="archiveList"
        role="tabpanel"
        aria-labelledby={`archiveTab-${tab}`}
      >
        {data === null ? (
          <li className="archive-empty">Loading…</li>
        ) : items.length === 0 ? (
          <li className="archive-empty">
            {query ? "Nothing matches your search." : current.empty}
          </li>
        ) : (
          items.map((item) => (
            <li className="archive-row" key={item.id} data-archived={item.id}>
              <span className="archive-row-text">
                <strong>{item.name}</strong>
                <small>
                  {[item.detail, `Archived ${archivedOn(item.archivedAt)}`]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              <span className="archive-row-actions">
                <button
                  type="button"
                  className="st-b"
                  disabled={busy !== null}
                  aria-label={`Restore ${item.name}`}
                  onClick={() => void restore(item)}
                >
                  {busy === item.id ? "Restoring…" : "Restore"}
                </button>
                <button
                  type="button"
                  className="st-b settings-button-danger"
                  disabled={busy !== null}
                  aria-label={`Delete ${item.name} permanently`}
                  onClick={() => setDeleting(item)}
                >
                  Delete permanently
                </button>
              </span>
            </li>
          ))
        )}
      </ul>
      {deleting && (
        <DeletePermanentlyDialog
          kind={deleting.kind}
          name={deleting.name}
          onClose={() => setDeleting(null)}
          onDelete={async (typed) => {
            const result = await archive.deleteForever(deleting.kind, deleting.id, typed);
            if (!result.ok) return result.message;
            setStatus({ text: deleteOutcomeText(deleting.name, result.value), error: false });
            setDeleting(null);
            load();
            return null;
          }}
        />
      )}
    </div>
  );
}
