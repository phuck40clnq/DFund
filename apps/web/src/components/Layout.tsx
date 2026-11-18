import { useEffect, useRef, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { type User } from "../api";
import { type EvmWallet } from "../chain";
import { AddressDetails } from "../ui";
import { BrandMark } from "./BrandMark";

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
  const tasksOnly = pathname === "/tasks";
  const menu = useRef<HTMLDetailsElement>(null);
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
    <div className="site-shell gardens-shell">
      <header className="topbar">
        <Link className="brand" to="/">
          <span className="brand-mark" aria-hidden="true">
            <BrandMark />
          </span>
          <span>DFund</span>
        </Link>
        <nav aria-label="Main navigation">
          <Link
            to="/"
            className={pathname === "/" && !tasksOnly ? "active" : ""}
            aria-current={pathname === "/" && !tasksOnly ? "page" : undefined}
          >
            Workspace
          </Link>
          <Link
            to="/tasks"
            className={tasksOnly ? "active" : ""}
            aria-current={tasksOnly ? "page" : undefined}
          >
            My tasks
          </Link>
          <NavLink to="/audit">Verify</NavLink>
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
      <main className="page">{children}</main>
    </div>
  );
}
