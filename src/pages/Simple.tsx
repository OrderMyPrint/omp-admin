import { Link } from "react-router";
import { useSession } from "../lib/session";

/** Modules whose API isn't built yet. */
export function ComingSoon({ label }: { label: string }) {
  return (
    <div className="empty">
      <h1 className="t-h3">{label}</h1>
      <p className="t-body-m muted">This module is designed and arrives in a later phase, once its API is built.</p>
      <Link to="/" className="btn btn-secondary">
        Back to overview
      </Link>
    </div>
  );
}

/** AD-ERR-01 · Access denied. The API refuses the data anyway; this explains why. */
export function AccessDenied({ label, permission }: { label: string; permission: string }) {
  const { me } = useSession();
  return (
    <div className="empty">
      <h1 className="t-h3">You don’t have access to {label}</h1>
      <p className="t-body-m muted">
        Your role ({me?.role?.name ?? "none"}) doesn’t include <span className="mono">{permission}</span>. Ask an Owner
        to change your role in Staff &amp; roles.
      </p>
      <Link to="/" className="btn btn-primary">
        Back to overview
      </Link>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="empty">
      <h1 className="t-h3">Page not found</h1>
      <Link to="/" className="btn btn-secondary">
        Back to overview
      </Link>
    </div>
  );
}
