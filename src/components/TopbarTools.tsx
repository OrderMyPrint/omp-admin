import { useQuery } from "@tanstack/react-query";
import { Bell, Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { api } from "../lib/api";
import { errText } from "../lib/catalogue";
import { age } from "../lib/uploads";

type Hit = { type: string; id: string; title: string; detail: string; path: string };
export type Alert = {
  key: string;
  path: string;
  title: string;
  count: number;
  oldestAt: string | null;
  urgent: boolean;
};

/** Work waiting for this person, worked out from the records themselves: finishing the work clears it. */
export const useAlerts = () =>
  useQuery({
    queryKey: ["alerts"],
    queryFn: () => api<Alert[]>("/admin/alerts"),
    refetchInterval: 60_000,
    staleTime: 20_000,
  });

/** Closes a panel when the person clicks elsewhere or presses Esc. */
function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && close();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

export function GlobalSearch() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const close = useRef(() => setOpen(false)).current;
  const ref = useDismiss(open, close);
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(q.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [q]);
  // "/" jumps to search from anywhere that isn't a text field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || t.closest("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      setOpen(true);
      input.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const hits = useQuery({
    queryKey: ["search", term],
    queryFn: () => api<Hit[]>(`/admin/search?q=${encodeURIComponent(term)}`),
    enabled: term.length >= 2,
    staleTime: 10_000,
  });
  const go = (hit: Hit) => {
    setOpen(false);
    setQ("");
    navigate(hit.path);
  };
  return (
    <div className="top-search" data-open={open} ref={ref} role="search">
      <button
        type="button"
        className="btn btn-icon btn-ghost top-search-toggle"
        aria-label="Search"
        onClick={() => {
          setOpen(true);
          window.setTimeout(() => input.current?.focus(), 0);
        }}
      >
        <Search size={20} aria-hidden="true" />
      </button>
      <form
        className="top-search-box"
        onSubmit={(e) => {
          e.preventDefault();
          if (hits.data?.[0] && term === q.trim()) go(hits.data[0]);
        }}
      >
        <div className="input-icon">
          <Search size={18} aria-hidden="true" />
          <input
            ref={input}
            type="search"
            aria-label="Search orders, customers, quotations and more"
            placeholder="Search orders, customers, AWB…"
            value={q}
            maxLength={80}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQ(e.target.value);
              setOpen(true);
            }}
          />
        </div>
        <button
          type="button"
          className="btn btn-icon btn-ghost top-search-close"
          aria-label="Close search"
          onClick={close}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </form>
      {open && q.trim().length >= 2 ? (
        <div className="popover top-search-results" aria-live="polite">
          {hits.error ? (
            <p className="t-body-s">{errText(hits.error)}</p>
          ) : hits.data?.length ? (
            <ul>
              {hits.data.map((h) => (
                <li key={`${h.type}-${h.id}`}>
                  <button type="button" className="popover-item" onClick={() => go(h)}>
                    <span>
                      <strong>{h.title}</strong>
                      <span className="t-body-xs muted">{h.detail}</span>
                    </span>
                    <span className="badge">{h.type}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="t-body-s muted">{hits.isFetching || term !== q.trim() ? "Searching…" : "Nothing found."}</p>
          )}
        </div>
      ) : null}
    </div>
  );
}

export function AlertsBell() {
  const navigate = useNavigate();
  const alerts = useAlerts();
  const [open, setOpen] = useState(false);
  const close = useRef(() => setOpen(false)).current;
  const ref = useDismiss(open, close);
  const rows = alerts.data ?? [];
  const urgent = rows.some((a) => a.urgent);
  return (
    <div className="bell" ref={ref}>
      <button
        type="button"
        className="btn btn-icon btn-ghost"
        aria-label={rows.length ? `Work waiting: ${rows.length}` : "Nothing waiting"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Bell size={20} aria-hidden="true" />
        {rows.length ? <span className={`bell-dot${urgent ? " bell-dot-urgent" : ""}`}>{rows.length}</span> : null}
      </button>
      {open ? (
        <div className="popover bell-panel" role="dialog" aria-label="Work waiting for you">
          <h2 className="t-label-l">Waiting for you</h2>
          {alerts.error ? <p className="t-body-s">{errText(alerts.error)}</p> : null}
          {rows.length ? (
            <ul>
              {rows.map((a) => (
                <li key={a.key}>
                  <button
                    type="button"
                    className="popover-item"
                    onClick={() => {
                      setOpen(false);
                      navigate(a.path);
                    }}
                  >
                    <span>
                      <strong>{a.title}</strong>
                      <span className="t-body-xs muted">
                        {[a.oldestAt ? `oldest ${age(a.oldestAt)}` : "", a.urgent ? "needs attention" : ""]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className={`badge ${a.urgent ? "badge-error" : "badge-info"}`}>{a.count}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="t-body-s muted">Nothing is waiting for you.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
