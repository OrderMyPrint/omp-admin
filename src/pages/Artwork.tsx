import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Download, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { api } from "../lib/api";
import {
  ARTWORK_STATUS,
  downloadArtwork,
  type ArtworkVersion,
  type SlotState,
  type Warning,
  type ArtworkStatus,
} from "../lib/artwork";
import { dateTimeText, errText } from "../lib/catalogue";
import { useSession } from "../lib/session";
import { age, fileSize } from "../lib/uploads";
import { Dialog } from "./CatalogueStructure";
import { LinkButton } from "./OrderArtwork";

type Filter = "all" | "cdr" | "revision" | "warnings" | "done";
type QueueItem = {
  id: string;
  order: { id: string; number: string; onHold: boolean };
  customer: string;
  product: string;
  slot: string;
  fileName: string;
  version: number;
  type: string | null;
  warnings: Warning[];
  cleaned: boolean;
  status: ArtworkStatus;
  submittedAt: string | null;
  reviewedAt: string | null;
};
type Queue = {
  storageReady: boolean;
  waiting: number;
  counts: Record<Exclude<Filter, "done">, number> | null;
  items: QueueItem[];
};
type Missing = {
  orderItemId: string;
  product: string;
  quantity: number;
  order: { id: string; number: string; customer: string; paid: boolean; placedAt: string; hasEmail: boolean };
  slots: SlotState[];
};
type Review = ArtworkVersion & {
  orderItemId: string;
  slot: { key: string; label: string; printArea: string; bleedMm: string | null; safeMm: string | null };
  isLatest: boolean;
  history: ArtworkVersion[];
  item: { product: string; quantity: number; spec: string; job: { id: string; number: string } | null };
  order: { id: string; number: string; status: string; onHold: boolean; customer: string; email: string | null };
  reasonOptions: { code: string; label: string }[];
  job: { possible: boolean; blockedBy: string | null };
};
type Decision = "APPROVE" | "REVISION" | "REJECT";

const FILTERS: [Filter, string][] = [
  ["all", "All"],
  ["cdr", "CDR (manual check)"],
  ["revision", "Revision uploaded"],
  ["warnings", "Warnings"],
  ["done", "Reviewed"],
];
const typeName = (t: string | null) => (t ? t.toUpperCase() : "File");

export function NotScanned() {
  return (
    <p className="alert alert-warning row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
      <AlertTriangle size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
      <span>
        <strong>Not virus-scanned.</strong> The file type and size were checked, but there is no virus scanner yet
        (D-29). Open it only on a computer with up-to-date antivirus.
      </span>
    </p>
  );
}

