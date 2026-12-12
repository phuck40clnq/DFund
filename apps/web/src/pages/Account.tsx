import { useState } from "react";
import { getAddress } from "viem";
import type { User } from "../api";
import { AddressDetails, Notice } from "../ui";
import { ExportKey } from "../components/ExportKey";
import { ConnectWallet } from "../components/ConnectWallet";
import { LinkGoogle } from "../components/LinkGoogle";

// SC-10 of docs/plan-1112/05-app.md: wallet address, names, the R-66 label and key export (A4).
export function AccountPage({ user }: { user: User }) {
  const [exporting, setExporting] = useState(false);
  return (
    <div className="narrow">
      <header className="page-heading">
        <h1>Account</h1>
      </header>
      <section className="card form-card">
        <div className="review-grid">
          <span>Username</span>
          <strong>{user.username ?? "—"}</strong>
          <span>Display name</span>
          <strong>{user.displayName}</strong>
        </div>
        <AddressDetails value={getAddress(user.address)} label="Wallet" />
        {user.keySeenByServer && (
          <Notice message="The server has seen this account's key. Create a new account for real use." />
        )}
      </section>
      <ConnectWallet user={user} />
      <LinkGoogle user={user} />
      {user.username && (
        <section className="card form-card">
          <h2>Export private key</h2>
          <p>
            Import the key into another wallet app to control the same address outside DFund. Anyone
            with the key controls your wallet.
          </p>
          <button className="secondary" onClick={() => setExporting(true)}>
            Export private key
          </button>
        </section>
      )}
      {exporting && <ExportKey user={user} onClose={() => setExporting(false)} />}
    </div>
  );
}
