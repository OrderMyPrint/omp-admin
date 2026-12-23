import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Download, Mail, Printer, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../lib/api";
import { dateText, errText, rupees } from "../lib/catalogue";
import { useSession } from "../lib/session";

type Party = { name: string; gstin: string | null; address: string; state: string; email?: string | null };
type Invoice = {
  id: string;
  type: "INVOICE" | "CREDIT_NOTE";
  number: string;
  orderId: string;
  orderNumber: string | null;
  originalNumber: string | null;
  reason: string | null;
  seller: Party;
  buyer: Party & { shipTo?: string };
  placeOfSupply: string;
  placeOfSupplyCode: string | null;
  intraState: boolean;
  lines: {
    description: string;
    hsnSac: string | null;
    quantity: number;
    taxable: string;
    gstRate: string;
    cgst: string;
    sgst: string;
    igst: string;
    total: string;
  }[];
  totals: { taxable: string; cgst: string; sgst: string; igst: string; total: string };
  issuedAt: string;
};
type List = {
  items: Invoice[];
  total: number;
  page: number;
  pageSize: number;
  missing: string[];
  series: string | null;
};
type Pending = {
  orders: { id: string; number: string; buyer: string; gstin: string | null; paidAt: string | null; total: string }[];
  refunds: {
    id: string;
    orderId: string;
    orderNumber: string;
    invoiceNumber: string;
    amount: string;
    reason: string;
    processedAt: string | null;
  }[];
};
type Tab = "issued" | "pending";
const TYPES: [string, string][] = [
  ["", "All"],
  ["INVOICE", "Invoices"],
  ["CREDIT_NOTE", "Credit notes"],
];
const tax = (i: Invoice) => (Number(i.totals.cgst) + Number(i.totals.sgst) + Number(i.totals.igst)).toFixed(2);

