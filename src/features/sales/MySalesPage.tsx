import salesCss from "./mySales.css?inline";
import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router";
import { AppShell } from "../../app/AppShell";
import { useAuth } from "../../app/auth";
import { FormDialog } from "../../app/FormDialog";
import { useRepositories } from "../../app/repositories";
import { usePageStyle } from "../../app/usePageStyle";
import { STORE } from "../../config/store";
import { daysBefore, DEFAULT_TIMEZONE, storeDateString } from "../../domain/dates";
import { formatPeso } from "../../domain/money";
import type { ReportSale } from "../../domain/reports";
import type { ReportData } from "../../repositories";

const reversed = (sale: ReportSale) => sale.status === "voided" || sale.status === "refunded";
const receiptLabel = (sale: ReportSale) =>
  sale.transactionNumber ? `Receipt #${sale.transactionNumber}` : `Sale ${sale.id.slice(0, 8)}`;

/**
 * A cashier's own sales today and their open shift, with each receipt to print again. Cashiers
 * have no Reports (decided 2026-12-04); the data gives them only their own sales and shift,
 * and no costs or stock. Owners use Reports, so they are sent there.
 */
export function MySalesPage() {
  const { state } = useAuth();
  const owner = state?.status === "signed-in" && state.user.role === "owner";
  if (owner) return <Navigate to="/reports" replace />;
  return <MySales />;
}

function MySales() {
  const { reports } = useRepositories();
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<ReportSale | null>(null);
  usePageStyle("my-sales-page", salesCss);

  useEffect(() => {
    let live = true;
    // From the start of yesterday in UTC, so all of today is there in any store time zone.
    const since = `${daysBefore(storeDateString(new Date(), DEFAULT_TIMEZONE), 1)}T00:00:00.000Z`;
    const load = () =>
      void reports.load({ since }).then((result) => {
        if (!live) return;
        if (result.ok) {
          setData(result.value);
          setError(null);
        } else {
          setError(result.message);
        }
      });
    load();
    const unsubscribe = reports.subscribe(load);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [reports]);

  const today = useMemo(() => {
    if (!data) return [];
    const day = storeDateString(new Date(), data.timezone);
    return data.sales
      .filter((sale) => storeDateString(new Date(sale.date), data.timezone) === day)
      .reverse();
  }, [data]);

  const shift = data?.currentShift ?? null;
  const shiftSales = shift
    ? (data?.sales ?? []).filter((sale) => sale.shiftId === shift.id && !reversed(sale))
    : [];
  const shiftTotal = shiftSales.reduce((sum, sale) => sum + sale.total, 0);
  const todayTotal = today.filter((sale) => !reversed(sale)).reduce((s, sale) => s + sale.total, 0);

  return (
    <AppShell active="sales">
      <main className="my-sales">
        <h1 className="my-sales-title">My sales</h1>
        {error && <p role="alert">{error}</p>}
        {!data && !error && <p role="status">Loading your sales…</p>}
        {data && (
          <>
            <section className="report-panel" aria-labelledby="my-shift-title">
              <h2 id="my-shift-title">MY SHIFT</h2>
              {shift ? (
                <dl className="my-shift">
                  <div>
                    <dt>Register</dt>
                    <dd>{shift.register || "—"}</dd>
                  </div>
                  <div>
                    <dt>Opened</dt>
                    <dd>{new Date(shift.openedAt).toLocaleString()}</dd>
                  </div>
                  <div>
                    <dt>Opening cash</dt>
                    <dd>{formatPeso(shift.openingCash)}</dd>
                  </div>
                  <div>
                    <dt>Sales this shift</dt>
                    <dd>{shiftSales.length}</dd>
                  </div>
                  <div>
                    <dt>Sold this shift</dt>
                    <dd>{formatPeso(shiftTotal)}</dd>
                  </div>
                </dl>
              ) : (
                <p>No open shift. Open one from Checkout before your first sale.</p>
              )}
            </section>

            <section className="report-panel" aria-labelledby="my-sales-title">
              <h2 id="my-sales-title">
                TODAY · {today.length} sale{today.length === 1 ? "" : "s"} ·{" "}
                {formatPeso(todayTotal)}
              </h2>
              {today.length ? (
                <ul className="my-sales-list">
                  {today.map((sale) => (
                    <li key={sale.id} className={reversed(sale) ? "is-reversed" : undefined}>
                      <div>
                        <strong>{receiptLabel(sale)}</strong>
                        <small>
                          {new Date(sale.date).toLocaleTimeString()} · {sale.items.length} item
                          {sale.items.length === 1 ? "" : "s"} · {sale.paymentMethod || "cash"}
                          {reversed(sale) &&
                            ` · ${sale.status === "refunded" ? "REFUNDED" : "VOIDED"}`}
                        </small>
                      </div>
                      <strong>{formatPeso(sale.total)}</strong>
                      <button type="button" onClick={() => setReceipt(sale)}>
                        Receipt
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No sales yet today.</p>
              )}
            </section>
          </>
        )}
      </main>
      {receipt && (
        <FormDialog title={receiptLabel(receipt)} onClose={() => setReceipt(null)}>
          <Receipt sale={receipt} />
          <div className="confirm-dialog-actions">
            <button
              type="button"
              className="confirm-dialog-button"
              onClick={() => setReceipt(null)}
            >
              Close
            </button>
            <button
              type="button"
              className="confirm-dialog-button is-confirm"
              onClick={() => window.print()}
            >
              Print receipt
            </button>
          </div>
        </FormDialog>
      )}
    </AppShell>
  );
}

/** What goes on paper: only this is printed (see mySales.css). */
function Receipt({ sale }: { sale: ReportSale }) {
  return (
    <div className="printable-receipt" aria-label="Receipt">
      <p className="printable-receipt-store">{STORE.name}</p>
      <p>
        {receiptLabel(sale)} · {new Date(sale.date).toLocaleString()}
      </p>
      <table>
        <tbody>
          {sale.items.map((item, index) => (
            <tr key={item.saleItemId ?? `${item.name}-${index}`}>
              <td>
                {item.name} × {item.quantitySold ?? item.quantity}
              </td>
              <td>
                {formatPeso(item.lineTotalSold ?? item.lineTotal ?? item.price * item.quantity)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {Boolean(sale.rewardUsed) && (
            <tr>
              <td>Suki reward</td>
              <td>−{formatPeso(sale.rewardUsed ?? 0)}</td>
            </tr>
          )}
          <tr>
            <th scope="row">Total</th>
            <th>{formatPeso(sale.originalTotal ?? sale.total)}</th>
          </tr>
          <tr>
            <td>Paid ({sale.paymentMethod || "cash"})</td>
            <td>{formatPeso(sale.cashGiven ?? sale.originalTotal ?? sale.total)}</td>
          </tr>
          {sale.change !== null && sale.change !== undefined && (
            <tr>
              <td>Change</td>
              <td>{formatPeso(sale.change)}</td>
            </tr>
          )}
        </tfoot>
      </table>
      {reversed(sale) && <p>{sale.status === "refunded" ? "REFUNDED" : "VOIDED"}</p>}
    </div>
  );
}
