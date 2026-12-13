import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { type User } from "../api";
import { type EvmWallet } from "../chain";
import { AddressDetails } from "../ui";
import { BrandMark } from "./BrandMark";
import { ExportKey } from "./ExportKey";
import { useUnreadNotifications } from "../notifications";
import { WorkspaceIcon } from "./WorkspaceIcon";
import { usePageTransition } from "../hooks";

export function Layout({
  user,
  wallet,
  onLogout,
  children,
}: {
  user: User;
  wallet: EvmWallet;
  onLogout: () => void;
  children: ReactNode;
}) {
  const { pathname, search } = useLocation();
  const main = usePageTransition();
  const workspaceActive = pathname === "/" || /^\/(create|fund|draft|invite)(\/|$)/.test(pathname);
  const menu = useRef<HTMLDetailsElement>(null);
  const [exporting, setExporting] = useState(false);
  const unread = useUnreadNotifications();
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname, search]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (menu.current && !menu.current.contains(event.target as Node)) menu.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return (
    <div className="site-shell gardens-shell workspace-shell">
      <header className="workspace-sidebar">
        <Link className="brand" to="/">
          <span className="brand-mark" aria-hidden="true">
            <BrandMark />
          </span>
          <span>DFund</span>
        </Link>
        <nav aria-label="Main navigation">
          <Link
            to="/"
            className={workspaceActive ? "active" : ""}
            aria-current={workspaceActive ? (pathname === "/" ? "page" : "location") : undefined}
          >
            <WorkspaceIcon name="home" />
            Workspace
          </Link>
          <NavLink to="/organizations">
            <WorkspaceIcon name="organizations" />
            Organizations
          </NavLink>
          <NavLink to="/friends">
            <WorkspaceIcon name="friends" />
            Friends
          </NavLink>
          <NavLink to="/tasks">
            <WorkspaceIcon name="tasks" />
            My tasks
          </NavLink>
          <NavLink to="/audit">
            <WorkspaceIcon name="verify" />
            Verify
          </NavLink>
          <NavLink to="/notifications" className="notification-bell">
            <span className="bell-icon">
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z" />
                <path d="M10 20a2 2 0 0 0 4 0" />
              </svg>
              {unread > 0 && (
                <span className="nav-badge">
                  {unread > 99 ? "99+" : unread}
                  <span className="visually-hidden"> unread</span>
                </span>
              )}
            </span>
            Notifications
          </NavLink>
        </nav>
        <div className="account" role="group" aria-label={`Account ${user.displayName}`}>
          <details className="account-menu" ref={menu}>
            <summary>
              <span className="account-avatar" aria-hidden="true">
                {user.displayName.slice(0, 1)}
              </span>
              <span className="account-identity">
                <strong title={user.displayName}>{user.displayName}</strong>
              </span>
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </summary>
            <div className="account-menu-panel">
              <AddressDetails value={wallet.address} label="Wallet" />
              <Link className="text-button" to="/account">
                Account
              </Link>
              {user.hasPassword && (
                <button
                  className="text-button"
                  onClick={() => {
                    if (menu.current) menu.current.open = false;
                    setExporting(true);
                  }}
                >
                  Export private key
                </button>
              )}
              <button
                className="text-button"
                onClick={() => {
                  if (menu.current) menu.current.open = false;
                  onLogout();
                }}
              >
                Sign out
              </button>
            </div>
          </details>
        </div>
      </header>
      <main className="page" ref={main}>
        {children}
      </main>
      {exporting && <ExportKey user={user} onClose={() => setExporting(false)} />}
    </div>
  );
}
