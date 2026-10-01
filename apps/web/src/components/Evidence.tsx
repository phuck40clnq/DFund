import { useCallback, useEffect, useRef, useState } from "react";
import { sha256, type Address } from "viem";
import { ExplorerLink, Notice, TxProgress } from "../ui";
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
}: {
  fund: Address;
  id: bigint;
  wallet: EvmWallet;
  isMember: boolean;
  nameOf: (address: string) => string;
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
    setItems(result.evidence);
  }, [fund, id]);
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
    if (!file) return setError("Chọn một tệp để đính kèm");
    if (!ACCEPTED.includes(file.type))
      return setError("Chỉ nhận PDF, ảnh PNG/JPEG/WebP hoặc tệp văn bản thuần (.txt)");
    if (file.size === 0 || file.size > MAX_BYTES)
      return setError("Tệp phải nặng từ 1 byte đến 2 MB");
    const name = label.trim();
    if (!name || new TextEncoder().encode(name).length > 80)
      return setError("Nhãn chứng từ cần từ 1 đến 80 byte");
    setBusy(true);
    let failedInTx = false;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const digest = sha256(bytes);
      const ok = await askConfirm({
        title: "Đính kèm chứng từ vào đề xuất?",
        rows: [
          ["Đề xuất", `#${id}`],
          ["Tệp", `${file.name} · ${size(file.size)}`],
          ["Nhãn", name],
          ["Mã SHA-256", `${digest.slice(0, 18)}…${digest.slice(-6)}`],
        ],
        message:
          "Mã băm của tệp được ghi lên blockchain và không thể sửa. Tệp lưu trên máy chủ DFund, chỉ thành viên quỹ xem được.",
        confirmLabel: "Ký và đính kèm",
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
      setStatus("Đã đính kèm chứng từ. Mã băm của tệp đã được ghi trên blockchain.");
      setFile(null);
      setLabel("");
      if (input.current) input.current.value = "";
      await load();
    } catch (cause) {
      // A failed transaction already explains itself in the progress panel.
      if (!failedInTx)
        setError(cause instanceof Error ? cause.message : "Không thể đính kèm chứng từ");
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
      link.download = item.file_name ?? "chung-tu";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không tải được tệp");
    }
  }

  return (
    <section className="card form-card evidence-panel">
      <h2>Chứng từ đính kèm</h2>
      <p>
        Hóa đơn, báo giá hoặc biên lai. Mã SHA-256 của tệp được ghi trên blockchain; khi tải về,
        trang này tự băm lại tệp để chắc chắn nó không bị tráo.
      </p>
      {items.length ? (
        <div className="member-list">
          {items.map((item) => (
            <div className="member-row" key={`${item.transaction_hash}-${item.digest}`}>
              <div>
                <strong>{item.label}</strong>
                <small>
                  {nameOf(item.member)}
                  {item.block_time && ` · ${new Date(item.block_time).toLocaleString("vi-VN")}`}
                  {item.file_name && ` · ${item.file_name} (${size(item.size ?? 0)})`}
                </small>
                <small title={item.digest}>
                  SHA-256 {item.digest.slice(0, 14)}…{item.digest.slice(-6)} ·{" "}
                  <ExplorerLink type="tx" value={item.transaction_hash}>
                    {localDemo ? undefined : "giao dịch"}
                  </ExplorerLink>
                </small>
              </div>
              <div className="member-actions">
                {checks[item.digest] === "ok" && (
                  <span className="pill green">✓ Khớp mã băm trên chuỗi</span>
                )}
                {checks[item.digest] === "bad" && (
                  <span className="pill red">✕ Tệp KHÔNG khớp mã băm trên chuỗi</span>
                )}
                {item.file_name ? (
                  <button className="secondary" onClick={() => open(item)}>
                    Tải về và kiểm tra
                  </button>
                ) : (
                  <span className="pill gray">Tệp không có trên máy chủ</span>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted">Chưa có chứng từ nào cho đề xuất này.</p>
      )}
      {isMember && (
        <div className="evidence-form">
          <label>
            Tệp chứng từ (PDF, ảnh hoặc .txt, tối đa 2 MB)
            <input
              ref={input}
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,application/pdf,image/*,text/plain"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
          <label>
            Nhãn
            <input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              maxLength={80}
              placeholder="Ví dụ: Hóa đơn khách sạn"
            />
          </label>
          <button className="secondary" disabled={busy || !file} onClick={attach}>
            {busy ? "Đang xử lý…" : "Đính kèm chứng từ"}
          </button>
        </div>
      )}
      {!isMember && <small className="muted">Chỉ thành viên quỹ mới đính kèm được chứng từ.</small>}
      <TxProgress stage={tx} label="Đính kèm chứng từ" />
      {status && <Notice message={status} kind="success" />}
      {error && <Notice message={error} kind="error" />}
    </section>
  );
}