/** AD-INV-01 · Invoices & credit notes. */
export function Invoices() {
  const [params, setParams] = useSearchParams();
  const id = params.get("invoice");
  const tab: Tab = params.get("tab") === "pending" ? "pending" : "issued";
  const open = (invoice: string) => setParams({ invoice });
  const setup = useQuery({ queryKey: ["invoices", "setup"], queryFn: () => api<List>("/admin/invoices") });
  const { can } = useSession();
  if (id) return <InvoiceDocument id={id} onBack={() => setParams({})} />;
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="t-h2">Invoices &amp; credit notes</h1>
          <p className="t-body-s muted">
            {setup.data?.series ? `Series ${setup.data.series} · ` : ""}Numbered automatically, with no gaps. An issued
            document never changes; a refund gets a credit note.
          </p>
        </div>
      </div>
      {setup.data?.missing.length ? (
        <p className="alert alert-warning">
          Invoices can’t be issued yet. Missing: {setup.data.missing.join(", ")}.{" "}
          {can("settings.write") ? (
            <Link className="link" to="/settings">
              Add them in Settings
            </Link>
          ) : (
            "Ask the owner to add them in Settings."
          )}
        </p>
      ) : null}
      <div className="tabs" role="tablist">
        {(
          [
            ["issued", "Issued"],
            ["pending", "To issue"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            className="tab"
            aria-selected={tab === key}
            onClick={() => setParams(key === "pending" ? { tab: key } : {})}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "issued" ? <Issued onOpen={open} /> : <ToIssue onIssued={open} blocked={!!setup.data?.missing.length} />}
    </>
  );
}

function Issued({ onOpen }: { onOpen: (id: string) => void }) {
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [type, search, from, to]);
  const filters = {
    ...(type ? { type } : {}),
    ...(search ? { q: search } : {}),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  };
  const query = new URLSearchParams({ ...filters, page: String(page) }).toString();
  const list = useQuery({ queryKey: ["invoices", query], queryFn: () => api<List>(`/admin/invoices?${query}`) });
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-end" }}>
        <div className="chips" role="group" aria-label="Filter by type">
          {TYPES.map(([value, label]) => (
            <button
              key={value || "all"}
              type="button"
              className="chip"
              aria-pressed={type === value}
              onClick={() => setType(value)}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="row" style={{ alignItems: "flex-end" }}>
          <div className="field">
            <label htmlFor="inv-from">From</label>
            <input
              id="inv-from"
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="inv-to">To</label>
            <input id="inv-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
          </div>
          <a
            className="btn btn-secondary"
            href={`/api/v1/admin/invoices/export.csv?${new URLSearchParams(filters)}`}
            download
          >
            <Download size={16} aria-hidden="true" /> Export for accountant
          </a>
        </div>
      </div>
      <form
        className="field"
        style={{ maxWidth: 360 }}
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <label htmlFor="inv-search" className="visually-hidden">
          Search invoices
        </label>
        <div className="input-icon">
          <Search size={18} aria-hidden="true" />
          <input
            id="inv-search"
            placeholder="Number, order, buyer or GSTIN"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </form>
      {list.error ? <p className="alert alert-error">{errText(list.error)}</p> : null}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Number</th>
              <th>Date</th>
              <th>Order</th>
              <th>Buyer</th>
              <th className="num">GST</th>
              <th className="num">Total</th>
            </tr>
          </thead>
          <tbody>
            {(list.data?.items ?? []).map((i) => (
              <tr key={i.id}>
                <td>
                  <button type="button" className="link" onClick={() => onOpen(i.id)}>
                    <strong>{i.number}</strong>
                  </button>
                  {i.type === "CREDIT_NOTE" ? (
                    <div className="t-body-xs muted">Credit note for {i.originalNumber}</div>
                  ) : null}
                </td>
                <td>{dateText(i.issuedAt)}</td>
                <td>
                  <Link className="link" to={`/orders?order=${i.orderId}`}>
                    {i.orderNumber}
                  </Link>
                </td>
                <td>
                  {i.buyer.name}
                  {i.buyer.gstin ? <div className="mono">{i.buyer.gstin}</div> : null}
                </td>
                <td className="num">{rupees(tax(i))}</td>
                <td className="num">
                  {i.type === "CREDIT_NOTE" ? "− " : ""}
                  {rupees(i.totals.total)}
                </td>
              </tr>
            ))}
            {list.data && !list.data.items.length ? (
              <tr>
                <td colSpan={6} className="muted">
                  {type || search || from || to ? "Nothing matches." : "No invoices yet."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {pages > 1 ? (
        <nav className="row" style={{ justifyContent: "center" }} aria-label="Pages">
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <span className="t-body-s">
            Page {page} of {pages}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Next page"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </nav>
      ) : null}
    </>
  );
}

function ToIssue({ onIssued, blocked }: { onIssued: (id: string) => void; blocked: boolean }) {
  const { can } = useSession();
  const client = useQueryClient();
  const pending = useQuery({
    queryKey: ["invoices", "pending"],
    queryFn: () => api<Pending>("/admin/invoices/pending"),
  });
  const issue = useMutation({
    mutationFn: (v: { path: string; body: object }) => api<Invoice>(v.path, { method: "POST", body: v.body }),
    onSuccess: (doc) => {
      void client.invalidateQueries({ queryKey: ["invoices"] });
      void client.invalidateQueries({ queryKey: ["order", doc.orderId] });
      onIssued(doc.id);
    },
  });
  const canIssue = can("invoices.issue") && !blocked;
  return (
    <>
      {pending.error ? <p className="alert alert-error">{errText(pending.error)}</p> : null}
      {issue.error ? <p className="alert alert-error">{errText(issue.error)}</p> : null}
      <section className="stack">
        <h2 className="t-h5">Orders without an invoice ({pending.data?.orders.length ?? 0})</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Buyer</th>
                <th>Paid</th>
                <th className="num">Total</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(pending.data?.orders ?? []).map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link className="link" to={`/orders?order=${o.id}`}>
                      {o.number}
                    </Link>
                  </td>
                  <td>
                    {o.buyer}
                    {o.gstin ? <div className="mono">{o.gstin}</div> : null}
                  </td>
                  <td>{o.paidAt ? dateText(o.paidAt) : "On credit terms"}</td>
                  <td className="num">{rupees(o.total)}</td>
                  <td className="num">
                    {can("invoices.issue") ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!canIssue || issue.isPending}
                        onClick={() =>
                          confirm(`Issue the invoice for ${o.number}? It can’t be changed afterwards.`) &&
                          issue.mutate({ path: "/admin/invoices", body: { orderId: o.id } })
                        }
                      >
                        Issue invoice
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {pending.data && !pending.data.orders.length ? (
                <tr>
                  <td colSpan={5} className="muted">
                    Every paid order has its invoice.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
      <section className="stack">
        <h2 className="t-h5">Refunds without a credit note ({pending.data?.refunds.length ?? 0})</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Invoice</th>
                <th>Reason</th>
                <th className="num">Refunded</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(pending.data?.refunds ?? []).map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link className="link" to={`/orders?order=${r.orderId}`}>
                      {r.orderNumber}
                    </Link>
                    <div className="t-body-xs muted">{dateText(r.processedAt)}</div>
                  </td>
                  <td>{r.invoiceNumber}</td>
                  <td>{r.reason}</td>
                  <td className="num">{rupees(r.amount)}</td>
                  <td className="num">
                    {can("invoices.issue") ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={!canIssue || issue.isPending}
                        onClick={() =>
                          confirm(`Issue a credit note for ${rupees(r.amount)} on ${r.invoiceNumber}?`) &&
                          issue.mutate({ path: "/admin/invoices/credit-notes", body: { refundId: r.id } })
                        }
                      >
                        Issue credit note
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {pending.data && !pending.data.refunds.length ? (
                <tr>
                  <td colSpan={5} className="muted">
                    Every refund on an invoiced order has its credit note.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

const PartyBlock = ({ title, party }: { title: string; party: Party }) => (
  <div>
    <h2 className="t-label-m">{title}</h2>
    <strong>{party.name}</strong>
    <p className="pre-line">{party.address}</p>
    {party.gstin ? <p>GSTIN: {party.gstin}</p> : null}
  </div>
);

/** One issued document, laid out to print or save as a PDF. */
function InvoiceDocument({ id, onBack }: { id: string; onBack: () => void }) {
  const { can } = useSession();
  const q = useQuery({ queryKey: ["invoice", id], queryFn: () => api<Invoice>(`/admin/invoices/${id}`) });
  const email = useMutation({
    mutationFn: () => api<{ sentTo: string }>(`/admin/invoices/${id}/email`, { method: "POST" }),
  });
  const i = q.data;
  // The browser uses the page title as the PDF's file name.
  useEffect(() => {
    if (!i) return;
    const before = document.title;
    document.title = i.number.replace(/\//g, "-");
    return () => {
      document.title = before;
    };
  }, [i]);
  if (q.error) return <p className="alert alert-error">{errText(q.error)}</p>;
  if (!i) return <p className="muted">Loading…</p>;
  const credit = i.type === "CREDIT_NOTE";
  return (
    <>
      <div className="page-header no-print">
        <div>
          <button type="button" className="link" onClick={onBack}>
            ← Invoices &amp; credit notes
          </button>
          <h1 className="t-h2">{i.number}</h1>
          <p className="t-body-s muted">
            {credit ? `Credit note for ${i.originalNumber}` : "Tax invoice"} · order{" "}
            <Link className="link" to={`/orders?order=${i.orderId}`}>
              {i.orderNumber}
            </Link>
          </p>
        </div>
        <div className="row">
          {can("invoices.issue") ? (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!i.buyer.email || email.isPending}
              title={i.buyer.email ? undefined : "This order has no email address"}
              onClick={() => confirm(`Email ${i.number} to ${i.buyer.email}?`) && email.mutate()}
            >
              <Mail size={16} aria-hidden="true" /> {email.isPending ? "Sending…" : "Email to customer"}
            </button>
          ) : null}
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" /> Print / save PDF
          </button>
        </div>
      </div>
      {email.error ? <p className="alert alert-error no-print">{errText(email.error)}</p> : null}
      {email.data ? <p className="alert alert-success no-print">Emailed to {email.data.sentTo}.</p> : null}
      <article className="card print-sheet">
        <header className="row-between" style={{ alignItems: "flex-start" }}>
          <img src="/logo.png" alt="Order My Print" className="sheet-logo" />
          <div style={{ textAlign: "right" }}>
            <p className="t-h4">{credit ? "Credit note" : "Tax invoice"}</p>
            <p>
              <strong>{i.number}</strong>
            </p>
            <p>Date: {dateText(i.issuedAt)}</p>
            <p>Order: {i.orderNumber}</p>
            {credit ? <p>Against invoice: {i.originalNumber}</p> : null}
          </div>
        </header>
        <div className="sheet-parties">
          <PartyBlock title="Seller" party={i.seller} />
          <PartyBlock title="Bill to" party={i.buyer} />
          {i.buyer.shipTo ? (
            <div>
              <h2 className="t-label-m">Ship to</h2>
              <p className="pre-line">{i.buyer.shipTo}</p>
            </div>
          ) : null}
        </div>
        <p>
          Place of supply: {i.placeOfSupply}
          {i.placeOfSupplyCode ? ` (${i.placeOfSupplyCode})` : ""}
          {credit && i.reason ? ` · Reason: ${i.reason}` : ""}
        </p>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Description</th>
                <th>HSN/SAC</th>
                <th className="num">Qty</th>
                <th className="num">Taxable value</th>
                <th className="num">GST rate</th>
                {i.intraState ? (
                  <>
                    <th className="num">CGST</th>
                    <th className="num">SGST</th>
                  </>
                ) : (
                  <th className="num">IGST</th>
                )}
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {i.lines.map((l, n) => (
                <tr key={n}>
                  <td>{l.description}</td>
                  <td>{l.hsnSac ?? "—"}</td>
                  <td className="num">{l.quantity.toLocaleString("en-IN")}</td>
                  <td className="num">{rupees(l.taxable)}</td>
                  <td className="num">{Number(l.gstRate)}%</td>
                  {i.intraState ? (
                    <>
                      <td className="num">{rupees(l.cgst)}</td>
                      <td className="num">{rupees(l.sgst)}</td>
                    </>
                  ) : (
                    <td className="num">{rupees(l.igst)}</td>
                  )}
                  <td className="num">{rupees(l.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="summary sheet-totals">
          <dt>Taxable value</dt>
          <dd>{rupees(i.totals.taxable)}</dd>
          {i.intraState ? (
            <>
              <dt>CGST</dt>
              <dd>{rupees(i.totals.cgst)}</dd>
              <dt>SGST</dt>
              <dd>{rupees(i.totals.sgst)}</dd>
            </>
          ) : (
            <>
              <dt>IGST</dt>
              <dd>{rupees(i.totals.igst)}</dd>
            </>
          )}
          <dt>{credit ? "Total credited" : "Total"}</dt>
          <dd className="t-h5">{rupees(i.totals.total)}</dd>
        </dl>
        <p className="sheet-sign">
          For {i.seller.name}
          <br />
          <br />
          Authorised signatory
        </p>
      </article>
      <p className="t-body-xs muted no-print">
        The layout and GST wording still need your accountant’s confirmation (D-22) before you send real invoices.
      </p>
    </>
  );
}
