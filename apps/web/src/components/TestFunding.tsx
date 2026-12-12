import { useId, useState } from "react";
import { TOKEN_SYMBOL } from "@dfund/shared";
import { api, json } from "../api";
import { Notice } from "../ui";

export function TestFunding({
  onFunded,
  disabled = false,
}: {
  onFunded: () => Promise<void>;
  disabled?: boolean;
}) {
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(100),
    [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  async function topUp() {
    if (busy || disabled) return;
    setBusy(true);
    setError("");
    try {
      const paymentKey = key ?? crypto.randomUUID();
      setKey(paymentKey);
      const result = await api<{ status: string }>("/test-funding", {
        method: "POST",
        body: json({ key: paymentKey, amount, scenario: "success" }),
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
    <div className="wallet-token-tools">
      <button
        type="button"
        className="text-button add-token-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        disabled={disabled || busy}
        onClick={() => setOpen(!open)}
      >
        Add token
      </button>
      <div id={panelId} className="wallet-token-panel" hidden={!open}>
        <p className="field-help">{`Add test tokens (${TOKEN_SYMBOL}) to your wallet.`}</p>
        <label>
          {`Tokens to add (${TOKEN_SYMBOL})`}
          <select
            value={amount}
            disabled={disabled || busy || key !== null}
            onChange={(e) => {
              setAmount(Number(e.target.value));
              setStatus("");
            }}
          >
            {[50, 100, 250, 500].map((value) => (
              <option key={value} value={value}>
                {`${TOKEN_SYMBOL}${value}`}
              </option>
            ))}
          </select>
        </label>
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
        )}
        {error && <Notice kind="error" message={error} />}
        <div className="button-row">
          <button type="button" className="secondary" disabled={disabled || busy} onClick={topUp}>
            {busy ? "Adding…" : key ? "Retry" : "Add tokens"}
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
              Start again
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
