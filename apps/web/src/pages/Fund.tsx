import { fundDisplayName, fundDisplayDescription } from "../fundDisplayName";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { getAddress, type Address } from "viem";
import {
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
  TOKEN_SYMBOL,
  type FundPolicy,
} from "@dfund/shared";
import { proposalPage, proposalStates } from "../proposalData";
import { PolicyEditor } from "../components/PolicyEditor";
import { ReportTab } from "../components/Report";
import { CopyButton, ExplorerLink, Notice, TxProgress } from "../ui";
import { askConfirm } from "../confirm";
import { useAutoRefresh } from "../hooks";
import { api, fetchConfig, fetchMemberNames, type Draft } from "../api";
import { verifyFundOrigin } from "../fundOrigin";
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
import { TestFunding } from "../components/TestFunding";
import { MemberCount } from "../components/MemberCount";
import { FundMemberList } from "../components/FundMemberList";
import { FundFriendInvites } from "../components/FundFriendInvites";
import { FundArt } from "../components/FundArt";
import { Requests } from "./Requests";
import { SharedFundPage } from "./SharedFund";
import { useFundKind } from "../hooks";

type FundInfo = Awaited<ReturnType<typeof readFund>>;
type ProposalInfo = Awaited<ReturnType<typeof readProposal>>;
type FundCard = Draft & { fund_address: string };
const date = (seconds: bigint | number) => new Date(Number(seconds) * 1000).toLocaleString("en-GB");
const OTHER_RECIPIENT = "other";
const navigation = [
  ["overview", "Overview"],
  ["requests", "Requests"],
  ["history", "Activity"],
] as const;
type DetailsView = "summary" | "members" | "verify" | "invite";

function RefreshButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="fund-refresh"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M20 12a8 8 0 0 0-14-5M4 12a8 8 0 0 0 14 5" />
      </svg>
    </button>
  );
}

function FundDetails({
  children,
  onClose,
  title = "Fund details",
  closeLabel = "Close details",
}: {
  children: ReactNode;
  onClose: () => void;
  title?: string;
  closeLabel?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const panel = dialog.current;
    panel?.showModal();
    return () => panel?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="fund-details"
      aria-labelledby="fund-details-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="section-title">
        <h2 id="fund-details-title">{title}</h2>
        <button type="button" className="fund-refresh" aria-label={closeLabel} onClick={onClose}>
          <svg
            aria-hidden="true"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      {children}
    </dialog>
  );
}

/** Opens the page for the fund's contract kind (05-app.md §2.6); old funds keep their page. */
export function FundPage({ wallet }: { wallet: EvmWallet }) {
  const { address: rawAddress } = useParams();
  const address = rawAddress && validAddress(rawAddress) ? getAddress(rawAddress) : null;
  const shared = useFundKind(address);
  if (address && shared === null) return <div>Loading fund data…</div>;
  if (address && shared) return <SharedFundPage key={address} address={address} wallet={wallet} />;
  return <LegacyFundPage wallet={wallet} />;
}

