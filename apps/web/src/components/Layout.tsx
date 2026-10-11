import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { type User } from "../api";
import { localDemo, shortAddress, type EvmWallet } from "../chain";

export function Layout({
  user,
  wallet,
  onLogout,
  switcher,
  children,
}: {
  user: User;
  wallet: EvmWallet;
  onLogout: () => void;
  switcher?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="site-shell">
      <header className="topbar">
        <Link className="brand" to="/">
          <span className="brand-mark">D</span>
          <span>DFund</span>
        </Link>
        <nav aria-label="Điều hướng chính">
          <NavLink to="/">Quỹ của tôi</NavLink>
          <NavLink to="/create">Tạo quỹ</NavLink>
        </nav>
        <div className="account">
          <span className="network-dot" />
          {localDemo ? "Anvil cục bộ" : "Base Sepolia"} <span className="account-separator">·</span>{" "}
          {shortAddress(wallet.address)}
          {switcher}
          <button className="text-button" onClick={onLogout}>
            Đăng xuất
          </button>
        </div>
      </header>
      <main className="page">{children}</main>
      <footer className="footer">
        DFund · Đồ án blockchain <span>{user.displayName}</span>
      </footer>
    </div>
  );
}
