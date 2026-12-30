import { useState, type ChangeEvent } from "react";
import { ConfirmDialog } from "../../app/ConfirmDialog";
import { useRepositories } from "../../app/repositories";
import {
  chunks,
  IMPORT_SECTIONS,
  OLD_BACKUP_MAX_BYTES,
  parseOldBackup,
  type ImportProblem,
  type ImportRows,
  type ImportSection,
} from "../../domain/oldAppImport";
import { importOverLimitText } from "../../domain/productLimit";

import type { ImportSectionResult } from "../../repositories/settings";

/** Rows brought in at a time. */
export const IMPORT_CHUNK = 200;
const LABELS: Record<ImportSection, string> = {
  categories: "Categories",
  products: "Products",
  customers: "Suki customers",
  sales: "Past sales",
};

type Totals = Record<ImportSection, { added: number; existing: number; skipped: number }>;
type Warning = { section: ImportSection; message: string };
type Stage = "idle" | "checking" | "preview" | "importing" | "done";
const emptyTotals = (): Totals =>
  Object.fromEntries(
    IMPORT_SECTIONS.map((section) => [section, { added: 0, existing: 0, skipped: 0 }]),
  ) as Totals;

/** Import from the old app: choose its backup file, see a preview, then import. Owners only. */
export function ImportPanel() {
  const { settings } = useRepositories();
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ImportRows | null>(null);
  const [problems, setProblems] = useState<ImportProblem[]>([]);
  const [stage, setStage] = useState<Stage>("idle");
  const [totals, setTotals] = useState<Totals>(emptyTotals);
  const [warnings, setWarnings] = useState<Warning[]>([]);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);

  /**
   * Sends every section, in order, in chunks. Stops at the first failed call. Categories and
   * products go together in one call, so a file that would go over the product limit brings in
   * nothing at all ("over").
   */
  async function send(data: ImportRows, dryRun: boolean): Promise<"done" | "stopped" | "over"> {
    const sums = emptyTotals();
    const found: Warning[] = [];
    const add = (section: ImportSection, result: ImportSectionResult) => {
      sums[section].added += result.added;
      sums[section].existing += result.existing;
      sums[section].skipped += result.skipped;
      found.push(...result.warnings.map(({ message }) => ({ section, message })));
    };
    const stopped = (section: ImportSection, message: string) => {
      setTotals(sums);
      setWarnings(found);
      setError(
        dryRun
          ? `The check stopped: ${message}`
          : `The import stopped at ${LABELS[section].toLowerCase()}: ${message} What came in so far stays. Press IMPORT again to finish; it skips what is already here.`,
      );
      return "stopped" as const;
    };

    let sections = IMPORT_SECTIONS;
    if (data.products.length > 0) {
      setProgress(`${dryRun ? "Checking" : "Importing"} products: 0 of ${data.products.length}…`);
      const result = await settings.importOldProducts(data.categories, data.products, dryRun);
      if (!result.ok) return stopped("products", result.message);
      if (result.value?.over) {
        setError(importOverLimitText({ ...result.value.over, inFile: data.products.length }));
        return "over";
      }
      // null: the store has no limit, so every section goes the way it did before.
      if (result.value) {
        add("categories", result.value.categories);
        add("products", result.value.products);
        sections = ["customers", "sales"];
      }
    }
    for (const section of sections) {
      const parts = chunks<unknown>(data[section], IMPORT_CHUNK);
      let done = 0;
      for (const part of parts) {
        setProgress(
          `${dryRun ? "Checking" : "Importing"} ${LABELS[section].toLowerCase()}: ${done} of ${data[section].length}…`,
        );
        const result = await settings.importOldApp(section, part, dryRun);
        if (!result.ok) return stopped(section, result.message);
        done += part.length;
        add(section, result.value);
      }
    }
    setTotals(sums);
    setWarnings(found);
    setProgress("");
    return "done";
  }

  /** The counts for this file. A file over the product limit can't be imported, so it has none. */
  async function check(data: ImportRows) {
    setStage("checking");
    const outcome = await send(data, true);
    if (outcome === "over") setRows(null);
    setStage(outcome === "done" ? "preview" : "idle");
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setFileName(file.name);
    setRows(null);
    setProblems([]);
    setWarnings([]);
    setTotals(emptyTotals());
    setError("");
    if (file.size > OLD_BACKUP_MAX_BYTES) {
      setStage("idle");
      setError("This file is larger than 20 MB, so it is not a backup from the old app.");
      return;
    }
    const parsed = parseOldBackup(await file.text());
    if (!parsed.ok) {
      setStage("idle");
      setError(parsed.message);
      return;
    }
    setRows(parsed.rows);
    setProblems(parsed.problems);
    await check(parsed.rows);
  }

  async function runImport() {
    setAsking(false);
    if (!rows) return;
    setError("");
    setStage("importing");
    const outcome = await send(rows, false);
    if (outcome === "done") {
      setStage("done");
      return;
    }
    // Part may have come in: check again, so the counts show what is still new. The reason the
    // import stopped stays on screen.
    await check(rows);
  }

  const busy = stage === "checking" || stage === "importing";
  const newRows = IMPORT_SECTIONS.reduce((sum, section) => sum + totals[section].added, 0);
  const shownTotals = stage === "preview" || stage === "done" || (error && rows);

  return (
    <div className="st-card old-app-import" id="oldAppImport">
      <div className="st-stack">
        <h3>Import from the old app</h3>
        <p className="settings-help">
          In the old app, open Settings, Data &amp; Backup, and download a backup. Choose that file
          here. You see what would come in first; nothing changes until you press IMPORT. Running it
          again skips everything already imported.
        </p>
        <label className="st-b old-app-import-file">
          {fileName ? "CHOOSE ANOTHER FILE" : "CHOOSE BACKUP FILE"}
          {/* Hidden from sight only, so Tab reaches it and Enter or Space opens the file box. */}
          <input
            accept=".json,application/json"
            aria-label="Old app backup file"
            className="st-file-input"
            disabled={busy}
            onChange={(event) => void choose(event)}
            type="file"
          />
        </label>
        {fileName && <p className="settings-help">File: {fileName}</p>}
        <div className="settings-status" role="status" aria-live="polite">
          {busy ? progress : ""}
        </div>
        {error && (
          <p className="settings-status settings-status-error" role="alert">
            {error}
          </p>
        )}
        {rows && shownTotals && (
          <table className="old-app-import-table">
            <caption>{stage === "done" ? "Imported" : "Preview: what IMPORT will do"}</caption>
            <thead>
              <tr>
                <th scope="col">Data</th>
                <th scope="col">In file</th>
                <th scope="col">{stage === "done" ? "Added" : "New"}</th>
                <th scope="col">Already here</th>
                <th scope="col">Skipped</th>
              </tr>
            </thead>
            <tbody>
              {IMPORT_SECTIONS.map((section) => (
                <tr key={section} data-import-section={section}>
                  <th scope="row">{LABELS[section]}</th>
                  <td>{rows[section].length}</td>
                  <td>{totals[section].added}</td>
                  <td>{totals[section].existing}</td>
                  <td>
                    {totals[section].skipped +
                      problems.filter((entry) => entry.section === section).length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(problems.length > 0 || warnings.length > 0) && (
          <details
            className="old-app-import-problems"
            open={problems.length + warnings.length <= 5}
          >
            <summary>
              {problems.length + warnings.length} note
              {problems.length + warnings.length === 1 ? "" : "s"} about rows that are skipped or
              changed
            </summary>
            <ul>
              {problems.map((entry, index) => (
                <li key={`p${index}`}>
                  {LABELS[entry.section]} · {entry.row}: {entry.message}
                </li>
              ))}
              {warnings.map((entry, index) => (
                <li key={`w${index}`}>
                  {LABELS[entry.section]} · {entry.message}
                </li>
              ))}
            </ul>
          </details>
        )}
        {stage === "done" && (
          <p className="settings-status">
            Import finished. Check the counts in Inventory, Suki Rewards and Reports (All time).
          </p>
        )}
        {stage === "preview" && (
          <button
            className="st-b"
            disabled={busy || newRows === 0}
            onClick={() => setAsking(true)}
            type="button"
          >
            {newRows === 0 ? "NOTHING NEW TO IMPORT" : "IMPORT"}
          </button>
        )}
      </div>
      {asking && (
        <ConfirmDialog
          question={{
            title: "Import from the old app?",
            message: `This adds ${IMPORT_SECTIONS.map((section) => `${totals[section].added} ${LABELS[section].toLowerCase()}`).join(", ")} to this store.`,
            details:
              "Imported rows cannot be removed from the app afterwards. Products and categories already here keep their own prices and stock.",
            confirmLabel: "Import",
            cancelLabel: "Cancel",
          }}
          onAnswer={(yes) => (yes ? void runImport() : setAsking(false))}
        />
      )}
    </div>
  );
}