function LegacyFundPage({ wallet }: { wallet: EvmWallet }) {
  const { address: rawAddress } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const address = rawAddress && validAddress(rawAddress) ? getAddress(rawAddress) : null;
  const [fund, setFund] = useState<FundInfo | null>(null);
  const [metadata, setMetadata] = useState<FundCard | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [contributions, setContributions] = useState<Map<string, bigint>>(new Map());
  const [proposalLimit, setProposalLimit] = useState(30);
  const [openCount, setOpenCount] = useState(0);
  const [proposalStatuses, setProposalStatuses] = useState(new Map<string, string>());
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
  const [proposalFormOpen, setProposalFormOpen] = useState(false);
  const rawTab = searchParams.get("tab") ?? "overview";
  const activity = rawTab === "history" || rawTab === "report";
  const requests = rawTab === "requests" || rawTab === "proposals";
  const tab = activity ? "history" : requests ? "requests" : "overview";
  const legacyDetails =
    rawTab === "organizations" || rawTab === "members"
      ? "members"
      : rawTab === "verify"
        ? "verify"
        : null;
  const detailsParam = searchParams.get("details") ?? legacyDetails;
  const detailsOpen =
    detailsParam === "summary" || detailsParam === "members" || detailsParam === "verify";
  function setDetails(view: DetailsView | null) {
    const next = new URLSearchParams(searchParams);
    if (legacyDetails) next.delete("tab");
    if (view) next.set("details", view);
    else next.delete("details");
    setSearchParams(next, { replace: true });
  }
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
      readContributions(address, [...new Set([...info.members, getAddress(wallet.address)])]),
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
    const [rows, states] = await Promise.all([
      proposalPage(address, info.proposalCount, proposalLimit),
      proposalStates(address, info.proposalCount),
    ]);
    setProposals(rows);
    setOpenCount(states.filter(({ state }) => [0, 1, 6].includes(state)).length);
    setProposalStatuses(
      new Map(states.map(({ id, state }) => [id.toString(), stateLabels[state]])),
    );
    setReadAt(new Date());
  }, [address, wallet.address, proposalLimit]);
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
        setError(cause instanceof Error ? cause.message : "Transaction failed");
    } finally {
      setBusy(false);
    }
  }
  if (!address) return <Notice message="Invalid fund address" kind="error" />;
  if (!fund) return error ? <Notice message={error} kind="error" /> : <div>Loading fund data…</div>;
  const currentFund = fund;
  const nameOf = (member: string) =>
    names.get(member.toLowerCase()) ??
    (member.toLowerCase() === wallet.address.toLowerCase()
      ? "You"
      : fund.members.some((item) => item.toLowerCase() === member.toLowerCase())
        ? `Approver ${fund.members.findIndex((item) => item.toLowerCase() === member.toLowerCase()) + 1}`
        : "External wallet");
  const myContribution = contributions.get(wallet.address.toLowerCase()) ?? 0n;
  const fundName = fundDisplayName(fund.name);
  const fundDescription = metadata?.description && fundDisplayDescription(metadata.description);
  const canInviteFriends = metadata?.owner_address?.toLowerCase() === wallet.address.toLowerCase();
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
  const onChainOnly = rawTab === "proposals" || !fund.treasury;
  const renderProposals = (linked: ReadonlySet<string>) => {
    const visible = proposals.filter(({ id }) => !linked.has(id.toString()));
    const hasMore = BigInt(proposals.length) < fund.proposalCount;
    if (!visible.length && !hasMore) return null;
    return (
      <>
        {visible.map(({ id, value }) => (
          <ProposalRow key={id.toString()} fund={address} id={id} value={value} numbered>
            {proposalSummary(value.proposal, nameOf)} · deadline {date(value.proposal.deadline)}
          </ProposalRow>
        ))}
        {hasMore && (
          <button className="secondary" onClick={() => setProposalLimit((value) => value + 30)}>
            Load older proposals
          </button>
        )}
      </>
    );
  };

  /** Turns the form into the contract's (target, value) and the rows the confirm dialog shows. */
  function buildProposal(): { target: Address; value: bigint; rows: [string, string][] } {
    switch (kind) {
      case Kind.AddMember: {
        if (!validAddress(newMember.trim()))
          throw new Error("Enter a valid wallet address for the new approver");
        const target = getAddress(newMember.trim());
        if (currentFund.members.some((member) => member.toLowerCase() === target.toLowerCase()))
          throw new Error("This wallet is already an approver");
        if (memberCount >= 20) throw new Error("This fund already has 20 approvers");
        return { target, value: 0n, rows: [["Add approver", `${nameOf(target)} · ${target}`]] };
      }
      case Kind.RemoveMember: {
        if (!validAddress(memberChoice)) throw new Error("Select an approver to remove");
        if (memberCount <= 1) throw new Error("The final approver cannot be removed");
        const target = getAddress(memberChoice);
        return {
          target,
          value: 0n,
          rows: [
            ["Remove approver", `${nameOf(target)} · ${target}`],
            [
              "Refund",
              currentFund.treasury
                ? "None. Donations remain in the treasury."
                : "their proportional share of the current balance",
            ],
          ],
        };
      }
      case Kind.SetThreshold: {
        const value = Number(newThreshold);
        if (!isValidThreshold(value, memberCount))
          throw new Error(
            `Required approvals must be between ${minThreshold(memberCount)} and ${memberCount} (a majority of ${memberCount} approvers)`,
          );
        if (BigInt(value) === currentFund.threshold)
          throw new Error("This is already the current threshold");
        return {
          target: "0x0000000000000000000000000000000000000000",
          value: BigInt(value),
          rows: [["New threshold", `${value} / ${memberCount} votes`]],
        };
      }
      case Kind.ReplaceMember: {
        if (!validAddress(memberChoice))
          throw new Error("Select the approver whose wallet will be replaced");
        if (!validAddress(newMember.trim())) throw new Error("Enter a valid new wallet address");
        if (memberCount < 3) throw new Error("Wallet replacement requires at least 3 approvers");
        const old = getAddress(memberChoice);
        const fresh = getAddress(newMember.trim());
        if (currentFund.members.some((member) => member.toLowerCase() === fresh.toLowerCase()))
          throw new Error("The new wallet is already an approver");
        return {
          target: old,
          value: BigInt(fresh),
          rows: [
            ["Old wallet", `${nameOf(old)} · ${old}`],
            ["New wallet", fresh],
            [
              "Contribution record",
              "The new wallet becomes an approver; the fund balance stays the same",
            ],
            [
              "Waiting period",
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
          throw new Error("These are already the current settings. Change at least one value.");
        return {
          target: "0x0000000000000000000000000000000000000000",
          value: packPolicy(next),
          rows: describePolicy(next, memberCount, Number(currentFund.threshold)).map(
            (line, index): [string, string] => [index === 0 ? "New policy" : "", line],
          ),
        };
      }
      default: {
        if (!validAddress(recipient)) throw new Error("Select or enter a valid recipient");
        if (recipient.toLowerCase() === address!.toLowerCase())
          throw new Error("The recipient cannot be the fund itself");
        const value = amount(proposalAmount);
        return {
          target: getAddress(recipient),
          value,
          rows: [
            ["Amount", money(value)],
            ["Recipient", `${nameOf(recipient)} · ${getAddress(recipient)}`],
          ],
        };
      }
    }
  }
  return (
    <div className="fund-page">
      <header className="card fund-heading">
        <FundArt seed={address} />
        <div className="fund-heading-copy">
          <h1>{fundName}</h1>
          {fundDescription && <p>{fundDescription}</p>}
        </div>
        <RefreshButton
          label="Refresh fund"
          onClick={() => refresh().catch((cause: Error) => setError(cause.message))}
        />
        <div className="fund-heading-meta">
          {metadata?.member_count !== undefined && (
            <button
              className="text-button fund-members-trigger"
              type="button"
              aria-haspopup="dialog"
              onClick={() => setDetails("members")}
            >
              <MemberCount count={metadata.member_count} />
            </button>
          )}
          <button
            type="button"
            className="secondary fund-details-trigger"
            aria-haspopup="dialog"
            onClick={() => setDetails("summary")}
          >
            <svg
              aria-hidden="true"
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5m0-8h.01" />
            </svg>
            Details
          </button>
          {canInviteFriends && (
            <button
              type="button"
              className="primary fund-details-trigger"
              aria-haspopup="dialog"
              onClick={() => setDetails("invite")}
            >
              Invite friends
            </button>
          )}
        </div>
        <dl className="fund-metrics">
          <div className="fund-metric">
            <dt>Fund balance</dt>
            <dd>{money(fund.balance)}</dd>
          </div>
          <div className="fund-metric">
            <dt>Approvals required</dt>
            <dd>
              {fund.threshold.toString()} of {memberCount}
            </dd>
          </div>
          <div className="fund-metric">
            <dt>Open proposals</dt>
            <dd>{openCount}</dd>
          </div>
        </dl>
      </header>
      <nav className="fund-navigation" aria-label="Fund navigation">
        {navigation.map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-current={tab === value ? "page" : undefined}
            className={tab === value ? "selected" : ""}
            onClick={() => setSearchParams({ tab: value })}
          >
            {label}
          </button>
        ))}
      </nav>
      {status && <Notice message={status} kind="success" />}
      {error && <Notice message={error} kind="error" />}
      <TxProgress stage={tx?.stage ?? null} label={tx?.label} />
      {tab === "overview" && (
        <div className="two-columns fund-overview">
          <section className="card form-card fund-contribute">
            <h2>Contribute</h2>
            <label>
              {`Amount (${TOKEN_SYMBOL})`}
              <input
                inputMode="decimal"
                value={deposit}
                onChange={(event) => setDeposit(event.target.value)}
                placeholder="100"
              />
            </label>
            <div className="fund-help">
              <strong>About contributions</strong>
              <p>The first contribution may require two signatures to approve and send tokens.</p>
            </div>
            <button
              className="primary"
              disabled={busy || !deposit || (!localDemo && gasBalance === 0n)}
              onClick={() =>
                action(async () => {
                  const value = amount(deposit);
                  if (value > walletBalance)
                    throw new Error(
                      `Your wallet has ${money(walletBalance)}. Get test tokens first.`,
                    );
                  // Verify-before-sign: only an old fund the configured old-fund factory created,
                  // holding that factory's token, may be approved (same check as SharedFund).
                  const legacyFactory = (await fetchConfig()).legacyFactoryAddress;
                  await verifyFundOrigin(publicClient, {
                    factory:
                      legacyFactory && validAddress(legacyFactory)
                        ? getAddress(legacyFactory)
                        : null,
                    fund: address,
                    fundToken: currentFund.token,
                  });
                  const allowance = await publicClient.readContract({
                    address: currentFund.token,
                    abi: tokenAbi,
                    functionName: "allowance",
                    args: [getAddress(wallet.address), address],
                  });
                  const needsApproval = allowance < value;
                  const ok = await askConfirm({
                    title: `Contribute ${money(value)} to the fund`,
                    rows: [
                      ["Fund", fundDisplayName(currentFund.name)],
                      ["Amount", money(value)],
                      ["Remaining wallet balance", money(walletBalance - value)],
                      ["Transactions", needsApproval ? "2 (token approval + contribution)" : "1"],
                    ],
                    message: currentFund.treasury
                      ? "This contribution cannot be withdrawn and does not grant voting rights. Payments require the fund's approval."
                      : "Tokens are held in the fund contract. Payments require the fund's approval.",
                    confirmLabel: needsApproval ? "Approve and contribute" : "Sign and contribute",
                  });
                  if (!ok) return;
                  if (needsApproval) {
                    await send(
                      wallet,
                      currentFund.token,
                      tokenAbi,
                      "approve",
                      [address, value],
                      track("Step 1 of 2 · Approve token access"),
                    );
                  }
                  await send(
                    wallet,
                    address,
                    fundAbi,
                    "contribute",
                    [value],
                    track(needsApproval ? "Step 2 of 2 · Contribute" : "Contribute"),
                  );
                  setStatus(`Contributed ${money(value)} to the fund.`);
                  setDeposit("");
                })
              }
            >
              {busy ? "Processing…" : "Contribute"}
            </button>
            {!localDemo && gasBalance === 0n && (
              <p className="fund-gas-help">
                You need test ETH to contribute.{" "}
                <a
                  href="https://docs.base.org/base-chain/tools/network-faucets"
                  target="_blank"
                  rel="noreferrer"
                >
                  Get test ETH
                </a>
              </p>
            )}
          </section>
          <section className="card form-card">
            <h2>Your wallet</h2>
            <dl className="fund-wallet-summary">
              <div>
                <dt>Available balance</dt>
                <dd>{money(walletBalance)}</dd>
              </div>
              <div>
                <dt>Your contributions</dt>
                <dd>{money(myContribution)}</dd>
              </div>
            </dl>
            <div className="fund-wallet">
              {fund.treasury ? (
                <TestFunding onFunded={refresh} disabled={busy} />
              ) : (
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    action(async () => {
                      await send(
                        wallet,
                        currentFund.token,
                        tokenAbi,
                        "mint",
                        [getAddress(wallet.address), 100n * 10n ** 6n],
                        track("Get test tokens"),
                      );
                      setStatus(`Added ${TOKEN_SYMBOL}100 test tokens to your wallet.`);
                    })
                  }
                >
                  {`Get ${TOKEN_SYMBOL}100 test tokens`}
                </button>
              )}
            </div>
          </section>
        </div>
      )}
      {tab === "requests" && fund.treasury && (
        <Requests
          key={address}
          fund={address}
          onChainOnly={onChainOnly}
          onToggleView={() => setSearchParams({ tab: onChainOnly ? "requests" : "proposals" })}
          proposalStatuses={proposalStatuses}
          renderProposals={renderProposals}
        />
      )}
      {tab === "requests" && !fund.treasury && (
        <section className="card form-card">
          <h2>On-chain proposals</h2>
          {renderProposals(new Set<string>()) ?? <p>No proposals yet.</p>}
        </section>
      )}
      {tab === "requests" && onChainOnly && (
        <details
          className="card form-card fund-disclosure fund-proposals"
          open={proposalFormOpen}
          onToggle={(event) => setProposalFormOpen(event.currentTarget.open)}
        >
          <summary>
            <h2>Create proposal</h2>
          </summary>
          {!isMember && <Notice message="Only current approvers can create on-chain proposals." />}
          <label>
            Proposal type
            <select value={kind} onChange={(event) => setKind(Number(event.target.value))}>
              <option value={Kind.Spend}>Send a payment</option>
              <option value={Kind.AddMember}>Add approver</option>
              <option value={Kind.RemoveMember}>Remove approver</option>
              <option value={Kind.SetThreshold}>Change required approvals</option>
              <option value={Kind.ReplaceMember}>Replace an approver's wallet</option>
              <option value={Kind.SetPolicy}>Update approval policy</option>
            </select>
          </label>
          {kind === Kind.Spend && (
            <>
              <label>
                Recipient
                <select
                  value={recipientChoice}
                  onChange={(event) => setRecipientChoice(event.target.value)}
                >
                  <option value="">Choose a recipient…</option>
                  {fund.members.map((member) => (
                    <option key={member} value={member}>
                      {nameOf(member)}
                    </option>
                  ))}
                  <option value={OTHER_RECIPIENT}>Another wallet…</option>
                </select>
              </label>
              {recipientChoice === OTHER_RECIPIENT && (
                <label>
                  Recipient wallet address
                  <input
                    value={customRecipient}
                    onChange={(event) => setCustomRecipient(event.target.value)}
                    placeholder="0x…"
                  />
                </label>
              )}
              <label>
                {`Amount (${TOKEN_SYMBOL})`}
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
              New approver's wallet address
              <input
                value={newMember}
                onChange={(event) => setNewMember(event.target.value)}
                placeholder="0x…"
              />
              <small className="field-help">
                This wallet becomes an approver when the proposal is executed. Funds support up to
                20 approvers.
              </small>
            </label>
          )}
          {kind === Kind.RemoveMember && (
            <label>
              Approver to remove
              <select
                value={memberChoice}
                onChange={(event) => setMemberChoice(event.target.value)}
              >
                <option value="">Choose an approver…</option>
                {fund.members.map((member) => (
                  <option key={member} value={member}>
                    {nameOf(member)}
                  </option>
                ))}
              </select>
              <small className="field-help">
                {fund.treasury
                  ? "Removing an approver does not transfer treasury assets or refund donations."
                  : "The removed member receives their proportional share of this legacy shared fund."}
              </small>
            </label>
          )}
          {kind === Kind.ReplaceMember && (
            <>
              <label>
                Approver whose wallet is lost
                <select
                  value={memberChoice}
                  onChange={(event) => setMemberChoice(event.target.value)}
                >
                  <option value="">Choose an approver…</option>
                  {fund.members.map((member) => (
                    <option key={member} value={member}>
                      {nameOf(member)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Their new wallet address
                <input
                  value={newMember}
                  onChange={(event) => setNewMember(event.target.value)}
                  placeholder="0x…"
                />
                <small className="field-help">
                  All other approvers must agree. The waiting period is at least{" "}
                  {formatDuration(Math.max(fund.policy.timelock, RECOVERY_DELAY))}; the old wallet
                  can veto its replacement. At least 3 approvers are required.
                </small>
              </label>
            </>
          )}
          {kind === Kind.SetThreshold && (
            <label>
              Required approvals
              <input
                inputMode="numeric"
                value={newThreshold}
                onChange={(event) => setNewThreshold(event.target.value)}
                placeholder={`${minThreshold(memberCount)}–${memberCount}`}
              />
              <small className="field-help">
                Currently {fund.threshold.toString()} / {memberCount}. This must be a strict
                majority of approvers.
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
            Description
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={280}
              rows={3}
              placeholder="What is this proposal for?"
            />
          </label>
          <Notice
            message={
              changesRules(kind)
                ? `Executing a rule change invalidates other open proposals. Approvers have ${formatDuration(Number(fund.votingDuration))} to vote.`
                : `Approvers have ${formatDuration(Number(fund.votingDuration))} to vote. Creating a proposal does not count as a vote.`
            }
          />
          <button
            className="primary"
            disabled={busy || !isMember}
            onClick={() =>
              action(async () => {
                if (!description.trim()) throw new Error("Enter a proposal description");
                if (new TextEncoder().encode(description.trim()).length > 280)
                  throw new Error("The description must not exceed 280 UTF-8 bytes");
                const { target, value, rows } = buildProposal();
                const ok = await askConfirm({
                  title: `Create proposal: ${kindLabels[kind]}`,
                  rows: [
                    ["Fund", fundDisplayName(currentFund.name)],
                    ...rows,
                    ["Description", description.trim()],
                    ["Voting deadline", formatDuration(Number(currentFund.votingDuration))],
                  ],
                  message: `Requires ${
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
                  } approvals. Creating a proposal does not count as a vote.`,
                  confirmLabel: "Sign and create proposal",
                });
                if (!ok) return;
                await send(
                  wallet,
                  address,
                  fundAbi,
                  "createProposal",
                  [kind, target, value, description.trim()],
                  track("Create proposal"),
                );
                setStatus("Proposal created. Open it to cast your vote.");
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
            {busy ? "Processing…" : "Sign and create proposal"}
          </button>
        </details>
      )}
      {tab === "history" &&
        (rawTab === "report" ? (
          <>
            <Link className="secondary-link fund-activity-back" to="?tab=history">
              Back to activity
            </Link>
            <ReportTab key={address} fund={address} nameOf={nameOf} />
          </>
        ) : (
          <History key={address} address={address} nameOf={nameOf} />
        ))}
      {detailsParam === "invite" && canInviteFriends && (
        <FundDetails
          title="Invite friends"
          closeLabel="Close invitations"
          onClose={() => setDetails(null)}
        >
          <FundFriendInvites key={address} fund={address} />
        </FundDetails>
      )}
      {detailsOpen && (
        <FundDetails onClose={() => setDetails(null)}>
          <div className="fund-details-address">
            <strong>Contract address</strong>
            <div>
              <code>{address}</code>
              <CopyButton value={address} />
            </div>
          </div>
          <div className="button-row fund-details-actions">
            <button
              type="button"
              className="secondary"
              aria-expanded={detailsParam === "members"}
              onClick={() => setDetails(detailsParam === "members" ? "summary" : "members")}
            >
              View members
            </button>
            <button
              type="button"
              className="secondary"
              aria-expanded={detailsParam === "verify"}
              onClick={() => setDetails(detailsParam === "verify" ? "summary" : "verify")}
            >
              Compare records
            </button>
          </div>
          {detailsParam === "members" && (
            <section className="fund-details-section">
              <h2>Fund members</h2>
              <FundMemberList
                key={address}
                fund={address}
                viewer={wallet.address}
                approvers={fund.members}
                nameOf={nameOf}
                contributions={contributions}
              />
              <details className="fund-rules">
                <summary>Approval rules and policy</summary>
                <p>Only fund approvers can vote on payments or changes to the fund’s rules.</p>
                <p>Voting period {formatDuration(Number(fund.votingDuration))}</p>
                <ul className="policy-lines">
                  {describePolicy(fund.policy, memberCount, Number(fund.threshold)).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </details>
              <div className="button-row">
                <button
                  className="secondary"
                  disabled={!isMember}
                  onClick={() => {
                    setKind(Kind.SetPolicy);
                    setProposalFormOpen(true);
                    setNewPolicy(null);
                    setSearchParams({ tab: "proposals" });
                  }}
                >
                  Edit approval policy
                </button>
                <button
                  className="secondary"
                  disabled={!isMember}
                  onClick={() => {
                    setKind(Kind.AddMember);
                    setProposalFormOpen(true);
                    setSearchParams({ tab: "proposals" });
                  }}
                >
                  Add approver
                </button>
                <button
                  className="secondary"
                  disabled={!isMember}
                  onClick={() => {
                    setKind(Kind.SetThreshold);
                    setProposalFormOpen(true);
                    setSearchParams({ tab: "proposals" });
                  }}
                >
                  Change threshold
                </button>
              </div>
              {isMember && !fund.treasury && (
                <div className="danger-zone">
                  <h3>Leave fund</h3>
                  <p>
                    Your estimated refund is <strong>{money(myShare)}</strong>, based on your share
                    of total contributions. Your original contribution is not guaranteed. Leaving
                    needs no approval and invalidates open proposals.
                  </p>
                  {memberCount <= 1 && (
                    <p>
                      You are the final member. To withdraw the remaining balance, create a payment
                      to your wallet, approve it and execute it with the 1-of-1 threshold.
                    </p>
                  )}
                  <button
                    className="secondary"
                    disabled={busy || memberCount <= 1}
                    onClick={() => {
                      setDetails(null);
                      void action(async () => {
                        const ok = await askConfirm({
                          title: "Leave this fund?",
                          rows: [
                            ["Fund", fundDisplayName(currentFund.name)],
                            ["Estimated refund", money(myShare)],
                            ["Remaining members", String(memberCount - 1)],
                          ],
                          message:
                            "You will lose proposal and voting rights. Returning requires an approved membership proposal.",
                          confirmLabel: "Sign and leave",
                          tone: "danger",
                        });
                        if (!ok) return;
                        await send(wallet, address, fundAbi, "leave", [], track("Leave fund"));
                        setStatus(`You left the fund and received ${money(myShare)}.`);
                      });
                    }}
                  >
                    {memberCount <= 1 ? "You are the final member" : "Leave fund"}
                  </button>
                </div>
              )}
            </section>
          )}
          {detailsParam === "verify" && (
            <section className="fund-details-section">
              <h2>Compare records</h2>
              <p>
                Read from {localDemo ? "Local Anvil" : "Base Sepolia"}
                {readAt && ` · Last checked at ${readAt.toLocaleTimeString("en-GB")}`}
              </p>
              <div className="review-grid">
                <span>Name</span>
                <strong>
                  {fund.name}{" "}
                  {metadata && metadata.name !== fund.name && <Mismatch server={metadata.name} />}
                </strong>
                <span>Approvers</span>
                <strong>
                  {fund.members.length}{" "}
                  {!membersMatch && (
                    <Mismatch server={`${serverMembers.length} different addresses`} />
                  )}
                </strong>
                <span>Required approvals</span>
                <strong>
                  {fund.threshold.toString()}{" "}
                  {metadata && metadata.threshold !== Number(fund.threshold) && (
                    <Mismatch server={String(metadata.threshold)} />
                  )}
                </strong>
                <span>Voting period</span>
                <strong>
                  {formatDuration(Number(fund.votingDuration))}{" "}
                  {metadata && metadata.voting_duration !== Number(fund.votingDuration) && (
                    <Mismatch server={formatDuration(metadata.voting_duration)} />
                  )}
                </strong>
                <span>Balance</span>
                <strong>{money(fund.balance)}</strong>
                <span>Token</span>
                <strong>
                  <ExplorerLink type="address" value={fund.token}>
                    {shortAddress(fund.token)}
                  </ExplorerLink>
                </strong>
              </div>
              <Link className="secondary-link" to={`/audit/${address}`}>
                Run verification
              </Link>{" "}
              {explorer && (
                <ExplorerLink type="address" value={address}>
                  View on explorer
                </ExplorerLink>
              )}
            </section>
          )}
        </FundDetails>
      )}
    </div>
  );
}

function Mismatch({ server }: { server: string }) {
  return <span className="mismatch">⚠ Server reports: {server}</span>;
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
  Contribution: "Contribution",
  ProposalCreated: "Create proposal",
  VoteCast: "Vote",
  ProposalExecuted: "Execution",
  MemberAdded: "Add approver",
  MemberRemoved: "Member left",
  ThresholdChanged: "Threshold changed",
  ProposalQueued: "Queued",
  VetoCast: "Veto",
  ProposalCancelled: "Cancelled",
  PolicyChanged: "Policy changed",
  MemberReplaced: "Wallet replaced",
  EvidenceAttached: "Attachment",
  Contributed: "Contribution",
  Donated: "Donation",
  MemberExited: "Member left",
  ProposalApproved: "Approved",
  ProposalVetoed: "Vetoed",
  FundClosed: "Fund dissolved",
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
      return `${nameOf(String(args.member))} contributed ${value}`;
    case "ProposalCreated":
      return `${nameOf(String(args.proposer))} proposal ${id}: ${proposalSummary(
        {
          kind: Number(args.kind ?? 0),
          recipient: String(args.recipient),
          amount: BigInt(String(args.amount ?? 0)),
        },
        nameOf,
      )}`;
    case "VoteCast":
      return `${nameOf(String(args.member))} ${args.approve ? "approved" : "rejected"} proposal ${id}`;
    case "ProposalExecuted":
      return `${nameOf(String(args.executor))} executed ${id}`;
    case "MemberAdded":
      return `${nameOf(String(args.member))} became an approver`;
    case "MemberRemoved":
      return `${nameOf(String(args.member))} ${args.voluntary ? "left the fund" : "was removed"} and received ${
        typeof args.refund === "string" ? money(BigInt(args.refund)) : "their share"
      }`;
    case "ThresholdChanged":
      return `Required approvals: ${String(args.threshold)} votes`;
    case "ProposalQueued":
      return `${nameOf(String(args.member))} queued ${id}, requiring ${String(args.required)} approvals; executable after ${new Date(
        Number(args.executableAt) * 1000,
      ).toLocaleString("en-GB")}`;
    case "VetoCast":
      return `${nameOf(String(args.member))} vetoes ${id} (${String(args.vetoes)} vetoes)`;
    case "ProposalCancelled":
      return `${nameOf(String(args.proposer))} cancelled proposal ${id}`;
    case "MemberReplaced":
      return `${nameOf(String(args.oldMember))} replaced their wallet`;
    case "EvidenceAttached":
      return `${nameOf(String(args.member))} attached "${String(args.label)}" to proposal ${id}`;
    case "PolicyChanged":
      return `Policy: ${
        Number(args.largeSpendBps)
          ? `payments over ${Number(args.largeSpendBps) / 100}% of the balance require ${String(args.largeThreshold)} votes`
          : "no payment tiers"
      }, ${Number(args.timelock) ? `wait ${formatDuration(Number(args.timelock))}` : "no waiting period"}, ${
        Number(args.vetoThreshold) ? `${String(args.vetoThreshold)} vetoes` : "vetoes disabled"
      }`;
    case "Contributed":
      return `${nameOf(String(args.member))} contributed ${value}`;
    case "Donated":
      return `${nameOf(String(args.donor))} donated ${value} to the common pool`;
    case "MemberExited": {
      const payout = typeof args.payout === "string" ? money(BigInt(args.payout)) : "their share";
      return Number(args.reason) === 2
        ? `${nameOf(String(args.member))} claimed ${payout}`
        : `${nameOf(String(args.member))} ${Number(args.reason) === 1 ? "was removed" : "left the fund"} and received ${payout}`;
    }
    case "ProposalApproved":
      return `Proposal ${id} has enough approvals; it can be executed after ${new Date(
        Number(args.executableAt) * 1000,
      ).toLocaleString("en-GB")}`;
    case "ProposalRejected":
      return `Proposal ${id} was rejected`;
    case "ProposalVetoed":
      return `Proposal ${id} was vetoed`;
    case "FundClosed":
      return `The fund was dissolved; ${
        typeof args.commonPoolPaid === "string"
          ? money(BigInt(args.commonPoolPaid))
          : "the common pool"
      } of donations went to ${nameOf(String(args.commonPoolRecipient))}`;
    default:
      return item.event_name;
  }
}

export function History({
  address,
  nameOf,
  reportsLink = true,
}: {
  address: Address;
  nameOf: (address: string) => string;
  /** Links to the page's "report" tab, which only the old fund page has. */
  reportsLink?: boolean;
}) {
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
      setError(cause instanceof Error ? cause.message : "Could not load more activity");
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
  const labelOf = (item: HistoryEvent) => historyLabels[item.event_name] ?? item.event_name;
  // One chip per kind of activity the fund actually has; the old and new contracts share labels.
  const kinds = [...new Set(items.map(labelOf))];
  const visible = filter === "all" ? items : items.filter((item) => labelOf(item) === filter);
  return (
    <section className="card form-card">
      <div className="section-title">
        <h2>Blockchain activity</h2>
        <div className="button-row">
          {reportsLink && (
            <Link className="secondary-link" to="?tab=report">
              View reports
            </Link>
          )}
          <RefreshButton
            label="Refresh activity"
            onClick={() => refresh().catch((cause: Error) => setError(cause.message))}
          />
        </div>
      </div>
      <p>
        {syncedTo === null ? "Syncing activity…" : `Synced through block ${syncedTo}`}
        {stale && " · Activity may be out of date"}
      </p>
      <div className="filter-row" role="group" aria-label="Filter activity">
        {[["all", "All"], ...kinds.map((kind) => [kind, kind])].map(([value, label]) => (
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
              <strong>{labelOf(item)}</strong>
              <span className="history-text">{describe(item, nameOf)}</span>
              <small>
                {item.block_time
                  ? new Date(item.block_time).toLocaleString("en-GB")
                  : "Time unavailable"}{" "}
                · Block #{item.block_number}
              </small>
            </div>
            <ExplorerLink type="tx" value={item.transaction_hash}>
              {localDemo ? undefined : "View transaction"}
            </ExplorerLink>
          </div>
        ))
      ) : (
        <p>
          {items.length ? "No matching activity." : "No activity yet."}{" "}
          <Link to={`/fund/${address}`}>Back to overview</Link>
        </p>
      )}
      {nextCursor && (
        <button className="secondary" disabled={loadingMore} onClick={() => void loadMore()}>
          {loadingMore ? "Loading…" : "Load older activity"}
        </button>
      )}
    </section>
  );
}

export { ProposalPage };
