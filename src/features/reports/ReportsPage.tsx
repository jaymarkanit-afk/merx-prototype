import reportsCss from "../../../css/reports.css?inline";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router";
import { useAuth } from "../../app/auth";
import { useOfflineStatus } from "../../app/offline";
import { useRepositories } from "../../app/repositories";
import { DEFAULT_TIMEZONE } from "../../domain/dates";
import { formatPeso } from "../../domain/money";
import {
  computeReport,
  reportSince,
  sortProfitRows,
  type ProfitSort,
  type ReportFilters,
  type ReportPeriod,
  type ReturnDialogData,
} from "../../domain/reports";
import type { ReadResult, ReportData } from "../../repositories";
import type { ReturnLine, ReturnReason } from "../../repositories/reports";
import { StackedChart, TrendLine } from "./charts";
import { ReturnSaleDialog } from "./ReturnSaleDialog";
import { AppShell } from "../../app/AppShell";
import { ConfirmDialog, type ConfirmQuestion } from "../../app/ConfirmDialog";
import { usePageStyle } from "../../app/usePageStyle";

type Vars = CSSProperties & Record<`--${string}`, string>;
const PERIODS: ReportPeriod[] = ["today", "7", "30", "all", "custom"];
const trendClass = (trend: string) => (trend ? `trend-${trend}` : undefined);

/** The filters are in the page address, as on the old page, so a report can be bookmarked. */
function filtersFrom(params: URLSearchParams): ReportFilters {
  const period = params.get("period") as ReportPeriod | null;
  return {
    period: period && PERIODS.includes(period) ? period : "today",
    category: params.get("category") || "all",
    product: params.get("product") || "all",
    from: params.get("from") || "",
    to: params.get("to") || "",
  };
}

