import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link2, Upload } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { api } from "../lib/api";
import {
  ARTWORK_STATUS,
  uploadArtwork,
  type ArtworkItemView,
  type ArtworkSlotView,
  type ArtworkVersion,
} from "../lib/artwork";
import { dateText, errText } from "../lib/catalogue";
import { useSession } from "../lib/session";
import { fileSize } from "../lib/uploads";
import { Dialog } from "./CatalogueStructure";

type OrderArtworkView = { storageReady: boolean; activeLinks: number; items: ArtworkItemView[] };

/** Creates the customer's private upload link and shows it once, to copy or email. */
export function LinkButton({ orderId, hasEmail, small }: { orderId: string; hasEmail: boolean; small?: boolean }) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const link = useMutation({
    mutationFn: (send: boolean) =>
      api<{ url: string; expiresAt: string; emailed: boolean }>(`/admin/artwork/orders/${orderId}/link`, {
        method: "POST",
        body: { send },
      }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["order-artwork", orderId] }),
  });
  const close = () => {
    setOpen(false);
    setCopied(false);
    link.reset();
  };
  return (
    <>
      <button type="button" className={`btn btn-secondary${small ? " btn-sm" : ""}`} onClick={() => setOpen(true)}>
        <Link2 size={16} aria-hidden="true" /> Upload link
      </button>
      {open ? (
        <Dialog title="Ask the customer for files" onClose={close}>
          <div className="stack" style={{ textAlign: "left", whiteSpace: "normal" }}>
            {link.data ? (
              <>
                <p className="alert alert-success" role="status">
                  {link.data.emailed ? "The link was emailed to the customer." : "Copy the link and send it yourself."}{" "}
                  It works until {dateText(link.data.expiresAt)}.
                </p>
                <div className="field">
                  <label htmlFor="art-link">Private upload link</label>
                  <input id="art-link" readOnly className="mono" value={link.data.url} />
                  <span className="hint">Shown once. Anyone with this link can upload files for this order.</span>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    void navigator.clipboard.writeText(link.data.url);
                    setCopied(true);
                  }}
                >
                  {copied ? "Copied" : "Copy link"}
                </button>
              </>
            ) : (
              <>
                <p className="t-body-s">
                  This makes a private page where the customer uploads files for this order. It works for 14 days and
                  shows no prices or address.
                </p>
                {link.error ? <p className="alert alert-error">{errText(link.error)}</p> : null}
                <div className="row" style={{ justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={link.isPending}
                    onClick={() => link.mutate(false)}
                  >
                    Just make the link
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!hasEmail || link.isPending}
                    onClick={() => link.mutate(true)}
                  >
                    Email it to the customer
                  </button>
                </div>
                {!hasEmail ? <p className="t-body-xs muted">This order has no email address.</p> : null}
              </>
            )}
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

/** Artwork files of an order, with upload on the customer's behalf. */
export function OrderArtwork({ orderId, hasEmail, closed }: { orderId: string; hasEmail: boolean; closed: boolean }) {
  const { can } = useSession();
  const client = useQueryClient();
  const art = useQuery({
    queryKey: ["order-artwork", orderId],
    queryFn: () => api<OrderArtworkView>(`/admin/artwork/orders/${orderId}`),
  });
  const [adding, setAdding] = useState<{ item: ArtworkItemView; slot: ArtworkSlotView } | null>(null);
  const [waiving, setWaiving] = useState<{ item: ArtworkItemView; slot: ArtworkSlotView } | null>(null);
  const refresh = () => {
    for (const key of [["order-artwork", orderId], ["order", orderId], ["artwork"], ["artwork-missing"], ["alerts"]])
      void client.invalidateQueries({ queryKey: key });
  };
  const revoke = useMutation({
    mutationFn: () => api(`/admin/artwork/orders/${orderId}/link`, { method: "DELETE" }),
    onSuccess: refresh,
  });
  const review = can("artwork.review") && !closed;
  const items = (art.data?.items ?? []).filter((i) => i.status === "ACTIVE");
  return (
    <section className="card" aria-labelledby="artwork-title">
      <div className="row-between">
        <h2 id="artwork-title" className="t-h4">
          Artwork
        </h2>
        {review && items.some((i) => !i.ready && !i.job) ? <LinkButton orderId={orderId} hasEmail={hasEmail} /> : null}
      </div>
      {art.error ? <p className="alert alert-error">{errText(art.error)}</p> : null}
      {art.data && !art.data.storageReady ? (
        <p className="alert alert-warning">File storage isn’t connected yet, so files can’t be uploaded.</p>
      ) : null}
      {items.map((item) => (
        <div key={item.orderItemId} className="stack" style={{ gap: 8 }}>
          <strong className="t-label-l">
            {item.quantity.toLocaleString("en-IN")} × {item.product}
            {item.job ? <span className="muted"> · job {item.job.number}</span> : null}
          </strong>
          <ul className="list-rows">
            {item.slots.map((slot) => {
              const latest = slot.versions[0];
              const open = review && !item.job;
              const cleared = slot.status === "APPROVED" || slot.status === "WAIVED";
              return (
                <li key={slot.key}>
                  <div>
                    <span className="t-label-l">{slot.label}</span>{" "}
                    <span className={ARTWORK_STATUS[slot.status][0]}>{ARTWORK_STATUS[slot.status][1]}</span>
                    {latest ? (
                      <p className="t-body-xs muted break">
                        {latest.status === "WAIVED"
                          ? latest.reviewMessage
                          : `${latest.fileName} · v${latest.version} · ${fileSize(latest.sizeBytes)}`}
                      </p>
                    ) : null}
                  </div>
                  <span className="row">
                    {latest && can("artwork.read") ? (
                      <Link className="link" to={`/artwork?file=${latest.id}`}>
                        {slot.status === "IN_REVIEW" && review ? "Review" : "Open"}
                      </Link>
                    ) : null}
                    {open && !cleared && slot.status !== "IN_REVIEW" ? (
                      <button type="button" className="link" onClick={() => setWaiving({ item, slot })}>
                        No file needed
                      </button>
                    ) : null}
                    {open && art.data?.storageReady ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setAdding({ item, slot })}
                      >
                        <Upload size={16} aria-hidden="true" /> {latest ? "Replace" : "Upload"}
                      </button>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {review && art.data?.activeLinks ? (
        <p className="t-body-s">
          {art.data.activeLinks === 1 ? "1 upload link works" : `${art.data.activeLinks} upload links work`} for this
          order.{" "}
          <button
            type="button"
            className="link"
            disabled={revoke.isPending}
            onClick={() =>
              confirm("Stop every upload link of this order from working? The customer will need a new one.") &&
              revoke.mutate()
            }
          >
            Turn them off
          </button>
        </p>
      ) : null}
      {revoke.error ? <p className="alert alert-error">{errText(revoke.error)}</p> : null}
      <p className="t-body-xs muted">Production can start once every file is approved or marked as not needed.</p>
      {adding ? (
        <UploadDialog
          {...adding}
          onClose={() => setAdding(null)}
          onDone={() => {
            refresh();
          }}
        />
      ) : null}
      {waiving ? (
        <WaiveDialog
          {...waiving}
          onClose={() => setWaiving(null)}
          onDone={() => {
            setWaiving(null);
            refresh();
          }}
        />
      ) : null}
    </section>
  );
}

function UploadDialog({
  item,
  slot,
  onClose,
  onDone,
}: {
  item: ArtworkItemView;
  slot: ArtworkSlotView;
  onClose: () => void;
  onDone: () => void;
}) {
  const { can } = useSession();
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [progress, setProgress] = useState(0);
  const upload = useMutation({
    mutationFn: () =>
      uploadArtwork(
        { orderItemId: item.orderItemId, slotKey: slot.key, ...(note.trim() ? { note: note.trim() } : {}) },
        file!,
        setProgress,
      ),
    onSuccess: onDone,
  });
  const done: ArtworkVersion | undefined = upload.data;
  const warnings = (done?.checks.warnings ?? []).filter((w) => w.code !== "MANUAL_REVIEW");
  return (
    <Dialog title={`Upload artwork · ${slot.label}`} onClose={onClose}>
      {done && done.status !== "CHECK_FAILED" ? (
        <div className="stack">
          <p className="alert alert-success" role="status">
            Version {done.version} is in the review queue.
          </p>
          {warnings.map((w) => (
            <p key={w.code} className="alert alert-warning">
              {w.message}
            </p>
          ))}
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
            {can("artwork.read") ? (
              <Link className="btn btn-primary" to={`/artwork?file=${done.id}`}>
                Review it now
              </Link>
            ) : null}
          </div>
        </div>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            setProgress(0);
            upload.mutate();
          }}
        >
          <p className="t-body-s">
            For {item.quantity.toLocaleString("en-IN")} × {item.product}. Use this when the customer sent the file by
            email or another way.
          </p>
          {slot.status === "APPROVED" ? (
            <p className="alert alert-warning">
              An approved file already exists. A new file replaces it and has to be approved again.
            </p>
          ) : null}
          <div className="field">
            <label htmlFor="art-file-input">File</label>
            <input
              id="art-file-input"
              type="file"
              required
              accept={slot.acceptedTypes.map((t) => `.${t}`).join(",")}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
            <span className="hint">
              {slot.acceptedTypes.map((t) => t.toUpperCase()).join(", ")} · up to {slot.maxMb} MB
            </span>
          </div>
          <div className="field">
            <label htmlFor="art-note">Note (optional)</label>
            <input
              id="art-note"
              maxLength={500}
              placeholder="e.g. Sent by email on Monday"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          {done?.status === "CHECK_FAILED" ? (
            <p className="alert alert-error" role="alert">
              This file wasn’t accepted. {done.checks.failure}
            </p>
          ) : null}
          {upload.error ? <p className="alert alert-error">{errText(upload.error)}</p> : null}
          {upload.isPending ? (
            <p className="t-body-s" role="status">
              {progress < 100 ? `Uploading… ${progress}%` : "Checking the file…"}
            </p>
          ) : null}
          <div className="row" style={{ justifyContent: "flex-end" }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={!file || upload.isPending}>
              Upload
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

function WaiveDialog({
  item,
  slot,
  onClose,
  onDone,
}: {
  item: ArtworkItemView;
  slot: ArtworkSlotView;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const waive = useMutation({
    mutationFn: () =>
      api(`/admin/artwork/items/${item.orderItemId}/slots/${encodeURIComponent(slot.key)}/waive`, {
        method: "POST",
        body: { reason: reason.trim() },
      }),
    onSuccess: onDone,
  });
  return (
    <Dialog title={`No file needed for ${slot.label}?`} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          waive.mutate();
        }}
      >
        <p className="t-body-s">
          Production can then start without a file for {item.product} · {slot.label}. The reason is kept in the order’s
          history.
        </p>
        <div className="field">
          <label htmlFor="waive-reason">Reason</label>
          <input
            id="waive-reason"
            required
            minLength={5}
            maxLength={300}
            placeholder="e.g. Printed on the front only"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
        {waive.error ? <p className="alert alert-error">{errText(waive.error)}</p> : null}
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={reason.trim().length < 5 || waive.isPending}>
            No file needed
          </button>
        </div>
      </form>
    </Dialog>
  );
}