/** AD-ART-01 / 02 · Artwork review. */
export function Artwork() {
  const [params, setParams] = useSearchParams();
  const id = params.get("file");
  const tab = params.get("tab") === "missing" ? "missing" : "queue";
  if (id) return <ReviewFile key={id} id={id} onOpen={(file) => setParams({ file })} onBack={() => setParams({})} />;
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="t-h2">Artwork review</h1>
          <p className="t-body-s muted">
            Check each customer’s file before it’s printed. Production can’t start until every file is approved.
          </p>
        </div>
      </div>
      <div className="tabs" role="tablist">
        {(
          [
            ["queue", "To review"],
            ["missing", "Waiting for files"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            className="tab"
            aria-selected={tab === key}
            onClick={() => setParams(key === "missing" ? { tab: key } : {})}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "queue" ? <ReviewQueue onOpen={(file) => setParams({ file })} /> : <MissingFiles />}
    </>
  );
}

function ReviewQueue({ onOpen }: { onOpen: (id: string) => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const query = new URLSearchParams({ filter, ...(search ? { q: search } : {}) }).toString();
  const list = useQuery({
    queryKey: ["artwork", query],
    queryFn: () => api<Queue>(`/admin/artwork?${query}`),
    refetchInterval: 60_000,
  });
  const done = filter === "done";
  return (
    <>
      {list.error ? <p className="alert alert-error">{errText(list.error)}</p> : null}
      {list.data && !list.data.storageReady ? (
        <p className="alert alert-warning">File storage isn’t connected yet, so customers can’t upload files.</p>
      ) : null}
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="chips" role="group" aria-label="Filter files">
          {FILTERS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="chip"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
              {value !== "done" && list.data?.counts?.[value] ? (
                <span className="chip-count">{list.data.counts[value]}</span>
              ) : null}
            </button>
          ))}
        </div>
        <form
          className="field"
          style={{ flex: "0 1 320px" }}
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(q.trim());
          }}
        >
          <label htmlFor="art-search" className="visually-hidden">
            Search files
          </label>
          <div className="input-icon">
            <Search size={18} aria-hidden="true" />
            <input
              id="art-search"
              placeholder="Order, customer or file name"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </form>
      </div>
      <p className="t-body-s muted">
        {done
          ? "The last 100 files reviewed, newest first."
          : `Longest wait first · ${list.data?.waiting ?? 0} waiting for review`}
      </p>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Order</th>
              <th>File</th>
              <th>For</th>
              <th>Checks</th>
              <th>{done ? "Reviewed" : "Waiting"}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(list.data?.items ?? []).map((r) => {
              const warnings = r.warnings.filter((w) => w.code !== "MANUAL_REVIEW");
              return (
                <tr key={r.id}>
                  <td>
                    <strong>{r.order.number}</strong>
                    <div className="t-body-xs muted">{r.customer}</div>
                    {r.order.onHold ? <span className="badge badge-warning">On hold</span> : null}
                  </td>
                  <td>
                    <span className="break">{r.fileName}</span>
                    <div className="t-body-xs muted">
                      {typeName(r.type)} · v{r.version}
                    </div>
                  </td>
                  <td>
                    {r.product}
                    <div className="t-body-xs muted">{r.slot}</div>
                  </td>
                  <td>
                    {r.type === "cdr" ? <span className="badge badge-info">Open in CorelDRAW</span> : null}
                    {warnings.length ? (
                      <span className="badge badge-warning" title={warnings.map((w) => w.message).join("\n")}>
                        {warnings.length === 1 ? "1 warning" : `${warnings.length} warnings`}
                      </span>
                    ) : r.type !== "cdr" ? (
                      <span className="badge badge-success">No problems found</span>
                    ) : null}
                  </td>
                  <td>
                    {done ? (
                      <>
                        <span className={ARTWORK_STATUS[r.status][0]}>{ARTWORK_STATUS[r.status][1]}</span>
                        <div className="t-body-xs muted">{dateTimeText(r.reviewedAt)}</div>
                      </>
                    ) : (
                      age(r.submittedAt)
                    )}
                  </td>
                  <td className="num">
                    <button
                      type="button"
                      className={`btn btn-sm ${done ? "btn-secondary" : "btn-primary"}`}
                      onClick={() => onOpen(r.id)}
                    >
                      {done ? "Open" : "Review"}
                    </button>
                  </td>
                </tr>
              );
            })}
            {list.data && !list.data.items.length ? (
              <tr>
                <td colSpan={6} className="muted">
                  {search || filter !== "all" ? "No files match." : "No files are waiting for review."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}

function MissingFiles() {
  const { can } = useSession();
  const list = useQuery({ queryKey: ["artwork-missing"], queryFn: () => api<Missing[]>("/admin/artwork/missing") });
  return (
    <>
      {list.error ? <p className="alert alert-error">{errText(list.error)}</p> : null}
      <p className="t-body-s muted">Items that still need a file from the customer, oldest order first.</p>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Order</th>
              <th>Item</th>
              <th>Files needed</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(list.data ?? []).map((m) => (
              <tr key={m.orderItemId}>
                <td>
                  <Link className="link" to={`/orders?order=${m.order.id}`}>
                    {m.order.number}
                  </Link>
                  <div className="t-body-xs muted">
                    {m.order.customer} · {m.order.paid ? "Paid" : "Not paid"}
                  </div>
                </td>
                <td>
                  {m.quantity.toLocaleString("en-IN")} × {m.product}
                </td>
                <td>
                  <span className="stack" style={{ gap: 4, alignItems: "flex-start" }}>
                    {m.slots.map((s) => (
                      <span key={s.key} className={ARTWORK_STATUS[s.status][0]}>
                        {s.label} · {ARTWORK_STATUS[s.status][1].toLowerCase()}
                      </span>
                    ))}
                  </span>
                </td>
                <td className="num">
                  {can("artwork.review") ? <LinkButton orderId={m.order.id} hasEmail={m.order.hasEmail} small /> : null}
                </td>
              </tr>
            ))}
            {list.data && !list.data.length ? (
              <tr>
                <td colSpan={4} className="muted">
                  Every open order has its files.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Cut line, bleed and safe area drawn to scale when the print area is a plain "width × height" size. */
function PrintArea({ slot }: { slot: Review["slot"] }) {
  const m = slot.printArea.match(/(\d+(?:\.\d+)?)\s*(mm|cm|in)?\s*[×x]\s*(\d+(?:\.\d+)?)\s*(mm|cm|in)?/i);
  const unit = (m?.[4] ?? m?.[2] ?? "mm").toLowerCase();
  const scale = unit === "cm" ? 10 : unit === "in" ? 25.4 : 1;
  const w = m ? Number(m[1]) * scale : 0;
  const h = m ? Number(m[3]) * scale : 0;
  if (!w || !h) return null;
  const bleed = Number(slot.bleedMm ?? 0);
  const safe = Number(slot.safeMm ?? 0);
  const pad = Math.max(w, h) * 0.04;
  const stroke = Math.max(w, h) / 220;
  return (
    <figure className="print-area">
      <svg
        viewBox={`${-bleed - pad} ${-bleed - pad} ${w + 2 * (bleed + pad)} ${h + 2 * (bleed + pad)}`}
        role="img"
        aria-label={`Print area ${slot.printArea}, bleed ${bleed} mm, safe area ${safe} mm inside the cut line`}
      >
        <rect x={-bleed} y={-bleed} width={w + 2 * bleed} height={h + 2 * bleed} className="pa-bleed" />
        <rect width={w} height={h} className="pa-cut" strokeWidth={stroke} />
        {safe && w > 2 * safe && h > 2 * safe ? (
          <rect
            x={safe}
            y={safe}
            width={w - 2 * safe}
            height={h - 2 * safe}
            className="pa-safe"
            strokeWidth={stroke}
            strokeDasharray={`${stroke * 4} ${stroke * 3}`}
          />
        ) : null}
      </svg>
      <figcaption className="row t-body-xs">
        <span className="pa-key pa-key-cut">Cut line</span>
        {bleed ? <span className="pa-key pa-key-bleed">Bleed</span> : null}
        {safe ? <span className="pa-key pa-key-safe">Safe area</span> : null}
      </figcaption>
    </figure>
  );
}

function ReviewFile({ id, onBack, onOpen }: { id: string; onBack: () => void; onOpen: (id: string) => void }) {
  const { can } = useSession();
  const client = useQueryClient();
  const file = useQuery({ queryKey: ["artwork-file", id], queryFn: () => api<Review>(`/admin/artwork/${id}`) });
  const v = file.data;
  const image = !!v?.hasFile && ["png", "jpg"].includes(v.detectedType ?? "");
  const preview = useQuery({
    queryKey: ["artwork-preview", id],
    queryFn: () => api<{ url: string }>(`/admin/artwork/${id}/file`, { method: "POST", body: { mode: "preview" } }),
    enabled: image,
    staleTime: 8 * 60_000,
  });
  const [opened, setOpened] = useState(false);
  const [decision, setDecision] = useState<Decision | "">("");
  const [reasons, setReasons] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [notify, setNotify] = useState(true);
  const [createJob, setCreateJob] = useState(true);
  const [job, setJob] = useState({ dueOn: "", station: "" });
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => setOpened(!!v?.openedInEditor), [v?.openedInEditor]);

  const download = useMutation({ mutationFn: () => downloadArtwork(id) });
  const canStart = can("production.write") && !!v?.job.possible;
  const submit = useMutation({
    mutationFn: () =>
      api<Review & { created: { number: string } | null; jobProblem: string | null; emailed: boolean }>(
        `/admin/artwork/${id}/review`,
        {
          method: "POST",
          body: {
            decision,
            ...(decision !== "APPROVE" ? { reasonCodes: reasons } : {}),
            ...(message.trim() ? { message: message.trim() } : {}),
            openedInEditor: opened,
            notify,
            ...(decision === "APPROVE" && canStart && createJob
              ? {
                  startJob: {
                    ...(job.dueOn ? { dueOn: job.dueOn } : {}),
                    ...(job.station.trim() ? { station: job.station.trim() } : {}),
                  },
                }
              : {}),
          },
        },
      ),
    onSuccess: (data) => {
      client.setQueryData(["artwork-file", id], data);
      for (const key of ["artwork", "artwork-missing", "order-artwork", "production", "alerts", "order"])
        void client.invalidateQueries({ queryKey: [key] });
      setConfirming(false);
      setNotice(
        [
          data.status === "APPROVED" ? "Approved." : data.status === "REJECTED" ? "Rejected." : "Change requested.",
          data.created ? `Job ${data.created.number} is on the production board.` : "",
          data.jobProblem ? `The job wasn’t created: ${data.jobProblem}.` : "",
          data.emailed ? `Emailed ${data.order.email}.` : notify ? "No email was sent to the customer." : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
    },
  });

  if (file.error) return <p className="alert alert-error">{errText(file.error)}</p>;
  if (!v) return <p className="muted">Loading…</p>;
  const reviewing = v.status === "IN_REVIEW" && can("artwork.review") && !v.item.job;
  const cdr = v.detectedType === "cdr";
  const warnings = (v.checks.warnings ?? []).filter((w) => w.code !== "MANUAL_REVIEW");
  const { width, height, dpi, pageMm } = v.checks;
  const needsReason = decision !== "APPROVE" && !reasons.length && message.trim().length < 5;

  return (
    <>
      <button type="button" className="link" style={{ alignSelf: "flex-start" }} onClick={onBack}>
        ← Artwork review
      </button>
      <div className="page-header">
        <div>
          <h1 className="t-h2 break">{v.status === "WAIVED" ? `${v.slot.label}: no file needed` : v.fileName}</h1>
          <p className="t-body-s muted">
            <Link className="link" to={`/orders?order=${v.order.id}`}>
              {v.order.number}
            </Link>{" "}
            · {v.order.customer} · {v.item.quantity.toLocaleString("en-IN")} × {v.item.product}
            {v.item.spec ? ` · ${v.item.spec}` : ""} · {v.slot.label} · v{v.version}
          </p>
          <div className="row" style={{ marginTop: 8 }}>
            <span className={ARTWORK_STATUS[v.status][0]}>{ARTWORK_STATUS[v.status][1]}</span>
            {v.order.onHold ? <span className="badge badge-warning">Order on hold</span> : null}
            {!v.isLatest ? <span className="badge">A newer version exists</span> : null}
          </div>
        </div>
        {v.hasFile ? (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={download.isPending}
            onClick={() => download.mutate()}
          >
            <Download size={16} aria-hidden="true" /> Download file
          </button>
        ) : null}
      </div>
      {download.error ? <p className="alert alert-error">{errText(download.error)}</p> : null}
      {notice ? (
        <p className="alert alert-success" role="status">
          {notice}
        </p>
      ) : null}
      {v.hasFile ? <NotScanned /> : null}

      <div className="layout-split">
        <div className="stack">
          <section className="card" aria-labelledby="art-file">
            <h2 id="art-file" className="t-h5">
              Print area &amp; file
            </h2>
            {image ? (
              preview.data ? (
                <img className="art-preview" src={preview.data.url} alt={`Preview of ${v.fileName}`} />
              ) : preview.error ? (
                <p className="alert alert-error">{errText(preview.error)}</p>
              ) : (
                <p className="muted">Loading preview…</p>
              )
            ) : v.hasFile ? (
              <p className="alert alert-info">
                {cdr
                  ? "CorelDRAW files can’t be previewed here. Download the file and open it in CorelDRAW."
                  : `${typeName(v.detectedType)} files are never opened in the browser. Download the file to look at it.`}
              </p>
            ) : null}
            <PrintArea slot={v.slot} />
            <dl className="summary">
              <dt>Print area</dt>
              <dd>{v.slot.printArea || "Not set for this product"}</dd>
              <dt>Bleed</dt>
              <dd>{v.slot.bleedMm ? `${Number(v.slot.bleedMm)} mm` : "—"}</dd>
              <dt>Safe area</dt>
              <dd>{v.slot.safeMm ? `${Number(v.slot.safeMm)} mm inside the cut line` : "—"}</dd>
              {v.hasFile ? (
                <>
                  <dt>File</dt>
                  <dd>
                    {typeName(v.detectedType)} · {fileSize(v.sizeBytes)}
                    {width && height ? ` · ${width} × ${height} px` : ""}
                    {dpi ? ` · about ${Math.round(dpi)} dpi` : ""}
                    {pageMm ? ` · page ${pageMm.width} × ${pageMm.height} mm` : ""}
                  </dd>
                </>
              ) : null}
              <dt>Received</dt>
              <dd>
                {dateTimeText(v.submittedAt)} · {v.uploadedBy}
              </dd>
              {v.note ? (
                <>
                  <dt>Note</dt>
                  <dd>{v.note}</dd>
                </>
              ) : null}
            </dl>
            {warnings.map((w) => (
              <p key={w.code} className="alert alert-warning">
                {w.message}
              </p>
            ))}
            {v.checks.cleaned?.length ? (
              <p className="alert alert-info">
                Unsafe parts were removed from this SVG when it arrived ({v.checks.cleaned.join(", ")}). Check that it
                still looks right.
              </p>
            ) : null}
            {!warnings.length && v.hasFile && !cdr ? (
              <p className="t-body-s muted">The automatic checks found no problems.</p>
            ) : null}
          </section>
          {v.history.length > 1 ? (
            <section className="card" aria-labelledby="art-history">
              <h2 id="art-history" className="t-h5">
                Versions
              </h2>
              <ul className="list-rows">
                {v.history.map((h) => (
                  <li key={h.id}>
                    <div>
                      <strong className="break">
                        v{h.version} · {h.status === "WAIVED" ? "No file needed" : h.fileName}
                      </strong>
                      <p className="t-body-xs muted">
                        {dateTimeText(h.submittedAt)} · {h.uploadedBy}
                        {h.reviewMessage ? ` · “${h.reviewMessage}”` : ""}
                      </p>
                    </div>
                    <span className="row">
                      <span className={ARTWORK_STATUS[h.status][0]}>{ARTWORK_STATUS[h.status][1]}</span>
                      {h.id !== v.id ? (
                        <button type="button" className="link" onClick={() => onOpen(h.id)}>
                          Open
                        </button>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <section className="card" aria-labelledby="art-decision">
          <h2 id="art-decision" className="t-h5">
            Decision
          </h2>
          {reviewing ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                if (decision === "APPROVE") setConfirming(true);
                else submit.mutate();
              }}
            >
              {cdr ? (
                <label className="check">
                  <input type="checkbox" checked={opened} onChange={(e) => setOpened(e.target.checked)} />
                  <span>Opened and checked in CorelDRAW</span>
                </label>
              ) : null}
              <fieldset className="field">
                <legend className="visually-hidden">Decision</legend>
                {(
                  [
                    ["APPROVE", "Approve", "Ready to print as it is"],
                    ["REVISION", "Request a change", "The customer uploads a corrected file"],
                    ["REJECT", "Reject", "This file can’t be printed; the customer sends a different one"],
                  ] as const
                ).map(([value, label, hint]) => (
                  <label key={value} className="check choice-card">
                    <input
                      type="radio"
                      name="decision"
                      checked={decision === value}
                      onChange={() => setDecision(value)}
                    />
                    <span>
                      <strong>{label}</strong>
                      <span className="hint" style={{ display: "block" }}>
                        {hint}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
              {decision && decision !== "APPROVE" ? (
                <>
                  <div className="field">
                    <span className="label">Reasons</span>
                    <div className="chips" role="group" aria-label="Reasons">
                      {v.reasonOptions.map((r) => (
                        <button
                          key={r.code}
                          type="button"
                          className="chip"
                          aria-pressed={reasons.includes(r.code)}
                          onClick={() =>
                            setReasons((now) =>
                              now.includes(r.code) ? now.filter((x) => x !== r.code) : [...now, r.code],
                            )
                          }
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field">
                    <label htmlFor="art-message">Message to customer</label>
                    <textarea
                      id="art-message"
                      maxLength={1000}
                      value={message}
                      placeholder="What should they change?"
                      onChange={(e) => setMessage(e.target.value)}
                    />
                  </div>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={notify && !!v.order.email}
                      disabled={!v.order.email}
                      onChange={(e) => setNotify(e.target.checked)}
                    />
                    <span>
                      {v.order.email
                        ? `Email ${v.order.email} with a private upload link`
                        : "This order has no email address. Copy an upload link from the order page instead."}
                    </span>
                  </label>
                </>
              ) : null}
              {submit.error && !confirming ? <p className="alert alert-error">{errText(submit.error)}</p> : null}
              <button
                type="submit"
                className={`btn ${decision === "REJECT" ? "btn-danger" : "btn-primary"}`}
                disabled={!decision || submit.isPending || (decision === "APPROVE" ? cdr && !opened : needsReason)}
              >
                {decision === "REVISION" ? "Request the change" : decision === "REJECT" ? "Reject file" : "Approve…"}
              </button>
              <p className="t-body-xs muted">
                {decision === "APPROVE" && cdr && !opened
                  ? "Tick “Opened and checked in CorelDRAW” first."
                  : decision && needsReason
                    ? "Choose a reason or write a message so the customer knows why."
                    : "Your decision is recorded in the audit log."}
              </p>
            </form>
          ) : (
            <>
              {v.reviewedAt ? (
                <dl className="summary">
                  <dt>Decision</dt>
                  <dd>{ARTWORK_STATUS[v.status][1]}</dd>
                  <dt>By</dt>
                  <dd>
                    {v.reviewedBy ?? "Staff"} · {dateTimeText(v.reviewedAt)}
                  </dd>
                  {v.reasons.length ? (
                    <>
                      <dt>Reasons</dt>
                      <dd>{v.reasons.map((r) => r.label).join(", ")}</dd>
                    </>
                  ) : null}
                  {v.reviewMessage ? (
                    <>
                      <dt>{v.status === "WAIVED" ? "Reason" : "Message"}</dt>
                      <dd>{v.reviewMessage}</dd>
                    </>
                  ) : null}
                </dl>
              ) : (
                <p className="t-body-s muted">
                  {v.status === "IN_REVIEW"
                    ? "Waiting for someone with the artwork.review permission."
                    : "A newer file replaced this one before it was reviewed."}
                </p>
              )}
              {v.item.job ? (
                <p className="t-body-s">
                  In production as{" "}
                  <Link className="link" to={`/production?job=${v.item.job.id}`}>
                    job {v.item.job.number}
                  </Link>
                  .
                </p>
              ) : v.status === "APPROVED" ? (
                <p className="t-body-s muted">
                  {v.job.blockedBy ? `${v.job.blockedBy}.` : "Ready to start from the production board."}
                </p>
              ) : null}
            </>
          )}
        </section>
      </div>

      {confirming ? (
        <Dialog
          title={canStart && createJob ? "Approve artwork and create a job?" : "Approve this artwork?"}
          onClose={() => setConfirming(false)}
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              submit.mutate();
            }}
          >
            <dl className="summary">
              <dt>File</dt>
              <dd className="break">
                {v.fileName} · v{v.version}
              </dd>
              <dt>For</dt>
              <dd>
                {v.item.quantity.toLocaleString("en-IN")} × {v.item.product} · {v.slot.label}
              </dd>
              {warnings.length ? (
                <>
                  <dt>Checks</dt>
                  <dd>{warnings.length === 1 ? "1 warning" : `${warnings.length} warnings`} — see the file page</dd>
                </>
              ) : null}
            </dl>
            {canStart ? (
              <>
                <label className="check">
                  <input type="checkbox" checked={createJob} onChange={(e) => setCreateJob(e.target.checked)} />
                  <span>Create the production job now</span>
                </label>
                {createJob ? (
                  <div className="grid-2">
                    <div className="field">
                      <label htmlFor="art-due">Due date (optional)</label>
                      <input
                        id="art-due"
                        type="date"
                        value={job.dueOn}
                        onChange={(e) => setJob({ ...job, dueOn: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="art-station">Machine / station (optional)</label>
                      <input
                        id="art-station"
                        maxLength={60}
                        value={job.station}
                        onChange={(e) => setJob({ ...job, station: e.target.value })}
                      />
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="t-body-s muted">
                {v.job.blockedBy
                  ? `No job yet: ${v.job.blockedBy.charAt(0).toLowerCase()}${v.job.blockedBy.slice(1)}.`
                  : "Production starts the job from their board."}
              </p>
            )}
            <label className="check">
              <input
                type="checkbox"
                checked={notify && !!v.order.email}
                disabled={!v.order.email}
                onChange={(e) => setNotify(e.target.checked)}
              />
              <span>{v.order.email ? `Email ${v.order.email}` : "No email address on this order"}</span>
            </label>
            <p className="alert alert-warning">
              Approved files are locked. The customer can’t replace this file after you approve it.
            </p>
            {submit.error ? <p className="alert alert-error">{errText(submit.error)}</p> : null}
            <div className="row" style={{ justifyContent: "flex-end" }}>
              <button type="button" className="btn btn-secondary" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={submit.isPending}>
                {canStart && createJob ? "Approve & create job" : "Approve"}
              </button>
            </div>
          </form>
        </Dialog>
      ) : null}
    </>
  );
}