export function ReportsPage() {
  const { reports } = useRepositories();
  const { state } = useAuth();
  const { online } = useOfflineStatus();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState(() => new Date());
  const [clock, setClock] = useState(() => new Date());
  const owner = state?.status === "signed-in" && state.user.role === "owner";
  const filters = useMemo(() => filtersFrom(params), [params]);
  const [pendingPeriod, setPendingPeriod] = useState<ReportPeriod | null>(null);
  const shownPeriod = pendingPeriod ?? filters.period;
  const [notice, setNotice] = useState<ConfirmQuestion | null>(null);
  const [returningSale, setReturningSale] = useState<ReturnDialogData | null>(null);
  const apply = useCallback((result: ReadResult<ReportData>) => {
    if (result.ok) {
      setData(result.value);
      setError(null);
    } else {
      setError(result.message);
    }
    setUpdatedAt(new Date());
  }, []);

  // Only the sales this report needs: since the start of its period, or of the monthly chart.
  const since = reportSince(filters, new Date(), data?.timezone ?? DEFAULT_TIMEZONE);
  const load = useCallback(() => {
    void reports.load({ since }).then(apply);
  }, [reports, apply, since]);

  useEffect(() => {
    let live = true;
    void reports.load({ since }).then((result) => {
      if (live) apply(result);
    });
    const unsubscribe = reports.subscribe(() => {
      void reports.load({ since }).then((result) => {
        if (live) apply(result);
      });
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, [reports, apply, since]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  usePageStyle("reports-page", reportsCss);

  const report = useMemo(
    () => (data ? computeReport({ ...data, now: clock, filters, showProfit: owner }) : null),
    [data, clock, filters, owner],
  );

  async function submitReturn(
    items: ReturnLine[],
    reason: ReturnReason,
    note: string,
  ): Promise<string | null> {
    if (!returningSale || !owner) return "Only the owner can return items.";
    if (!online) return "Item returns need an internet connection.";
    const result = await reports.returnSale(returningSale.id, items, reason, note);
    if (!result.ok) return result.message;
    setReturningSale(null);
    const refreshed = await reports.load({ since });
    apply(refreshed);
    return null;
  }

  function setFilters(next: Partial<ReportFilters>) {
    const merged = { ...filters, ...next };
    const query = new URLSearchParams({ period: merged.period });
    if (merged.category !== "all") query.set("category", merged.category);
    if (merged.product !== "all") query.set("product", merged.product);
    if (merged.period === "custom") {
      if (merged.from) query.set("from", merged.from);
      if (merged.to) query.set("to", merged.to);
    }
    setPendingPeriod(null);
    setParams(query);
  }

  const [profitSort, setProfitSort] = useState<ProfitSort>({ key: "profit", dir: "desc" });
  function sortBy(key: ProfitSort["key"]) {
    setProfitSort((current) =>
      current.key === key
        ? { key, dir: current.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "name" ? "asc" : "desc" },
    );
  }

  if (!report) {
    return (
      <AppShell active="reports">
        <main className="workspace report-dashboard">
          {error ? (
            <p role="alert">{error}</p>
          ) : (
            <p className="reports-loading">Loading reports…</p>
          )}
        </main>
      </AppShell>
    );
  }

  const profit = report.profit;
  return (
    <AppShell active="reports">
      <main className="workspace report-dashboard">
        <div className="report-livebar">
          <span className="live-dot"></span>
          <strong>LIVE REPORTS</strong>
          <span>Updates when a sale is completed</span>
          <time id="lastUpdated">
            Updated {updatedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
          </time>
          <button className="report-refresh" id="refreshReports" type="button" onClick={load}>
            REFRESH
          </button>
          <a className="report-jump-bottom" href="#shift-summary-title">
            BOTTOM
          </a>
        </div>
        {error && <p role="alert">{error}</p>}

        <section className="report-filters" aria-label="Report filters">
          <label>
            Period
            <select
              id="reportPeriod"
              value={shownPeriod}
              onChange={(event) => {
                const period = event.target.value as ReportPeriod;
                if (period !== "custom" || (filters.from && filters.to)) setFilters({ period });
                else setPendingPeriod(period);
              }}
            >
              <option value="today">Today</option>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="all">All time</option>
              <option value="custom">Custom range</option>
            </select>
          </label>
          <label>
            Category
            <select
              id="reportCategory"
              value={filters.category}
              onChange={(event) => setFilters({ category: event.target.value })}
            >
              <option value="all">All categories</option>
              {report.categoryNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Product
            <select
              id="reportProduct"
              value={filters.product}
              onChange={(event) => setFilters({ product: event.target.value })}
            >
              <option value="all">All products</option>
              {report.productOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </label>
          <div
            className="report-custom-range"
            id="reportCustomRange"
            hidden={shownPeriod !== "custom"}
          >
            <label>
              From
              <input
                id="reportFrom"
                type="date"
                value={filters.from}
                onChange={(event) => setFilters({ period: "custom", from: event.target.value })}
              />
            </label>
            <label>
              To
              <input
                id="reportTo"
                type="date"
                value={filters.to}
                onChange={(event) => setFilters({ period: "custom", to: event.target.value })}
              />
            </label>
          </div>
          <button
            className="report-filter-reset"
            id="resetReportFilters"
            type="button"
            onClick={() => {
              setPendingPeriod(null);
              setParams(new URLSearchParams());
            }}
          >
            RESET
          </button>
        </section>

        <section className="report-metrics" aria-label="Sales summary">
          <article className="metric-card metric-green">
            <span className="data-icon">▣</span>
            <span className="metric-label" id="revenueMetricLabel">
              {report.labels.revenue}
            </span>
            <strong id="todayRevenue">{report.metrics.revenue}</strong>
            <small id="todayRevenueNote" className={trendClass(report.notes.revenue.trend)}>
              {report.notes.revenue.text}
            </small>
          </article>
          <article className="metric-card metric-blue">
            <span className="data-icon">▤</span>
            <span className="metric-label" id="salesMetricLabel">
              {report.labels.sales}
            </span>
            <strong id="todaySales">{report.metrics.sales}</strong>
            <small id="todaySalesNote" className={trendClass(report.notes.sales.trend)}>
              {report.notes.sales.text}
            </small>
          </article>
          <article className="metric-card metric-amber">
            <span className="data-icon">⌁</span>
            <span className="metric-label" id="productsMetricLabel">
              {report.labels.products}
            </span>
            <strong id="productsSold">{report.metrics.productsSold}</strong>
            <small id="productsSoldNote" className={trendClass(report.notes.products.trend)}>
              {report.notes.products.text}
            </small>
          </article>
          <Link
            className="metric-card metric-red metric-action"
            id="lowStockMetric"
            to="/inventory?filter=low"
          >
            <span className="data-icon">△</span>
            <span className="metric-label">Low Stock Items</span>
            <strong id="lowStockItems">{report.metrics.lowStock}</strong>
            <small id="lowStockNote" className={trendClass(report.notes.lowStock.trend)}>
              {report.notes.lowStock.text}
            </small>
          </Link>
          {profit && (
            <article className="metric-card metric-green">
              <span className="data-icon">₱</span>
              <span className="metric-label" id="profitMetricLabel">
                {report.labels.profit}
              </span>
              <strong id="todayProfit">{profit.metric.value}</strong>
              <small id="todayProfitNote" className={trendClass(profit.metric.note.trend)}>
                {profit.metric.note.text}
              </small>
            </article>
          )}
        </section>

        <section className="category-overview-section" aria-labelledby="category-overview-title">
          <div className="section-heading">
            <div>
              <div className="eyebrow">CATEGORY BREAKDOWN</div>
              <h2 id="category-overview-title">REPORTS BY CATEGORY</h2>
            </div>
            <span className="panel-note">Sales and current stock</span>
          </div>
          <div className="category-overview-grid" id="categoryOverview">
            {report.categories.length ? (
              report.categories.map((card) => (
                <article
                  className="category-overview-card"
                  key={card.category}
                  style={{ "--category-color": card.color } as Vars}
                  data-category={card.category}
                >
                  <h3>{card.category}</h3>
                  <strong>{card.revenue}</strong>
                  <small>Revenue</small>
                  <div className="category-overview-stats">
                    <span>
                      <b>{card.units}</b>Units sold
                    </span>
                    <span>
                      <b>{card.stock}</b>Current stock
                    </span>
                    <span className={card.lowStock ? "is-low" : ""}>
                      <b>{card.lowStock}</b>Low stock
                    </span>
                    <span>
                      <b>{card.status}</b>Sales status
                    </span>
                    <span>
                      <b>{card.unitShare}%</b>Share of units
                    </span>
                    <span>
                      <b>{card.revenueShare}%</b>Share of revenue
                    </span>
                    {profit && (
                      <>
                        <span>
                          <b>{card.profit}</b>Profit
                        </span>
                        <span>
                          <b>{card.profitShare}%</b>Share of profit
                        </span>
                      </>
                    )}
                  </div>
                </article>
              ))
            ) : (
              <div className="category-overview-card">
                <h3>No categories yet</h3>
                <small>Add products to see category reports.</small>
              </div>
            )}
          </div>
        </section>

        <section className="report-alerts" aria-labelledby="report-alerts-title">
          <div className="section-heading">
            <div>
              <div className="eyebrow">INVENTORY ALERTS</div>
              <h2 id="report-alerts-title">ACTION NEEDED</h2>
            </div>
            <span className="panel-note">Current inventory</span>
          </div>
          <div className="report-alert-grid">
            <Link className="report-alert-card" to="/inventory?filter=out">
              <strong id="outOfStockItems">{report.alerts.outOfStock}</strong>
              <span>Out of stock</span>
            </Link>
            <Link className="report-alert-card" to="/inventory?filter=low">
              <strong id="alertLowStockItems">{report.alerts.lowStock}</strong>
              <span>Low stock</span>
            </Link>
            <Link className="report-alert-card" to="/inventory?filter=expiring">
              <strong id="expiringItems">{report.alerts.expiring}</strong>
              <span>Expiring in 30 days</span>
            </Link>
          </div>
        </section>

        <section className="dashboard-grid" aria-label="Sales visualizations">
          <article className="report-panel trend-panel panel-wide">
            <div className="panel-heading">
              <span className="panel-icon">⌁</span>
              <h2>SALES TREND</h2>
              <span className="panel-note" id="salesTrendNote">
                Last 7 days
              </span>
            </div>
            <TrendLine
              id="trendChart"
              labelsId="trendLabels"
              chart={report.salesTrend}
              comparison={profit?.trend}
              label="Revenue and profit over the last 7 days"
            />
          </article>
          <article className="report-panel period-panel monthly-panel">
            <div className="panel-heading">
              <span className="panel-icon">▥</span>
              <h2>MONTHLY SALES</h2>
              <span className="panel-note">Revenue</span>
            </div>
            <StackedChart id="monthlyChart" chart={report.monthly} label="Monthly sales chart" />
          </article>
          <article className="report-panel top-panel">
            <div className="panel-heading">
              <span className="panel-icon">◇</span>
              <h2>TOP PRODUCTS</h2>
            </div>
            <ol className="report-list" id="topProducts">
              {report.topProducts.length ? (
                report.topProducts.map((item) => (
                  <li key={item.name}>
                    <span className={`rank-badge rank-${item.rank}`}>
                      {String(item.rank).padStart(2, "0")}
                    </span>
                    <span className="product-name">{item.name}</span>
                    <span className="product-meter" style={{ "--fill": `${item.fill}%` } as Vars}>
                      <i></i>
                    </span>
                    <span className="report-quantity">{item.quantity} sold</span>
                  </li>
                ))
              ) : (
                <li>
                  <span className="rank-badge">--</span>
                  <span className="product-name">No sales yet</span>
                  <span className="product-meter">
                    <i></i>
                  </span>
                  <span className="report-quantity">0 sold</span>
                </li>
              )}
            </ol>
          </article>
        </section>

        {profit && (
          <section className="profit-section" aria-label="Profit">
            <div className="panel-heading profit-section-heading">
              <span className="panel-icon">₱</span>
              <h2>PROFIT</h2>
              <span className="panel-note" id="profitDataNote">
                {profit.note}
              </span>
            </div>
            <article className="report-panel profit-table-panel">
              <div className="panel-heading">
                <span className="panel-icon">◇</span>
                <h2>PROFIT BY PRODUCT</h2>
                <span className="panel-note">Click a column to sort</span>
              </div>
              <div className="profit-table-wrap">
                <table className="profit-table">
                  <thead>
                    <tr>
                      {(
                        [
                          ["name", "Product"],
                          ["units", "Units"],
                          ["revenue", "Revenue"],
                          ["cost", "Cost"],
                          ["profit", "Profit"],
                          ["margin", "Margin"],
                        ] as const
                      ).map(([key, label]) => (
                        <th key={key}>
                          <button
                            type="button"
                            data-profit-sort={key}
                            aria-sort={
                              profitSort.key === key
                                ? profitSort.dir === "asc"
                                  ? "ascending"
                                  : "descending"
                                : "none"
                            }
                            onClick={() => sortBy(key)}
                          >
                            {label}
                          </button>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody id="profitByProduct">
                    {profit.rows.length ? (
                      sortProfitRows(profit.rows, profitSort).map((row) => (
                        <tr
                          key={row.name}
                          className={
                            row.hasKnown ? (row.unknownUnits ? "is-partial" : undefined) : "no-cost"
                          }
                          title={
                            row.unknownUnits
                              ? `Excludes ${row.unknownUnits} unit${row.unknownUnits === 1 ? "" : "s"} with no cost data`
                              : undefined
                          }
                        >
                          <td>{row.name}</td>
                          <td>{row.units}</td>
                          <td>{formatPeso(row.revenue)}</td>
                          <td>{row.hasKnown ? formatPeso(row.cost) : "—"}</td>
                          <td>
                            {row.unknownUnits || !row.hasKnown ? "Unknown" : formatPeso(row.profit)}
                          </td>
                          <td>
                            {row.hasKnown && row.margin !== null
                              ? `${row.margin.toFixed(0)}%`
                              : "—"}
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr className="no-cost">
                        <td colSpan={6}>No sales recorded yet.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </article>
          </section>
        )}

        <section className="report-panel recent-panel" aria-labelledby="recent-sales-title">
          <div className="panel-heading">
            <span className="panel-icon">▣</span>
            <h2 id="recent-sales-title">RECENT SALES</h2>
          </div>
          <div className="recent-sales-list" id="recentSales">
            {report.recentSales.length ? (
              report.recentSales.map((sale) => (
                <div className="sale-row" key={sale.id}>
                  <div className="sale-details">
                    <div className="sale-date">{sale.header}</div>
                    <div>{sale.details}</div>
                    {sale.note && <small>{sale.note}</small>}
                    {sale.reversedNote && (
                      <small className="sale-void-note">{sale.reversedNote}</small>
                    )}
                    {sale.returnsNote.map((line, index) => (
                      <small className="sale-return-note" key={`${sale.id}-return-${index}`}>
                        {line}
                      </small>
                    ))}
                  </div>
                  <strong className="sale-total">{sale.total}</strong>
                  {owner && online && sale.canReturn && (
                    <button
                      type="button"
                      className="sale-void-button"
                      data-return-sale={sale.id}
                      onClick={() => setReturningSale(sale.returnInfo)}
                    >
                      RETURN
                    </button>
                  )}
                  {owner && sale.returnWindowClosed && (
                    <span className="sale-return-window">Return window closed</span>
                  )}
                  {owner && !online && sale.canReturn && (
                    <span className="sale-return-window">Returns need internet</span>
                  )}
                </div>
              ))
            ) : (
              <div className="sale-details">No sales recorded yet.</div>
            )}
          </div>
        </section>

        <section className="report-panel recent-panel" aria-labelledby="shift-summary-title">
          <div className="panel-heading">
            <span className="panel-icon">◷</span>
            <h2 id="shift-summary-title">CURRENT SHIFT</h2>
          </div>
          <div id="shiftSummary">
            {report.shifts.length
              ? report.shifts.map((shift) => (
                  <div key={shift.id} className="report-shift">
                    <div className="shift-summary-grid">
                      <span>
                        <small>Shift</small>
                        <strong>{shift.label}</strong>
                      </span>
                      <span>
                        <small>Opening cash</small>
                        <strong>{shift.openingCash}</strong>
                      </span>
                      <span>
                        <small>Cash sales</small>
                        <strong>{shift.cashSales}</strong>
                      </span>
                      <span>
                        <small>Expected cash</small>
                        <strong>{shift.expected}</strong>
                      </span>
                      <span>
                        <small>Counted cash</small>
                        <strong>{shift.counted}</strong>
                      </span>
                      <span>
                        <small>Variance</small>
                        <strong className={shift.varianceClass}>{shift.variance}</strong>
                      </span>
                    </div>
                    <small>{shift.footer}</small>
                  </div>
                ))
              : "No active shift. Open a shift from Checkout before accepting sales."}
          </div>
          <div id="paymentSummary" className="report-payment-summary">
            <small>
              Payment totals: Cash {formatPeso(report.payments.cash)} · Card{" "}
              {formatPeso(report.payments.card)} · GCash {formatPeso(report.payments.gcash)}
            </small>
          </div>
          <div className="payment-cards" id="paymentCards">
            {(
              [
                ["Cash", report.payments.cash],
                ["Card", report.payments.card],
                ["GCash", report.payments.gcash],
              ] as const
            ).map(([label, amount]) => (
              <div key={label}>
                <small>{label}</small>
                <strong>{formatPeso(amount)}</strong>
              </div>
            ))}
          </div>
        </section>
      </main>

      {notice && (
        <ConfirmDialog
          question={{ ...notice, confirmLabel: "Got it" }}
          onAnswer={() => setNotice(null)}
        />
      )}
      {returningSale && (
        <ReturnSaleDialog
          sale={returningSale}
          onClose={() => setReturningSale(null)}
          onSubmit={submitReturn}
        />
      )}
    </AppShell>
  );
}
