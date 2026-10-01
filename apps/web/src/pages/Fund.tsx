import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { getAddress, type Address } from "viem";
import {
  ProposalState,
  describePolicy,
  fitPolicy,
  formatDuration,
  isValidThreshold,
  minThreshold,
  packPolicy,
  policyError,
  RECOVERY_DELAY,
  requiredApprovals,
  samePolicy,
  type FundPolicy,
} from "@dfund/shared";
import { PolicyEditor } from "../components/PolicyEditor";
import { ReportTab } from "../components/Report";
import { CopyButton, ExplorerLink, Notice, TxProgress } from "../ui";
import { askConfirm } from "../confirm";
import { useAutoRefresh } from "../hooks";
import { api, fetchMemberNames, type Draft } from "../api";
import {
  amount,
  explorer,
  fundAbi,
  Kind,
  kindLabels,
  localDemo,
  money,
  publicClient,
  readContributions,
  readFund,
  readProposal,
  readShare,
  send,
  shortAddress,
  stateLabels,
  tokenAbi,
  validAddress,
  type EvmWallet,
  type TxStage,
} from "../chain";
import { changesRules, proposalSummary, statePills } from "../proposalText";
import { ProposalPage } from "./Proposal";

type FundInfo = Awaited<ReturnType<typeof readFund>>;
type ProposalInfo = Awaited<ReturnType<typeof readProposal>>;
type FundCard = Draft & { fund_address: string };
const date = (seconds: bigint | number) => new Date(Number(seconds) * 1000).toLocaleString("vi-VN");
const OTHER_RECIPIENT = "other";

