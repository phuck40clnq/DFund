import { useEffect, useState } from "react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { api, type User } from "./api";
import { VerifyWallet } from "./components/VerifyWallet";
import { Workspace } from "./Workspace";
import "./App.css";

function Welcome({ login }: { login: () => void }) {
  return (
    <div className="welcome">
      <header className="welcome-header">
        <span className="brand">
          <span className="brand-mark">D</span> DFund
        </span>
        <span className="network-tag">Base Sepolia · Testnet</span>
      </header>
      <div className="welcome-grid">
        <div>
          <span className="eyebrow">QUỸ CHUNG, QUYẾT ĐỊNH CHUNG</span>
          <h1>Mọi khoản chi đều cần sự đồng ý của nhóm.</h1>
          <p>
            Tạo quỹ, góp token thử nghiệm và cùng bỏ phiếu. Luật chi tiêu được thực thi trên
            blockchain, mọi thành viên đều kiểm tra được.
          </p>
          <button className="primary large" onClick={login}>
            Tiếp tục với Google <span>→</span>
          </button>
          <small>Ví thử nghiệm được tạo khi đăng nhập. Hoạt động trên chuỗi là công khai.</small>
        </div>
        <div className="welcome-panel">
          <div className="mini-card">
            <span>QUỸ CHUYẾN ĐI</span>
            <strong>
              2.450,00 <em>tUSD</em>
            </strong>
            <p>2 / 3 phiếu để duyệt chi</p>
          </div>
          <div className="step">
            <b>01</b>
            <span>Tạo quỹ và mời thành viên</span>
          </div>
          <div className="step">
            <b>02</b>
            <span>Cùng góp tiền, cùng bàn bạc</span>
          </div>
          <div className="step">
            <b>03</b>
            <span>Bỏ phiếu rồi mới chi</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function App() {
  const { ready, authenticated, login, logout } = usePrivy();
  const { wallets } = useWallets();
  const wallet = wallets.find((item) => item.walletClientType === "privy") ?? wallets[0];
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  useEffect(() => {
    if (!authenticated) return;
    api<{ user: User | null }>("/me")
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setChecking(false));
  }, [authenticated]);
  if (!ready || (authenticated && checking))
    return <main className="center-page">Đang chuẩn bị DFund…</main>;
  if (!authenticated) return <Welcome login={login} />;
  if (!wallet) return <main className="center-page">Đang tạo ví thử nghiệm…</main>;
  if (!user || user.address.toLowerCase() !== wallet.address.toLowerCase())
    return <VerifyWallet wallet={wallet} onVerified={setUser} />;
  async function signOut() {
    await api("/auth/logout", { method: "POST" });
    setUser(null);
    await logout();
  }
  return (
    <Workspace
      user={user}
      wallet={wallet}
      onLogout={() => {
        signOut().catch(() => setUser(null));
      }}
    />
  );
}

export default App;
