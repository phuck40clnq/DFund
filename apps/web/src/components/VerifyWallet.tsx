import { useEffect, useRef, useState, type FormEvent } from "react";
import { getAddress } from "viem";
import { api, json, type User } from "../api";
import { type EvmWallet } from "../chain";
import { Notice } from "../ui";

export function VerifyWallet({
  wallet,
  onVerified,
  initialName = "",
  autoSubmit = false,
}: {
  wallet: EvmWallet;
  onVerified: (user: User) => void;
  initialName?: string;
  /** Demo wallets sign without a prompt, so skip the extra click when switching roles. */
  autoSubmit?: boolean;
}) {
  const form = useRef<HTMLFormElement>(null);
  const submitted = useRef(false);
  useEffect(() => {
    if (!autoSubmit || submitted.current || initialName.length < 2) return;
    submitted.current = true;
    form.current?.requestSubmit();
  }, [autoSubmit, initialName]);
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const address = getAddress(wallet.address);
      const challenge = await api<{ message: string }>("/auth/challenge", {
        method: "POST",
        body: json({ address }),
      });
      const signature = await wallet.sign(challenge.message);
      const user = await api<User>("/auth/verify", {
        method: "POST",
        body: json({ address, signature, displayName: name }),
      });
      onVerified(user);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể xác minh ví");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="center-page">
      <form className="card auth-card" onSubmit={submit} ref={form}>
        <span className="eyebrow">BƯỚC CUỐI ĐỂ BẮT ĐẦU</span>
        <h1>Xác minh ví của bạn</h1>
        <p>Chữ ký này chỉ xác nhận địa chỉ ví, không chuyển token hoặc trả gas.</p>
        <div className="address-box">{wallet.address}</div>
        <label>
          Tên hiển thị
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            minLength={2}
            maxLength={60}
            required
            placeholder="Ví dụ: Minh Anh"
          />
        </label>
        {error && <Notice message={error} kind="error" />}
        <button className="primary" disabled={busy}>
          {busy ? "Đang xác minh…" : "Ký xác minh ví"}
        </button>
      </form>
    </main>
  );
}
