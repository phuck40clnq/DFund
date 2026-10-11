import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { PrivyProvider } from "@privy-io/react-auth";
import { BrowserRouter } from "react-router-dom";
import { baseSepolia } from "viem/chains";
import "./index.css";
import App from "./App.tsx";
import { DemoApp } from "./DemoApp.tsx";
import { AuditGate } from "./AuditGate.tsx";
import { localDemo } from "./chain.ts";

const appId = import.meta.env.VITE_PRIVY_APP_ID;
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {localDemo ? (
      <BrowserRouter>
        <AuditGate>
          <DemoApp />
        </AuditGate>
      </BrowserRouter>
    ) : appId ? (
      <PrivyProvider
        appId={appId}
        config={{
          loginMethods: ["google"],
          embeddedWallets: { ethereum: { createOnLogin: "users-without-wallets" } },
          defaultChain: baseSepolia,
          supportedChains: [baseSepolia],
          appearance: { theme: "light", accentColor: "#2563eb" },
        }}
      >
        <BrowserRouter>
          <AuditGate>
            <App />
          </AuditGate>
        </BrowserRouter>
      </PrivyProvider>
    ) : (
      <main className="setup-screen">
        <div className="setup-card">
          <span className="eyebrow">DFund · Base Sepolia</span>
          <h1>Cần cấu hình ứng dụng</h1>
          <p>
            Thêm <code>VITE_PRIVY_APP_ID</code> vào <code>apps/web/.env</code> để bật đăng nhập
            Google và ví thử nghiệm.
          </p>
        </div>
      </main>
    )}
  </StrictMode>,
);
