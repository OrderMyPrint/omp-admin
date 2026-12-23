import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../lib/api";
import { dateTimeText, errText } from "../lib/catalogue";
import { Dialog } from "./CatalogueStructure";

export type TemplateRow = {
  tag: string;
  name: string;
  from: "noreply" | "support" | "sales";
  to: string;
  editable: boolean;
  optional: boolean;
  enabled: boolean;
  changed: boolean;
};
type Template = {
  tag: string;
  name: string;
  from: string;
  optional: boolean;
  enabled: boolean;
  subject: string | null;
  message: string | null;
  default: { subject: string; message: string };
  placeholders: string[];
  updatedAt: string | null;
};
type Preview = { subject: string; html: string; text: string };

/** AD-SET-01 · Email templates: reword each email, preview it, switch the optional ones on or off. */
export function EmailTemplates({ rows }: { rows: TemplateRow[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <>
      <ul className="list-rows">
        {rows.map((t) => (
          <li key={t.tag}>
            <div>
              <span className="t-body-m">{t.name}</span>
              <p className="t-body-xs muted">
                {t.from}@ → {t.to}
                {t.changed ? " · your wording" : ""}
              </p>
            </div>
            <div className="row">
              {!t.enabled ? <span className="badge">Off</span> : null}
              {t.editable ? (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label={`Edit the email: ${t.name}`}
                  onClick={() => setOpen(t.tag)}
                >
                  Edit
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {open ? <TemplateDialog tag={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

function TemplateDialog({ tag, onClose }: { tag: string; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["email-template", tag],
    queryFn: () => api<Template>(`/admin/settings/email/templates/${tag}`),
    // Typing must not be lost to a background refresh.
    refetchOnWindowFocus: false,
    gcTime: 0,
  });
  return (
    <Dialog title={q.data?.name ?? "Email"} onClose={onClose} wide>
      {q.error ? (
        <p className="alert alert-error">{errText(q.error)}</p>
      ) : q.data ? (
        <TemplateForm t={q.data} onClose={onClose} />
      ) : (
        <p className="muted">Loading…</p>
      )}
    </Dialog>
  );
}

function TemplateForm({ t, onClose }: { t: Template; onClose: () => void }) {
  const client = useQueryClient();
  const [subject, setSubject] = useState(t.subject ?? t.default.subject);
  const [message, setMessage] = useState(t.message ?? t.default.message);
  const [enabled, setEnabled] = useState(t.enabled);
  const preview = useMutation({
    mutationFn: () =>
      api<Preview>(`/admin/settings/email/templates/${t.tag}/preview`, { method: "POST", body: { subject, message } }),
  });
  const save = useMutation({
    mutationFn: () =>
      api(`/admin/settings/email/templates/${t.tag}`, { method: "PUT", body: { subject, message, enabled } }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["settings"] });
      onClose();
    },
  });
  const error = preview.error ?? save.error;
  const standard = subject === t.default.subject && message === t.default.message;
  return (
    <div className="stack">
      {t.optional ? (
        <label className="check">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          <span>Send this email</span>
        </label>
      ) : null}
      <div className="field">
        <label htmlFor="tpl-subject">Subject</label>
        <input id="tpl-subject" maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="tpl-message">Message</label>
        <textarea
          id="tpl-message"
          rows={7}
          maxLength={2000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <span className="hint">
          {t.placeholders.length ? (
            <>
              Filled in when it is sent:{" "}
              {t.placeholders.map((p) => (
                <code key={p}>{`{${p}} `}</code>
              ))}
              <br />
            </>
          ) : null}
          The heading, tables, buttons and footer around your text stay the same.
        </span>
      </div>
      {error ? (
        <p className="alert alert-error" role="alert">
          {errText(error)}
        </p>
      ) : null}
      {preview.data ? (
        <div className="field">
          <span className="label">Preview with example values · {preview.data.subject}</span>
          <iframe className="email-preview" title="Email preview" sandbox="" srcDoc={preview.data.html} />
        </div>
      ) : null}
      {t.updatedAt ? <p className="t-body-xs muted">Last changed {dateTimeText(t.updatedAt)}</p> : null}
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button
          type="button"
          className="btn btn-ghost"
          disabled={standard}
          onClick={() => {
            setSubject(t.default.subject);
            setMessage(t.default.message);
          }}
        >
          Use the standard wording
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={preview.isPending}
          onClick={() => preview.mutate()}
        >
          Preview
        </button>
        <button type="button" className="btn btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
          Save
        </button>
      </div>
    </div>
  );
}
