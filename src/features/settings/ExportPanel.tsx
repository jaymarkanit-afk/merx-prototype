import { useEffect, useMemo, useState } from "react";
import { useRepositories } from "../../app/repositories";
import { STORE } from "../../config/store";
import {
  exportDateTime,
  exportFileName,
  exportSheets,
  rangeLabel,
  safeSpreadsheetText,
  salesInRange,
  salesRows,
  type ExportCustomer,
  type ExportData,
  type ExportProduct,
  type ExportRange,
  type ExportSettings,
} from "../../domain/exports";
import type { ReportSale } from "../../domain/reports";
import type { SettingsData } from "../../repositories";
import { downloadExcel, downloadHistory, downloadPdf } from "./exportFiles";

type Records = { sales: ReportSale[]; products: ExportProduct[]; customers: ExportCustomer[] };
type Status = { text: string; error: boolean };

const statusClass = (status: Status) =>
  `settings-status${status.error ? " settings-status-error" : ""}`;

/** The old Data & Backup export controls, and the inventory history export, in one card. */
export function ExportPanel({ settingsData }: { settingsData: SettingsData }) {
  const { reports, inventory, suki } = useRepositories();
  const [records, setRecords] = useState<Records | null>(null);
  const [loadError, setLoadError] = useState("");
  const [data, setData] = useState<ExportData>("sales");
  const [range, setRange] = useState<ExportRange>("month");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [status, setStatus] = useState<Status>({ text: "", error: false });
  const [historyStatus, setHistoryStatus] = useState<Status>({ text: "", error: false });
  const [preparing, setPreparing] = useState<"excel" | "pdf" | null>(null);

  useEffect(() => {
    let live = true;
    void Promise.all([reports.load(), inventory.load(), suki.load()]).then(
      ([sales, stock, customers]) => {
        if (!live) return;
        const failed = [sales, stock, customers].find((result) => !result.ok);
        if (failed && !failed.ok) {
          setLoadError(failed.message);
          return;
        }
        if (!sales.ok || !stock.ok || !customers.ok) return;
        setRecords({
          sales: sales.value.sales,
          products: stock.value.products.map((product) => ({
            id: product.id,
            name: product.name,
            category: product.category,
            price: product.price,
            stock: product.stock,
            costPrice: product.costPrice,
          })),
          customers: customers.value.customers,
        });
      },
    );
    return () => {
      live = false;
    };
  }, [reports, inventory, suki]);

  const settings: ExportSettings = {
    timezone: settingsData.store.timezone,
    dateFormat: settingsData.store.dateFormat,
    lowStockThreshold: settingsData.store.lowStockThreshold,
    storeName: STORE.name,
  };
  const chosen = useMemo(() => {
    if (!records) return null;
    if (data === "sales")
      return salesInRange(records.sales, range, from, to, settingsData.store.timezone);
    return data === "products" ? records.products : records.customers;
  }, [records, data, range, from, to, settingsData.store.timezone]);
  const isSales = data === "sales";
  const validRange = !isSales || range !== "custom" || !from || !to || from <= to;
  const count = chosen?.length ?? 0;
  const disabled = !count || !validRange || preparing !== null;

  function sheets() {
    if (!records || !chosen) return [];
    return exportSheets(
      data,
      { ...records, sales: isSales ? (chosen as ReportSale[]) : records.sales },
      settings,
    );
  }

  async function exportExcel() {
    setPreparing("excel");
    try {
      await downloadExcel(
        sheets(),
        exportFileName(settings.storeName, data, "xlsx", settings.timezone),
      );
      setStatus({ text: "Excel report downloaded.", error: false });
    } catch {
      setStatus({ text: "Could not create the Excel report.", error: true });
    } finally {
      setPreparing(null);
    }
  }

  async function exportPdf() {
    setPreparing("pdf");
    try {
      const [first] = sheets();
      if (!first || !records) return;
      const missing = isSales
        ? salesRows(chosen as ReportSale[], records.products, settings).transactions.filter(
            (sale) => sale.profit === null,
          ).length
        : 0;
      await downloadPdf(
        first,
        {
          storeName: STORE.name,
          contact: [settingsData.store.address, settingsData.store.contactNumber]
            .filter(Boolean)
            .join(" · "),
          logoUrl: STORE.printLogo,
          title: `${isSales ? "Sales" : data[0]?.toUpperCase() + data.slice(1)} Report`,
          range: isSales ? rangeLabel(range, from, to) : "All records",
          generated: exportDateTime(new Date(), settings),
        },
        exportFileName(settings.storeName, data, "pdf", settings.timezone),
        missing,
      );
      setStatus({ text: "PDF report downloaded.", error: false });
    } catch {
      setStatus({ text: "Could not create the PDF report.", error: true });
    } finally {
      setPreparing(null);
    }
  }

  async function exportHistory() {
    const result = await inventory.allHistory();
    if (!result.ok) {
      setHistoryStatus({ text: "Could not read inventory history.", error: true });
      return;
    }
    if (!result.value.length) {
      setHistoryStatus({ text: "There is no inventory history to export.", error: true });
      return;
    }
    try {
      await downloadHistory(
        [
          [
            "Date",
            "Product",
            "Previous stock",
            "Adjustment",
            "Stock after",
            "Reason",
            "Source",
            "Reference",
          ],
          ...result.value.map((entry) => [
            safeSpreadsheetText(entry.date),
            safeSpreadsheetText(entry.product),
            entry.previousStock,
            entry.adjustment,
            entry.stockAfter,
            safeSpreadsheetText(entry.reason),
            safeSpreadsheetText(entry.source),
            safeSpreadsheetText(entry.reference),
          ]),
        ],
        exportFileName(settings.storeName, "inventoryHistory", "xlsx", settings.timezone),
      );
      setHistoryStatus({
        text: `Exported ${result.value.length} inventory history records.`,
        error: false,
      });
    } catch {
      setHistoryStatus({ text: "Could not create the inventory history file.", error: true });
    }
  }

  const reset = () => setStatus({ text: "", error: false });

  return (
    <div className="st-card export-card">
      <h3>Download your data</h3>
      <p className="settings-help">Export reports as Excel or PDF files.</p>
      {loadError && (
        <p className="settings-status settings-status-error" role="alert">
          {loadError}
        </p>
      )}
      <div className="report-export-panel">
        <div className="report-export-controls">
          <label>
            Data
            <span className="settings-select-wrap">
              <select
                id="reportExportData"
                value={data}
                onChange={(event) => {
                  setData(event.target.value as ExportData);
                  reset();
                }}
              >
                <option value="sales">Sales</option>
                <option value="products">Products</option>
                <option value="customers">Customers</option>
              </select>
            </span>
          </label>
          <label id="salesRangeField" hidden={!isSales}>
            Date range
            <span className="settings-select-wrap">
              <select
                id="salesRange"
                value={range}
                onChange={(event) => {
                  setRange(event.target.value as ExportRange);
                  reset();
                }}
              >
                <option value="today">Today</option>
                <option value="last7">Last 7 days</option>
                <option value="month">This month</option>
                <option value="all">All time</option>
                <option value="custom">Custom</option>
              </select>
            </span>
          </label>
        </div>
        <div
          className="custom-date-fields"
          id="customDateFields"
          hidden={!isSales || range !== "custom"}
        >
          <label>
            Start date{" "}
            <input
              id="salesStartDate"
              type="date"
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                reset();
              }}
            />
          </label>
          <label>
            End date{" "}
            <input
              id="salesEndDate"
              type="date"
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                reset();
              }}
            />
          </label>
        </div>
        <p className="settings-help" id="customerExportNote" hidden={data !== "customers"}>
          Includes phone numbers. Keep this file private.
        </p>
        <div
          className="report-export-summary"
          id="reportExportSummary"
          role="status"
          aria-live="polite"
        >
          {records ? `${count} records${isSales ? ` · ${rangeLabel(range, from, to)}` : ""}` : ""}
        </div>
        <div className="report-export-actions">
          <button
            className="st-b"
            id="exportExcel"
            type="button"
            disabled={disabled}
            onClick={() => void exportExcel()}
          >
            {preparing === "excel" ? (
              "PREPARING…"
            ) : (
              <>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M4 4h11v16H4zM15 8h5v12h-5M8 8l3 4-3 4M11 8l-3 4 3 4" />
                </svg>
                EXPORT EXCEL
              </>
            )}
          </button>
          <button
            className="st-b"
            id="exportPdf"
            type="button"
            disabled={disabled}
            onClick={() => void exportPdf()}
          >
            {preparing === "pdf" ? (
              "PREPARING…"
            ) : (
              <>
                <svg aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 3h9l3 3v15H6zM15 3v4h4M8 13h2a2 2 0 0 0 0-4H8v6M13 9h2a3 3 0 0 1 0 6h-2z" />
                </svg>
                EXPORT PDF
              </>
            )}
          </button>
        </div>
        <div
          className={statusClass(validRange ? status : { text: "", error: true })}
          id="reportExportStatus"
          role="status"
          aria-live="polite"
        >
          {validRange ? status.text : "Start date must be on or before end date."}
        </div>
      </div>
      <div className="inventory-history-export">
        <div>
          <h4>Inventory history</h4>
          <p className="settings-help">Download every recorded stock change for audit or review.</p>
        </div>
        <button
          className="st-b"
          id="exportInventoryHistory"
          type="button"
          onClick={() => void exportHistory()}
        >
          EXPORT HISTORY
        </button>
      </div>
      <div
        className={statusClass(historyStatus)}
        id="backupStatus"
        role="status"
        aria-live="polite"
      >
        {historyStatus.text}
      </div>
    </div>
  );
}
