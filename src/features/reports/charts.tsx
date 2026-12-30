// The Reports charts, drawn with the old page's elements and classes, so the old styles apply.
import { useRef, useState, type PointerEvent } from "react";
import type { LineChart, PeriodChart } from "../../domain/reports";
import { formatPeso } from "../../domain/money";

export function TrendLine({
  id,
  labelsId,
  chart,
  comparison,
  label,
}: {
  id: string;
  labelsId: string;
  chart: LineChart;
  comparison?: LineChart | null;
  label: string;
}) {
  return (
    <>
      <div className="trend-legend" aria-label="Sales trend legend">
        <span>
          <i className="trend-key-revenue"></i> Revenue
        </span>
        {comparison && (
          <span>
            <i className="trend-key-profit"></i> Profit
          </span>
        )}
      </div>
      <div className="trend-data-scroll">
        <div className="trend-chart" id={id} aria-label={label}>
          <svg
            className="trend-line"
            viewBox="0 0 100 150"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <polyline
              data-series="revenue"
              points={chart.points}
              fill="none"
              stroke="var(--chart-1)"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
            {comparison && (
              <polyline
                data-series="profit"
                points={comparison.points}
                fill="none"
                stroke="var(--green)"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>
        </div>
        <div className="chart-labels" id={labelsId}>
          {chart.labels.map((entry, index) => (
            <span key={index}>
              <b className="trend-day">{entry.day}</b>
              <small className="trend-revenue">
                Revenue <b>{entry.value}</b>
              </small>
              {comparison && (
                <small className="trend-profit">
                  Profit <b>{comparison.labels[index]?.value ?? "—"}</b>
                </small>
              )}
              <small className="trend-transactions">{entry.transactions ?? 0} transactions</small>
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

export function StackedChart({
  id,
  chart,
  label,
}: {
  id: string;
  chart: PeriodChart;
  label: string;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const [tip, setTip] = useState<{ index: number; left: number } | null>(null);

  function showValue(event: PointerEvent<HTMLDivElement>) {
    const element = plot.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    const columns = [...element.querySelectorAll<HTMLElement>(".period-column")];
    const index = Math.max(
      0,
      Math.min(
        columns.length - 1,
        Math.round(((event.clientX - rect.left) / rect.width) * (columns.length - 1)),
      ),
    );
    const column = columns[index];
    if (column) setTip({ index, left: column.offsetLeft + column.offsetWidth / 2 });
  }

  const shown = tip ? chart.columns[tip.index] : undefined;
  return (
    <div className="period-chart" id={id} aria-label={label}>
      <div className="period-y-axis">
        {chart.axis.map((value, index) => (
          <span key={index}>{value}</span>
        ))}
      </div>
      <div
        className="period-plot"
        ref={plot}
        onPointerDown={(event) => {
          setDragging(true);
          event.currentTarget.setPointerCapture?.(event.pointerId);
          showValue(event);
        }}
        onPointerMove={(event) => {
          if (dragging) showValue(event);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerLeave={() => {
          if (!dragging) setTip(null);
        }}
      >
        <div className="period-columns">
          {chart.columns.map((column, index) => (
            <div
              className="period-column"
              key={index}
              data-value={column.value}
              data-period={column.label}
            >
              <div className="period-stack">
                {column.stack.map((bar, at) => (
                  <i
                    key={at}
                    aria-hidden="true"
                    style={{ height: `${bar.height}px`, background: bar.color }}
                  ></i>
                ))}
              </div>
              <span>{column.label}</span>
            </div>
          ))}
        </div>
        <svg
          className="period-line"
          viewBox="0 0 100 140"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <polyline
            points={chart.points}
            fill="none"
            stroke="var(--ink)"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={`${chart.points} 100,140 0,140`}
            fill="rgba(24,35,29,.06)"
            stroke="none"
          />
        </svg>
        <div
          className={`period-tooltip${shown ? " visible" : ""}`}
          role="status"
          style={tip ? { left: `${tip.left}px` } : undefined}
        >
          {shown && (
            <>
              <b>{shown.label}</b>
              <strong>
                {chart.metric === "transactions"
                  ? `${Math.round(shown.value)} transactions`
                  : formatPeso(shown.value)}
              </strong>
              <small>
                {chart.metric === "transactions" ? "completed transactions" : "income generated"}
              </small>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
