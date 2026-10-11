import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getAddress } from "viem";
import { ProposalState, formatDuration, waitFor } from "@dfund/shared";
import { ExplorerLink, Notice, TxProgress } from "../ui";
import { EvidencePanel } from "../components/Evidence";
import { api, fetchConfig, fetchMemberNames, json } from "../api";
import { askConfirm } from "../confirm";
import { useAutoRefresh } from "../hooks";
import { changesRules, policySentences, proposalSummary, statePills } from "../proposalText";
import {
  addressOfValue,
  fundAbi,
  Kind,
  kindLabels,
  localDemo,
  money,
  publicClient,
  readFund,
  readProposal,
  readVotes,
  send,
  shortAddress,
  signVote,
  skipPastDeadline,
  skipSeconds,
  stateLabels,
  validAddress,
  type EvmWallet,
  type TxStage,
} from "../chain";

type ProposalInfo = Awaited<ReturnType<typeof readProposal>>;
type FundInfo = Awaited<ReturnType<typeof readFund>>;
const date = (seconds: bigint | number) => new Date(Number(seconds) * 1000).toLocaleString("vi-VN");

/** Time left until `target`, measured against the chain's clock (which the demo can move forward). */
function remaining(target: bigint, now: bigint, over = "đã hết hạn") {
  const seconds = Number(target - now);
  if (seconds <= 0) return over;
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `còn ${days} ngày ${hours} giờ`;
  if (hours) return `còn ${hours} giờ ${minutes} phút`;
  return `còn ${Math.max(minutes, 1)} phút`;
}

type Action = "vote" | "queue" | "veto" | "cancel" | "execute";

