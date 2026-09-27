import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getAddress } from "viem";
import { ExplorerLink, Notice } from "../ui";
import {
  fundAbi,
  localDemo,
  money,
  publicClient,
  readFund,
  readProposal,
  send,
  shortAddress,
  stateLabels,
  validAddress,
  type EvmWallet,
} from "../chain";

type ProposalInfo = Awaited<ReturnType<typeof readProposal>>;
type FundInfo = Awaited<ReturnType<typeof readFund>>;
const date = (seconds: bigint | number) => new Date(Number(seconds) * 1000).toLocaleString("vi-VN");

export function ProposalPage({ wallet }: { wallet: EvmWallet }) {
  const { address: rawAddress, id: rawId } = useParams();
  const address = rawAddress && validAddress(rawAddress) ? getAddress(rawAddress) : null;
  const id = rawId && /^\d+$/.test(rawId) ? BigInt(rawId) : null;
  const [value, setValue] = useState<ProposalInfo | null>(null);
  const [fund, setFund] = useState<FundInfo | null>(null);
  const [vote, setVote] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [hash, setHash] = useState("");
  const refresh = useCallback(async () => {
    if (!address || id === null) return;
    const [proposal, info, currentVote] = await Promise.all([
      readProposal(address, id),
      readFund(address),
      publicClient.readContract({
        address,
        abi: fundAbi,
        functionName: "votes",
        args: [id, getAddress(wallet.address)],
      }),
    ]);
    setValue(proposal);
    setFund(info);
    setVote(Number(currentVote));
  }, [address, id, wallet.address]);
  useEffect(() => {
    queueMicrotask(() => {
      refresh().catch((cause: Error) => setError(cause.message));
    });
  }, [refresh]);
  async function transact(functionName: "vote" | "execute", args: readonly unknown[]) {
    if (!address) return;
    setBusy(true);
    setError("");
    setStatus("Đang chờ chữ ký và xác nhận…");
    try {
      const result = await send(wallet, address, fundAbi, functionName, args);
      setHash(result.hash);
      setStatus("Giao dịch đã được xác nhận.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Giao dịch thất bại");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }
  if (!address || id === null) return <Notice message="Đề xuất không hợp lệ" kind="error" />;
  if (!value || !fund)
    return error ? <Notice message={error} kind="error" /> : <div>Đang tải đề xuất…</div>;
  return (
    <div className="narrow">
      <Link className="back-link" to={`/fund/${address}?tab=proposals`}>
        ← Trở lại đề xuất
      </Link>
      <section className="card proposal-detail">
        <div className="section-title">
          <span className="eyebrow">ĐỀ XUẤT #{id.toString()}</span>
          <span className="pill">{stateLabels[value.state]}</span>
        </div>
        <h1>{value.proposal.description}</h1>
        <div className="detail-amount">{money(value.proposal.amount)}</div>
        <div className="review-grid">
          <span>Người nhận</span>
          <strong>
            <ExplorerLink type="address" value={value.proposal.recipient}>
              {value.proposal.recipient}
            </ExplorerLink>
          </strong>
          <span>Người đề xuất</span>
          <strong>{shortAddress(value.proposal.proposer)}</strong>
          <span>Hạn bỏ phiếu</span>
          <strong>{date(value.proposal.deadline)}</strong>
          <span>Đồng ý</span>
          <strong>
            {value.proposal.approvals} / {fund.threshold.toString()}
          </strong>
          <span>Từ chối</span>
          <strong>{value.proposal.rejections}</strong>
          <span>Phiếu của bạn</span>
          <strong>{vote === 1 ? "Đồng ý" : vote === 2 ? "Từ chối" : "Chưa bỏ phiếu"}</strong>
        </div>
        {value.state === 0 && vote === 0 && (
          <div className="vote-actions">
            <Notice message="Bạn chỉ được bỏ một phiếu và không thể đổi sau khi ký." />
            <button
              className="primary"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Đồng ý khoản chi này? Phiếu không thể thay đổi."))
                  transact("vote", [id, true]);
              }}
            >
              Đồng ý
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Từ chối khoản chi này? Phiếu không thể thay đổi."))
                  transact("vote", [id, false]);
              }}
            >
              Từ chối
            </button>
          </div>
        )}
        {value.state === 1 && (
          <div className="vote-actions">
            <Notice
              message={
                vote !== 1
                  ? "Đề xuất đã đủ phiếu. Chỉ thành viên đã bỏ phiếu đồng ý mới có thể thực thi."
                  : fund.balance < value.proposal.amount
                    ? "Quỹ chưa đủ số dư để chi. Có thể góp thêm rồi thử lại."
                    : "Đề xuất đã đủ phiếu. Bạn đã đồng ý nên có thể thực thi một lần."
              }
            />
            <button
              className="primary"
              disabled={busy || vote !== 1 || fund.balance < value.proposal.amount}
              onClick={() => {
                if (
                  window.confirm(
                    `Chi ${money(value.proposal.amount)} tới ${value.proposal.recipient}?`,
                  )
                )
                  transact("execute", [id]);
              }}
            >
              Thực thi khoản chi
            </button>
          </div>
        )}
        {status && <Notice message={status} kind="success" />}
        {error && <Notice message={error} kind="error" />}
        {hash && (
          <ExplorerLink type="tx" value={hash}>
            {localDemo ? "Sao chép hash giao dịch" : "Xem giao dịch"}
          </ExplorerLink>
        )}
      </section>
    </div>
  );
}
