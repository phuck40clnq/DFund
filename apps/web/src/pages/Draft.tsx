import { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getAddress, type Address, type Hex } from "viem";
import { Notice } from "../ui";
import { api, json, type Draft, type DraftMember } from "../api";
import {
  createdFund,
  factoryAbi,
  localDemo,
  publicClient,
  send,
  shortAddress,
  validAddress,
  type EvmWallet,
} from "../chain";

export function DraftPage({ wallet }: { wallet: EvmWallet }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [members, setMembers] = useState<DraftMember[]>([]);
  const [threshold, setThreshold] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const refresh = useCallback(async () => {
    if (!id) return;
    const data = await api<{ draft: Draft; members: DraftMember[] }>(`/drafts/${id}`);
    setDraft(data.draft);
    setMembers(data.members);
    setThreshold(data.draft.threshold);
  }, [id]);
  useEffect(() => {
    queueMicrotask(() => {
      refresh().catch((cause: Error) => setError(cause.message));
    });
  }, [refresh]);
  const confirmed = members.filter((member) => member.accepted_at && member.address);
  const pending = members.filter((member) => !member.accepted_at);
  const minThreshold = Math.floor(confirmed.length / 2) + 1;
  async function invite() {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ inviteToken: string }>(`/drafts/${id}/invites`, {
        method: "POST",
      });
      await refresh();
      await navigator.clipboard.writeText(`${location.origin}/invite/${result.inviteToken}`);
      setStatus("Đã tạo và sao chép liên kết mời.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể tạo lời mời");
    } finally {
      setBusy(false);
    }
  }
  async function cancelInvite(token: string) {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      await api(`/drafts/${id}/invites/${token}`, { method: "DELETE" });
      await refresh();
      setStatus("Đã hủy lời mời chưa nhận.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể hủy lời mời");
    } finally {
      setBusy(false);
    }
  }
  async function saveThreshold() {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      await api(`/drafts/${id}/threshold`, { method: "PATCH", body: json({ threshold }) });
      await refresh();
      setStatus("Đã lưu ngưỡng phiếu.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể lưu ngưỡng phiếu");
    } finally {
      setBusy(false);
    }
  }
  async function finishDeployment(hash: Hex, factory: Address) {
    if (!id) return;
    const receipt = await publicClient.getTransactionReceipt({ hash });
    const fundAddress = createdFund(receipt.logs, factory);
    if (!fundAddress) throw new Error("Không tìm thấy địa chỉ quỹ trong giao dịch");
    await api(`/drafts/${id}/deployed`, {
      method: "POST",
      body: json({ fundAddress, transactionHash: hash }),
    });
    localStorage.removeItem(`dfund-deploy-${id}`);
    navigate(`/fund/${fundAddress}`);
  }
  async function deploy() {
    if (!id || !draft) return;
    setBusy(true);
    setError("");
    setStatus("Đang chờ ký tạo quỹ…");
    try {
      const config = await api<{ factoryAddress: string | null }>("/config");
      if (!config.factoryAddress || !validAddress(config.factoryAddress))
        throw new Error(
          `Chưa cấu hình FundFactory trên ${localDemo ? "Anvil cục bộ" : "Base Sepolia"}`,
        );
      const factory = getAddress(config.factoryAddress);
      const addresses = confirmed.map((member) => getAddress(member.address ?? ""));
      const result = await send(wallet, factory, factoryAbi, "createFund", [
        draft.name,
        addresses,
        BigInt(threshold),
        BigInt(draft.voting_duration),
      ]);
      localStorage.setItem(`dfund-deploy-${id}`, result.hash);
      setStatus("Giao dịch đã xác nhận, đang lưu địa chỉ quỹ…");
      await finishDeployment(result.hash, factory);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể tạo quỹ");
    } finally {
      setBusy(false);
    }
  }
  async function retrySave() {
    if (!id) return;
    const hash = localStorage.getItem(`dfund-deploy-${id}`);
    if (!hash) return;
    setBusy(true);
    setError("");
    try {
      const config = await api<{ factoryAddress: string | null }>("/config");
      if (!config.factoryAddress || !validAddress(config.factoryAddress))
        throw new Error("Thiếu địa chỉ Factory");
      await finishDeployment(hash as Hex, getAddress(config.factoryAddress));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể lưu giao dịch");
    } finally {
      setBusy(false);
    }
  }
  if (!draft)
    return (
      <div className="narrow">
        {error ? <Notice message={error} kind="error" /> : "Đang tải bản nháp…"}
      </div>
    );
  return (
    <div className="narrow">
      <div className="page-heading">
        <div>
          <span className="eyebrow">BƯỚC 2 / 3 · MỜI VÀ XÁC NHẬN</span>
          <h1>{draft.name}</h1>
          <p>{draft.description}</p>
        </div>
      </div>
      <div className="card form-card">
        <div className="section-title">
          <h2>Thành viên</h2>
          <button className="secondary" disabled={busy || members.length >= 20} onClick={invite}>
            + Tạo liên kết mời
          </button>
        </div>
        <p>Mọi thành viên phải đăng nhập và xác minh ví trước khi quỹ được triển khai.</p>
        <div className="member-list">
          {members.map((member, index) => (
            <div className="member-row" key={member.address ?? member.invite_token ?? index}>
              <div>
                <strong>{member.display_name ?? `Lời mời ${index + 1}`}</strong>
                <small title={member.address ?? undefined}>
                  {member.address ? shortAddress(member.address) : "Chưa có địa chỉ ví"}
                </small>
              </div>
              <span className={`pill ${member.accepted_at ? "green" : "amber"}`}>
                {member.accepted_at ? "Đã xác nhận" : "Đang chờ"}
              </span>
              {member.invite_token && !member.accepted_at && (
                <div className="member-actions">
                  <button
                    className="text-button"
                    onClick={() =>
                      navigator.clipboard.writeText(
                        `${location.origin}/invite/${member.invite_token}`,
                      )
                    }
                  >
                    Sao chép link
                  </button>
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => cancelInvite(member.invite_token!)}
                  >
                    Hủy lời mời
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
        <button
          className="text-button"
          onClick={() => refresh().catch((cause: Error) => setError(cause.message))}
        >
          ↻ Cập nhật danh sách
        </button>
      </div>
      <div className="card form-card">
        <span className="eyebrow">BƯỚC 3 / 3</span>
        <h2>Xem lại quy tắc</h2>
        <div className="review-grid">
          <span>Token</span>
          <strong>tUSD thử nghiệm</strong>
          <span>Thành viên đã xác nhận</span>
          <strong>{confirmed.length}</strong>
          <span>Thời hạn mỗi đề xuất</span>
          <strong>{draft.voting_duration / 86400} ngày</strong>
        </div>
        <label>
          Phiếu đồng ý cần để chi
          <select value={threshold} onChange={(event) => setThreshold(Number(event.target.value))}>
            {Array.from(
              { length: Math.max(0, confirmed.length - minThreshold + 1) },
              (_, offset) => minThreshold + offset,
            ).map((value) => (
              <option value={value} key={value}>
                {value} / {confirmed.length} phiếu
              </option>
            ))}
          </select>
        </label>
        <button
          className="secondary"
          disabled={busy || threshold === draft.threshold}
          onClick={saveThreshold}
        >
          Lưu ngưỡng phiếu
        </button>
        <Notice message="Sau khi ký triển khai, thành viên và ngưỡng phiếu không thể sửa. Hãy kiểm tra kỹ địa chỉ ví bên trên." />
        {pending.length > 0 && (
          <Notice message={`Còn ${pending.length} lời mời chưa được xác nhận.`} />
        )}
        {status && <Notice message={status} kind="success" />}
        {error && <Notice message={error} kind="error" />}
        {id && localStorage.getItem(`dfund-deploy-${id}`) ? (
          <button className="primary" disabled={busy} onClick={retrySave}>
            Khôi phục giao dịch đã tạo quỹ
          </button>
        ) : (
          <button
            className="primary"
            disabled={
              busy ||
              confirmed.length < 2 ||
              pending.length > 0 ||
              threshold !== draft.threshold ||
              threshold < minThreshold
            }
            onClick={deploy}
          >
            {busy ? "Đang xử lý…" : "Ký và triển khai quỹ"}
          </button>
        )}
      </div>
    </div>
  );
}

export function InvitePage() {
  const { token } = useParams();
  const [invite, setInvite] = useState<{
    name: string;
    description: string;
    inviter: string;
    accepted_at: string | null;
    fund_address: string | null;
  } | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (token)
      api<{ invite: typeof invite }>(`/invites/${token}`)
        .then((data) => setInvite(data.invite))
        .catch((cause: Error) => setError(cause.message));
  }, [token]);
  async function accept() {
    try {
      await api(`/invites/${token}/accept`, { method: "POST" });
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể nhận lời mời");
    }
  }
  return (
    <div className="narrow">
      <div className="card invitation">
        <span className="eyebrow">LỜI MỜI THAM GIA QUỸ</span>
        {invite ? (
          <>
            <h1>{invite.name}</h1>
            <p>{invite.description}</p>
            <div className="review-grid">
              <span>Người mời</span>
              <strong>{invite.inviter}</strong>
              <span>Mạng</span>
              <strong>{localDemo ? "Anvil cục bộ" : "Base Sepolia"}</strong>
            </div>
            {invite.accepted_at || invite.fund_address || done ? (
              <Notice
                message="Lời mời đã được xác nhận. Người tạo sẽ triển khai quỹ sau khi đủ thành viên."
                kind="success"
              />
            ) : (
              <button className="primary" onClick={accept}>
                Xác nhận tham gia bằng ví này
              </button>
            )}
          </>
        ) : (
          <p>Đang tải lời mời…</p>
        )}
        {error && <Notice message={error} kind="error" />}
      </div>
    </div>
  );
}
