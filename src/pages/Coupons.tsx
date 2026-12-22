import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { api } from "../lib/api";
import { dateTimeText, errText, rupees } from "../lib/catalogue";
import { useSession } from "../lib/session";

type CouponStatus = "ACTIVE" | "SCHEDULED" | "EXPIRED" | "USED_UP" | "INACTIVE";
type Coupon = {
  id: string;
  code: string;
  type: "PERCENT" | "FIXED";
  value: string;
  scope: "ALL" | "CATEGORY" | "PRODUCT";
  category: { id: string; name: string } | null;
  product: { id: string; name: string } | null;
  minSubtotal: string | null;
  maxDiscount: string | null;
  maxUses: number | null;
  perCustomerLimit: number | null;
  startsOn: string | null;
  endsOn: string | null;
  active: boolean;
  notes: string | null;
  status: CouponStatus;
  uses: number;
  discountGiven: string;
};
type CouponDetail = Coupon & {
  redemptions: {
    id: string;
    amount: string;
    at: string;
    order: { id: string; number: string; status: string };
    customer: string;
  }[];
};
type Options = {
  categories: { id: string; name: string }[];
  products: { id: string; name: string; categoryId: string }[];
};

const BADGE: Record<CouponStatus, [string, string]> = {
  ACTIVE: ["badge badge-success", "Active"],
  SCHEDULED: ["badge", "Scheduled"],
  EXPIRED: ["badge", "Expired"],
  USED_UP: ["badge badge-warning", "Used up"],
  INACTIVE: ["badge", "Off"],
};

/** Whole rupees without ".00"; coupon amounts are usually round. */
const amount = (v: string) => rupees(v).replace(/\.00$/, "");
/** A YYYY-MM-DD date read as a calendar day (not shifted by the browser's time zone). */
const dayText = (d: string | null) =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null;

export const discountText = (c: Pick<Coupon, "type" | "value" | "maxDiscount">) =>
  c.type === "PERCENT"
    ? `${Number(c.value)}% off${c.maxDiscount ? ` · up to ${amount(c.maxDiscount)}` : ""}`
    : `${amount(c.value)} off`;
