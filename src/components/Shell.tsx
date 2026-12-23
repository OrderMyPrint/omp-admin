import { useQueryClient } from "@tanstack/react-query";
import { KeyRound, LogOut, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { api } from "../lib/api";
import { NAV } from "../lib/nav";
import { useSession } from "../lib/session";
import { StepUpDialog } from "./StepUpDialog";
import { AlertsBell, GlobalSearch, useAlerts } from "./TopbarTools";

/**
 * Admin layout: sidebar filtered by the role's permissions + top bar.
 * Below 1024 px (phones, tablets in portrait) the sidebar slides in from the left from the menu button.
 */
export function Shell() {
  const { me, can } = useSession();
  const navigate = useNavigate();
  const client = useQueryClient();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const alerts = useAlerts();
  const waiting = (path: string) =>
    (alerts.data ?? []).filter((a) => a.path === path).reduce((sum, a) => sum + a.count, 0);

  // Close the menu after moving to another page.
  useEffect(() => setMenuOpen(false), [pathname]);

  // While the menu is open: Esc closes it and the page behind doesn't scroll.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.classList.add("menu-open");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("menu-open");
    };
  }, [menuOpen]);

  if (!me) return null;
  const initials = me.name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const signOut = async () => {
    await api("/admin/auth/logout", { method: "POST" }).catch(() => undefined);
    client.clear();
    navigate("/sign-in", { replace: true });
  };

  return (
    <div className="shell" data-menu-open={menuOpen}>
      <div className="sidebar-scrim" aria-hidden="true" onClick={() => setMenuOpen(false)} />
      <nav className="sidebar" id="admin-nav" aria-label="Admin">
        <div className="sidebar-head">
          <span className="sidebar-logo">
            <img src="/logo.png" alt="Order My Print" />
            <span className="t-label-m">Admin</span>
          </span>
          <button
            type="button"
            className="btn btn-icon sidebar-close"
            aria-label="Close menu"
            onClick={() => setMenuOpen(false)}
          >
            <X size={22} aria-hidden="true" />
          </button>
        </div>
        {NAV.map((group) => {
          const items = group.items.filter((item) => can(item.permission));
          if (!items.length) return null;
          return (
            <div key={group.title ?? "top"}>
              {group.title ? <p className="t-overline sidebar-group">{group.title}</p> : null}
              {items.map((item) => (
                <NavLink key={item.path} to={item.path} end={item.path === "/"} className="nav-link">
                  <item.icon size={20} aria-hidden="true" />
                  {item.label}
                  {waiting(item.path) ? (
                    <span className="nav-count" aria-label={`${waiting(item.path)} waiting`}>
                      {waiting(item.path)}
                    </span>
                  ) : null}
                </NavLink>
              ))}
            </div>
          );
        })}
      </nav>
      <div className="main">
        <header className="topbar">
          <div className="topbar-start">
            <button
              type="button"
              className="btn btn-icon menu-button"
              aria-label="Open menu"
              aria-controls="admin-nav"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <Menu size={22} aria-hidden="true" />
            </button>
            <img className="topbar-logo" src="/logo.png" alt="" />
            <span className="env-badge">{import.meta.env.PROD ? "LIVE" : "LOCAL"}</span>
          </div>
          <GlobalSearch />
          <div className="topbar-user">
            <AlertsBell />
            <span className="avatar" aria-hidden="true">
              {initials}
            </span>
            <div className="topbar-name">
              <p className="t-label-m">{me.name}</p>
              <p className="t-body-xs muted">{me.role?.name ?? "No role"}</p>
            </div>
            <Link to="/account" className="btn btn-ghost topbar-action" aria-label="Your account" title="Your account">
              <KeyRound size={18} aria-hidden="true" /> <span className="btn-text">Your account</span>
            </Link>
            <button
              type="button"
              className="btn btn-ghost topbar-action"
              aria-label="Sign out"
              title="Sign out"
              onClick={signOut}
            >
              <LogOut size={18} aria-hidden="true" /> <span className="btn-text">Sign out</span>
            </button>
          </div>
        </header>
        <main className="content" id="main">
          <Outlet />
        </main>
      </div>
      <StepUpDialog />
    </div>
  );
}
