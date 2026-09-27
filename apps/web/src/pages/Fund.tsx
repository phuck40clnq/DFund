import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { getAddress, type Address } from "viem";
import { ExplorerLink, Notice } from "../ui";
import { api, type Draft } from "../api";
import {
  amount,
  explorer,
  fundAbi,
  localDemo,
  money,
  publicClient,
  readFund,
  readProposal,
  send,
  shortAddress,
  stateLabels,
  tokenAbi,
  validAddress,
  type EvmWallet,
} from "../chain";
import { ProposalPage } from "./Proposal";

type FundInfo = Awaited<ReturnType<typeof readFund>>;
type ProposalInfo = Awaited<ReturnType<typeof readProposal>>;
type FundCard = Draft & { fund_address: string };
const date = (seconds: bigint | number) => new Date(Number(seconds) * 1000).toLocaleString("vi-VN");

export function FundPage({ wallet }: { wallet: EvmWallet }) {
  const { address: rawAddress } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const address = rawAddress && validAddress(rawAddress) ? getAddress(rawAddress) : null;
  const [fund, setFund] = useState<FundInfo | null>(null);
  const [metadata, setMetadata] = useState<FundCard | null>(null);
  const [proposals, setProposals] = useState<{ id: bigint; value: ProposalInfo }[]>([]);
  const [deposit, setDeposit] = useState("");
  const [recipient, setRecipient] = useState("");
  const [proposalAmount, setProposalAmount] = useState("");
  const [description, setDescription] = useState("");
  const [walletBalance, setWalletBalance] = useState(0n);
  const [gasBalance, setGasBalance] = useState(0n);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [txHash, setTxHash] = useState("");
  const tab = searchParams.get("tab") ?? "overview";
  const refresh = useCallback(async () => {
    if (!address) return;
    const info = await readFund(address);
    setFund(info);
    const [balance, gas, list] = await Promise.all([
      publicClient.readContract({
        address: info.token,
        abi: tokenAbi,
        functionName: "balanceOf",
        args: [getAddress(wallet.address)],
      }),
      publicClient.getBalance({ address: getAddress(wallet.address) }),
      api<{ funds: FundCard[] }>("/funds"),
    ]);
    setWalletBalance(balance);
    setGasBalance(gas);
    setMetadata(
      list.funds.find((item) => item.fund_address.toLowerCase() === address.toLowerCase()) ?? null,
    );
    const start = info.proposalCount > 30n ? info.proposalCount - 30n : 0n;
    const ids = Array.from(
      { length: Number(info.proposalCount - start) },
      (_, index) => start + BigInt(index),
    );
    const values = await Promise.all(ids.map((id) => readProposal(address, id)));
    setProposals(ids.map((id, index) => ({ id, value: values[index] })).reverse());
  }, [address, wallet.address]);
  useEffect(() => {
    queueMicrotask(() => {
      refresh().catch((cause: Error) => setError(cause.message));
    });
  }, [refresh]);
  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setStatus("");
    setTxHash("");
    try {
      await work();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Giao dịch thất bại");
    } finally {
      setBusy(false);
    }
  }
  if (!address) return <Notice message="Địa chỉ quỹ không hợp lệ" kind="error" />;
  if (!fund)
    return error ? (
      <Notice message={error} kind="error" />
    ) : (
      <div>Đang đọc dữ liệu quỹ trên blockchain…</div>
    );
  const currentFund = fund;
  return (
    <>
      <div className="page-heading fund-heading">
        <div>
          <Link className="back-link" to="/">
            ← Quỹ của tôi
          </Link>
          <span className="eyebrow">
            QUỸ CỘNG ĐỒNG · {localDemo ? "ANVIL CỤC BỘ" : "BASE SEPOLIA"}
          </span>
          <h1>{fund.name}</h1>
          <p>{metadata?.description ?? "Dữ liệu quỹ được đọc trực tiếp từ blockchain."}</p>
          <div className="address-inline">
            <span className="address-chip" title={address}>
              Contract {shortAddress(address)}
              <button onClick={() => navigator.clipboard.writeText(address)}>Sao chép</button>
            </span>
            {explorer && (
              <ExplorerLink type="address" value={address}>
                Explorer
              </ExplorerLink>
            )}
          </div>
        </div>
        <button
          className="secondary"
          onClick={() => refresh().catch((cause: Error) => setError(cause.message))}
        >
          ↻ Làm mới
        </button>
      </div>
      <div className="stats">
        <div className="stat primary-stat">
          <span>Số dư quỹ trên chuỗi</span>
          <strong>{money(fund.balance)}</strong>
          <small>Test USD</small>
        </div>
        <div className="stat">
          <span>Quy tắc chi</span>
          <strong>
            {fund.threshold.toString()} / {fund.members.length}
          </strong>
          <small>phiếu đồng ý</small>
        </div>
        <div className="stat">
          <span>Đề xuất</span>
          <strong>{fund.proposalCount.toString()}</strong>
          <small>tổng cộng</small>
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="Thông tin quỹ">
        {[
          ["overview", "Tổng quan"],
          ["proposals", "Đề xuất"],
          ["members", "Thành viên"],
          ["history", "Lịch sử"],
          ["verify", "Xác minh"],
        ].map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? "selected" : ""}
            onClick={() => setSearchParams({ tab: value })}
          >
            {label}
          </button>
        ))}
      </div>
      {status && <Notice message={status} kind="success" />}
      {error && <Notice message={error} kind="error" />}
      {txHash && (
        <ExplorerLink type="tx" value={txHash}>
          {localDemo ? "Sao chép hash giao dịch" : "Xem giao dịch trên explorer"}
        </ExplorerLink>
      )}
      {tab === "overview" && (
        <div className="two-columns">
          <section className="card form-card">
            <h2>Góp vào quỹ</h2>
            <p>
              Ví của bạn: <strong>{money(walletBalance)}</strong> · Gas:{" "}
              {gasBalance === 0n ? "Chưa có ETH thử nghiệm" : "Đã có ETH"}
            </p>
            <label>
              Số tiền tUSD
              <input
                type="number"
                min="0.000001"
                step="0.000001"
                value={deposit}
                onChange={(event) => setDeposit(event.target.value)}
                placeholder="100"
              />
            </label>
            <button
              className="primary"
              disabled={busy || !deposit || gasBalance === 0n}
              onClick={() =>
                action(async () => {
                  const value = amount(deposit);
                  if (value <= 0n || value > walletBalance) throw new Error("Số dư tUSD không đủ");
                  const allowance = await publicClient.readContract({
                    address: currentFund.token,
                    abi: tokenAbi,
                    functionName: "allowance",
                    args: [getAddress(wallet.address), address],
                  });
                  if (allowance < value) {
                    setStatus("Đang chờ cấp quyền dùng token…");
                    const approval = await send(wallet, currentFund.token, tokenAbi, "approve", [
                      address,
                      value,
                    ]);
                    setTxHash(approval.hash);
                  }
                  setStatus("Đang chờ xác nhận góp tiền…");
                  const result = await send(wallet, address, fundAbi, "contribute", [value]);
                  setTxHash(result.hash);
                  setStatus("Đã góp tiền thành công.");
                  setDeposit("");
                })
              }
            >
              {busy ? "Đang xử lý…" : "Góp tiền"}
            </button>
            <div className="help-row">
              <button
                className="text-button"
                disabled={busy}
                onClick={() =>
                  action(async () => {
                    const result = await send(wallet, currentFund.token, tokenAbi, "mint", [
                      getAddress(wallet.address),
                      100n * 10n ** 6n,
                    ]);
                    setTxHash(result.hash);
                    setStatus("Đã nhận 100 tUSD thử nghiệm.");
                  })
                }
              >
                Nhận 100 tUSD thử nghiệm
              </button>
              {!localDemo && (
                <a
                  href="https://docs.base.org/base-chain/tools/network-faucets"
                  target="_blank"
                  rel="noreferrer"
                >
                  Cần ETH thử nghiệm? ↗
                </a>
              )}
            </div>
          </section>
          <section className="card form-card">
            <h2>Đề xuất gần đây</h2>
            {proposals.length ? (
              proposals.slice(0, 4).map(({ id, value }) => (
                <Link
                  className="proposal-row"
                  key={id.toString()}
                  to={`/fund/${address}/proposal/${id}`}
                >
                  <div>
                    <strong>{value.proposal.description}</strong>
                    <small>
                      {money(value.proposal.amount)} · {shortAddress(value.proposal.recipient)}
                    </small>
                  </div>
                  <span className="pill">{stateLabels[value.state]}</span>
                </Link>
              ))
            ) : (
              <p>Chưa có đề xuất nào. Hãy tạo khoản chi đầu tiên.</p>
            )}
            <button className="text-button" onClick={() => setSearchParams({ tab: "proposals" })}>
              Xem tất cả →
            </button>
          </section>
        </div>
      )}
      {tab === "proposals" && (
        <div className="two-columns">
          <section className="card form-card">
            <h2>Tạo đề xuất chi</h2>
            <label>
              Địa chỉ người nhận
              <input
                value={recipient}
                onChange={(event) => setRecipient(event.target.value)}
                placeholder="0x…"
              />
            </label>
            <label>
              Số tiền tUSD
              <input
                type="number"
                min="0.000001"
                step="0.000001"
                value={proposalAmount}
                onChange={(event) => setProposalAmount(event.target.value)}
              />
            </label>
            <label>
              Mô tả
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={280}
                rows={3}
                placeholder="Khoản chi này dùng để làm gì?"
              />
            </label>
            <Notice
              message={`Mọi thành viên sẽ có ${Number(fund.votingDuration) / 86400} ngày để bỏ phiếu. Bạn không tự nhận một phiếu khi tạo.`}
            />
            <button
              className="primary"
              disabled={busy}
              onClick={() =>
                action(async () => {
                  if (!validAddress(recipient)) throw new Error("Địa chỉ người nhận không hợp lệ");
                  if (!description.trim()) throw new Error("Cần mô tả khoản chi");
                  if (new TextEncoder().encode(description.trim()).length > 280)
                    throw new Error("Mô tả phải dài tối đa 280 byte UTF-8");
                  const value = amount(proposalAmount);
                  if (value <= 0n) throw new Error("Số tiền phải lớn hơn 0");
                  const result = await send(wallet, address, fundAbi, "createProposal", [
                    getAddress(recipient),
                    value,
                    description.trim(),
                  ]);
                  setTxHash(result.hash);
                  setStatus("Đã tạo đề xuất.");
                  setRecipient("");
                  setProposalAmount("");
                  setDescription("");
                })
              }
            >
              {busy ? "Đang xử lý…" : "Ký và tạo đề xuất"}
            </button>
          </section>
          <section className="card form-card">
            <h2>Tất cả đề xuất</h2>
            {proposals.length ? (
              proposals.map(({ id, value }) => (
                <Link
                  className="proposal-row"
                  key={id.toString()}
                  to={`/fund/${address}/proposal/${id}`}
                >
                  <div>
                    <strong>
                      #{id.toString()} · {value.proposal.description}
                    </strong>
                    <small>
                      {money(value.proposal.amount)} · hạn {date(value.proposal.deadline)}
                    </small>
                  </div>
                  <span className="pill">{stateLabels[value.state]}</span>
                </Link>
              ))
            ) : (
              <p>Chưa có đề xuất.</p>
            )}
          </section>
        </div>
      )}
      {tab === "members" && (
        <section className="card form-card">
          <h2>Thành viên và quy tắc</h2>
          <p>Danh sách thành viên cố định sau khi tạo quỹ. Mỗi địa chỉ có một phiếu.</p>
          <div className="member-list">
            {fund.members.map((member, index) => (
              <div className="member-row" key={member}>
                <strong>
                  {index + 1}. {shortAddress(member)}
                </strong>
                <div>
                  <button
                    className="text-button"
                    onClick={() => navigator.clipboard.writeText(member)}
                  >
                    Sao chép
                  </button>
                  <ExplorerLink type="address" value={member}>
                    Explorer
                  </ExplorerLink>
                </div>
              </div>
            ))}
          </div>
          <div className="review-grid">
            <span>Ngưỡng duyệt</span>
            <strong>
              {fund.threshold.toString()} / {fund.members.length}
            </strong>
            <span>Thời hạn</span>
            <strong>{Number(fund.votingDuration) / 86400} ngày</strong>
            <span>Token</span>
            <strong>
              <ExplorerLink type="address" value={fund.token}>
                tUSD
              </ExplorerLink>
            </strong>
          </div>
        </section>
      )}
      {tab === "history" && <History address={address} />}
      {tab === "verify" && (
        <section className="card form-card">
          <span className="eyebrow">XÁC MINH TRÊN CHUỖI</span>
          <h2>Đối chiếu dữ liệu quỹ</h2>
          <p>
            Các giá trị bên phải được đọc trực tiếp từ contract trên{" "}
            {localDemo ? "Anvil cục bộ" : "Base Sepolia"}.
          </p>
          <div className="review-grid">
            <span>Tên quỹ</span>
            <strong>
              {fund.name} {metadata && metadata.name !== fund.name && "⚠ Khác dữ liệu máy chủ"}
            </strong>
            <span>Thành viên</span>
            <strong>{fund.members.length}</strong>
            <span>Ngưỡng duyệt</span>
            <strong>
              {fund.threshold.toString()}{" "}
              {metadata &&
                metadata.threshold !== Number(fund.threshold) &&
                "⚠ Khác dữ liệu máy chủ"}
            </strong>
            <span>Số dư</span>
            <strong>{money(fund.balance)}</strong>
            <span>Địa chỉ contract</span>
            <strong>
              <span className="address-chip" title={address}>
                {shortAddress(address)}
                <button onClick={() => navigator.clipboard.writeText(address)}>Sao chép</button>
              </span>
            </strong>
          </div>
          {explorer && (
            <ExplorerLink type="address" value={address}>
              Kiểm tra trên explorer
            </ExplorerLink>
          )}
        </section>
      )}
    </>
  );
}

