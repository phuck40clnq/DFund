import { useState } from "react";
import { api, json } from "../api";
import { Notice } from "../ui";

export function TestFunding({ onFunded }: { onFunded: () => Promise<void> }) {
  const [amount, setAmount] = useState(100),
    [scenario, setScenario] = useState("success"),
    [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  async function topUp() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const paymentKey = key ?? crypto.randomUUID();
      setKey(paymentKey);
      const result = await api<{ status: string }>("/test-funding", {
        method: "POST",
        body: json({ key: paymentKey, amount, scenario }),
      });
      setStatus(result.status);
      if (result.status === "credited") {
        await onFunded();
        setKey(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Test funding failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="test-funding">
      <summary>Add test tokens</summary>
      <p>Simulated payment. No card is charged.</p>
      <label>
        Amount (tUSD)
        <select
          value={amount}
          disabled={busy || key !== null}
          onChange={(e) => {
            setAmount(Number(e.target.value));
            setStatus("");
          }}
        >
          {[50, 100, 250, 500].map((value) => (
            <option key={value} value={value}>
              {value} tUSD
            </option>
          ))}
        </select>
      </label>
      <p className="muted">Demo card · 4242</p>
      <details>
        <summary>Test a payment scenario</summary>
        <label>
          Result
          <select
            value={scenario}
            disabled={busy || key !== null}
            onChange={(e) => setScenario(e.target.value)}
          >
            <option value="success">Success</option>
            <option value="declined">Declined</option>
            <option value="pending">Pending</option>
          </select>
        </label>
      </details>
      {status && (
        <Notice
          kind={status === "credited" ? "success" : "info"}
          message={
            status === "credited"
              ? "Test tokens added to your wallet."
              : status === "declined"
                ? "Demo payment declined. No tokens were added."
                : "Demo payment is pending. No tokens have been added."
          }
        />
      )}{" "}
      {error && <Notice kind="error" message={error} />}
      <div className="button-row">
        <button type="button" className="secondary" disabled={busy} onClick={topUp}>
          {busy ? "Processing…" : key ? "Retry payment" : "Add test tokens"}
        </button>
        {key && !busy && (
          <button
            className="text-button"
            type="button"
            onClick={() => {
              setKey(null);
              setStatus("");
              setError("");
            }}
          >
            Start a new test
          </button>
        )}
      </div>
    </details>
  );
}
