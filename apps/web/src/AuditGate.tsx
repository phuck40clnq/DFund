import type { ReactNode } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { AuditPage } from "./pages/Audit";

/** The audit pages work without signing in, so they are served before any login screen. */
export function AuditGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  if (!pathname.startsWith("/audit")) return <>{children}</>;
  return (
    <Routes>
      <Route path="/audit" element={<AuditPage />} />
      <Route path="/audit/:address" element={<AuditPage />} />
    </Routes>
  );
}
