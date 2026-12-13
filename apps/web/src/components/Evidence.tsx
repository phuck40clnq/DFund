import { useCallback, useEffect, useRef, useState } from "react";
import { sha256, type Address } from "viem";
import { CopyButton, ExplorerLink, Notice, TxProgress } from "../ui";
import { api, apiBlob, json } from "../api";
import { askConfirm } from "../confirm";
import { useAutoRefresh } from "../hooks";
import { fundAbi, localDemo, send, type EvmWallet, type TxStage } from "../chain";

type Item = {
  proposal_id: string;
  digest: string;
  label: string;
  member: string;
  block_time: string | null;
  transaction_hash: string;
  file_name: string | null;
  mime_type: string | null;
  size: number | null;
};

const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPTED = ["application/pdf", "image/png", "image/jpeg", "image/webp", "text/plain"];
const size = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

function toBase64(bytes: Uint8Array) {
  let text = "";
  for (let start = 0; start < bytes.length; start += 0x8000)
    text += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  return btoa(text);
}

/**
 * Receipts and quotes for a proposal. The file is stored by the server, but its SHA-256 is written to the
 * blockchain, so anyone can check that the file they open is the one the members saw when they voted.
 */
export function EvidencePanel({
  fund,
  id,
  wallet,
  isMember,
  nameOf,
  requestDigest,
}: {
  fund: Address;
  id: bigint;
  wallet: EvmWallet;
  isMember: boolean;
  nameOf: (address: string) => string;
  requestDigest?: string;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [tx, setTx] = useState<TxStage | null>(null);
  const [checks, setChecks] = useState<Record<string, "ok" | "bad">>({});
  const input = useRef<HTMLInputElement>(null);
  const load = useCallback(async () => {
    const result = await api<{ evidence: Item[] }>(`/funds/${fund}/evidence?proposal=${id}`);
    setItems(
      result.evidence.filter((item) => item.digest.toLowerCase() !== requestDigest?.toLowerCase()),
    );
  }, [fund, id, requestDigest]);
  useAutoRefresh(load, busy, localDemo ? 5000 : 15000);
  useEffect(() => {
    queueMicrotask(() => {
      load().catch((cause: Error) => setError(cause.message));
    });
  }, [load]);

  async function attach() {
    setError("");
    setStatus("");
    setTx(null);
    if (!file) return setError("Choose a file to attach");
    if (!ACCEPTED.includes(file.type))
      return setError("Choose a PDF, PNG, JPEG, WebP or plain text file");
    if (file.size === 0 || file.size > MAX_BYTES)
      return setError("The file must be between 1 byte and 2 MB");
    const name = label.trim();
    if (!name || new TextEncoder().encode(name).length > 80)
      return setError("The label must be between 1 and 80 UTF-8 bytes");
    setBusy(true);
    let failedInTx = false;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const digest = sha256(bytes);
      const ok = await askConfirm({
        title: "Attach this file to the proposal?",
        rows: [
          ["Proposal", `#${id}`],
          ["File", `${file.name} · ${size(file.size)}`],
          ["Label", name],
          ["SHA-256 hash", `${digest.slice(0, 18)}…${digest.slice(-6)}`],
        ],
        message:
          "The file hash is recorded on the blockchain. The file is stored by DFund and is available to fund participants.",
        confirmLabel: "Sign and attach",
      });
      if (!ok) return;
      await api(`/funds/${fund}/evidence`, {
        method: "POST",
        body: json({ name: file.name, mimeType: file.type, data: toBase64(bytes), digest }),
      });
      await send(wallet, fund, fundAbi, "attachEvidence", [id, digest, name], (stage) => {
        if (stage.step === "failed") failedInTx = true;
        setTx(stage);
      });
      setStatus("Attachment added. Its file hash is recorded on the blockchain.");
      setFile(null);
      setLabel("");
      if (input.current) input.current.value = "";
      await load();
    } catch (cause) {
      // A failed transaction already explains itself in the progress panel.
      if (!failedInTx)
        setError(cause instanceof Error ? cause.message : "Could not attach the file");
    } finally {
      setBusy(false);
    }
  }

  async function open(item: Item) {
    setError("");
    try {
      const blob = await apiBlob(`/funds/${fund}/evidence/${item.digest}`);
      // Hash what was actually downloaded, not what the server claims it sent.
      const actual = sha256(new Uint8Array(await blob.arrayBuffer()));
      const match = actual.toLowerCase() === item.digest.toLowerCase();
      setChecks((previous) => ({ ...previous, [item.digest]: match ? "ok" : "bad" }));
      if (!match) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = item.file_name ?? "attachment";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not download the file");
    }
  }

  return (
    <section className="card form-card evidence-panel">
      <h2>Attachments</h2>
      {items.length ? (
        <div className="member-list">
          {items.map((item) => (
            <div className="member-row" key={`${item.transaction_hash}-${item.digest}`}>
              <div>
                <strong>{item.label}</strong>
                <small>
                  {nameOf(item.member)}
                  {item.block_time && ` · ${new Date(item.block_time).toLocaleString("en-GB")}`}
                  {item.file_name && ` · ${item.file_name} (${size(item.size ?? 0)})`}
                </small>
                <details className="address-details">
                  <summary>File details</summary>
                  <div className="address-details-content">
                    <code>{item.digest}</code>
                    <CopyButton value={item.digest} label="Copy hash" />
                    <ExplorerLink type="tx" value={item.transaction_hash} />
                  </div>
                </details>
              </div>
              <div className="member-actions">
                {checks[item.digest] === "ok" && (
                  <span className="pill green">✓ File matches the recorded hash</span>
                )}
                {checks[item.digest] === "bad" && (
                  <span className="pill red">✕ File does not match the recorded hash</span>
                )}
                {item.file_name ? (
                  <button className="secondary" onClick={() => open(item)}>
                    Download and verify
                  </button>
                ) : (
                  <span className="pill gray">File unavailable</span>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">No attachments yet.</p>
      )}
      {isMember && (
        <div className="evidence-form">
          <label>
            File (PDF, image or .txt, up to 2 MB)
            <input
              ref={input}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,application/pdf,image/*,text/plain"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <small className="file-name">{file ? file.name : "No file chosen"}</small>
          </label>
          <label>
            Label
            <input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              maxLength={80}
              placeholder="For example: Venue quote"
            />
          </label>
          <button className="secondary" disabled={busy || !file} onClick={attach}>
            {busy ? "Processing…" : "Attach file"}
          </button>
        </div>
      )}
      {!isMember && (
        <small className="muted">Only fund approvers can add on-chain attachments.</small>
      )}
      <TxProgress stage={tx} label="Attach file" />
      {status && <Notice message={status} kind="success" />}
      {error && <Notice message={error} kind="error" />}
    </section>
  );
}
