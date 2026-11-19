import { useEffect, useMemo, useState } from "react";
import { formatUnits, type Address } from "viem";
import { TOKEN_DECIMALS, TOKEN_SYMBOL, formatToken } from "@dfund/shared";
import { Notice } from "../ui";
import { api } from "../api";

type HistoryEvent = {
  event_name: string;
  transaction_hash: string;
  log_index: number;
  block_number: string;
  block_time: string | null;
  args: Record<string, string | boolean>;
};

type Point = { time: number; balance: number; label: string };

/** Reads the whole indexed history, oldest first. */
async function loadAll(fund: Address): Promise<HistoryEvent[]> {
  const all: HistoryEvent[] = [];
  let cursor: string | null = null;
  const visited = new Set<string>();
  for (;;) {
    const result: { events: HistoryEvent[]; nextCursor: string | null } = await api(
      `/funds/${fund}/history${cursor ? `?before=${encodeURIComponent(cursor)}` : ""}`,
    );
    all.push(...result.events);
    cursor = result.nextCursor;
    if (!cursor) break;
    if (visited.has(cursor))
      throw new Error("The activity cursor did not advance. Please try again.");
    visited.add(cursor);
  }
  return all.reverse();
}

const units = (value: bigint) => Number(formatUnits(value, TOKEN_DECIMALS));
const formatAmount = (value: number) => `${value < 0 ? "-" : ""}${TOKEN_SYMBOL}${Math.abs(value)}`;
const csvCell = (value: string) =>
  `"${(/^[\s]*[=+@-]/.test(value) ? "'" + value : value).replaceAll('"', '""')}"`;

