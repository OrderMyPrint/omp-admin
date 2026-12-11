import { useState } from "react";
import { api, ApiError } from "../lib/api";
import { useSession } from "../lib/session";

const errText = (e: unknown) => (e instanceof ApiError ? (e.detail ? `${e.title}. ${e.detail}` : e.title) : String(e));

/** AD-ACC-01 · Your account: change your own password (asks for the current one; other sessions are signed out). */
export function Account() {
  const { me } = useSession();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (password !== confirm) return setNotice({ tone: "error", text: "The new passwords don’t match." });
    setBusy(true);
    setNotice(null);
    try {
      await api("/admin/auth/password", { method: "POST", body: { currentPassword: current, newPassword: password } });
      setNotice({ tone: "success", text: "Password changed. You’ve been signed out on your other devices." });
      setCurrent("");
      setPassword("");
      setConfirm("");
    } catch (e) {
      setNotice({ tone: "error", text: errText(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="t-h2">Your account</h1>
          <p className="t-body-s muted">
            {me?.name} · {me?.email} · {me?.role?.name ?? "No role"}
          </p>
        </div>
      </div>
      <form className="card account-card" onSubmit={submit}>
        <h2 className="t-h5">Change password</h2>
        <div className="field">
          <label htmlFor="current-password">Current password</label>
          <input
            id="current-password"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
        </div>
        <div className="field">
          <label htmlFor="new-password">New password</label>
          <input
            id="new-password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <span className="hint">At least 12 characters. A short sentence works well.</span>
        </div>
        <div className="field">
          <label htmlFor="confirm-password">Confirm new password</label>
          <input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            required
          />
        </div>
        {notice ? <p className={`alert alert-${notice.tone}`}>{notice.text}</p> : null}
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Change password
          </button>
        </div>
      </form>
    </>
  );
}
