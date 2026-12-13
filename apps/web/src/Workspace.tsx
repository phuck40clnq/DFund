import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { type User } from "./api";
import { type EvmWallet } from "./chain";
import { Layout } from "./components/Layout";
import { ConfirmHost } from "./ui";
import { Home, CreateDraft } from "./pages/Home";
import { Tasks } from "./pages/Tasks";
import { Friends } from "./pages/Friends";
import { Organizations, OrganizationPage, OrganizationInvite } from "./pages/Organizations";
import { RequestPage } from "./pages/Requests";
import { DraftPage, InvitePage } from "./pages/Draft";
import { FundPage, ProposalPage } from "./pages/Fund";
import { AuditPage } from "./pages/Audit";
import { NotificationsPage } from "./pages/Notifications";
import { AccountPage } from "./pages/Account";

export function Workspace({
  user,
  wallet,
  onLogout,
  onUserChange,
}: {
  user: User;
  wallet: EvmWallet;
  onLogout: () => void;
  onUserChange: (user: User) => void;
}) {
  const { search } = useLocation();
  return (
    <Layout user={user} wallet={wallet} onLogout={onLogout}>
      <Routes>
        <Route
          path="/"
          element={
            new URLSearchParams(search).get("view") === "tasks" ? (
              <Navigate to="/tasks" replace />
            ) : (
              <Home />
            )
          }
        />
        <Route path="/tasks" element={<Tasks wallet={wallet} />} />
        <Route path="/friends" element={<Friends />} />
        <Route path="/audit/:address?" element={<AuditPage signedIn />} />
        <Route path="/create" element={<CreateDraft />} />
        <Route path="/organizations" element={<Organizations />} />
        <Route path="/organizations/:id" element={<OrganizationPage wallet={wallet} />} />
        <Route path="/organization-invites/:token" element={<OrganizationInvite />} />
        <Route path="/requests/:id" element={<RequestPage wallet={wallet} />} />
        <Route path="/draft/:id" element={<DraftPage wallet={wallet} />} />
        <Route path="/invite/:token" element={<InvitePage />} />
        <Route path="/fund/:address" element={<FundPage wallet={wallet} />} />
        <Route path="/fund/:address/proposal/:id" element={<ProposalPage wallet={wallet} />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/account" element={<AccountPage user={user} onUserChange={onUserChange} />} />
        <Route
          path="*"
          element={
            <div className="empty">
              <h2>Page not found</h2>
              <Link to="/">Back to workspace</Link>
            </div>
          }
        />
      </Routes>
      <ConfirmHost />
    </Layout>
  );
}
