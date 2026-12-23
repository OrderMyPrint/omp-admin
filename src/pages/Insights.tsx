import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { STOREFRONT_URL } from "../lib/storefront";
import { Download, MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import { dateTimeText, errText, rupees } from "../lib/catalogue";
import { useSession } from "../lib/session";
import { EmailTemplates, type TemplateRow } from "./EmailTemplates";

/* AD-DASH-01 · Overview, AD-MAP-01 · Order flow, AD-RPT-01 · Reports, AD-SET-01 · Settings. */

type Period = "today" | "7d" | "month";
type Dashboard = {
  period: Period;
  generatedAt: string;
  orders: {
    placed: number;
    previous: number;
    awaitingPayment: number;
    oldestUnpaidAt: string | null;
    byStatus: { status: string; count: number }[];
    onHold: number;
    destinations: { state: string; count: number }[];
  } | null;
  production: { dueToday: number; overdue: number; byStatus: { status: string; count: number }[] } | null;
  quotes: {
    requested: number;
    underReview: number;
    sent: number;
    accepted30d: number;
    toAction: number;
    oldestToActionAt: string | null;
  } | null;
  payments: {
    attention: { id: string; orderId: string; orderNumber: string; amount: string; status: string; since: string }[];
    refundsToApprove: number;
    refundsToPay: number;
  } | null;
  revenue: { month: string; paidOrders: number; paidTotal: string; refunded: string } | null;
  artwork: {
    waiting: number;
    revisions: number;
    oldestAt: string | null;
    oldest: { id: string; fileName: string; orderNumber: string; product: string; submittedAt: string }[];
  } | null;
};

const PERIODS: Record<Period, [string, string]> = {
  today: ["Today", "yesterday"],
  "7d": ["Last 7 days", "the 7 days before"],
  month: ["This month", "the same days last month"],
};
const ORDER_STATUS: Record<string, string> = {
  AWAITING_PAYMENT: "Awaiting payment",
  PAID: "Paid, not started",
  IN_PRODUCTION: "In production",
  READY_TO_DISPATCH: "Ready to dispatch",
  DISPATCHED: "In transit",
};
const JOB_STATUS: Record<string, string> = {
  QUEUED: "Queued",
  PRINTING: "Printing",
  FINISHING: "Finishing",
  QUALITY_CHECK: "Quality check",
};
const BAR_TONES = [
  "var(--omp-color-brand-orange)",
  "var(--omp-color-cmyk-magenta)",
  "var(--omp-color-brand-violet)",
  "var(--omp-color-cmyk-cyan)",
  "var(--omp-color-status-success-fg)",
  "var(--omp-color-brand-navy)",
];

/** "3 h", "2 days" since a time. */
function age(since: string | null, now = Date.now()) {
  if (!since) return null;
  const hours = Math.floor((now - Date.parse(since)) / 3600_000);
  if (hours < 1) return "under 1 h";
  return hours < 48 ? `${hours} h` : `${Math.floor(hours / 24)} days`;
}

const lakh = (value: string) => {
  const n = Number(value);
  return n >= 100_000 ? `₹${(n / 100_000).toFixed(n >= 1_000_000 ? 1 : 2)} L` : rupees(value);
};

function Bars({ rows, max }: { rows: { label: string; value: number; display?: string }[]; max?: number }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="bars">
      {rows.map((r, i) => (
        <li key={r.label}>
          <span className="t-body-m">{r.label}</span>
          <span className="bar-track" aria-hidden="true">
            <span
              className="bar-fill"
              style={{ width: `${Math.round((r.value / top) * 100)}%`, background: BAR_TONES[i % BAR_TONES.length] }}
            />
          </span>
          <span className="t-label-l">{r.display ?? r.value}</span>
        </li>
      ))}
    </ul>
  );
}

function Kpi({ label, value, note, to }: { label: string; value: string | number; note?: string | null; to?: string }) {
  const body = (
    <>
      <span className="t-label-m muted">{label}</span>
      <span className="t-h1 kpi-value">{value}</span>
      {note ? <span className="t-body-xs kpi-note">{note}</span> : null}
    </>
  );
  return to ? (
    <Link to={to} className="kpi">
      {body}
    </Link>
  ) : (
    <div className="kpi">{body}</div>
  );
}

