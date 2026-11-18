import type { ReactNode } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { AuditPage } from "./pages/Audit";

/** The audit pages work without signing in, so they are served before any login screen. */
export function AuditGate({
  children,
  signedIn = false,
}: {
  children: ReactNode;
  signedIn?: boolean;
}) {
  const { pathname } = useLocation();
  if (!pathname.startsWith("/audit")) return <>{children}</>;
  return (
    <Routes>
      <Route path="/audit" element={<AuditPage signedIn={signedIn} />} />
      <Route path="/audit/:address" element={<AuditPage signedIn={signedIn} />} />
    </Routes>
  );
}
