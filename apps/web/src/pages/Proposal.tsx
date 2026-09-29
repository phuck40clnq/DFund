import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getAddress } from "viem";
import { ExplorerLink, Notice, TxProgress } from "../ui";
import { fetchMemberNames } from "../api";
import { askConfirm } from "../confirm";
import { useAutoRefresh } from "../hooks";
import { changesRules, proposalSummary, statePills } from "../proposalText";
import {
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
  skipPastDeadline,
  stateLabels,
  validAddress,
  type EvmWallet,
  type TxStage,
} from "../chain";

type ProposalInfo = Awaited<ReturnType<typeof readProposal>>;
type FundInfo = Awaited<ReturnType<typeof readFund>>;
const date = (seconds: bigint | number) => new Date(Number(seconds) * 1000).toLocaleString("vi-VN");

/** Measured against the chain's clock, which the demo can move forward. */
function remaining(deadline: bigint, now: bigint) {
  const seconds = Number(deadline - now);
  if (seconds <= 0) return "đã hết hạn";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `còn ${days} ngày ${hours} giờ`;
  if (hours) return `còn ${hours} giờ ${minutes} phút`;
  return `còn ${Math.max(minutes, 1)} phút`;
}

export function ProposalPage({ wallet }: { wallet: EvmWallet }) {
  const { address: rawAddress, id: rawId } = useParams();
  const address = rawAddress && validAddress(rawAddress) ? getAddress(rawAddress) : null;
  const id = rawId && /^\d+$/.test(rawId) ? BigInt(rawId) : null;
  const [value, setValue] = useState<ProposalInfo | null>(null);
  const [fund, setFund] = useState<FundInfo | null>(null);
  const [ballots, setBallots] = useState<{ member: string; vote: number }[]>([]);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [chainNow, setChainNow] = useState(0n);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [tx, setTx] = useState<{ label: string; stage: TxStage } | null>(null);
  const txFailed = useRef(false);
  const refresh = useCallback(async () => {
    if (!address || id === null) return;
    const [proposal, info, memberNames, block] = await Promise.all([
      readProposal(address, id),
      readFund(address),
      fetchMemberNames(address).catch(() => new Map<string, string>()),
      publicClient.getBlock({ blockTag: "latest" }),
    ]);
    setValue(proposal);
    setFund(info);
    setNames(memberNames);
    setChainNow(block.timestamp);
    setBallots(await readVotes(address, id, info.members));
  }, [address, id]);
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
  function transact(label: string, functionName: "vote" | "execute", args: readonly unknown[]) {
    if (!address) return Promise.resolve();
    return send(wallet, address, fundAbi, functionName, args, (stage) => {
      if (stage.step === "failed") txFailed.current = true;
      setTx({ label, stage });
    }).then(() => undefined);
  }
  if (!address || id === null) return <Notice message="Đề xuất không hợp lệ" kind="error" />;
  if (!value || !fund)
    return error ? <Notice message={error} kind="error" /> : <div>Đang tải đề xuất…</div>;
  const threshold = Number(fund.threshold);
  const approvals = value.proposal.approvals;
  const kind = value.proposal.kind;
  const summary = proposalSummary(value.proposal, nameOf);
  const spends = kind === Kind.Spend;
  const detailRows: [string, string][] = spends
    ? [
        ["Số tiền", money(value.proposal.amount)],
        ["Người nhận", nameOf(value.proposal.recipient)],
      ]
    : [["Nội dung", summary]];
  const castVote = (approve: boolean) =>
    run(async () => {
      const ok = await askConfirm({
        title: approve ? "Đồng ý đề xuất này?" : "Từ chối đề xuất này?",
        rows: [
          ["Đề xuất", `#${id} · ${kindLabels[kind]} · ${value.proposal.description}`],
          ...detailRows,
          ["Phiếu của bạn", approve ? "✓ Đồng ý" : "✕ Từ chối"],
        ],
        message: "Mỗi thành viên chỉ có một phiếu và không thể đổi sau khi ký.",
        confirmLabel: approve ? "Ký phiếu đồng ý" : "Ký phiếu từ chối",
        tone: approve ? "primary" : "danger",
      });
      if (!ok) return;
      await transact(approve ? "Bỏ phiếu đồng ý" : "Bỏ phiếu từ chối", "vote", [id, approve]);
      setStatus("Phiếu của bạn đã được ghi trên blockchain.");
    });
  return (
    <div className="narrow">
      <Link className="back-link" to={`/fund/${address}?tab=proposals`}>
        ← Trở lại đề xuất
      </Link>
      <section className="card proposal-detail">
        <div className="section-title">
          <span className="eyebrow">ĐỀ XUẤT #{id.toString()}</span>
          <span className={`pill ${statePills[value.state] ?? ""}`}>
            {stateLabels[value.state]}
          </span>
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
          aria-label={`${approvals} trên ${threshold} phiếu đồng ý cần thiết`}
        >
          <div className="vote-meter-bar">
            <span style={{ width: `${Math.min(100, (approvals / threshold) * 100)}%` }} />
          </div>
          <small>
            {approvals} / {threshold} phiếu đồng ý cần thiết · {value.proposal.rejections} từ chối
          </small>
        </div>
        <div className="review-grid">
          {kind !== Kind.SetThreshold && (
            <>
              <span>{spends ? "Người nhận" : "Thành viên"}</span>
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
            {value.state === 0 &&
              chainNow > 0n &&
              ` · ${remaining(value.proposal.deadline, chainNow)}`}
          </strong>
          <span>Phiếu của bạn</span>
          <strong>{vote === 1 ? "Đồng ý" : vote === 2 ? "Từ chối" : "Chưa bỏ phiếu"}</strong>
        </div>
        {value.state === 0 && vote === 0 && (
          <div className="vote-actions">
            <Notice message="Bạn chỉ được bỏ một phiếu và không thể đổi sau khi ký." />
            <button className="primary" disabled={busy} onClick={() => castVote(true)}>
              Đồng ý
            </button>
            <button className="secondary" disabled={busy} onClick={() => castVote(false)}>
              Từ chối
            </button>
          </div>
        )}
        {value.state === 0 && vote !== 0 && (
          <Notice message="Bạn đã bỏ phiếu. Trang tự cập nhật khi các thành viên khác bỏ phiếu." />
        )}
        {value.state === 5 && (
          <Notice message="Luật quỹ (thành viên hoặc ngưỡng duyệt) đã đổi sau khi đề xuất này được tạo, nên phiếu cũ không còn giá trị. Hãy tạo đề xuất mới nếu vẫn cần." />
        )}
        {value.state === 1 && (
          <div className="vote-actions">
            <Notice
              message={
                vote !== 1
                  ? "Đề xuất đã đủ phiếu. Chỉ thành viên đã bỏ phiếu đồng ý mới có thể thực thi."
                  : spends && fund.balance < value.proposal.amount
                    ? `Quỹ chỉ còn ${money(fund.balance)}, chưa đủ để chi. Góp thêm vào quỹ rồi thử lại.`
                    : changesRules(kind)
                      ? "Đề xuất đã đủ phiếu. Khi thực thi, mọi đề xuất khác đang mở sẽ bị thay thế."
                      : "Đề xuất đã đủ phiếu. Bạn đã đồng ý nên có thể thực thi một lần."
              }
            />
            <button
              className="primary"
              disabled={busy || vote !== 1 || (spends && fund.balance < value.proposal.amount)}
              onClick={() =>
                run(async () => {
                  const ok = await askConfirm({
                    title: spends ? "Thực thi khoản chi" : `Thực thi: ${kindLabels[kind]}`,
                    rows: spends
                      ? [
                          ["Quỹ", fund.name],
                          ["Số tiền", money(value.proposal.amount)],
                          [
                            "Người nhận",
                            `${nameOf(value.proposal.recipient)} · ${value.proposal.recipient}`,
                          ],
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
                })
              }
            >
              {spends ? "Thực thi khoản chi" : "Thực thi đề xuất"}
            </button>
          </div>
        )}
        {value.state === 0 && localDemo && (
          <div className="demo-tools">
            <span>Công cụ trình bày (chỉ có trên Anvil cục bộ)</span>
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
          </div>
        )}
        <TxProgress stage={tx?.stage ?? null} label={tx?.label} />
        {status && <Notice message={status} kind="success" />}
        {error && <Notice message={error} kind="error" />}
      </section>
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