function downloadCsv(name: string, rows: (string | number)[][]) {
  const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const blob = new Blob([rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  a.click();
  URL.revokeObjectURL(a.href);
}

function greeting(now = new Date()) {
  const h = Number(now.toLocaleString("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

// ------------------------------------------------------------------ AD-DASH-01

export function Overview() {
  const { me } = useSession();
  const [period, setPeriod] = useState<Period>("today");
  const q = useQuery({
    queryKey: ["dashboard", period],
    queryFn: () => api<Dashboard>(`/admin/dashboard?period=${period}`),
    refetchInterval: 120_000,
  });
  const d = q.data;

  const exportCsv = () => {
    if (!d) return;
    const rows: (string | number)[][] = [
      ["Figure", "Value"],
      ["Period", PERIODS[period][0]],
      ["Generated", dateTimeText(d.generatedAt)],
    ];
    if (d.orders) {
      rows.push(["Orders placed", d.orders.placed], [`Orders placed, ${PERIODS[period][1]}`, d.orders.previous]);
      d.orders.byStatus.forEach((s) => rows.push([ORDER_STATUS[s.status], s.count]));
      rows.push(["On hold", d.orders.onHold]);
    }
    if (d.production) rows.push(["Jobs due today", d.production.dueToday], ["Jobs overdue", d.production.overdue]);
    if (d.artwork)
      rows.push(["Artwork waiting for review", d.artwork.waiting], ["Artwork sent back", d.artwork.revisions]);
    if (d.quotes) rows.push(["Quotes to action", d.quotes.toAction], ["Quotes sent, awaiting reply", d.quotes.sent]);
    if (d.revenue)
      rows.push(
        [`Paid ${d.revenue.month} incl. GST`, d.revenue.paidTotal],
        [`Refunded ${d.revenue.month}`, d.revenue.refunded],
      );
    downloadCsv(`overview-${period}.csv`, rows);
  };

  const diff = d?.orders ? d.orders.placed - d.orders.previous : 0;
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="t-h2">
            {greeting()}, {me?.name.split(" ")[0]}
          </h1>
          <p className="t-body-s muted">
            {new Date().toLocaleDateString("en-IN", {
              weekday: "long",
              day: "numeric",
              month: "short",
              year: "numeric",
            })}
            {d
              ? ` · updated ${new Date(d.generatedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`
              : ""}
          </p>
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor="period">Period</label>
            <select id="period" value={period} onChange={(e) => setPeriod(e.target.value as Period)}>
              {Object.entries(PERIODS).map(([key, [label]]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className="btn btn-secondary" onClick={exportCsv} disabled={!d}>
            <Download size={18} aria-hidden="true" /> Export
          </button>
        </div>
      </div>

      {q.isError ? <div className="alert alert-error">{errText(q.error)}</div> : null}
      {!d ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <div className="kpis">
            {d.orders ? (
              <>
                <Kpi
                  label={`Orders · ${PERIODS[period][0].toLowerCase()}`}
                  value={d.orders.placed}
                  note={`${diff >= 0 ? "+" : ""}${diff} vs ${PERIODS[period][1]}`}
                  to="/orders"
                />
                <Kpi
                  label="Awaiting payment"
                  value={d.orders.awaitingPayment}
                  note={d.orders.oldestUnpaidAt ? `oldest ${age(d.orders.oldestUnpaidAt)}` : null}
                  to="/orders"
                />
              </>
            ) : null}
            {d.artwork ? (
              <Kpi
                label="Artwork to review"
                value={d.artwork.waiting}
                note={d.artwork.oldestAt ? `oldest ${age(d.artwork.oldestAt)}` : null}
                to="/artwork"
              />
            ) : null}
            {d.production ? (
              <Kpi
                label="Jobs due today"
                value={d.production.dueToday}
                note={d.production.overdue ? `${d.production.overdue} overdue` : "none overdue"}
                to="/production"
              />
            ) : null}
            {d.quotes ? (
              <Kpi
                label="Quotes to action"
                value={d.quotes.toAction}
                note={d.quotes.oldestToActionAt ? `oldest ${age(d.quotes.oldestToActionAt)}` : null}
                to="/quotations"
              />
            ) : null}
            {d.revenue ? (
              <Kpi
                label="Paid this month"
                value={lakh(d.revenue.paidTotal)}
                note={`incl. GST · ${rupees(d.revenue.refunded)} refunded`}
                to="/reports"
              />
            ) : null}
          </div>

          <div className="grid-2">
            {d.orders ? (
              <section className="card" aria-labelledby="orders-by-state">
                <div className="row-between">
                  <h2 id="orders-by-state" className="t-h5">
                    Orders by state
                  </h2>
                  <Link to="/orders" className="link t-label-s">
                    Open orders
                  </Link>
                </div>
                <Bars rows={d.orders.byStatus.map((s) => ({ label: ORDER_STATUS[s.status], value: s.count }))} />
                {d.orders.onHold ? (
                  <p className="t-body-s text-error">
                    {d.orders.onHold} {d.orders.onHold === 1 ? "order is" : "orders are"} on hold
                  </p>
                ) : null}
              </section>
            ) : null}

            {d.production ? (
              <section className="card" aria-labelledby="production-now">
                <div className="row-between">
                  <h2 id="production-now" className="t-h5">
                    Production now
                  </h2>
                  <Link to="/production" className="link t-label-s">
                    Production board
                  </Link>
                </div>
                <Bars rows={d.production.byStatus.map((s) => ({ label: JOB_STATUS[s.status], value: s.count }))} />
              </section>
            ) : null}

            {d.artwork ? (
              <section className="card" aria-labelledby="artwork-waiting">
                <div className="row-between">
                  <h2 id="artwork-waiting" className="t-h5">
                    Artwork waiting for review
                  </h2>
                  <Link to="/artwork" className="link t-label-s">
                    Review queue
                  </Link>
                </div>
                {d.artwork.oldest.length ? (
                  <ul className="list-rows">
                    {d.artwork.oldest.map((a) => (
                      <li key={a.id}>
                        <div>
                          <Link to={`/artwork?file=${a.id}`} className="t-label-l break">
                            {a.fileName}
                          </Link>
                          <p className="t-body-xs muted">
                            {a.orderNumber} · {a.product}
                          </p>
                        </div>
                        <span className="t-body-xs muted">{age(a.submittedAt)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="t-body-s muted">Nothing waiting.</p>
                )}
                {d.artwork.revisions ? (
                  <p className="t-body-s muted">
                    {d.artwork.revisions} {d.artwork.revisions === 1 ? "file is" : "files are"} back with the customer
                    for changes
                  </p>
                ) : null}
              </section>
            ) : null}

            {d.payments ? (
              <section className="card" aria-labelledby="payments-attention">
                <div className="row-between">
                  <h2 id="payments-attention" className="t-h5">
                    Payments needing attention
                  </h2>
                  <Link to="/payments" className="link t-label-s">
                    Payments
                  </Link>
                </div>
                {d.payments.attention.length ? (
                  <ul className="list-rows">
                    {d.payments.attention.map((p) => (
                      <li key={p.id}>
                        <div>
                          <Link to={`/orders?order=${p.orderId}`} className="t-label-l">
                            {p.orderNumber} · {rupees(p.amount)}
                          </Link>
                          <p className="t-body-xs muted">
                            {p.status === "FAILED" ? "Payment failed" : "Gateway still pending"} · {age(p.since)} ago
                          </p>
                        </div>
                        <span className={p.status === "FAILED" ? "badge badge-error" : "badge badge-warning"}>
                          {p.status === "FAILED" ? "Failed" : "Pending"}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="t-body-s muted">Nothing pending over 15 minutes and no failures in the last 7 days.</p>
                )}
                {d.payments.refundsToApprove || d.payments.refundsToPay ? (
                  <Link to="/payments?tab=refunds" className="t-body-s link">
                    Refunds: {d.payments.refundsToApprove} to approve · {d.payments.refundsToPay} to pay back
                  </Link>
                ) : null}
              </section>
            ) : null}

            {d.quotes ? (
              <section className="card" aria-labelledby="quotes-pipeline">
                <div className="row-between">
                  <h2 id="quotes-pipeline" className="t-h5">
                    Quotes pipeline
                  </h2>
                  <Link to="/quotations" className="link t-label-s">
                    Pipeline
                  </Link>
                </div>
                <div className="stat-boxes">
                  {[
                    ["Requested", d.quotes.requested],
                    ["Under review", d.quotes.underReview],
                    ["Sent", d.quotes.sent],
                    ["Accepted (30 days)", d.quotes.accepted30d],
                  ].map(([label, n]) => (
                    <div key={label} className="stat-box">
                      <span className="t-h3">{n}</span>
                      <span className="t-body-xs muted">{label}</span>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}
          </div>

          {d.orders ? (
            <section className="card" aria-labelledby="destinations">
              <div className="row-between">
                <h2 id="destinations" className="t-h5">
                  Where active orders are going
                </h2>
                <Link to="/order-map" className="link t-label-s">
                  Order flow →
                </Link>
              </div>
              {d.orders.destinations.length ? (
                <Bars rows={d.orders.destinations.map((s) => ({ label: s.state, value: s.count }))} />
              ) : (
                <p className="t-body-s muted">No active orders.</p>
              )}
              <p className="t-body-xs muted">The map view waits on the map provider decision (D-27).</p>
            </section>
          ) : null}
          <p className="t-body-xs muted">You see the widgets your role allows.</p>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ AD-MAP-01 (order flow; map waits on D-27)

type Flow = {
  days: number;
  products: { id: string; name: string }[];
  stages: { key: string; label: string; count: number; overdue?: number }[];
  byState: { state: string; total: number; statuses: Record<string, number> }[];
  exceptions: { orderId: string; orderNumber: string; reason: string | null; reviewOn: string | null; state: string }[];
  deliveryProblems: {
    shipmentId: string;
    number: string;
    orderId: string;
    orderNumber: string;
    note: string | null;
    since: string;
    state: string;
  }[];
};

export function OrderFlow() {
  const [days, setDays] = useState("7");
  const [productId, setProductId] = useState("");
  const q = useQuery({
    queryKey: ["order-flow", days, productId],
    queryFn: () => api<Flow>(`/admin/order-flow?days=${days}${productId ? `&productId=${productId}` : ""}`),
  });
  const f = q.data;
  const topStage = Math.max(1, ...(f?.stages.map((s) => s.count) ?? [1]));
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="t-h2">Order map & flow</h1>
          <p className="t-body-s muted">Where orders are in the pipeline and which states they are going to.</p>
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor="flow-days">Period</label>
            <select id="flow-days" value={days} onChange={(e) => setDays(e.target.value)}>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="flow-product">Product</label>
            <select id="flow-product" value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">All products</option>
              {f?.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
      {q.isError ? <div className="alert alert-error">{errText(q.error)}</div> : null}
      {!f ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <section className="card" aria-labelledby="flow-title">
            <h2 id="flow-title" className="t-h5">
              Order flow — where orders are right now
            </h2>
            <ol className="flow">
              {f.stages.map((s) => (
                <li key={s.key} className="flow-stage">
                  <span className="t-label-s muted">{s.label}</span>
                  <span className="t-h3">{s.count}</span>
                  <span className="bar-track" aria-hidden="true">
                    <span className="bar-fill" style={{ width: `${Math.round((s.count / topStage) * 100)}%` }} />
                  </span>
                  {s.overdue ? <span className="t-body-xs text-error">{s.overdue} overdue</span> : null}
                </li>
              ))}
            </ol>
            <p className="t-body-xs muted">
              Placed, paid and delivered count the chosen period; the other stages are where orders are now.
            </p>
          </section>

          <div className="layout-split">
            <section className="card map-pending" aria-labelledby="map-title">
              <MapPin size={28} aria-hidden="true" />
              <h2 id="map-title" className="t-h5">
                Map view
              </h2>
              <p className="t-body-s muted">
                The map needs a provider that shows India&apos;s official boundaries, plus PIN-code locations (decision
                D-27). Until then, the list on the right shows the same figures by state.
              </p>
            </section>
            <div className="stack">
              <section className="card" aria-labelledby="by-state">
                <h2 id="by-state" className="t-h5">
                  By state (active orders)
                </h2>
                {f.byState.length ? (
                  <Bars rows={f.byState.map((s) => ({ label: s.state, value: s.total }))} />
                ) : (
                  <p className="t-body-s muted">No active orders.</p>
                )}
              </section>
              <section className="card" aria-labelledby="exceptions">
                <h2 id="exceptions" className="t-h5">
                  Exceptions ({f.exceptions.length + f.deliveryProblems.length})
                </h2>
                {f.exceptions.length + f.deliveryProblems.length ? (
                  <ul className="list-rows">
                    {f.deliveryProblems.map((p) => (
                      <li key={p.shipmentId}>
                        <div>
                          <Link to={`/shipments?shipment=${p.shipmentId}`} className="t-label-l">
                            {p.orderNumber} · delivery problem
                          </Link>
                          <p className="t-body-xs muted">
                            {p.state} · {p.number}
                            {p.note ? ` · ${p.note}` : ""} · {age(p.since)} ago
                          </p>
                        </div>
                      </li>
                    ))}
                    {f.exceptions.map((e) => (
                      <li key={e.orderId}>
                        <div>
                          <Link to={`/orders?order=${e.orderId}`} className="t-label-l">
                            {e.orderNumber} · on hold
                          </Link>
                          <p className="t-body-xs muted">
                            {e.state}
                            {e.reason ? ` · ${e.reason}` : ""}
                            {e.reviewOn ? ` · review ${new Date(e.reviewOn).toLocaleDateString("en-IN")}` : ""}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="t-body-s muted">No orders on hold and no delivery problems.</p>
                )}
              </section>
            </div>
          </div>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ AD-RPT-01

type Report = {
  from: string;
  to: string;
  revenue: {
    paidOrders: number;
    itemsExclGst: string;
    gst: string;
    delivery: string;
    paidTotal: string;
    refunded: string;
    net: string;
  };
  quotes: { accepted: number; declined: number; rate: number | null };
  dispatch: { shipments: number; withDueDate: number; onTime: number; rate: number | null };
  byCategory: { category: string; amount: string; share: number }[];
  artwork: {
    reviewed: number;
    firstVersions: number;
    firstApproved: number;
    firstPassRate: number | null;
    medianHours: number | null;
  };
  production: {
    finished: number;
    withDueDate: number;
    onTime: number;
    rate: number | null;
    firstPassRate: number | null;
  };
};

const istToday = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

export function Reports() {
  const today = istToday();
  const [from, setFrom] = useState(`${today.slice(0, 7)}-01`);
  const [to, setTo] = useState(today);
  const q = useQuery({
    queryKey: ["reports", from, to],
    queryFn: () => api<Report>(`/admin/reports?from=${from}&to=${to}`),
    enabled: !!from && !!to,
  });
  const r = q.data;
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="t-h2">Reports</h1>
          <p className="t-body-s muted">
            Paid orders, quotes, artwork, production and dispatch for the dates you choose (India time).
          </p>
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor="rpt-from">From</label>
            <input id="rpt-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="rpt-to">To</label>
            <input id="rpt-to" type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} />
          </div>
          <a className="btn btn-secondary" href={`/api/v1/admin/reports/orders.csv?from=${from}&to=${to}`} download>
            <Download size={18} aria-hidden="true" /> Paid orders CSV
          </a>
        </div>
      </div>
      {q.isError ? <div className="alert alert-error">{errText(q.error)}</div> : null}
      {!r ? (
        <p className="muted">Loading…</p>
      ) : (
        <>
          <div className="kpis kpis-4">
            <Kpi
              label="Paid (incl. GST)"
              value={lakh(r.revenue.paidTotal)}
              note={`${r.revenue.paidOrders} orders · ${rupees(r.revenue.refunded)} refunded`}
            />
            <Kpi
              label="Quotes accepted"
              value={r.quotes.rate === null ? "—" : `${r.quotes.rate}%`}
              note={`${r.quotes.accepted} of ${r.quotes.accepted + r.quotes.declined} decided`}
            />
            <Kpi
              label="Artwork approved first time"
              value={r.artwork.firstPassRate === null ? "—" : `${r.artwork.firstPassRate}%`}
              note={`${r.artwork.firstApproved} of ${r.artwork.firstVersions} first versions reviewed`}
            />
            <Kpi
              label="On-time dispatch"
              value={r.dispatch.rate === null ? "—" : `${r.dispatch.rate}%`}
              note={`${r.dispatch.onTime} of ${r.dispatch.withDueDate} shipments with a due date`}
            />
          </div>

          <div className="kpis kpis-4">
            <Kpi
              label="Artwork review time"
              value={r.artwork.medianHours === null ? "—" : `${r.artwork.medianHours} h`}
              note={`middle value of ${r.artwork.reviewed} reviews`}
            />
            <Kpi label="Jobs finished" value={r.production.finished} />
            <Kpi
              label="Jobs finished on time"
              value={r.production.rate === null ? "—" : `${r.production.rate}%`}
              note={`${r.production.onTime} of ${r.production.withDueDate} jobs with a due date`}
            />
            <Kpi
              label="Passed quality first time"
              value={r.production.firstPassRate === null ? "—" : `${r.production.firstPassRate}%`}
              note="of finished jobs"
            />
          </div>

          <div className="grid-2">
            <section className="card" aria-labelledby="rev-by-cat">
              <h2 id="rev-by-cat" className="t-h5">
                Revenue by product family
              </h2>
              {r.byCategory.length ? (
                <Bars
                  max={100}
                  rows={r.byCategory.map((c) => ({ label: c.category, value: c.share, display: `${c.share}%` }))}
                />
              ) : (
                <p className="t-body-s muted">No paid orders in these dates.</p>
              )}
              <p className="t-body-xs muted">
                Share of item value after discounts, before GST and delivery. Cancelled items are left out.
              </p>
            </section>
            <section className="card" aria-labelledby="rev-split">
              <h2 id="rev-split" className="t-h5">
                Money in
              </h2>
              <dl className="summary">
                {[
                  ["Items, after discounts", r.revenue.itemsExclGst],
                  ["GST", r.revenue.gst],
                  ["Delivery", r.revenue.delivery],
                  ["Paid in total", r.revenue.paidTotal],
                  ["Refunded (paid back in these dates)", r.revenue.refunded],
                  ["Net", r.revenue.net],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="t-body-m">{label}</dt>
                    <dd className="t-label-l">{rupees(value)}</dd>
                  </div>
                ))}
              </dl>
              <p className="t-body-xs muted">
                GST shown as charged on orders. How discounts and delivery are taxed is still to be confirmed by the CA
                (D-28).
              </p>
            </section>
          </div>
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ AD-SET-01

type Business = {
  legalName: string | null;
  gstin: string | null;
  registeredAddress: string | null;
  grievanceOfficer: { name: string; email: string } | null;
  invoicePrefix: string | null;
  creditNotePrefix: string | null;
};
type StoreStatus = { provider: string | null; ready: boolean };
type SettingsData = {
  business: Business;
  updatedAt: string | null;
  signIn: {
    smsProvider: string | null;
    smsDecision: string;
    otpDigits: number;
    otpValidityMinutes: number;
    resendSeconds: number;
    maxAttempts: number;
    lockMinutes: number;
  };
  storage: { artwork: StoreStatus; media: StoreStatus; virusScan: boolean };
  notifications: { decision: string; templates: string[] };
  email?: EmailStatus;
};

type EmailStatus = {
  provider: "resend" | "console" | null;
  ready: boolean;
  domain: string | null;
  problem: string | null;
  senders: { noreply: string; support: string; sales: string } | null;
  inboxes: { support: string; sales: string } | null;
  templates: TemplateRow[];
};

type LaunchSettings = {
  comingSoon: boolean;
  launchAt: string;
  autoLive: boolean;
  headline: string;
  message: string;
  previewKey: string | null;
  live: boolean;
  updatedAt: string | null;
};

/** ISO time → the value a datetime-local field shows, in India time. */
function toIstInput(iso: string) {
  const d = new Date(new Date(iso).getTime() + 330 * 60_000);
  return d.toISOString().slice(0, 16);
}

/** datetime-local value (India time) → ISO with +05:30. */
const fromIstInput = (value: string) => `${value}:00+05:30`;

const istText = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });

/** AD-SET-LAUNCH · Coming-soon page until launch: go live now, move the launch time, preview link. */
function LaunchCard() {
  const client = useQueryClient();
  const q = useQuery({ queryKey: ["launch"], queryFn: () => api<LaunchSettings>("/admin/settings/launch") });
  const [form, setForm] = useState({ comingSoon: true, launchAt: "", autoLive: true, headline: "", message: "" });
  const [notice, setNotice] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const d = q.data;
  useEffect(() => {
    if (d)
      setForm({
        comingSoon: d.comingSoon,
        launchAt: toIstInput(d.launchAt),
        autoLive: d.autoLive,
        headline: d.headline,
        message: d.message,
      });
  }, [d]);

  const save = useMutation({
    mutationFn: (body: typeof form) =>
      api<LaunchSettings>("/admin/settings/launch", {
        method: "PUT",
        body: { ...body, launchAt: fromIstInput(body.launchAt) },
      }),
    onMutate: () => setNotice(null),
    onSuccess: (data, body) => {
      client.setQueryData(["launch"], data);
      setNotice(
        data.live
          ? "Saved. The site is live for everyone."
          : body.comingSoon
            ? `Saved. Visitors see the coming-soon page until ${istText(data.launchAt)}.`
            : "Saved.",
      );
    },
  });
  const rotate = useMutation({
    mutationFn: () => api<LaunchSettings>("/admin/settings/launch/preview-key", { method: "POST" }),
    onMutate: () => setNotice(null),
    onSuccess: (data) => {
      client.setQueryData(["launch"], data);
      setNotice("New preview link made. The old one no longer works.");
    },
  });

  const shift = (days: number) => {
    if (!form.launchAt) return;
    const next = new Date(Date.parse(fromIstInput(form.launchAt)) + days * 86_400_000).toISOString();
    setNotice(null);
    setForm({ ...form, launchAt: toIstInput(next) });
  };
  const previewUrl = d?.previewKey ? `${STOREFRONT_URL}/?preview=${encodeURIComponent(d.previewKey)}` : "";
  const busy = save.isPending || !d;

  return (
    <section className="card" aria-labelledby="set-launch">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h2 id="set-launch" className="t-h5">
          Launch
        </h2>
        {d ? (
          <span className={`badge ${d.live ? "badge-success" : "badge-warning"}`}>
            {d.live ? "Live" : "Coming soon"}
          </span>
        ) : null}
      </div>
      {q.isError ? <p className="alert alert-error">{errText(q.error)}</p> : null}
      {d ? (
        <p className="t-body-s muted">
          {d.live
            ? "Everyone sees the full site."
            : `Visitors see the coming-soon page with a countdown to ${istText(d.launchAt)}.${
                d.autoLive ? " The site opens by itself then." : " It stays closed until you go live."
              }`}
        </p>
      ) : null}

      <div className="field">
        <label htmlFor="launch-at">Launch date and time (India time)</label>
        <input
          id="launch-at"
          type="datetime-local"
          value={form.launchAt}
          onChange={(e) => {
            setNotice(null);
            setForm({ ...form, launchAt: e.target.value });
          }}
        />
        <div className="row">
          <button type="button" className="btn btn-ghost" onClick={() => shift(1)} disabled={busy}>
            +1 day
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => shift(7)} disabled={busy}>
            +1 week
          </button>
        </div>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={form.comingSoon}
          onChange={(e) => setForm({ ...form, comingSoon: e.target.checked })}
        />
        <span>Show the coming-soon page to visitors</span>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={form.autoLive}
          disabled={!form.comingSoon}
          onChange={(e) => setForm({ ...form, autoLive: e.target.checked })}
        />
        <span>Open the site automatically when the countdown ends</span>
      </label>
      <div className="field">
        <label htmlFor="launch-headline">Headline</label>
        <input
          id="launch-headline"
          value={form.headline}
          maxLength={120}
          onChange={(e) => setForm({ ...form, headline: e.target.value })}
        />
      </div>
      <div className="field">
        <label htmlFor="launch-message">Message</label>
        <textarea
          id="launch-message"
          value={form.message}
          maxLength={400}
          onChange={(e) => setForm({ ...form, message: e.target.value })}
        />
      </div>

      {save.isError ? <p className="alert alert-error">{errText(save.error)}</p> : null}
      {rotate.isError ? <p className="alert alert-error">{errText(rotate.error)}</p> : null}
      {notice ? (
        <p className="alert alert-success" role="status">
          {notice}
        </p>
      ) : null}
      <div className="row">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => save.mutate(form)}>
          {save.isPending ? "Saving…" : "Save launch settings"}
        </button>
        {d && !d.live ? (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => {
              if (confirm("Make the site live for everyone now? The coming-soon page goes away straight away."))
                save.mutate({ ...form, comingSoon: false });
            }}
          >
            Go live now
          </button>
        ) : null}
      </div>
      <p className="t-body-xs muted">Saving asks for your authenticator code and is recorded in the audit log.</p>

      <fieldset className="field">
        <legend className="label">Staff preview link</legend>
        <span className="hint">
          Opens the full site on this browser while visitors still see the coming-soon page. Share it only with your
          team.
        </span>
        <div className="row">
          <input readOnly aria-label="Staff preview link" value={previewUrl} className="mono" style={{ flex: 1 }} />
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!previewUrl}
            onClick={() => {
              void navigator.clipboard.writeText(previewUrl);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
          <a
            className="btn btn-ghost"
            href={previewUrl || undefined}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!previewUrl}
          >
            Open
          </a>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={rotate.isPending || !d}
            onClick={() => {
              if (confirm("Make a new preview link? Anyone using the old one sees the coming-soon page again."))
                rotate.mutate();
            }}
          >
            New link
          </button>
        </div>
      </fieldset>
    </section>
  );
}

/** Email (D-07): Resend status, the addresses in use, what is sent, and a test button. */
function EmailCard({ email }: { email?: EmailStatus }) {
  const test = useMutation({
    mutationFn: () => api<{ sentTo: string }>("/admin/settings/email/test", { method: "POST" }),
  });
  return (
    <section className="card" aria-labelledby="set-email">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h2 id="set-email" className="t-h5">
          Email
        </h2>
        {email ? (
          <span className={`badge ${email.ready ? "badge-success" : "badge-warning"}`}>
            {email.ready ? (email.provider === "console" ? "Development" : "Sending with Resend") : "Not sending"}
          </span>
        ) : null}
      </div>
      {!email ? (
        <p className="t-body-s muted">Loading…</p>
      ) : (
        <>
          {email.problem ? <p className="alert alert-warning">{email.problem}.</p> : null}
          <dl className="summary">
            <div>
              <dt className="t-body-m">Domain</dt>
              <dd className="t-label-l">{email.domain ?? "—"}</dd>
            </div>
            <div>
              <dt className="t-body-m">Senders</dt>
              <dd className="t-label-l">
                {email.senders ? (
                  <>
                    {email.senders.noreply}
                    <br />
                    {email.senders.support}
                    <br />
                    {email.senders.sales}
                  </>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt className="t-body-m">Team inboxes</dt>
              <dd className="t-label-l">
                {email.inboxes ? `Messages → ${email.inboxes.support} · Quotations → ${email.inboxes.sales}` : "—"}
              </dd>
            </div>
          </dl>
          <EmailTemplates rows={email.templates} />
          {test.isError ? <p className="alert alert-error">{errText(test.error)}</p> : null}
          {test.data ? (
            <p className="alert alert-success" role="status">
              Test email sent to {test.data.sentTo}. Check the inbox (and spam).
            </p>
          ) : null}
          <div className="row">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!email.ready || test.isPending}
              onClick={() => test.mutate()}
            >
              {test.isPending ? "Sending…" : "Send me a test email"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

export function Settings() {
  const client = useQueryClient();
  const q = useQuery({ queryKey: ["settings"], queryFn: () => api<SettingsData>("/admin/settings") });
  const [form, setForm] = useState({
    legalName: "",
    gstin: "",
    registeredAddress: "",
    officerName: "",
    officerEmail: "",
    invoicePrefix: "",
    creditNotePrefix: "",
  });
  const [saved, setSaved] = useState(false);
  const b = q.data?.business;
  useEffect(() => {
    if (b)
      setForm({
        legalName: b.legalName ?? "",
        gstin: b.gstin ?? "",
        registeredAddress: b.registeredAddress ?? "",
        officerName: b.grievanceOfficer?.name ?? "",
        officerEmail: b.grievanceOfficer?.email ?? "",
        invoicePrefix: b.invoicePrefix ?? "",
        creditNotePrefix: b.creditNotePrefix ?? "",
      });
  }, [b]);
  const save = useMutation({
    mutationFn: () =>
      api<SettingsData>("/admin/settings/business", {
        method: "PUT",
        body: {
          legalName: form.legalName,
          gstin: form.gstin,
          registeredAddress: form.registeredAddress,
          grievanceOfficer:
            form.officerName.trim() || form.officerEmail.trim()
              ? { name: form.officerName, email: form.officerEmail }
              : null,
          invoicePrefix: form.invoicePrefix,
          creditNotePrefix: form.creditNotePrefix,
        },
      }),
    onSuccess: (data) => {
      client.setQueryData(["settings"], data);
      setSaved(true);
    },
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => {
    setSaved(false);
    setForm({ ...form, [key]: e.target.value });
  };
  const s = q.data?.signIn;

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="page-header">
        <div>
          <h1 className="t-h2">Settings</h1>
          <p className="t-body-s muted">
            Launch, business details, invoice numbers, sign-in rules, file storage, email and customer messages.
          </p>
        </div>
        <button type="submit" className="btn btn-primary" disabled={!q.data || save.isPending}>
          {save.isPending ? "Saving…" : "Save"}
        </button>
      </div>
      {q.isError ? <div className="alert alert-error">{errText(q.error)}</div> : null}
      {save.isError ? (
        <div className="alert alert-error" role="alert">
          {errText(save.error)}
        </div>
      ) : null}
      {saved ? (
        <div className="alert alert-success" role="status">
          Saved. Saving asks for your authenticator code and is recorded in the audit log.
        </div>
      ) : null}

      <div className="settings-col">
        <LaunchCard />

        <section className="card" aria-labelledby="set-business">
          <h2 id="set-business" className="t-h5">
            Business details
          </h2>
          <div className="field">
            <label htmlFor="legal-name">Legal name</label>
            <input
              id="legal-name"
              value={form.legalName}
              onChange={set("legalName")}
              placeholder="Not set yet"
              maxLength={200}
            />
          </div>
          <div className="field">
            <label htmlFor="gstin">GSTIN</label>
            <input
              id="gstin"
              value={form.gstin}
              onChange={set("gstin")}
              placeholder="Not set yet"
              maxLength={15}
              className="mono"
              autoCapitalize="characters"
            />
            <span className="hint">15 characters. Needed before invoices can be issued.</span>
          </div>
          <div className="field">
            <label htmlFor="reg-address">Registered address</label>
            <textarea
              id="reg-address"
              value={form.registeredAddress}
              onChange={set("registeredAddress")}
              placeholder="Not set yet"
              maxLength={500}
            />
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="inv-prefix">Invoice number starts with</label>
              <input
                id="inv-prefix"
                className="mono"
                value={form.invoicePrefix}
                onChange={set("invoicePrefix")}
                placeholder="e.g. INV"
                maxLength={3}
                autoCapitalize="characters"
              />
            </div>
            <div className="field">
              <label htmlFor="cn-prefix">Credit note number starts with</label>
              <input
                id="cn-prefix"
                className="mono"
                value={form.creditNotePrefix}
                onChange={set("creditNotePrefix")}
                placeholder="e.g. CN"
                maxLength={3}
                autoCapitalize="characters"
              />
            </div>
          </div>
          <p className="t-body-xs muted">
            Up to 3 letters or digits each, and different from each other. Numbers look like{" "}
            {(form.invoicePrefix || "INV").toUpperCase()}/26-27/00001 and restart every financial year.
          </p>
          <fieldset className="field">
            <legend className="label">Grievance officer</legend>
            <div className="grid-2">
              <input
                aria-label="Grievance officer name"
                value={form.officerName}
                onChange={set("officerName")}
                placeholder="Name"
              />
              <input
                aria-label="Grievance officer email"
                type="email"
                value={form.officerEmail}
                onChange={set("officerEmail")}
                placeholder="Email"
              />
            </div>
          </fieldset>
          {q.data?.updatedAt ? <p className="t-body-xs muted">Last saved {dateTimeText(q.data.updatedAt)}</p> : null}
        </section>

        <section className="card" aria-labelledby="set-signin">
          <h2 id="set-signin" className="t-h5">
            Customer sign-in (mobile + OTP)
          </h2>
          <dl className="summary">
            <div>
              <dt className="t-body-m">SMS provider</dt>
              <dd className="t-label-l">{s?.smsProvider ?? `Not chosen yet (${s?.smsDecision ?? "D-25"})`}</dd>
            </div>
            <div>
              <dt className="t-body-m">DLT sender ID & OTP template</dt>
              <dd className="t-label-l">Registered with the SMS provider</dd>
            </div>
            <div>
              <dt className="t-body-m">Code</dt>
              <dd className="t-label-l">{s ? `${s.otpDigits} digits · valid ${s.otpValidityMinutes} minutes` : "—"}</dd>
            </div>
            <div>
              <dt className="t-body-m">Resend and wrong codes</dt>
              <dd className="t-label-l">
                {s ? `${s.resendSeconds} s wait · ${s.maxAttempts} tries · ${s.lockMinutes} min lock` : "—"}
              </dd>
            </div>
          </dl>
          <p className="t-body-xs muted">
            These rules are set in the API. Live sign-in stays closed until an SMS provider is chosen and its DLT
            registration is done (TRAI rules for SMS in India).
          </p>
        </section>

        <section className="card" aria-labelledby="set-artwork">
          <h2 id="set-artwork" className="t-h5">
            File storage
          </h2>
          <ul className="list-rows">
            {(
              [
                ["Customer artwork (private)", q.data?.storage.artwork],
                ["Website images (public)", q.data?.storage.media],
              ] as const
            ).map(([label, store]) => (
              <li key={label}>
                <span className="t-body-m">{label}</span>
                <span className={`badge ${store?.ready ? "badge-success" : "badge-warning"}`}>
                  {!store
                    ? "Loading…"
                    : !store.ready
                      ? "Not connected"
                      : store.provider === "local"
                        ? "Development"
                        : "Vercel Blob"}
                </span>
              </li>
            ))}
          </ul>
          {q.data && !q.data.storage.virusScan ? (
            <p className="alert alert-warning">
              Artwork files are checked for type and size but not scanned for viruses (D-29). Open them on a computer
              with up-to-date antivirus software.
            </p>
          ) : null}
          <p className="t-body-xs muted">
            Accepted file types, size limits, bleed and safe area are set per product in{" "}
            <Link className="link" to="/catalogue">
              Catalogue
            </Link>
            .
          </p>
        </section>

        <EmailCard email={q.data?.email} />

        <section className="card" aria-labelledby="set-templates">
          <h2 id="set-templates" className="t-h5">
            SMS notifications
          </h2>
          <ul className="list-rows">
            {q.data?.notifications.templates.map((t) => (
              <li key={t}>
                <span className="t-body-m">{t}</span>
                <span className="badge badge-info">Waits on {q.data?.notifications.decision}</span>
              </li>
            ))}
          </ul>
          <p className="t-body-xs muted">Sent by SMS once an SMS provider is chosen.</p>
        </section>
      </div>
    </form>
  );
}