/** Totals, a contribution chart and a balance-over-time chart, all derived from on-chain events. */
export function ReportTab({
  fund,
  nameOf,
}: {
  fund: Address;
  nameOf: (address: string) => string;
}) {
  const [events, setEvents] = useState<HistoryEvent[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    queueMicrotask(() => {
      loadAll(fund).then(setEvents, (cause: Error) => setError(cause.message));
    });
  }, [fund]);

  const model = useMemo(() => {
    if (!events) return null;
    const kinds = new Map<string, number>();
    const descriptions = new Map<string, string>();
    const contributions = new Map<string, bigint>();
    let balance = 0n;
    let spent = 0n;
    let raised = 0n;
    const series: Point[] = [];
    const rows: string[][] = [
      ["Time", "Activity", "Actor", `Amount (${TOKEN_SYMBOL})`, "Proposal", "Transaction"],
    ];
    for (const event of events) {
      const a = event.args;
      const id = a.id !== undefined ? String(a.id) : "";
      if (event.event_name === "ProposalCreated") {
        kinds.set(id, Number(a.kind));
        descriptions.set(id, String(a.description ?? ""));
      }
      let delta = 0n;
      let who = String(a.member ?? a.proposer ?? a.executor ?? "");
      let amount = 0n;
      if (event.event_name === "Contribution") {
        amount = BigInt(String(a.amount));
        delta = amount;
        raised += amount;
        contributions.set(who.toLowerCase(), (contributions.get(who.toLowerCase()) ?? 0n) + amount);
      } else if (event.event_name === "ProposalExecuted" && kinds.get(id) === 0) {
        amount = BigInt(String(a.amount));
        delta = -amount;
        spent += amount;
      } else if (event.event_name === "MemberRemoved") {
        amount = BigInt(String(a.refund ?? 0));
        delta = -amount;
        who = String(a.member);
      }
      balance += delta;
      if (delta !== 0n && event.block_time)
        series.push({
          time: new Date(event.block_time).getTime(),
          balance: units(balance),
          label: new Date(event.block_time).toLocaleString("en-GB"),
        });
      rows.push([
        event.block_time ?? "",
        event.event_name,
        who ? nameOf(who) : "",
        amount ? units(amount).toString() : "",
        id ? `#${id} ${descriptions.get(id) ?? ""}`.trim() : "",
        event.transaction_hash,
      ]);
    }
    return { series, rows, raised, spent, balance, contributions };
  }, [events, nameOf]);

  function exportCsv() {
    if (!model) return;
    const text = `${String.fromCharCode(0xfeff)}${model.rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
    const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `fund-${fund.slice(0, 8)}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  if (error) return <Notice message={error} kind="error" />;
  if (!model) return <p>Building your report…</p>;
  const people = [...model.contributions.entries()].sort((a, b) => (b[1] > a[1] ? 1 : -1));
  const top = Math.max(...people.map(([, value]) => units(value)), 1);
  const barWidth = (value: bigint) => Math.max(2, (units(value) / top) * 330);
  return (
    <div className="two-columns">
      <section className="card form-card">
        <h2>Summary</h2>
        <div className="review-grid">
          <span>Total contributions</span>
          <strong>{formatToken(model.raised)}</strong>
          <span>Total payments</span>
          <strong>{formatToken(model.spent)}</strong>
          <span>Balance from activity</span>
          <strong>{formatToken(model.balance)}</strong>
        </div>
        <button className="secondary" onClick={exportCsv}>
          Export activity as CSV
        </button>
        <h3>Contributions by wallet</h3>
        <svg
          role="img"
          aria-label="Contributions by wallet"
          viewBox={`0 0 420 ${people.length * 34 + 6}`}
          className="report-chart"
        >
          {people.map(([member, value], index) => (
            <g key={member} transform={`translate(0 ${index * 34})`}>
              <title>{`${nameOf(member)}: ${formatToken(value)}`}</title>
              <text x="0" y="14" className="chart-label">
                {nameOf(member)}
              </text>
              <rect x="0" y="20" width={barWidth(value)} height="8" rx="4" className="chart-bar" />
              <text x={barWidth(value) + 8} y="28" className="chart-value">
                {formatToken(value)}
              </text>
            </g>
          ))}
        </svg>
      </section>
      <section className="card form-card">
        <h2>Balance over time</h2>
        <BalanceLine series={model.series} />
        <table className="report-table">
          <caption>Chart data</caption>
          <tbody>
            {model.series
              .slice(-8)
              .reverse()
              .map((point, index) => (
                <tr key={`${point.time}-${index}`}>
                  <td>{point.label}</td>
                  <td>{formatAmount(point.balance)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function BalanceLine({ series }: { series: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (series.length < 2)
    return <p className="muted">At least two balance changes are needed to draw a trend.</p>;
  const width = 420;
  const height = 180;
  const pad = 28;
  const max = Math.max(...series.map((point) => point.balance), 1);
  // Evenly spaced by movement, so a long quiet gap (or a demo clock jump) does not flatten the chart.
  const x = (index: number) => pad + (index / (series.length - 1)) * (width - pad * 2);
  const y = (value: number) => height - pad - (value / max) * (height - pad * 2);
  // A balance is a level that holds until the next movement, so draw it as steps.
  const path = series
    .map((point, index) =>
      index === 0
        ? `M${x(0).toFixed(1)} ${y(point.balance).toFixed(1)}`
        : `H${x(index).toFixed(1)}V${y(point.balance).toFixed(1)}`,
    )
    .join(" ");
  const active = hover !== null ? series[hover] : null;
  return (
    <div className="report-line">
      <svg
        role="img"
        aria-label="Balance over time"
        viewBox={`0 0 ${width} ${height}`}
        className="report-chart"
      >
        <line
          x1={pad}
          x2={width - pad}
          y1={height - pad}
          y2={height - pad}
          className="chart-axis"
        />
        <text x={pad} y={height - 8} className="chart-value">
          0
        </text>
        <text x={width - pad} y={14} textAnchor="end" className="chart-value">
          {formatAmount(max)}
        </text>
        <path d={path} className="chart-line" fill="none" />
        {series.map((point, index) => (
          <circle
            key={`${point.time}-${index}`}
            cx={x(index)}
            cy={y(point.balance)}
            r={hover === index ? 5 : 3.5}
            className="chart-dot"
            onMouseEnter={() => setHover(index)}
            onMouseLeave={() => setHover(null)}
          >
            <title>{`${point.label}: ${formatAmount(point.balance)}`}</title>
          </circle>
        ))}
      </svg>
      <small className="field-help">
        {active
          ? `${active.label}: ${formatAmount(active.balance)}`
          : "Hover over a point to see the balance."}
      </small>
    </div>
  );
}