function History({ address }: { address: Address }) {
  type Event = {
    event_name: string;
    transaction_hash: string;
    block_number: string;
    args: Record<string, string | boolean>;
  };
  const [items, setItems] = useState<Event[]>([]);
  const [syncedTo, setSyncedTo] = useState<string | null>(null);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    const result = await api<{ events: Event[]; syncedToBlock: string | null }>(
      `/funds/${address}/history`,
    );
    setItems(result.events);
    setSyncedTo(result.syncedToBlock);
  }, [address]);
  useEffect(() => {
    queueMicrotask(() => {
      refresh().catch((cause: Error) => setError(cause.message));
    });
  }, [refresh]);
  const labels: Record<string, string> = {
    Contribution: "Đóng góp",
    ProposalCreated: "Tạo đề xuất",
    VoteCast: "Bỏ phiếu",
    ProposalExecuted: "Chi tiền",
  };
  return (
    <section className="card form-card">
      <div className="section-title">
        <h2>Lịch sử trên blockchain</h2>
        <button
          className="text-button"
          onClick={() => refresh().catch((cause: Error) => setError(cause.message))}
        >
          ↻ Làm mới
        </button>
      </div>
      <p>
        Dữ liệu được đồng bộ tới block {syncedTo ?? "đang chờ"};{" "}
        {localDemo
          ? "hash giao dịch có thể đối chiếu với nút Anvil."
          : "mở giao dịch để kiểm tra trực tiếp."}
      </p>
      {error && <Notice message={error} kind="error" />}
      {items.length ? (
        items.map((item, index) => (
          <div className="history-row" key={`${item.transaction_hash}-${index}`}>
            <span className="history-dot" />
            <div>
              <strong>{labels[item.event_name] ?? item.event_name}</strong>
              <small>
                Block #{item.block_number}
                {item.args.amount ? ` · ${money(BigInt(item.args.amount))}` : ""}
              </small>
            </div>
            <ExplorerLink type="tx" value={item.transaction_hash}>
              {localDemo ? "Sao chép hash" : "Xem giao dịch"}
            </ExplorerLink>
          </div>
        ))
      ) : (
        <p>Chưa có hoạt động nào hoặc đang đồng bộ lịch sử.</p>
      )}
    </section>
  );
}

export { ProposalPage };
