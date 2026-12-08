import { fundDisplayName } from "../fundDisplayName";
import { useState, type FormEvent } from "react";
import { validAddress } from "../chain";
import { AddressDetails, Notice } from "../ui";

export type AuditFundOption = {
  id: string;
  name: string;
  fund_address: string;
  kind?: "shared" | "legacy" | null;
};

export function AuditFundPicker({
  funds,
  signedIn,
  loading,
  failed,
  initialAddress,
  onVerify,
  onRetry,
}: {
  funds: AuditFundOption[];
  signedIn: boolean;
  loading: boolean;
  failed: boolean;
  initialAddress: string;
  onVerify: (address: string) => void;
  onRetry: () => void;
}) {
  const [choice, setChoice] = useState(initialAddress);
  const [input, setInput] = useState(initialAddress);
  const [error, setError] = useState("");
  const known = funds.find((fund) => fund.fund_address.toLowerCase() === choice.toLowerCase());
  const manual =
    !signedIn ||
    choice === "manual" ||
    (!loading && (failed || funds.length === 0 || Boolean(choice && !known)));
  function submit(event: FormEvent) {
    event.preventDefault();
    const target = manual ? input.trim() : known?.fund_address;
    if (!target || !validAddress(target)) {
      setError(manual ? "Enter a valid fund address." : "Choose.");
      return;
    }
    setError("");
    onVerify(target);
  }
  return (
    <form className="card form-card" onSubmit={submit}>
      {signedIn && funds.length > 0 && !failed && (
        <label>
          Fund
          <select
            value={manual ? "manual" : (known?.fund_address ?? "")}
            onChange={(event) => {
              setChoice(event.target.value);
              setError("");
            }}
          >
            <option value="">Choose</option>
            {funds.map((fund) => {
              const name = fundDisplayName(fund.name);
              const duplicates = funds.filter((item) => fundDisplayName(item.name) === name);
              const label =
                duplicates.length > 1
                  ? `${name} (${duplicates.findIndex((item) => item.id === fund.id) + 1})`
                  : name;
              return (
                <option key={fund.id} value={fund.fund_address}>
                  {fund.kind === "shared" ? `${label} (not supported)` : label}
                </option>
              );
            })}
            <option value="manual">Other</option>
          </select>
        </label>
      )}
      {signedIn && loading && <p role="status">Loading funds...</p>}
      {signedIn && loading && !manual && (
        <button className="text-button" type="button" onClick={() => setChoice("manual")}>
          Enter address
        </button>
      )}
      {failed && (
        <p role="status">
          Could not load funds.{" "}
          <button className="text-button" type="button" onClick={onRetry}>
            Try again
          </button>
        </p>
      )}
      {manual && (
        <label>
          Fund address
          <input
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              setError("");
            }}
            placeholder="0x..."
            spellCheck={false}
            autoCapitalize="none"
          />
        </label>
      )}
      {!manual && known && <AddressDetails value={known.fund_address} label="Details" />}
      {error && <Notice message={error} kind="error" />}
      <button className="primary" type="submit" disabled={!manual && !known}>
        Verify
      </button>
    </form>
  );
}