const scopeText = (c: Coupon) =>
  [
    c.scope === "ALL" ? "All products" : c.scope === "CATEGORY" ? c.category?.name : c.product?.name,
    c.minSubtotal ? `min ${amount(c.minSubtotal)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** AD-CPN-01 / 01b · Coupons. */
export function Coupons() {
  const { can } = useSession();
  const write = can("coupons.write");
  const [params, setParams] = useSearchParams();
  const open = params.get("coupon");
  const list = useQuery({ queryKey: ["coupons"], queryFn: () => api<Coupon[]>("/admin/coupons") });
  const close = () => setParams({});
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="t-h2">Coupons</h1>
          <p className="t-body-s muted">
            Checked on the server at cart and checkout. The discount comes off the price before GST.
          </p>
        </div>
        {write ? (
          <button type="button" className="btn btn-primary" onClick={() => setParams({ coupon: "new" })}>
            <Plus size={18} aria-hidden="true" /> New coupon
          </button>
        ) : null}
      </div>
      <p className="alert alert-info">
        The website cart doesn’t have a coupon box yet; it comes with the online checkout. Codes made here already work
        through the checkout API.
      </p>
      {list.error ? <p className="alert alert-error">{errText(list.error)}</p> : null}
      {list.data && !list.data.length ? (
        <div className="empty">
          <h2 className="t-h4">No coupons yet</h2>
          <p className="t-body-s muted">Create a code, choose what it takes off and which products it applies to.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Type</th>
                <th>Scope</th>
                <th>Uses</th>
                <th>Valid until</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {(list.data ?? []).map((c) => (
                <tr key={c.id}>
                  <td>
                    <button type="button" className="link" onClick={() => setParams({ coupon: c.id })}>
                      <strong>{c.code}</strong>
                    </button>
                  </td>
                  <td>{discountText(c)}</td>
                  <td>{scopeText(c)}</td>
                  <td>
                    {c.uses} / {c.maxUses ?? "∞"}
                  </td>
                  <td>{dayText(c.endsOn) ?? "No end date"}</td>
                  <td>
                    <span className={BADGE[c.status][0]}>{BADGE[c.status][1]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open ? <CouponDrawer id={open === "new" ? null : open} write={write} onClose={close} /> : null}
    </>
  );
}

type Form = {
  code: string;
  type: "PERCENT" | "FIXED";
  value: string;
  minSubtotal: string;
  maxDiscount: string;
  maxUses: string;
  perCustomerLimit: string;
  startsOn: string;
  endsOn: string;
  /** "ALL", "category:<id>" or "product:<id>". */
  appliesTo: string;
  active: boolean;
  notes: string;
};
const EMPTY: Form = {
  code: "",
  type: "PERCENT",
  value: "",
  minSubtotal: "",
  maxDiscount: "",
  maxUses: "",
  perCustomerLimit: "",
  startsOn: "",
  endsOn: "",
  appliesTo: "ALL",
  active: true,
  notes: "",
};
const toForm = (c: Coupon): Form => ({
  code: c.code,
  type: c.type,
  value: String(Number(c.value)),
  minSubtotal: c.minSubtotal ? String(Number(c.minSubtotal)) : "",
  maxDiscount: c.maxDiscount ? String(Number(c.maxDiscount)) : "",
  maxUses: c.maxUses?.toString() ?? "",
  perCustomerLimit: c.perCustomerLimit?.toString() ?? "",
  startsOn: c.startsOn ?? "",
  endsOn: c.endsOn ?? "",
  appliesTo:
    c.scope === "ALL" ? "ALL" : c.scope === "CATEGORY" ? `category:${c.category?.id}` : `product:${c.product?.id}`,
  active: c.active,
  notes: c.notes ?? "",
});
const body = (f: Form) => {
  const [scope, id] = f.appliesTo === "ALL" ? ["ALL", null] : f.appliesTo.split(":");
  const whole = (v: string) => (v.trim() ? Number(v) : null);
  return {
    code: f.code.trim(),
    type: f.type,
    value: f.value.trim(),
    scope: scope === "category" ? "CATEGORY" : scope === "product" ? "PRODUCT" : "ALL",
    categoryId: scope === "category" ? id : null,
    productId: scope === "product" ? id : null,
    minSubtotal: f.minSubtotal.trim() || null,
    maxDiscount: f.type === "PERCENT" ? f.maxDiscount.trim() || null : null,
    maxUses: whole(f.maxUses),
    perCustomerLimit: whole(f.perCustomerLimit),
    startsOn: f.startsOn || null,
    endsOn: f.endsOn || null,
    active: f.active,
    notes: f.notes.trim() || null,
  };
};

/** AD-CPN-01b · New coupon / coupon details, as a drawer from the right. */
function CouponDrawer({ id, write, onClose }: { id: string | null; write: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const options = useQuery({ queryKey: ["coupons", "options"], queryFn: () => api<Options>("/admin/coupons/options") });
  const detail = useQuery({
    queryKey: ["coupons", id],
    queryFn: () => api<CouponDetail>(`/admin/coupons/${id}`),
    enabled: !!id,
  });
  const [form, setForm] = useState<Form>(EMPTY);
  useEffect(() => {
    if (detail.data) setForm(toForm(detail.data));
  }, [detail.data]);
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));
  const save = useMutation({
    mutationFn: () =>
      api<CouponDetail>(id ? `/admin/coupons/${id}` : "/admin/coupons", {
        method: id ? "PUT" : "POST",
        body: body(form),
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["coupons"] });
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => api(`/admin/coupons/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["coupons"] });
      onClose();
    },
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const used = (detail.data?.redemptions.length ?? 0) > 0;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  const title = id ? (detail.data ? detail.data.code : "Coupon") : "New coupon";
  return (
    <div className="scrim scrim-drawer" onClick={onClose}>
      <form
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="coupon-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 id="coupon-title" className="t-h4">
            {title}
          </h2>
          <button type="button" className="btn btn-ghost btn-icon" aria-label="Close" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {detail.error ? <p className="alert alert-error">{errText(detail.error)}</p> : null}
        {detail.data ? (
          <p className="t-body-s muted">
            <span className={BADGE[detail.data.status][0]}>{BADGE[detail.data.status][1]}</span> · used on{" "}
            {detail.data.uses} order{detail.data.uses === 1 ? "" : "s"} · {rupees(detail.data.discountGiven)} given
          </p>
        ) : null}
        <fieldset className="stack" disabled={!write || (!!id && !detail.data)} style={{ border: 0, padding: 0 }}>
          <div className="field">
            <label htmlFor="cpn-code">Coupon code</label>
            <input
              id="cpn-code"
              required
              value={form.code}
              placeholder="NEWTEAM10"
              autoComplete="off"
              disabled={used}
              onChange={(e) => set({ code: e.target.value.toUpperCase() })}
            />
            <span className="hint">
              {used
                ? "Used on orders, so the code can’t change."
                : "Customers type this at checkout. Letters, digits and hyphens."}
            </span>
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="cpn-type">Discount type</label>
              <select id="cpn-type" value={form.type} onChange={(e) => set({ type: e.target.value as Form["type"] })}>
                <option value="PERCENT">Percentage</option>
                <option value="FIXED">Fixed amount (₹)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="cpn-value">Value</label>
              <input
                id="cpn-value"
                required
                inputMode="decimal"
                placeholder={form.type === "PERCENT" ? "10" : "200"}
                value={form.value}
                onChange={(e) => set({ value: e.target.value })}
              />
              <span className="hint">{form.type === "PERCENT" ? "Percent off" : "Rupees off"}</span>
            </div>
            <div className="field">
              <label htmlFor="cpn-min">Minimum order</label>
              <input
                id="cpn-min"
                inputMode="decimal"
                placeholder="None"
                value={form.minSubtotal}
                onChange={(e) => set({ minSubtotal: e.target.value })}
              />
              <span className="hint">₹, before GST</span>
            </div>
            <div className="field">
              <label htmlFor="cpn-max">Maximum discount</label>
              <input
                id="cpn-max"
                inputMode="decimal"
                placeholder={form.type === "PERCENT" ? "No cap" : "—"}
                disabled={form.type !== "PERCENT"}
                value={form.type === "PERCENT" ? form.maxDiscount : ""}
                onChange={(e) => set({ maxDiscount: e.target.value })}
              />
              <span className="hint">₹, percentage coupons only</span>
            </div>
            <div className="field">
              <label htmlFor="cpn-uses">Total uses</label>
              <input
                id="cpn-uses"
                inputMode="numeric"
                placeholder="No limit"
                value={form.maxUses}
                onChange={(e) => set({ maxUses: e.target.value.replace(/\D/g, "") })}
              />
            </div>
            <div className="field">
              <label htmlFor="cpn-each">Uses per customer</label>
              <input
                id="cpn-each"
                inputMode="numeric"
                placeholder="No limit"
                value={form.perCustomerLimit}
                onChange={(e) => set({ perCustomerLimit: e.target.value.replace(/\D/g, "") })}
              />
            </div>
            <div className="field">
              <label htmlFor="cpn-start">Starts</label>
              <input
                id="cpn-start"
                type="date"
                value={form.startsOn}
                onChange={(e) => set({ startsOn: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="cpn-end">Ends</label>
              <input id="cpn-end" type="date" value={form.endsOn} onChange={(e) => set({ endsOn: e.target.value })} />
            </div>
          </div>
          <p className="t-body-xs muted" style={{ marginTop: -8 }}>
            Dates are whole days, India time. Cancelled orders don’t count as uses.
          </p>
          <div className="field">
            <label htmlFor="cpn-scope">Applies to</label>
            <select id="cpn-scope" value={form.appliesTo} onChange={(e) => set({ appliesTo: e.target.value })}>
              <option value="ALL">All products</option>
              <optgroup label="Category">
                {(options.data?.categories ?? []).map((c) => (
                  <option key={c.id} value={`category:${c.id}`}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Product">
                {(options.data?.products ?? []).map((p) => (
                  <option key={p.id} value={`product:${p.id}`}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <div className="field">
            <label htmlFor="cpn-notes">Internal note</label>
            <textarea
              id="cpn-notes"
              placeholder="Optional — e.g. who it was made for"
              value={form.notes}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </div>
          <label className="check">
            <input type="checkbox" checked={form.active} onChange={(e) => set({ active: e.target.checked })} />
            <span>Active — customers can use it within its dates</span>
          </label>
        </fieldset>

        {detail.data?.redemptions.length ? (
          <div className="stack" style={{ gap: 8 }}>
            <h3 className="t-h5">Recent orders</h3>
            <div className="table-wrap">
              <table className="table">
                <tbody>
                  {detail.data.redemptions.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <a className="link" href={`/orders?order=${r.order.id}`}>
                          {r.order.number}
                        </a>
                        <div className="t-body-xs muted">
                          {r.customer} · {dateTimeText(r.at)}
                          {r.order.status === "CANCELLED" ? " · cancelled" : ""}
                        </div>
                      </td>
                      <td className="num">−{rupees(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}

        {save.error ? <p className="alert alert-error">{errText(save.error)}</p> : null}
        {remove.error ? <p className="alert alert-error">{errText(remove.error)}</p> : null}
        <div className="drawer-footer">
          {id && write && detail.data && !used ? (
            <button
              type="button"
              className="btn btn-ghost"
              style={{ marginRight: "auto", color: "var(--omp-color-status-error-fg)" }}
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm(`Delete ${detail.data.code}? It has never been used.`)) remove.mutate();
              }}
            >
              Delete
            </button>
          ) : null}
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            {write ? "Cancel" : "Close"}
          </button>
          {write ? (
            <button type="submit" className="btn btn-primary" disabled={save.isPending || (!!id && !detail.data)}>
              {save.isPending ? "Saving…" : id ? "Save changes" : "Create coupon"}
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