export function ProposalPage({ wallet }: { wallet: EvmWallet }) {
  const { address: rawAddress, id: rawId } = useParams();
  const address = rawAddress && validAddress(rawAddress) ? getAddress(rawAddress) : null;
  const id = rawId && /^\d+$/.test(rawId) ? BigInt(rawId) : null;
  const [value, setValue] = useState<ProposalInfo | null>(null);
  const [fund, setFund] = useState<FundInfo | null>(null);
  const [ballots, setBallots] = useState<{ member: string; vote: number }[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [chainNow, setChainNow] = useState(0n);
  const [vetoedByMe, setVetoedByMe] = useState(false);
  const [gas, setGas] = useState(1n);
  const [relayEnabled, setRelayEnabled] = useState(false);
  // null = follow the default: relay when the wallet has no gas, otherwise vote from the wallet.
  const [relayChoice, setRelayChoice] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [tx, setTx] = useState<{ label: string; stage: TxStage } | null>(null);
  const txFailed = useRef(false);
  const refresh = useCallback(async () => {
    if (!address || id === null) return;
    const [proposal, info, memberNames, block, vetoed, balance, config] = await Promise.all([
      readProposal(address, id),
      readFund(address),
      fetchMemberNames(address).catch(() => new Map<string, string>()),
      publicClient.getBlock({ blockTag: "latest" }),
      publicClient.readContract({
        address,
        abi: fundAbi,
        functionName: "vetoed",
        args: [id, getAddress(wallet.address)],
      }),
      publicClient.getBalance({ address: getAddress(wallet.address) }),
      fetchConfig().catch(() => null),
    ]);
    setGas(balance);
    setRelayEnabled(Boolean(config?.relayer));
    setValue(proposal);
    setFund(info);
    setNames(memberNames);
    setChainNow(block.timestamp);
    setVetoedByMe(vetoed);
    setBallots(await readVotes(address, id, info.members));
  }, [address, id, wallet.address]);
  useAutoRefresh(refresh, busy, localDemo ? 4000 : 15000);
  const vote =
    ballots.find((ballot) => ballot.member.toLowerCase() === wallet.address.toLowerCase())?.vote ??
    0;
  const nameOf = (member: string) => names.get(member.toLowerCase()) ?? shortAddress(member);
  useEffect(() => {
    queueMicrotask(() => {
      refresh().catch((cause: Error) => setError(cause.message));
    });
  }, [refresh]);
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setStatus("");
    setTx(null);
    txFailed.current = false;
    try {
      await work();
      await refresh();
    } catch (cause) {
      if (!txFailed.current) setError(cause instanceof Error ? cause.message : "Thao tác thất bại");
      // The state may have moved on (someone else executed first); show the latest.
      await refresh().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  }
  function transact(label: string, functionName: Action, args: readonly unknown[]) {
    if (!address) return Promise.resolve();
    return send(wallet, address, fundAbi, functionName, args, (stage) => {
      if (stage.step === "failed") txFailed.current = true;
      setTx({ label, stage });
    }).then(() => undefined);
  }
  if (!address || id === null) return <Notice message="Đề xuất không hợp lệ" kind="error" />;
  if (!value || !fund)
    return error ? <Notice message={error} kind="error" /> : <div>Đang tải đề xuất…</div>;
  const required = value.required;
  const approvals = value.proposal.approvals;
  const kind = value.proposal.kind;
  const state = value.state;
  const policy = fund.policy;
  const summary = proposalSummary(value.proposal, nameOf);
  const spends = kind === Kind.Spend;
  const isProposer = value.proposal.proposer.toLowerCase() === wallet.address.toLowerCase();
  const delay = waitFor(policy, kind);
  const me = wallet.address.toLowerCase();
  const recovering = kind === Kind.ReplaceMember;
  const ownRecovery = recovering && value.proposal.recipient.toLowerCase() === me;
  const isMember = fund.members.some((member) => member.toLowerCase() === me);
  const relayVote = relayEnabled && (relayChoice ?? gas === 0n);
  const executableAt = value.proposal.executableAt;
  const waitOver = chainNow >= executableAt;
  const vetoLimit = Math.min(policy.vetoThreshold, fund.members.length);
  const vetoes = value.proposal.vetoes;
  const shortOfFunds = spends && fund.balance < value.proposal.amount;
  const tiered = policy.largeSpendBps > 0 && required > Number(fund.threshold);
  const detailRows: [string, string][] = spends
    ? [
        ["Số tiền", money(value.proposal.amount)],
        ["Người nhận", nameOf(value.proposal.recipient)],
      ]
    : [["Nội dung", summary]];
  const titleRow: [string, string] = [
    "Đề xuất",
    `#${id} · ${kindLabels[kind]} · ${value.proposal.description}`,
  ];
  const castVote = (approve: boolean) =>
    run(async () => {
      const ok = await askConfirm({
        title: approve ? "Đồng ý đề xuất này?" : "Từ chối đề xuất này?",
        rows: [
          titleRow,
          ...detailRows,
          ["Phiếu của bạn", approve ? "✓ Đồng ý" : "✕ Từ chối"],
          ["Phiếu cần để duyệt", `${required} / ${fund.members.length}`],
          ["Trả gas", relayVote ? "Máy chủ trả hộ (bạn chỉ ký)" : "Ví của bạn"],
        ],
        message: "Mỗi thành viên chỉ có một phiếu và không thể đổi sau khi ký.",
        confirmLabel: approve ? "Ký phiếu đồng ý" : "Ký phiếu từ chối",
        tone: approve ? "primary" : "danger",
      });
      if (!ok) return;
      const label = approve ? "Bỏ phiếu đồng ý" : "Bỏ phiếu từ chối";
      if (relayVote) {
        // Sign off-chain; the server's relayer submits the vote and pays the gas.
        setTx({ label, stage: { step: "signing" } });
        try {
          const signature = await signVote(wallet, address, id, approve);
          const result = await api<{ transactionHash: `0x${string}` }>("/relay/vote", {
            method: "POST",
            body: json({ fund: address, id: id.toString(), approve, signature }),
          });
          setTx({ label, stage: { step: "done", hash: result.transactionHash } });
        } catch (cause) {
          const message = cause instanceof Error ? cause.message : "Không gửi được phiếu";
          setTx({ label, stage: { step: "failed", message } });
          txFailed.current = true;
          throw cause;
        }
        setStatus("Phiếu đã được ký và gửi hộ. Bạn không tốn gas.");
        return;
      }
      await transact(label, "vote", [id, approve]);
      setStatus("Phiếu của bạn đã được ghi trên blockchain.");
    });
  const queueIt = () =>
    run(async () => {
      const ok = await askConfirm({
        title: "Xếp hàng chờ thực thi?",
        rows: [
          titleRow,
          ...detailRows,
          ["Thời gian chờ", formatDuration(delay)],
          [
            "Trong lúc chờ",
            recovering
              ? "chủ ví bị thay phủ quyết một mình là chặn được"
              : policy.vetoThreshold
                ? `${policy.vetoThreshold} thành viên phủ quyết là chặn được`
                : "không có quyền phủ quyết; thành viên vẫn có thể rời quỹ",
          ],
        ],
        message:
          "Sau khi xếp hàng, kết quả bỏ phiếu được chốt. Chỉ phủ quyết, người đề xuất hủy hoặc thay đổi luật quỹ mới chặn được.",
        confirmLabel: "Ký và xếp hàng",
      });
      if (!ok) return;
      await transact("Xếp hàng đề xuất", "queue", [id]);
      setStatus(`Đã xếp hàng. Có thể thực thi sau ${formatDuration(delay)}.`);
    });
  const vetoIt = () =>
    run(async () => {
      const ok = await askConfirm({
        title: "Phủ quyết đề xuất này?",
        rows: [
          titleRow,
          ...detailRows,
          [
            "Phiếu phủ quyết hiện có",
            ownRecovery ? "phủ quyết của chủ ví là đủ" : `${vetoes} / ${vetoLimit}`,
          ],
        ],
        message:
          "Khi đủ số phiếu phủ quyết, đề xuất bị chặn vĩnh viễn. Bạn không thể rút lại phiếu phủ quyết.",
        confirmLabel: "Ký phiếu phủ quyết",
        tone: "danger",
      });
      if (!ok) return;
      await transact("Phủ quyết đề xuất", "veto", [id]);
      setStatus("Phiếu phủ quyết của bạn đã được ghi.");
    });
  const cancelIt = () =>
    run(async () => {
      const ok = await askConfirm({
        title: "Hủy đề xuất của bạn?",
        rows: [titleRow, ...detailRows],
        message: "Đề xuất sẽ không bao giờ được thực thi. Muốn làm lại phải tạo đề xuất mới.",
        confirmLabel: "Ký và hủy đề xuất",
        tone: "danger",
      });
      if (!ok) return;
      await transact("Hủy đề xuất", "cancel", [id]);
      setStatus("Đã hủy đề xuất.");
    });
  const executeIt = () =>
    run(async () => {
      const ok = await askConfirm({
        title: spends ? "Thực thi khoản chi" : `Thực thi: ${kindLabels[kind]}`,
        rows: spends
          ? [
              ["Quỹ", fund.name],
              ["Số tiền", money(value.proposal.amount)],
              ["Người nhận", `${nameOf(value.proposal.recipient)} · ${value.proposal.recipient}`],
              ["Số dư quỹ sau khi chi", money(fund.balance - value.proposal.amount)],
            ]
          : [
              ["Quỹ", fund.name],
              ["Nội dung", summary],
            ],
        message: spends
          ? "Token chuyển thẳng từ quỹ tới người nhận và không thể hoàn tác."
          : "Luật quỹ đổi ngay trên blockchain và mọi đề xuất khác đang mở sẽ bị thay thế.",
        confirmLabel: spends ? "Ký và chi tiền" : "Ký và thực thi",
      });
      if (!ok) return;
      await transact("Thực thi đề xuất", "execute", [id]);
      setStatus(
        spends
          ? `Đã chi ${money(value.proposal.amount)} tới ${nameOf(value.proposal.recipient)}.`
          : `Đã thực thi: ${summary}.`,
      );
    });
  const canCancel =
    isProposer &&
    (state === ProposalState.Active ||
      state === ProposalState.Approved ||
      state === ProposalState.Queued);
  const executeBlocked = busy || vote !== 1 || shortOfFunds;
  return (
    <div className="narrow">
      <Link className="back-link" to={`/fund/${address}?tab=proposals`}>
        ← Trở lại đề xuất
      </Link>
      <section className="card proposal-detail">
        <div className="section-title">
          <span className="eyebrow">ĐỀ XUẤT #{id.toString()}</span>
          <span className={`pill ${statePills[state] ?? ""}`}>{stateLabels[state]}</span>
        </div>
        <h1>{value.proposal.description}</h1>
        {spends ? (
          <div className="detail-amount">{money(value.proposal.amount)}</div>
        ) : (
          <div className="detail-summary">
            <span className="pill">{kindLabels[kind]}</span> {summary}
          </div>
        )}
        <div
          className="vote-meter"
          role="img"
          aria-label={`${approvals} trên ${required} phiếu đồng ý cần thiết`}
        >
          <div className="vote-meter-bar">
            <span style={{ width: `${Math.min(100, (approvals / required) * 100)}%` }} />
          </div>
          <small>
            {approvals} / {required} phiếu đồng ý cần thiết · {value.proposal.rejections} từ chối
          </small>
        </div>
        {tiered && (
          <small className="field-help">
            {spends
              ? `Khoản chi này vượt ${policy.largeSpendBps / 100}% số dư quỹ nên cần ${required} phiếu thay vì ${fund.threshold.toString()}.`
              : `Thay đổi luật quỹ luôn cần ${required} phiếu thay vì ${fund.threshold.toString()}.`}
          </small>
        )}
        {kind === Kind.SetPolicy && (
          <ul className="policy-lines">
            {policySentences(
              value.proposal.amount,
              fund.members.length,
              Number(fund.threshold),
            ).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        {state === ProposalState.Queued && policy.vetoThreshold > 0 && (
          <div
            className="vote-meter veto-meter"
            role="img"
            aria-label={`${vetoes} trên ${vetoLimit} phiếu phủ quyết`}
          >
            <div className="vote-meter-bar">
              <span style={{ width: `${Math.min(100, (vetoes / vetoLimit) * 100)}%` }} />
            </div>
            <small>
              {vetoes} / {vetoLimit} phiếu phủ quyết để chặn
            </small>
          </div>
        )}
        <div className="review-grid">
          {recovering && (
            <>
              <span>Ví mới (sẽ nhận phần của thành viên)</span>
              <strong>
                {shortAddress(addressOfValue(value.proposal.amount))}
                <br />
                <ExplorerLink type="address" value={addressOfValue(value.proposal.amount)}>
                  {addressOfValue(value.proposal.amount)}
                </ExplorerLink>
              </strong>
            </>
          )}
          {kind !== Kind.SetThreshold && kind !== Kind.SetPolicy && (
            <>
              <span>
                {spends ? "Người nhận" : recovering ? "Thành viên bị thay ví" : "Thành viên"}
              </span>
              <strong>
                {nameOf(value.proposal.recipient)}
                <br />
                <ExplorerLink type="address" value={value.proposal.recipient}>
                  {value.proposal.recipient}
                </ExplorerLink>
              </strong>
            </>
          )}
          <span>Người đề xuất</span>
          <strong>{nameOf(value.proposal.proposer)}</strong>
          <span>Hạn bỏ phiếu</span>
          <strong>
            {date(value.proposal.deadline)}
            {state === ProposalState.Active &&
              chainNow > 0n &&
              ` · ${remaining(value.proposal.deadline, chainNow)}`}
          </strong>
          {state === ProposalState.Queued && (
            <>
              <span>Có thể thực thi từ</span>
              <strong className="countdown">
                {date(executableAt)}
                {chainNow > 0n && ` · ${remaining(executableAt, chainNow, "đã đến giờ")}`}
              </strong>
            </>
          )}
          <span>Phiếu của bạn</span>
          <strong>{vote === 1 ? "Đồng ý" : vote === 2 ? "Từ chối" : "Chưa bỏ phiếu"}</strong>
        </div>
        {recovering && (
          <Notice
            message={
              ownRecovery
                ? "Đây là ví CỦA BẠN. Nếu bạn không yêu cầu thay ví, hãy phủ quyết ngay khi đề xuất vào hàng chờ. Nếu bạn vẫn giữ khóa, bạn cũng có thể rời quỹ và nhận phần của mình bất cứ lúc nào."
                : `Khôi phục ví: cần mọi thành viên còn lại đồng ý, luôn chờ ít nhất ${formatDuration(delay)}, và chủ ví cũ có thể phủ quyết một mình trong thời gian chờ. Phần góp của họ chuyển sang ví mới.`
            }
          />
        )}
        {state === ProposalState.Active && vote === 0 && (
          <div className="vote-actions">
            <Notice message="Bạn chỉ được bỏ một phiếu và không thể đổi sau khi ký." />
            {relayEnabled && (
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={relayVote}
                  onChange={(event) => setRelayChoice(event.target.checked)}
                />
                <span>
                  Ký không tốn gas: máy chủ gửi phiếu hộ bạn
                  {gas === 0n && " (ví của bạn chưa có ETH)"}
                </span>
              </label>
            )}
            <button className="primary" disabled={busy} onClick={() => castVote(true)}>
              Đồng ý
            </button>
            <button className="secondary" disabled={busy} onClick={() => castVote(false)}>
              Từ chối
            </button>
          </div>
        )}
        {state === ProposalState.Active && vote !== 0 && (
          <Notice message="Bạn đã bỏ phiếu. Trang tự cập nhật khi các thành viên khác bỏ phiếu." />
        )}
        {state === ProposalState.Superseded && (
          <Notice message="Luật quỹ (thành viên, ngưỡng duyệt hoặc chính sách) đã đổi sau khi đề xuất này được tạo, nên phiếu cũ không còn giá trị. Hãy tạo đề xuất mới nếu vẫn cần." />
        )}
        {state === ProposalState.Cancelled && (
          <Notice message="Người đề xuất đã hủy đề xuất này. Nó sẽ không bao giờ được thực thi." />
        )}
        {state === ProposalState.Vetoed && (
          <Notice message="Đủ số thành viên đã phủ quyết trong thời gian chờ. Đề xuất bị chặn vĩnh viễn." />
        )}
        {state === ProposalState.Approved && delay > 0 && (
          <div className="vote-actions">
            <Notice
              message={
                vote !== 1
                  ? "Đề xuất đã đủ phiếu. Chỉ thành viên đã đồng ý mới xếp hàng được."
                  : `Đề xuất đã đủ phiếu. Cần chờ ${formatDuration(delay)}: hãy xếp hàng để bắt đầu đếm ngược${recovering ? " (chủ ví bị thay có thể phủ quyết trong lúc chờ)" : policy.vetoThreshold ? " (thành viên có thể phủ quyết trong lúc chờ)" : ""}.`
              }
            />
            <button className="primary" disabled={busy || vote !== 1} onClick={queueIt}>
              Xếp hàng chờ thực thi
            </button>
          </div>
        )}
        {state === ProposalState.Queued && (
          <div className="vote-actions">
            <Notice
              message={
                !waitOver
                  ? `Đang chờ: chưa thể thực thi tới ${date(executableAt)}. ${policy.vetoThreshold ? "Mọi thành viên có thể phủ quyết lúc này. " : ownRecovery ? "Bạn có thể phủ quyết lúc này. " : ""}Ai không đồng ý còn có thể rời quỹ và nhận phần của mình.`
                  : vote !== 1
                    ? "Đã hết thời gian chờ. Chỉ thành viên đã đồng ý mới thực thi được."
                    : shortOfFunds
                      ? `Quỹ chỉ còn ${money(fund.balance)}, chưa đủ để chi. Góp thêm vào quỹ rồi thử lại.`
                      : changesRules(kind)
                        ? "Đã hết thời gian chờ. Khi thực thi, mọi đề xuất khác đang mở sẽ bị thay thế."
                        : "Đã hết thời gian chờ. Bạn đã đồng ý nên có thể thực thi một lần."
              }
            />
            {(policy.vetoThreshold > 0 || ownRecovery) && !waitOver && isMember && (
              <button className="secondary" disabled={busy || vetoedByMe} onClick={vetoIt}>
                {vetoedByMe ? "Bạn đã phủ quyết" : "Phủ quyết đề xuất"}
              </button>
            )}
            <button className="primary" disabled={executeBlocked || !waitOver} onClick={executeIt}>
              {spends ? "Thực thi khoản chi" : "Thực thi đề xuất"}
            </button>
          </div>
        )}
        {state === ProposalState.Approved && delay === 0 && (
          <div className="vote-actions">
            <Notice
              message={
                vote !== 1
                  ? "Đề xuất đã đủ phiếu. Chỉ thành viên đã bỏ phiếu đồng ý mới có thể thực thi."
                  : shortOfFunds
                    ? `Quỹ chỉ còn ${money(fund.balance)}, chưa đủ để chi. Góp thêm vào quỹ rồi thử lại.`
                    : changesRules(kind)
                      ? "Đề xuất đã đủ phiếu. Khi thực thi, mọi đề xuất khác đang mở sẽ bị thay thế."
                      : "Đề xuất đã đủ phiếu. Bạn đã đồng ý nên có thể thực thi một lần."
              }
            />
            <button className="primary" disabled={executeBlocked} onClick={executeIt}>
              {spends ? "Thực thi khoản chi" : "Thực thi đề xuất"}
            </button>
          </div>
        )}
        {canCancel && (
          <div className="button-row">
            <button className="text-button" disabled={busy} onClick={cancelIt}>
              Hủy đề xuất này (chỉ người đề xuất)
            </button>
          </div>
        )}
        {localDemo && (state === ProposalState.Active || state === ProposalState.Queued) && (
          <div className="demo-tools">
            <span>Công cụ trình bày (chỉ có trên Anvil cục bộ)</span>
            {state === ProposalState.Active && (
              <button
                className="text-button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const ok = await askConfirm({
                      title: "Tua thời gian tới sau hạn bỏ phiếu?",
                      message:
                        "Đồng hồ của blockchain cục bộ sẽ nhảy qua hạn của đề xuất này. Mọi đề xuất đang mở có hạn sớm hơn cũng sẽ hết hạn. Không thể làm điều này trên mạng thật.",
                      confirmLabel: "Tua thời gian",
                    });
                    if (!ok) return;
                    await skipPastDeadline(value.proposal.deadline);
                    setStatus("Đã tua thời gian. Đề xuất chưa đủ phiếu nên đã hết hạn.");
                  })
                }
              >
                ⏩ Tua tới sau hạn bỏ phiếu
              </button>
            )}
            {state === ProposalState.Queued && !waitOver && (
              <button
                className="text-button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await skipSeconds(Number(executableAt - chainNow) + 1);
                    setStatus("Đã tua thời gian tới hết thời gian chờ.");
                  })
                }
              >
                ⏩ Tua tới hết thời gian chờ
              </button>
            )}
          </div>
        )}
        <TxProgress stage={tx?.stage ?? null} label={tx?.label} />
        {status && <Notice message={status} kind="success" />}
        {error && <Notice message={error} kind="error" />}
      </section>
      <EvidencePanel fund={address} id={id} wallet={wallet} isMember={isMember} nameOf={nameOf} />
      <section className="card form-card">
        <h2>Phiếu của từng thành viên</h2>
        <p>Đọc trực tiếp từ contract và tự cập nhật. Phiếu đã bỏ không thể thay đổi.</p>
        <div className="member-list">
          {ballots.map((ballot) => (
            <div className="member-row" key={ballot.member}>
              <div>
                <strong>
                  {nameOf(ballot.member)}
                  {ballot.member.toLowerCase() === wallet.address.toLowerCase() && " (bạn)"}
                </strong>
                <small title={ballot.member}>{shortAddress(ballot.member)}</small>
              </div>
              <span
                className={`pill ${ballot.vote === 1 ? "green" : ballot.vote === 2 ? "red" : "gray"}`}
              >
                {ballot.vote === 1
                  ? "✓ Đồng ý"
                  : ballot.vote === 2
                    ? "✕ Từ chối"
                    : "○ Chưa bỏ phiếu"}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
