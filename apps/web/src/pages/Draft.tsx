import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getAddress, type Address, type Hex } from "viem";
import {
  MAX_MEMBERS,
  NO_POLICY,
  clampThreshold,
  fitPolicy,
  formatDuration,
  isValidThreshold,
  minThreshold,
  policyError,
  samePolicy,
  type FundPolicy,
} from "@dfund/shared";
import { PolicyEditor } from "../components/PolicyEditor";
import { CopyButton, Notice, TxProgress } from "../ui";
import { askConfirm } from "../confirm";
import { switchDemoRole } from "../demoRole";
import { useAutoRefresh } from "../hooks";
import { copyText } from "../clipboard";
import { api, json, type Draft, type DraftMember } from "../api";

const inviteLink = (token: string) => `${location.origin}/invite/${token}`;
import {
  createdFund,
  factoryAbi,
  localDemo,
  publicClient,
  send,
  shortAddress,
  validAddress,
  createDemoWallet,
  demoNames,
  type EvmWallet,
  type TxStage,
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
  const [tx, setTx] = useState<TxStage | null>(null);
  // Background refreshes must not overwrite a threshold the owner is still choosing.
  const thresholdTouched = useRef(false);
  const [policy, setPolicy] = useState<FundPolicy>(NO_POLICY);
  const policyTouched = useRef(false);
  const refresh = useCallback(async () => {
    if (!id) return;
    const data = await api<{ draft: Draft; members: DraftMember[] }>(`/drafts/${id}`);
    const confirmedCount = data.members.filter((member) => member.accepted_at).length;
    setDraft(data.draft);
    setMembers(data.members);
    if (!policyTouched.current)
      setPolicy({
        largeSpendBps: data.draft.large_spend_bps,
        largeThreshold: data.draft.large_threshold,
        timelock: data.draft.timelock,
        vetoThreshold: data.draft.veto_threshold,
      });
    // Drafts saved before more members joined may hold a threshold that is no longer a majority.
    if (!thresholdTouched.current)
      setThreshold(
        confirmedCount >= 2
          ? clampThreshold(data.draft.threshold, confirmedCount)
          : data.draft.threshold,
      );
  }, [id]);
  useAutoRefresh(refresh, busy || Boolean(draft?.fund_address));
  useEffect(() => {
    queueMicrotask(() => {
      refresh().catch((cause: Error) => setError(cause.message));
    });
  }, [refresh]);
  const confirmed = members.filter((member) => member.accepted_at && member.address);
  const pending = members.filter((member) => !member.accepted_at);
  const lowestThreshold = minThreshold(confirmed.length);
  const unsavedThreshold = draft !== null && confirmed.length >= 2 && threshold !== draft.threshold;
  const shownPolicy = fitPolicy(policy, confirmed.length, threshold);
  const savedPolicy: FundPolicy = {
    largeSpendBps: draft?.large_spend_bps ?? 0,
    largeThreshold: draft?.large_threshold ?? 0,
    timelock: draft?.timelock ?? 0,
    vetoThreshold: draft?.veto_threshold ?? 0,
  };
  const unsavedPolicy = draft !== null && !samePolicy(shownPolicy, savedPolicy);
  const invalidPolicy = policyError(shownPolicy);
  async function invite() {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ inviteToken: string }>(`/drafts/${id}/invites`, {
        method: "POST",
      });
      await refresh();
      const copied = await copyText(inviteLink(result.inviteToken));
      setStatus(
        copied
          ? "Đã tạo và sao chép liên kết mời. Gửi liên kết cho người được mời."
          : "Đã tạo liên kết mời. Sao chép liên kết trong danh sách bên dưới.",
      );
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
      thresholdTouched.current = false;
      await refresh();
      setStatus("Đã lưu ngưỡng phiếu.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể lưu ngưỡng phiếu");
    } finally {
      setBusy(false);
    }
  }
  async function savePolicy() {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      await api(`/drafts/${id}/policy`, { method: "PATCH", body: json(shownPolicy) });
      policyTouched.current = false;
      await refresh();
      setStatus("Đã lưu chính sách duyệt chi.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể lưu chính sách");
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
    setError("");
    setStatus("");
    const addresses = confirmed.map((member) => getAddress(member.address ?? ""));
    const ok = await askConfirm({
      title: `Triển khai quỹ "${draft.name}"`,
      rows: [
        ...confirmed.map((member, index): [string, string] => [
          `Thành viên ${index + 1}`,
          `${member.display_name ?? "Thành viên"} · ${getAddress(member.address ?? "")}`,
        ]),
        ["Ngưỡng duyệt", `${threshold} / ${confirmed.length} phiếu đồng ý`],
        ["Hạn mỗi đề xuất", formatDuration(draft.voting_duration)],
        [
          "Khoản chi lớn",
          shownPolicy.largeSpendBps
            ? `trên ${shownPolicy.largeSpendBps / 100}% số dư cần ${shownPolicy.largeThreshold} phiếu`
            : "không phân tầng",
        ],
        [
          "Thời gian chờ",
          shownPolicy.timelock ? formatDuration(shownPolicy.timelock) : "không chờ",
        ],
        [
          "Quyền phủ quyết",
          shownPolicy.vetoThreshold ? `${shownPolicy.vetoThreshold} phiếu` : "không có",
        ],
      ],
      message:
        "Sau khi triển khai, danh sách thành viên và quy tắc không thể sửa. Kiểm tra kỹ từng địa chỉ.",
      confirmLabel: "Ký và triển khai",
    });
    if (!ok) return;
    setBusy(true);
    let failedInTx = false;
    try {
      const config = await api<{ factoryAddress: string | null }>("/config");
      if (!config.factoryAddress || !validAddress(config.factoryAddress))
        throw new Error(
          `Chưa cấu hình FundFactory trên ${localDemo ? "Anvil cục bộ" : "Base Sepolia"}`,
        );
      const factory = getAddress(config.factoryAddress);
      const result = await send(
        wallet,
        factory,
        factoryAbi,
        "createFund",
        [
          draft.name,
          addresses,
          BigInt(threshold),
          BigInt(draft.voting_duration),
          {
            largeSpendBps: shownPolicy.largeSpendBps,
            largeThreshold: shownPolicy.largeThreshold,
            timelock: shownPolicy.timelock,
            vetoThreshold: shownPolicy.vetoThreshold,
          },
        ],
        (stage) => {
          setTx(stage);
          if (stage.step === "failed") failedInTx = true;
          // Remember the hash before confirmation, so a reload recovers it instead of deploying twice.
          if (stage.step === "confirming") localStorage.setItem(`dfund-deploy-${id}`, stage.hash);
        },
      );
      setStatus("Giao dịch đã xác nhận, đang lưu địa chỉ quỹ…");
      await finishDeployment(result.hash, factory);
    } catch (cause) {
      if (!failedInTx) setError(cause instanceof Error ? cause.message : "Không thể tạo quỹ");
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
          <button
            className="secondary"
            disabled={busy || members.length >= MAX_MEMBERS}
            onClick={invite}
          >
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
                  <input
                    className="invite-link"
                    readOnly
                    value={inviteLink(member.invite_token)}
                    aria-label="Liên kết mời"
                    onFocus={(event) => event.target.select()}
                  />
                  <CopyButton value={inviteLink(member.invite_token)} label="Sao chép link" />
                  {localDemo &&
                    demoNames.map((name, role) => {
                      const address = createDemoWallet(role).address.toLowerCase();
                      if (members.some((item) => item.address?.toLowerCase() === address))
                        return null;
                      return (
                        <button
                          key={name}
                          className="chip"
                          title="Chỉ có trong demo: đổi sang vai trò này và mở liên kết mời"
                          onClick={() => switchDemoRole(role, `/invite/${member.invite_token}`)}
                        >
                          Mở với vai trò {name.split(" · ")[0]}
                        </button>
                      );
                    })}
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
          <strong>{formatDuration(draft.voting_duration)}</strong>
        </div>
        {confirmed.length < 2 ? (
          <Notice message="Cần ít nhất 2 thành viên đã xác nhận để chọn ngưỡng phiếu. Tạo liên kết mời ở trên." />
        ) : (
          <label>
            Phiếu đồng ý cần để chi
            <select
              value={threshold}
              onChange={(event) => {
                thresholdTouched.current = true;
                setThreshold(Number(event.target.value));
              }}
            >
              {Array.from(
                { length: Math.max(0, confirmed.length - lowestThreshold + 1) },
                (_, offset) => lowestThreshold + offset,
              ).map((value) => (
                <option value={value} key={value}>
                  {value} / {confirmed.length} phiếu
                  {value === confirmed.length ? " (tất cả phải đồng ý)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        {confirmed.length >= 2 && (
          <button
            className="secondary"
            disabled={busy || !unsavedThreshold}
            onClick={saveThreshold}
          >
            Lưu ngưỡng phiếu
          </button>
        )}
        {unsavedThreshold && (
          <Notice message="Ngưỡng phiếu chưa được lưu. Hãy lưu trước khi triển khai quỹ." />
        )}
        {confirmed.length >= 2 && (
          <>
            <h3>Cách duyệt khoản chi</h3>
            <p>
              Ngoài ngưỡng phiếu, quỹ có thể phân tầng theo mức chi, bắt buộc chờ một thời gian
              trước khi chi và cho phép phủ quyết. Chọn một mẫu hoặc chỉnh từng mục. Sau khi triển
              khai vẫn đổi được, nhưng phải bỏ phiếu.
            </p>
            <PolicyEditor
              value={shownPolicy}
              onChange={(next) => {
                policyTouched.current = true;
                setPolicy(next);
              }}
              members={confirmed.length}
              threshold={threshold}
              disabled={busy}
            />
            <button
              className="secondary"
              disabled={busy || !unsavedPolicy || Boolean(invalidPolicy)}
              onClick={savePolicy}
            >
              Lưu chính sách duyệt chi
            </button>
            {unsavedPolicy && (
              <Notice message="Chính sách chưa được lưu. Hãy lưu trước khi triển khai quỹ." />
            )}
          </>
        )}
        <Notice message="Sau khi ký triển khai, danh sách thành viên không thể sửa trực tiếp; mọi thay đổi luật phải được bỏ phiếu. Hãy kiểm tra kỹ địa chỉ ví bên trên." />
        {pending.length > 0 && (
          <Notice message={`Còn ${pending.length} lời mời chưa được xác nhận.`} />
        )}
        <TxProgress stage={tx} label="Triển khai quỹ" />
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
              unsavedThreshold ||
              unsavedPolicy ||
              Boolean(invalidPolicy) ||
              !isValidThreshold(threshold, confirmed.length)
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
              <>
                <Notice
                  message="Lời mời đã được xác nhận. Người tạo sẽ triển khai quỹ sau khi đủ thành viên."
                  kind="success"
                />
                {localDemo &&
                  demoNames.map((name, role) =>
                    name.startsWith(`${invite.inviter} `) ? (
                      <button
                        key={name}
                        className="secondary"
                        onClick={() => switchDemoRole(role, "/")}
                      >
                        Quay lại vai trò {invite.inviter} để triển khai →
                      </button>
                    ) : null,
                  )}
              </>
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
