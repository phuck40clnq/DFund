import type { ReactNode } from "react";
import { Link, Route, Routes } from "react-router-dom";
import { type User } from "./api";
import { type EvmWallet } from "./chain";
import { Layout } from "./components/Layout";
import { ConfirmHost } from "./ui";
import { Home, CreateDraft } from "./pages/Home";
import { DraftPage, InvitePage } from "./pages/Draft";
import { FundPage, ProposalPage } from "./pages/Fund";

export function Workspace({
  user,
  wallet,
  onLogout,
  headerExtra,
}: {
  user: User;
  wallet: EvmWallet;
  onLogout: () => void;
  headerExtra?: ReactNode;
}) {
  return (
    <Layout user={user} wallet={wallet} onLogout={onLogout} switcher={headerExtra}>
      <Routes>
        <Route path="/" element={<Home wallet={wallet} />} />
        <Route path="/create" element={<CreateDraft />} />
        <Route path="/draft/:id" element={<DraftPage wallet={wallet} />} />
        <Route path="/invite/:token" element={<InvitePage />} />
        <Route path="/fund/:address" element={<FundPage wallet={wallet} />} />
        <Route path="/fund/:address/proposal/:id" element={<ProposalPage wallet={wallet} />} />
        <Route
          path="*"
          element={
            <div className="empty">
              <h2>Không tìm thấy trang</h2>
              <Link to="/">Về quỹ của tôi</Link>
            </div>
          }
        />
      </Routes>
      <ConfirmHost />
    </Layout>
  );
}
