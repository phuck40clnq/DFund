import { Link, Route, Routes } from "react-router-dom";
import { BrandMark } from "./components/BrandMark";
import { AuditPage } from "./pages/Audit";
import { usePageTransition } from "./hooks";

export function AuditGate() {
  const main = usePageTransition();
  return (
    <div className="site-shell gardens-shell public-audit-shell">
      <header className="topbar">
        <Link className="brand" to="/">
          <span className="brand-mark" aria-hidden="true">
            <BrandMark />
          </span>
          <span>DFund</span>
        </Link>
        <Link className="secondary-link" to="/">
          Back to workspace
        </Link>
      </header>
      <main className="page" ref={main}>
        <Routes>
          <Route path="/audit/:address?" element={<AuditPage />} />
        </Routes>
      </main>
    </div>
  );
}