export function FundPage({ wallet }: { wallet: EvmWallet }) {
  const { address: rawAddress } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const address = rawAddress && validAddress(rawAddress) ? getAddress(rawAddress) : null;
  const [fund, setFund] = useState<FundInfo | null>(null);
  const [metadata, setMetadata] = useState<FundCard | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [contributions, setContributions] = useState<Map<string, bigint>>(new Map());
  const [proposals, setProposals] = useState<{ id: bigint; value: ProposalInfo }[]>([]);
  const [deposit, setDeposit] = useState("");
  const [recipientChoice, setRecipientChoice] = useState("");
  const [customRecipient, setCustomRecipient] = useState("");
  const [proposalAmount, setProposalAmount] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<number>(Kind.Spend);
  const [memberChoice, setMemberChoice] = useState("");
  const [newMember, setNewMember] = useState("");
  const [newThreshold, setNewThreshold] = useState("");
  const [newPolicy, setNewPolicy] = useState<FundPolicy | null>(null);
  const [myShare, setMyShare] = useState(0n);
  const [walletBalance, setWalletBalance] = useState(0n);
  const [gasBalance, setGasBalance] = useState(0n);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [tx, setTx] = useState<{ label: string; stage: TxStage } | null>(null);
  const txFailed = useRef(false);
  const track = (label: string) => (stage: TxStage) => {
    if (stage.step === "failed") txFailed.current = true;
    setTx({ label, stage });
  };
  const [readAt, setReadAt] = useState<Date | null>(null);
  const tab = searchParams.get("tab") ?? "overview";
  const refresh = useCallback(async () => {
    if (!address) return;
    const info = await readFund(address);
    setFund(info);
    const [balance, gas, list, memberNames, totals, share] = await Promise.all([
      publicClient.readContract({
        address: info.token,
        abi: tokenAbi,
        functionName: "balanceOf",
        args: [getAddress(wallet.address)],
      }),
      publicClient.getBalance({ address: getAddress(wallet.address) }),
      api<{ funds: FundCard[] }>("/funds"),
      fetchMemberNames(address).catch(() => new Map<string, string>()),
      readContributions(address, info.members),
      info.members.some((member) => member.toLowerCase() === wallet.address.toLowerCase())
        ? readShare(address, getAddress(wallet.address))
        : Promise.resolve(0n),
    ]);
    setMyShare(share);
    setWalletBalance(balance);
    setGasBalance(gas);
    setNames(memberNames);
    setContributions(totals);
    setMetadata(
      list.funds.find((item) => item.fund_address.toLowerCase() === address.toLowerCase()) ?? null,
    );
    const start = info.proposalCount > 30n ? info.proposalCount - 30n : 0n;
    const ids = Array.from(
      { length: Number(info.proposalCount - start) },
      (_, index) => start + BigInt(index),
    );
    const values = await Promise.all(ids.map((id) => readProposal(address, id)));
    setProposals(ids.map((id, index) => ({ id, value: values[index]! })).reverse());
    setReadAt(new Date());
  }, [address, wallet.address]);
  useEffect(() => {
    queueMicrotask(() => {
      refresh().catch((cause: Error) => setError(cause.message));
    });
  }, [refresh]);
  useAutoRefresh(refresh, busy, localDemo ? 5000 : 15000);
  async function action(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    setStatus("");
    setTx(null);
    txFailed.current = false;
    try {
      await work();
      await refresh();
    } catch (cause) {
      // A failed transaction already explains itself inside the progress panel.
      if (!txFailed.current)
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
  const nameOf = (member: string) =>
    names.get(member.toLowerCase()) ??
    (member.toLowerCase() === wallet.address.toLowerCase() ? "Bạn" : shortAddress(member));
  const myContribution = contributions.get(wallet.address.toLowerCase()) ?? 0n;
  // Open items: still being voted on, or approved and waiting to be queued or executed.
  const pendingCount = proposals.filter(({ value }) =>
    [ProposalState.Active, ProposalState.Approved, ProposalState.Queued].some(
      (open) => open === value.state,
    ),
  ).length;
  const serverMembers = [...names.keys()].sort();
  const chainMembers = fund.members.map((member) => member.toLowerCase()).sort();
  const membersMatch =
    serverMembers.length === 0 ||
    (serverMembers.length === chainMembers.length &&
      serverMembers.every((member, index) => member === chainMembers[index]));
  const recipient = recipientChoice === OTHER_RECIPIENT ? customRecipient.trim() : recipientChoice;
  const isMember = fund.members.some(
    (member) => member.toLowerCase() === wallet.address.toLowerCase(),
  );
  const memberCount = fund.members.length;

  /** Turns the form into the contract's (target, value) and the rows the confirm dialog shows. */
  function buildProposal(): { target: Address; value: bigint; rows: [string, string][] } {
    switch (kind) {
      case Kind.AddMember: {
        if (!validAddress(newMember.trim()))
          throw new Error("Nhập địa chỉ ví hợp lệ của thành viên mới");
        const target = getAddress(newMember.trim());
        if (currentFund.members.some((member) => member.toLowerCase() === target.toLowerCase()))
          throw new Error("Địa chỉ này đã là thành viên của quỹ");
        if (memberCount >= 20) throw new Error("Quỹ đã đạt tối đa 20 thành viên");
        return { target, value: 0n, rows: [["Thêm thành viên", `${nameOf(target)} · ${target}`]] };
      }
      case Kind.RemoveMember: {
        if (!validAddress(memberChoice)) throw new Error("Chọn thành viên cần loại");
        if (memberCount <= 1) throw new Error("Không thể loại thành viên cuối cùng");
        const target = getAddress(memberChoice);
        return {
          target,
          value: 0n,
          rows: [
            ["Loại thành viên", `${nameOf(target)} · ${target}`],
            ["Họ được hoàn", "phần số dư quỹ theo tỷ lệ số tiền đã góp"],
          ],
        };
      }
      case Kind.SetThreshold: {
        const value = Number(newThreshold);
        if (!isValidThreshold(value, memberCount))
          throw new Error(
            `Ngưỡng phải từ ${minThreshold(memberCount)} đến ${memberCount} phiếu (đa số của ${memberCount} thành viên)`,
          );
        if (BigInt(value) === currentFund.threshold) throw new Error("Đây đang là ngưỡng hiện tại");
        return {
          target: "0x0000000000000000000000000000000000000000",
          value: BigInt(value),
          rows: [["Ngưỡng mới", `${value} / ${memberCount} phiếu`]],
        };
      }
      case Kind.ReplaceMember: {
        if (!validAddress(memberChoice)) throw new Error("Chọn thành viên cần thay ví");
        if (!validAddress(newMember.trim())) throw new Error("Nhập địa chỉ ví mới hợp lệ");
        if (memberCount < 3)
          throw new Error("Thay ví cần ít nhất 3 thành viên (hai người còn lại đồng ý)");
        const old = getAddress(memberChoice);
        const fresh = getAddress(newMember.trim());
        if (currentFund.members.some((member) => member.toLowerCase() === fresh.toLowerCase()))
          throw new Error("Ví mới đã là thành viên của quỹ");
        return {
          target: old,
          value: BigInt(fresh),
          rows: [
            ["Ví cũ (mất khóa)", `${nameOf(old)} · ${old}`],
            ["Ví mới", fresh],
            ["Phần góp của họ", "chuyển sang ví mới, số dư quỹ không đổi"],
            [
              "Thời gian chờ",
              formatDuration(Math.max(currentFund.policy.timelock, RECOVERY_DELAY)),
            ],
          ],
        };
      }
      case Kind.SetPolicy: {
        const next = fitPolicy(
          newPolicy ?? currentFund.policy,
          memberCount,
          Number(currentFund.threshold),
        );
        const problem = policyError(next);
        if (problem) throw new Error(problem);
        if (samePolicy(next, currentFund.policy))
          throw new Error("Đây đang là chính sách hiện tại. Hãy chỉnh ít nhất một mục.");
        return {
          target: "0x0000000000000000000000000000000000000000",
          value: packPolicy(next),
          rows: describePolicy(next, memberCount, Number(currentFund.threshold)).map(
            (line, index): [string, string] => [index === 0 ? "Chính sách mới" : "", line],
          ),
        };
      }
      default: {
        if (!validAddress(recipient)) throw new Error("Hãy chọn hoặc nhập người nhận hợp lệ");
        if (recipient.toLowerCase() === address!.toLowerCase())
          throw new Error("Người nhận không thể là chính địa chỉ quỹ");
        const value = amount(proposalAmount);
        return {
          target: getAddress(recipient),
          value,
          rows: [
            ["Số tiền", money(value)],
            ["Người nhận", `${nameOf(recipient)} · ${getAddress(recipient)}`],
          ],
        };
      }
    }
  }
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
              <CopyButton value={address} className="" />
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
          ↻ Đọc lại từ blockchain
        </button>
      </div>
      <div className="stats">
        <div className="stat primary-stat">
          <span>Số dư quỹ trên chuỗi</span>
          <strong>{money(fund.balance)}</strong>
          <small>Bạn đã góp {money(myContribution)}</small>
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
          <small>{pendingCount} đang mở</small>
        </div>
      </div>
      <div className="tabs" role="tablist" aria-label="Thông tin quỹ">
        {[
          ["overview", "Tổng quan"],
          ["proposals", "Đề xuất"],
          ["members", "Thành viên"],
          ["history", "Lịch sử"],
          ["report", "Báo cáo"],
          ["verify", "Xác minh"],
        ].map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={tab === value}
            className={tab === value ? "selected" : ""}
            onClick={() => setSearchParams({ tab: value! })}
          >
            {label}
          </button>
        ))}
      </div>
      {status && <Notice message={status} kind="success" />}
      {error && <Notice message={error} kind="error" />}
      <TxProgress stage={tx?.stage ?? null} label={tx?.label} />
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
                inputMode="decimal"
                value={deposit}
                onChange={(event) => setDeposit(event.target.value)}
                placeholder="100"
              />
            </label>
            <small className="field-help">
              Lần đầu góp cần 2 giao dịch: cấp quyền cho quỹ dùng token (approve), rồi chuyển token
              vào quỹ.
            </small>
            <button
              className="primary"
              disabled={busy || !deposit || gasBalance === 0n}
              onClick={() =>
                action(async () => {
                  const value = amount(deposit);
                  if (value > walletBalance)
                    throw new Error(
                      `Ví chỉ có ${money(walletBalance)}. Bấm "Nhận 100 tUSD thử nghiệm" để có thêm.`,
                    );
                  const allowance = await publicClient.readContract({
                    address: currentFund.token,
                    abi: tokenAbi,
                    functionName: "allowance",
                    args: [getAddress(wallet.address), address],
                  });
                  const needsApproval = allowance < value;
                  const ok = await askConfirm({
                    title: `Góp ${money(value)} vào quỹ`,
                    rows: [
                      ["Quỹ", currentFund.name],
                      ["Số tiền", money(value)],
                      ["Ví còn lại", money(walletBalance - value)],
                      ["Số giao dịch", needsApproval ? "2 (cấp quyền + góp)" : "1"],
                    ],
                    message:
                      "Token chuyển vào contract của quỹ và chỉ ra khỏi quỹ khi một đề xuất đủ phiếu.",
                    confirmLabel: needsApproval ? "Cấp quyền và góp" : "Ký và góp",
                  });
                  if (!ok) return;
                  if (needsApproval) {
                    await send(
                      wallet,
                      currentFund.token,
                      tokenAbi,
                      "approve",
                      [address, value],
                      track("Bước 1/2 · Cấp quyền dùng token"),
                    );
                  }
                  await send(
                    wallet,
                    address,
                    fundAbi,
                    "contribute",
                    [value],
                    track(needsApproval ? "Bước 2/2 · Góp vào quỹ" : "Góp vào quỹ"),
                  );
                  setStatus(`Đã góp ${money(value)} vào quỹ.`);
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
                    await send(
                      wallet,
                      currentFund.token,
                      tokenAbi,
                      "mint",
                      [getAddress(wallet.address), 100n * 10n ** 6n],
                      track("Nhận tUSD thử nghiệm"),
                    );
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
                <ProposalRow key={id.toString()} fund={address} id={id} value={value}>
                  {proposalSummary(value.proposal, nameOf)}
                </ProposalRow>
              ))
            ) : (
              <p>Chưa có đề xuất nào. Hãy tạo đề xuất đầu tiên.</p>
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
            <h2>Tạo đề xuất</h2>
            {!isMember && (
              <Notice message="Bạn không còn là thành viên của quỹ này nên chỉ xem được." />
            )}
            <label>
              Loại đề xuất
              <select value={kind} onChange={(event) => setKind(Number(event.target.value))}>
                <option value={Kind.Spend}>Chi tiền cho một người</option>
                <option value={Kind.AddMember}>Thêm thành viên</option>
                <option value={Kind.RemoveMember}>Loại thành viên</option>
                <option value={Kind.SetThreshold}>Đổi ngưỡng duyệt</option>
                <option value={Kind.ReplaceMember}>
                  Thay ví thành viên (mất khóa, đổi sang ví mới)
                </option>
                <option value={Kind.SetPolicy}>
                  Đổi chính sách duyệt chi (tầng, thời gian chờ, phủ quyết)
                </option>
              </select>
            </label>
            {kind === Kind.Spend && (
              <>
                <label>
                  Người nhận
                  <select
                    value={recipientChoice}
                    onChange={(event) => setRecipientChoice(event.target.value)}
                  >
                    <option value="">Chọn người nhận…</option>
                    {fund.members.map((member) => (
                      <option key={member} value={member}>
                        {nameOf(member)} · {shortAddress(member)}
                      </option>
                    ))}
                    <option value={OTHER_RECIPIENT}>Địa chỉ khác…</option>
                  </select>
                </label>
                {recipientChoice === OTHER_RECIPIENT && (
                  <label>
                    Địa chỉ ví người nhận
                    <input
                      value={customRecipient}
                      onChange={(event) => setCustomRecipient(event.target.value)}
                      placeholder="0x…"
                    />
                  </label>
                )}
                <label>
                  Số tiền tUSD
                  <input
                    inputMode="decimal"
                    value={proposalAmount}
                    onChange={(event) => setProposalAmount(event.target.value)}
                  />
                </label>
              </>
            )}
            {kind === Kind.AddMember && (
              <label>
                Địa chỉ ví thành viên mới
                <input
                  value={newMember}
                  onChange={(event) => setNewMember(event.target.value)}
                  placeholder="0x…"
                />
                <small className="field-help">
                  Người này trở thành thành viên ngay khi đề xuất được thực thi, không cần lời mời.
                  Quỹ tối đa 20 thành viên.
                </small>
              </label>
            )}
            {kind === Kind.RemoveMember && (
              <label>
                Thành viên cần loại
                <select
                  value={memberChoice}
                  onChange={(event) => setMemberChoice(event.target.value)}
                >
                  <option value="">Chọn thành viên…</option>
                  {fund.members.map((member) => (
                    <option key={member} value={member}>
                      {nameOf(member)} · {shortAddress(member)}
                    </option>
                  ))}
                </select>
                <small className="field-help">
                  Người bị loại luôn nhận lại phần của mình. Đa số không thể giữ tiền của họ.
                </small>
              </label>
            )}
            {kind === Kind.ReplaceMember && (
              <>
                <label>
                  Thành viên mất ví
                  <select
                    value={memberChoice}
                    onChange={(event) => setMemberChoice(event.target.value)}
                  >
                    <option value="">Chọn thành viên…</option>
                    {fund.members.map((member) => (
                      <option key={member} value={member}>
                        {nameOf(member)} · {shortAddress(member)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Địa chỉ ví mới của họ
                  <input
                    value={newMember}
                    onChange={(event) => setNewMember(event.target.value)}
                    placeholder="0x…"
                  />
                  <small className="field-help">
                    Cần mọi thành viên còn lại đồng ý và luôn chờ ít nhất{" "}
                    {formatDuration(Math.max(fund.policy.timelock, RECOVERY_DELAY))}; chủ ví cũ phủ
                    quyết một mình là chặn được. Quỹ cần ít nhất 3 thành viên.
                  </small>
                </label>
              </>
            )}
            {kind === Kind.SetThreshold && (
              <label>
                Số phiếu đồng ý cần có
                <input
                  inputMode="numeric"
                  value={newThreshold}
                  onChange={(event) => setNewThreshold(event.target.value)}
                  placeholder={`${minThreshold(memberCount)}–${memberCount}`}
                />
                <small className="field-help">
                  Hiện là {fund.threshold.toString()} / {memberCount}. Phải là đa số của số thành
                  viên.
                </small>
              </label>
            )}
            {kind === Kind.SetPolicy && (
              <PolicyEditor
                value={fitPolicy(newPolicy ?? fund.policy, memberCount, Number(fund.threshold))}
                onChange={setNewPolicy}
                members={memberCount}
                threshold={Number(fund.threshold)}
                disabled={busy}
              />
            )}
            <label>
              Mô tả
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={280}
                rows={3}
                placeholder="Đề xuất này để làm gì?"
              />
            </label>
            <Notice
              message={
                changesRules(kind)
                  ? `Khi được thực thi, luật quỹ đổi nên mọi đề xuất khác đang mở sẽ bị thay thế và phải bỏ phiếu lại. Mọi thành viên có ${formatDuration(Number(fund.votingDuration))} để bỏ phiếu.`
                  : `Mọi thành viên sẽ có ${formatDuration(Number(fund.votingDuration))} để bỏ phiếu. Bạn không tự nhận một phiếu khi tạo.`
              }
            />
            <button
              className="primary"
              disabled={busy || !isMember}
              onClick={() =>
                action(async () => {
                  if (!description.trim()) throw new Error("Cần mô tả đề xuất");
                  if (new TextEncoder().encode(description.trim()).length > 280)
                    throw new Error("Mô tả phải dài tối đa 280 byte UTF-8");
                  const { target, value, rows } = buildProposal();
                  const ok = await askConfirm({
                    title: `Tạo đề xuất: ${kindLabels[kind]}`,
                    rows: [
                      ["Quỹ", currentFund.name],
                      ...rows,
                      ["Mô tả", description.trim()],
                      ["Hạn bỏ phiếu", formatDuration(Number(currentFund.votingDuration))],
                    ],
                    message: `Cần ${
                      kind === Kind.ReplaceMember
                        ? memberCount - 1
                        : requiredApprovals(
                            currentFund.policy,
                            Number(currentFund.threshold),
                            memberCount,
                            kind === Kind.Spend
                              ? { amount: value, balance: currentFund.balance }
                              : null,
                          )
                    } phiếu đồng ý. Bạn không tự được tính một phiếu khi tạo.`,
                    confirmLabel: "Ký và tạo đề xuất",
                  });
                  if (!ok) return;
                  await send(
                    wallet,
                    address,
                    fundAbi,
                    "createProposal",
                    [kind, target, value, description.trim()],
                    track("Tạo đề xuất"),
                  );
                  setStatus("Đã tạo đề xuất. Mở đề xuất để bỏ phiếu.");
                  setRecipientChoice("");
                  setCustomRecipient("");
                  setProposalAmount("");
                  setNewMember("");
                  setMemberChoice("");
                  setNewThreshold("");
                  setNewPolicy(null);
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
                <ProposalRow key={id.toString()} fund={address} id={id} value={value} numbered>
                  {proposalSummary(value.proposal, nameOf)} · hạn {date(value.proposal.deadline)}
                </ProposalRow>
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
          <p>
            Thành viên, ngưỡng duyệt và mọi khoản chi chỉ đổi bằng đề xuất được bỏ phiếu. Bất kỳ ai
            cũng có thể tự rời quỹ và nhận lại phần của mình khi quỹ còn ít nhất hai người. Số tiền
            đã góp được đọc từ contract.
          </p>
          <div className="member-list">
            {fund.members.map((member) => (
              <div className="member-row" key={member}>
                <div>
                  <strong>
                    {nameOf(member)}
                    {member.toLowerCase() === wallet.address.toLowerCase() && " (bạn)"}
                  </strong>
                  <small title={member}>{member}</small>
                </div>
                <div>
                  <span className="pill">
                    Đã góp {money(contributions.get(member.toLowerCase()) ?? 0n)}
                  </span>
                  <ExplorerLink type="address" value={member}>
                    {shortAddress(member)}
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
            <strong>{formatDuration(Number(fund.votingDuration))}</strong>
            <span>Khoản chi lớn</span>
            <strong>
              {fund.policy.largeSpendBps
                ? `trên ${fund.policy.largeSpendBps / 100}% số dư · ${fund.policy.largeThreshold} phiếu`
                : "không phân tầng"}
            </strong>
            <span>Thời gian chờ</span>
            <strong>
              {fund.policy.timelock ? formatDuration(fund.policy.timelock) : "không chờ"}
            </strong>
            <span>Phủ quyết</span>
            <strong>
              {fund.policy.vetoThreshold ? `${fund.policy.vetoThreshold} phiếu` : "không có"}
            </strong>
            <span>Token</span>
            <strong>
              <ExplorerLink type="address" value={fund.token}>
                tUSD
              </ExplorerLink>
            </strong>
          </div>
          <h3>Chính sách duyệt chi hiện tại</h3>
          <ul className="policy-lines">
            {describePolicy(fund.policy, memberCount, Number(fund.threshold)).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <div className="button-row">
            <button
              className="secondary"
              disabled={!isMember}
              onClick={() => {
                setKind(Kind.SetPolicy);
                setNewPolicy(null);
                setSearchParams({ tab: "proposals" });
              }}
            >
              Đề xuất đổi chính sách duyệt chi
            </button>
            <button
              className="secondary"
              disabled={!isMember}
              onClick={() => {
                setKind(Kind.AddMember);
                setSearchParams({ tab: "proposals" });
              }}
            >
              + Đề xuất thêm thành viên
            </button>
            <button
              className="secondary"
              disabled={!isMember}
              onClick={() => {
                setKind(Kind.SetThreshold);
                setSearchParams({ tab: "proposals" });
              }}
            >
              Đề xuất đổi ngưỡng duyệt
            </button>
          </div>
          {isMember && (
            <div className="danger-zone">
              <h3>Rời quỹ</h3>
              <p>
                Bạn nhận lại <strong>{money(myShare)}</strong>: số dư quỹ hiện tại chia theo tỷ lệ
                số tiền mỗi người đã góp. Không cần ai đồng ý. Các đề xuất đang mở sẽ bị thay thế.
              </p>
              {memberCount <= 1 && (
                <p>
                  Bạn là thành viên cuối cùng. Để chuyển số dư còn lại, hãy tạo đề xuất chi cho ví
                  của mình, bỏ phiếu đồng ý rồi thực thi với ngưỡng 1/1.
                </p>
              )}
              <button
                className="secondary"
                disabled={busy || memberCount <= 1}
                onClick={() =>
                  action(async () => {
                    const ok = await askConfirm({
                      title: "Rời khỏi quỹ?",
                      rows: [
                        ["Quỹ", currentFund.name],
                        ["Bạn nhận lại", money(myShare)],
                        ["Thành viên còn lại", String(memberCount - 1)],
                      ],
                      message:
                        "Bạn sẽ không còn quyền đề xuất hay bỏ phiếu. Muốn quay lại phải được các thành viên bỏ phiếu thêm vào.",
                      confirmLabel: "Ký và rời quỹ",
                      tone: "danger",
                    });
                    if (!ok) return;
                    await send(wallet, address, fundAbi, "leave", [], track("Rời quỹ"));
                    setStatus(`Bạn đã rời quỹ và nhận lại ${money(myShare)}.`);
                  })
                }
              >
                {memberCount <= 1 ? "Bạn là thành viên cuối cùng" : "Rời quỹ"}
              </button>
            </div>
          )}
        </section>
      )}
      {tab === "report" && (
        <ReportTab key={address} fund={address} nameOf={nameOf} contributions={contributions} />
      )}
      {tab === "history" && <History key={address} address={address} nameOf={nameOf} />}
      {tab === "verify" && (
        <section className="card form-card">
          <span className="eyebrow">XÁC MINH TRÊN CHUỖI</span>
          <h2>Đối chiếu dữ liệu quỹ</h2>
          <p>
            Cột bên phải được đọc trực tiếp từ contract trên{" "}
            {localDemo ? "Anvil cục bộ" : "Base Sepolia"}
            {readAt && ` lúc ${readAt.toLocaleTimeString("vi-VN")}`}; cảnh báo ⚠ xuất hiện khi dữ
            liệu máy chủ khác với chuỗi.
          </p>
          <div className="review-grid">
            <span>Tên quỹ</span>
            <strong>
              {fund.name}{" "}
              {metadata && metadata.name !== fund.name && <Mismatch server={metadata.name} />}
            </strong>
            <span>Thành viên</span>
            <strong>
              {fund.members.length}{" "}
              {!membersMatch && <Mismatch server={`${serverMembers.length} địa chỉ khác`} />}
            </strong>
            <span>Ngưỡng duyệt</span>
            <strong>
              {fund.threshold.toString()}{" "}
              {metadata && metadata.threshold !== Number(fund.threshold) && (
                <Mismatch server={String(metadata.threshold)} />
              )}
            </strong>
            <span>Thời hạn bỏ phiếu</span>
            <strong>
              {formatDuration(Number(fund.votingDuration))}{" "}
              {metadata && metadata.voting_duration !== Number(fund.votingDuration) && (
                <Mismatch server={formatDuration(metadata.voting_duration)} />
              )}
            </strong>
            <span>Số dư</span>
            <strong>{money(fund.balance)}</strong>
            <span>Token</span>
            <strong title={fund.token}>{shortAddress(fund.token)}</strong>
            <span>Địa chỉ contract</span>
            <strong>
              <span className="address-chip" title={address}>
                {shortAddress(address)}
                <CopyButton value={address} className="" />
              </span>
            </strong>
          </div>
          <button
            className="secondary"
            onClick={() => refresh().catch((cause: Error) => setError(cause.message))}
          >
            ↻ Đọc lại từ blockchain
          </button>{" "}
          <Link className="secondary-link" to={`/audit/${address}`}>
            Mở trang kiểm chứng độc lập (không qua máy chủ) →
          </Link>{" "}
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

function Mismatch({ server }: { server: string }) {
  return <span className="mismatch">⚠ Máy chủ ghi: {server}</span>;
}

function ProposalRow({
  fund,
  id,
  value,
  numbered,
  children,
}: {
  fund: Address;
  id: bigint;
  value: ProposalInfo;
  numbered?: boolean;
  children: ReactNode;
}) {
  return (
    <Link className="proposal-row" to={`/fund/${fund}/proposal/${id}`}>
      <div>
        <strong>
          {numbered && `#${id.toString()} · `}
          {value.proposal.description}
        </strong>
        <small>{children}</small>
      </div>
      <span className={`pill ${statePills[value.state] ?? ""}`}>{stateLabels[value.state]}</span>
    </Link>
  );
}

type HistoryEvent = {
  event_name: string;
  transaction_hash: string;
  log_index: number;
  block_number: string;
  block_time: string | null;
  args: Record<string, string | boolean>;
};
const historyLabels: Record<string, string> = {
  Contribution: "Đóng góp",
  ProposalCreated: "Tạo đề xuất",
  VoteCast: "Bỏ phiếu",
  ProposalExecuted: "Thực thi",
  MemberAdded: "Thêm thành viên",
  MemberRemoved: "Thành viên rời quỹ",
  ThresholdChanged: "Đổi ngưỡng",
  ProposalQueued: "Xếp hàng chờ",
  VetoCast: "Phủ quyết",
  ProposalCancelled: "Hủy đề xuất",
  PolicyChanged: "Đổi chính sách",
  MemberReplaced: "Thay ví thành viên",
  EvidenceAttached: "Chứng từ",
};

function historyPage(address: Address, cursor?: string) {
  return api<{
    events: HistoryEvent[];
    nextCursor: string | null;
    syncedToBlock: string | null;
    stale?: boolean;
  }>(`/funds/${address}/history${cursor ? `?before=${encodeURIComponent(cursor)}` : ""}`);
}

function describe(item: HistoryEvent, nameOf: (address: string) => string) {
  const args = item.args;
  const id = args.id !== undefined ? `#${String(args.id)}` : "";
  const value = typeof args.amount === "string" ? money(BigInt(args.amount)) : "";
  switch (item.event_name) {
    case "Contribution":
      return `${nameOf(String(args.member))} góp ${value}`;
    case "ProposalCreated":
      return `${nameOf(String(args.proposer))} đề xuất ${id}: ${proposalSummary(
        {
          kind: Number(args.kind ?? 0),
          recipient: String(args.recipient),
          amount: BigInt(String(args.amount ?? 0)),
        },
        nameOf,
      )}`;
    case "VoteCast":
      return `${nameOf(String(args.member))} ${args.approve ? "đồng ý" : "từ chối"} đề xuất ${id}`;
    case "ProposalExecuted":
      return `${nameOf(String(args.executor))} thực thi ${id}`;
    case "MemberAdded":
      return `${nameOf(String(args.member))} trở thành thành viên`;
    case "MemberRemoved":
      return `${nameOf(String(args.member))} ${args.voluntary ? "tự rời quỹ" : "bị loại khỏi quỹ"} và nhận lại ${
        typeof args.refund === "string" ? money(BigInt(args.refund)) : "phần của mình"
      }`;
    case "ThresholdChanged":
      return `Ngưỡng duyệt là ${String(args.threshold)} phiếu`;
    case "ProposalQueued":
      return `${nameOf(String(args.member))} xếp hàng ${id}, cần ${String(args.required)} phiếu và chờ tới ${new Date(
        Number(args.executableAt) * 1000,
      ).toLocaleString("vi-VN")}`;
    case "VetoCast":
      return `${nameOf(String(args.member))} phủ quyết ${id} (${String(args.vetoes)} phiếu phủ quyết)`;
    case "ProposalCancelled":
      return `${nameOf(String(args.proposer))} hủy đề xuất ${id}`;
    case "MemberReplaced":
      return `${nameOf(String(args.oldMember))} chuyển sang ví mới ${shortAddress(String(args.newMember))}`;
    case "EvidenceAttached":
      return `${nameOf(String(args.member))} đính kèm chứng từ "${String(args.label)}" cho đề xuất ${id}`;
    case "PolicyChanged":
      return `Chính sách: ${
        Number(args.largeSpendBps)
          ? `chi trên ${Number(args.largeSpendBps) / 100}% số dư cần ${String(args.largeThreshold)} phiếu`
          : "không phân tầng"
      }, ${Number(args.timelock) ? `chờ ${formatDuration(Number(args.timelock))}` : "không chờ"}, ${
        Number(args.vetoThreshold)
          ? `${String(args.vetoThreshold)} phiếu phủ quyết`
          : "không phủ quyết"
      }`;
    default:
      return item.event_name;
  }
}

function History({ address, nameOf }: { address: Address; nameOf: (address: string) => string }) {
  const [items, setItems] = useState<HistoryEvent[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadedOlder = useRef(false);
  const [syncedTo, setSyncedTo] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    const result = await historyPage(address);
    setItems((previous) => {
      if (!loadedOlder.current) return result.events;
      const seen = new Set(
        result.events.map((item) => `${item.transaction_hash}:${item.log_index}`),
      );
      return [
        ...result.events,
        ...previous.filter((item) => !seen.has(`${item.transaction_hash}:${item.log_index}`)),
      ];
    });
    if (!loadedOlder.current) setNextCursor(result.nextCursor);
    setSyncedTo(result.syncedToBlock);
    setStale(Boolean(result.stale));
  }, [address]);
  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setError("");
    try {
      const result = await historyPage(address, nextCursor);
      loadedOlder.current = true;
      setItems((previous) => {
        const seen = new Set(previous.map((item) => `${item.transaction_hash}:${item.log_index}`));
        return [
          ...previous,
          ...result.events.filter(
            (item) => !seen.has(`${item.transaction_hash}:${item.log_index}`),
          ),
        ];
      });
      setNextCursor(result.nextCursor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể tải thêm lịch sử");
    } finally {
      setLoadingMore(false);
    }
  }
  useAutoRefresh(refresh, false, localDemo ? 5000 : 15000);
  useEffect(() => {
    queueMicrotask(() => {
      refresh().catch((cause: Error) => setError(cause.message));
    });
  }, [refresh]);
  const visible = filter === "all" ? items : items.filter((item) => item.event_name === filter);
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
        Đồng bộ tới block {syncedTo ?? "đang chờ"}
        {stale && " (nút blockchain phản hồi chậm, dữ liệu có thể chưa mới nhất)"};{" "}
        {localDemo
          ? "hash giao dịch có thể đối chiếu với nút Anvil."
          : "mở giao dịch để kiểm tra trực tiếp."}
      </p>
      <div className="filter-row" role="group" aria-label="Lọc hoạt động">
        {[["all", "Tất cả"], ...Object.entries(historyLabels)].map(([value, label]) => (
          <button
            key={value}
            className={`chip ${filter === value ? "selected" : ""}`}
            aria-pressed={filter === value}
            onClick={() => setFilter(value!)}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <Notice message={error} kind="error" />}
      {visible.length ? (
        visible.map((item) => (
          <div className="history-row" key={`${item.transaction_hash}-${item.log_index}`}>
            <span className="history-dot" />
            <div>
              <strong>{historyLabels[item.event_name] ?? item.event_name}</strong>
              <span className="history-text">{describe(item, nameOf)}</span>
              <small>
                {item.block_time
                  ? new Date(item.block_time).toLocaleString("vi-VN")
                  : "Chưa rõ thời điểm"}{" "}
                · Block #{item.block_number}
              </small>
            </div>
            <ExplorerLink type="tx" value={item.transaction_hash}>
              {localDemo ? undefined : "Xem giao dịch"}
            </ExplorerLink>
          </div>
        ))
      ) : (
        <p>
          {items.length ? "Không có hoạt động thuộc loại này." : "Chưa có hoạt động nào."}{" "}
          <Link to={`/fund/${address}`}>Về tổng quan quỹ</Link>
        </p>
      )}
      {nextCursor && (
        <button className="secondary" disabled={loadingMore} onClick={() => void loadMore()}>
          {loadingMore ? "Đang tải…" : "Xem hoạt động cũ hơn"}
        </button>
      )}
    </section>
  );
}

export { ProposalPage };
