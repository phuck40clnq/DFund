import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { decodeEventLog, getAddress, type Address, type TransactionReceipt } from "viem";
import {
  describePolicy,
  formatDuration,
  isValidThreshold,
  minThreshold,
  packPolicy,
  policyPresetLabels,
  RECOVERY_DELAY,
  samePolicy,
  sharedPolicyError,
  sharedPolicyPreset,
  TOKEN_SYMBOL,
  type FundPolicy,
  type PolicyPresetId,
} from "@dfund/shared";
import { api, ApiError, fetchConfig, fetchMemberNames, json, type Draft } from "../api";
import { verifyFundOrigin } from "../fundOrigin";
import {
  amount,
  localDemo,
  money,
  publicClient,
  send,
  shortAddress,
  tokenAbi,
  validAddress,
} from "../chain";
import type { EvmWallet, TxStage } from "../chain";
import { askConfirm } from "../confirm";
import { useAutoRefresh, useNow } from "../hooks";
import { fundDisplayDescription, fundDisplayName } from "../fundDisplayName";
import { AddressDetails, Notice, ShowMore, TxProgress } from "../ui";
import { ownershipText } from "../ownership";
import { FundArt } from "../components/FundArt";
import { ThemePill } from "../components/ThemePill";
import { TestFunding } from "../components/TestFunding";
import { walletCovers } from "../walletBalance";
import { paysApprover, RECIPIENT_IS_APPROVER } from "../recipientNote";
import {
  formatRemaining,
  readSharedFund,
  SharedKind,
  sharedFundAbi,
  sharedOpenStates,
  sharedProposalList,
  stateView,
  type SharedFundInfo,
  type SharedProposalInfo,
} from "../sharedChain";
import { sharedProposalSummary } from "../sharedText";
import {
  accessAfterFailure,
  profileAfterRefresh,
  requestsAccessOnLoad,
  requestsOnChainOnly,
  sharedFundTabs,
  toggledRequestsView,
} from "../sharedFundTabs";
import { GoalBar } from "../components/GoalBar";
import { History } from "./Fund";
import { Requests } from "./Requests";

// SC-03 to SC-07 and SC-09 of docs/plan-1112/05-app.md for a `SharedFund`. The old fund page stays as it is.

type Profile = Pick<Draft, "template" | "theme" | "goal" | "description"> & { name?: string };
type Row = { id: bigint; value: SharedProposalInfo };
const ZERO = "0x0000000000000000000000000000000000000000" as const;
const DONATION_ACK =
  "I understand: a donation is a gift and cannot be taken back. DFund does not verify who runs this fund.";

function exitPayout(receipt: TransactionReceipt, fund: Address): bigint | null {
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== fund.toLowerCase()) continue;
    try {
      const event = decodeEventLog({ abi: sharedFundAbi, data: log.data, topics: log.topics });
      if (event.eventName === "MemberExited") return event.args.payout;
    } catch {
      /* other events */
    }
  }
  return null;
}

function createdId(receipt: TransactionReceipt, fund: Address): bigint | null {
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== fund.toLowerCase()) continue;
    try {
      const event = decodeEventLog({ abi: sharedFundAbi, data: log.data, topics: log.topics });
      if (event.eventName === "ProposalCreated") return event.args.id;
    } catch {
      /* other events */
    }
  }
  return null;
}

/** 03-contract.md §7.5: approvals a proposal will need, fixed when it is created. */
function approvalsNeeded(fund: SharedFundInfo, kind: number, value: bigint): number {
  const n = fund.members.length;
  const m = Number(fund.threshold);
  const large = Math.max(m, Math.min(fund.policy.largeThreshold, n));
  if (kind === SharedKind.ReplaceMember) return n - 1;
  if (fund.policy.largeSpendBps === 0) return m;
  if (kind !== SharedKind.Spend) return large;
  return value * 10_000n > fund.balance * BigInt(fund.policy.largeSpendBps) ? large : m;
}

export function SharedFundPage({ address, wallet }: { address: Address; wallet: EvmWallet }) {
  const me = getAddress(wallet.address);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") ?? "overview";
  const onChainOnly = requestsOnChainOnly(searchParams);
  const [fund, setFund] = useState<SharedFundInfo | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  // The API's answer (`requireFundMember`), which also counts community members of the fund (SC-03).
  const [canSeeRequests, setCanSeeRequests] = useState(false);
  const [proposals, setProposals] = useState<Row[]>([]);
  const [walletBalance, setWalletBalance] = useState(0n);
  const [reminders, setReminders] = useState<Map<string, string>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [tx, setTx] = useState<{ label: string; stage: TxStage } | null>(null);
  const txFailed = useRef(false);
  const [deposit, setDeposit] = useState("");
  const [gift, setGift] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const now = useNow();

  const refresh = useCallback(async () => {
    // The profile (template) comes with the first paint, so the tabs do not change after it.
    const [info, profileData] = await Promise.all([
      readSharedFund(address, me),
      api<Profile>(`/funds/${address}/profile`).catch(() => null),
    ]);
    setFund(info);
    setProfile((previous) => profileAfterRefresh(profileData, previous));
    setCanSeeRequests((previous) => requestsAccessOnLoad(info.isMember, previous));
    const [balance, list, memberNames, mine] = await Promise.all([
      publicClient.readContract({
        address: info.token,
        abi: tokenAbi,
        functionName: "balanceOf",
        args: [me],
      }),
      sharedProposalList(address, info.proposalCount),
      fetchMemberNames(address).then(
        (map) => ({ map, failure: undefined as unknown }),
        (failure: unknown) => ({ map: new Map<string, string>(), failure: failure ?? "failed" }),
      ),
      info.isMember
        ? api<{ reminders: { member: string; nextAllowedAt: string }[] }>(
            `/funds/${address}/reminders/mine`,
          ).catch(() => ({ reminders: [] }))
        : Promise.resolve({ reminders: [] }),
    ]);
    setWalletBalance(balance);
    setProposals(list);
    setNames(memberNames.map);
    setCanSeeRequests((previous) =>
      memberNames.failure === undefined ? true : accessAfterFailure(memberNames.failure, previous),
    );
    setReminders(
      new Map(mine.reminders.map((item) => [item.member.toLowerCase(), item.nextAllowedAt])),
    );
  }, [address, me]);
  useEffect(() => {
    queueMicrotask(() => {
      refresh().catch((cause: Error) => setError(cause.message));
    });
  }, [refresh]);
  useAutoRefresh(refresh, busy, localDemo ? 5000 : 15000);

  const track = (label: string) => (stage: TxStage) => {
    if (stage.step === "failed") txFailed.current = true;
    setTx({ label, stage });
  };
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
      if (!txFailed.current)
        setError(cause instanceof Error ? cause.message : "Transaction failed");
    } finally {
      setBusy(false);
    }
  }
  /**
   * R-26: ask for exactly `value`, only for this fund, and only when the allowance is short.
   * First (verify-before-sign) the fund must come from the configured factory and use its token.
   */
  async function approveExactly(info: SharedFundInfo, value: bigint, label: string) {
    const config = await fetchConfig();
    const factory = config.sharedFactoryAddress;
    await verifyFundOrigin(publicClient, {
      factory: factory && validAddress(factory) ? getAddress(factory) : null,
      fund: address,
      fundToken: info.token,
    });
    const allowance = await publicClient.readContract({
      address: info.token,
      abi: tokenAbi,
      functionName: "allowance",
      args: [me, address],
    });
    if (allowance >= value) return false;
    await send(wallet, info.token, tokenAbi, "approve", [address, value], track(label));
    return true;
  }

  if (!fund) return error ? <Notice message={error} kind="error" /> : <div>Loading fund data…</div>;
  const info = fund;
  const nameOf = (member: string) =>
    member.toLowerCase() === me.toLowerCase()
      ? "You"
      : (names.get(member.toLowerCase()) ?? shortAddress(member));
  const theme = profile?.theme ?? "community";
  const template = profile?.template ?? "club";
  const tabs = sharedFundTabs(profile?.template, canSeeRequests);
  const isMember = info.isMember;
  const myCapital = info.contributedBy.get(me.toLowerCase()) ?? 0n;
  const openCount = proposals.filter(({ value }) => sharedOpenStates.includes(value.state)).length;
  const description = profile?.description && fundDisplayDescription(profile.description);

  async function contribute() {
    const value = amount(deposit);
    setWalletBalance(
      await walletCovers(publicClient, { token: info.token, owner: me, value, money }),
    );
    let shares: bigint;
    let total: bigint;
    let mine: bigint;
    try {
      [shares, total, mine] = await Promise.all([
        publicClient.readContract({
          address,
          abi: sharedFundAbi,
          functionName: "previewContribute",
          args: [value],
        }),
        publicClient.readContract({ address, abi: sharedFundAbi, functionName: "totalShares" }),
        publicClient.readContract({
          address,
          abi: sharedFundAbi,
          functionName: "sharesOf",
          args: [me],
        }),
      ]);
    } catch {
      throw new Error("Could not read the fund's numbers. Nothing was signed.");
    }
    const first = (info.contributedBy.get(me.toLowerCase()) ?? 0n) === 0n;
    const ok = await askConfirm({
      title: `Contribute ${money(value)}`,
      rows: [
        ["Amount", money(value)],
        ["Ownership units you receive", ownershipText(shares, mine, total)],
        ["Token permission", `${money(value)}, for this fund only`],
      ],
      message: first
        ? "Payments come out of donations first. When donations run out, the rest comes out of contributions in proportion to each member's share."
        : "Your contribution stays yours: you can leave the fund and take your share at any time.",
      confirmLabel: "Sign and contribute",
    });
    if (!ok) return;
    const approved = await approveExactly(info, value, "Step 1 of 2 · Allow this amount");
    await send(
      wallet,
      address,
      sharedFundAbi,
      "contribute",
      [value],
      track(approved ? "Step 2 of 2 · Contribute" : "Contribute"),
    );
    setStatus(`Contributed ${money(value)}.`);
    setDeposit("");
  }

  async function donate() {
    const value = amount(gift);
    setWalletBalance(
      await walletCovers(publicClient, { token: info.token, owner: me, value, money }),
    );
    const ok = await askConfirm({
      title: `Donate ${money(value)}`,
      rows: [
        ["Amount", money(value)],
        ["Fund contract", address],
        ["Goes to", "Common pool (donations)"],
      ],
      acknowledge: DONATION_ACK,
      confirmLabel: "Sign and donate",
    });
    if (!ok) return;
    const approved = await approveExactly(info, value, "Step 1 of 2 · Allow this amount");
    await send(
      wallet,
      address,
      sharedFundAbi,
      "donate",
      [value],
      track(approved ? "Step 2 of 2 · Donate" : "Donate"),
    );
    setStatus(`Donated ${money(value)} to the common pool.`);
    setGift("");
  }

  async function leave() {
    let payout: bigint;
    try {
      payout = await publicClient.readContract({
        address,
        abi: sharedFundAbi,
        functionName: "previewExit",
        args: [me],
      });
    } catch {
      throw new Error("Could not read the fund's numbers. Nothing was signed.");
    }
    const ok = await askConfirm({
      title: "Leave this fund?",
      rows: [
        ["You receive", money(payout)],
        ["Open proposals that will be superseded", String(openCount)],
        ["Common pool", "Donations stay in the fund"],
      ],
      message: "Leaving needs nobody's approval. Your share is read from the fund right now.",
      confirmLabel: "Sign and leave",
      tone: "danger",
    });
    if (!ok) return;
    const { receipt } = await send(
      wallet,
      address,
      sharedFundAbi,
      "leave",
      [],
      track("Leave fund"),
    );
    const paid = exitPayout(receipt, address);
    setStatus(`You left the fund and received ${money(paid ?? payout)}.`);
  }

  async function claim() {
    const payout = await publicClient.readContract({
      address,
      abi: sharedFundAbi,
      functionName: "previewClaim",
      args: [me],
    });
    const ok = await askConfirm({
      title: "Claim your share?",
      rows: [["You receive", money(payout)]],
      message: "There is no deadline to claim. The last member to claim receives whatever remains.",
      confirmLabel: "Sign and claim",
    });
    if (!ok) return;
    const { receipt } = await send(
      wallet,
      address,
      sharedFundAbi,
      "claim",
      [],
      track("Claim share"),
    );
    setStatus(`You received ${money(exitPayout(receipt, address) ?? payout)}.`);
  }

  async function remind(member: string) {
    setError("");
    try {
      const result = await api<{ nextAllowedAt: string }>(`/funds/${address}/reminders`, {
        method: "POST",
        body: json({ member }),
      });
      setReminders((previous) => new Map(previous).set(member.toLowerCase(), result.nextAllowedAt));
      setStatus(`Reminder sent to ${nameOf(member)}.`);
    } catch (cause) {
      setError(
        cause instanceof ApiError || cause instanceof Error
          ? cause.message
          : "Could not send the reminder",
      );
    }
  }

  return (
    <div className="fund-page themed" data-theme={theme}>
      <header className="card fund-heading">
        <FundArt seed={address} theme={theme} />
        <div className="fund-heading-copy">
          <ThemePill theme={theme} />
          <h1>{fundDisplayName(info.name)}</h1>
          {description && <p>{description}</p>}
          <p className="muted">
            {template === "friends"
              ? "Friends rules: money you contribute stays yours."
              : "Club rules: donations are gifts; the board approves spending."}
          </p>
          {/* SC-13 entry (1): the SharedFund checks of B6 run in the browser, from the chain. */}
          <Link className="secondary-link" to={`/audit/${address}`}>
            Run verification
          </Link>
        </div>
        <dl className="fund-metrics">
          <div className="fund-metric">
            <dt>Approvals required</dt>
            <dd>
              {info.threshold.toString()} of {info.members.length}
            </dd>
          </div>
          <div className="fund-metric">
            <dt>Open proposals</dt>
            <dd>{openCount}</dd>
          </div>
          <div className="fund-metric">
            <dt>Waiting period</dt>
            <dd>{formatDuration(info.policy.timelock)}</dd>
          </div>
        </dl>
      </header>
      <nav className="fund-navigation" aria-label="Fund navigation">
        {tabs.map(([value, label]) => (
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
        <>
          <section className="card form-card">
            <h2>Money in the fund</h2>
            {/* 05-app SC-03, decided 9/12/2026: right under this heading, both pools explained. */}
            <p className="field-help">
              Member capital is what members contributed: it is still theirs, and each member takes
              their share when they leave. The common pool holds donations: they are gifts and stay
              in the fund.
            </p>
            <dl className="fund-pools">
              <div>
                <dt>Fund balance</dt>
                <dd>{money(info.balance)}</dd>
              </div>
              <div>
                <dt>Member capital</dt>
                <dd>{money(info.memberCapital)}</dd>
              </div>
              <div>
                <dt>Common pool (donations)</dt>
                <dd>{money(info.commonPool)}</dd>
              </div>
            </dl>
            {isMember && !info.closed && (template !== "club" || info.exitPreview > 0n) && (
              <div className="review-grid">
                <span>If you leave now, you receive</span>
                <strong>{money(info.exitPreview)}</strong>
              </div>
            )}
          </section>

          {!info.closed && (
            <GoalBar
              address={address}
              goal={profile?.goal ?? null}
              raised={info.totalContributed + info.totalDonated}
              nowSeconds={now}
              // The goal lives on the fund's app record, so a fund unknown to the app has none.
              canEdit={isMember && profile !== null}
              onChange={(goal) =>
                setProfile((previous) => (previous ? { ...previous, goal } : previous))
              }
            />
          )}

          {info.closed ? (
            <section className="card form-card">
              <h2>The fund has been dissolved</h2>
              {isMember ? (
                <>
                  <div className="review-grid">
                    <span>Your share</span>
                    <strong>{money(info.claimPreview)}</strong>
                  </div>
                  <p className="field-help">There is no deadline to claim.</p>
                  <button className="primary" disabled={busy} onClick={() => action(claim)}>
                    {busy ? "Sending…" : "Claim my share"}
                  </button>
                </>
              ) : (
                <p>You have no share to claim in this fund.</p>
              )}
            </section>
          ) : (
            <div className="two-columns fund-overview">
              <section className="card form-card">
                <h2>{template === "friends" && isMember ? "Contribute" : "Donate"}</h2>
                {isMember && (
                  <>
                    <label>
                      {`Contribution (${TOKEN_SYMBOL})`}
                      <input
                        inputMode="decimal"
                        value={deposit}
                        placeholder="100"
                        onChange={(event) => setDeposit(event.target.value)}
                      />
                    </label>
                    <button
                      className={template === "friends" ? "primary" : "secondary"}
                      disabled={busy || !deposit}
                      onClick={() => action(contribute)}
                    >
                      {busy ? "Sending…" : "Contribute"}
                    </button>
                  </>
                )}
                <label>
                  {`Donation (${TOKEN_SYMBOL})`}
                  <input
                    inputMode="decimal"
                    value={gift}
                    placeholder="50"
                    onChange={(event) => setGift(event.target.value)}
                  />
                </label>
                <button
                  className={template === "club" || !isMember ? "primary" : "secondary"}
                  disabled={busy || !gift}
                  onClick={() => action(donate)}
                >
                  {busy ? "Sending…" : "Donate"}
                </button>
              </section>
              <section className="card form-card">
                <h2>Your wallet</h2>
                <div className="review-grid">
                  <span>Available balance</span>
                  <strong>{money(walletBalance)}</strong>
                  {isMember && (template !== "club" || myCapital > 0n) && (
                    <>
                      <span>Your contributions</span>
                      <strong>{money(myCapital)}</strong>
                    </>
                  )}
                </div>
                <div className="button-row">
                  <TestFunding onFunded={refresh} disabled={busy} />
                  {isMember && (
                    <>
                      <button
                        className="secondary"
                        disabled={busy || info.members.length < 2}
                        onClick={() => action(leave)}
                      >
                        Leave fund
                      </button>
                      {info.members.length < 2 && (
                        <p className="field-help">
                          You are the last member. Propose to dissolve the fund.
                        </p>
                      )}
                    </>
                  )}
                </div>
              </section>
            </div>
          )}

          <section className="card form-card">
            <div className="section-title">
              <h2>Proposals</h2>
              {isMember && !info.closed && (
                <button className="secondary" onClick={() => setFormOpen((open) => !open)}>
                  {formOpen ? "Close" : "New proposal"}
                </button>
              )}
            </div>
            {formOpen && isMember && !info.closed && (
              <ProposalForm
                fund={info}
                address={address}
                wallet={wallet}
                nameOf={nameOf}
                busy={busy}
                action={action}
                track={track}
                onDone={(message) => {
                  setStatus(message);
                  setFormOpen(false);
                }}
              />
            )}
            {proposals.length ? (
              <ShowMore items={proposals} limit={5} noun="proposals">
                {({ id, value }) => {
                  const view = stateView(value.state, value.proposal, now);
                  return (
                    <Link
                      className="proposal-row"
                      key={id.toString()}
                      to={`/fund/${address}/proposal/${id}`}
                    >
                      <div>
                        <strong>
                          #{id.toString()} {sharedProposalSummary(value.proposal, nameOf)}
                        </strong>
                        <small>
                          {value.proposal.description}
                          {view.until !== undefined && view.until > now && (
                            <>
                              {" · "}
                              <span className="countdown">
                                {formatRemaining(view.until - now)}
                              </span>{" "}
                              {view.untilLabel}
                            </>
                          )}
                        </small>
                      </div>
                      <span className={`pill ${view.tone}`}>{view.label}</span>
                    </Link>
                  );
                }}
              </ShowMore>
            ) : (
              <p>No proposals yet.</p>
            )}
          </section>

          {isMember && (
            <section className="card form-card">
              <h2>Members</h2>
              <ShowMore items={info.members} limit={6} noun="members">
                {(member) => {
                  const contributed = info.contributedBy.get(member.toLowerCase()) ?? 0n;
                  const next = reminders.get(member.toLowerCase());
                  const waiting = next !== undefined && Date.parse(next) / 1000 > now;
                  return (
                    <div className="member-row" key={member}>
                      <div>
                        <strong>{nameOf(member)}</strong>
                        <AddressDetails value={member} />
                      </div>
                      {/* A club's board does not contribute, so it has nothing to show or remind. */}
                      {template !== "club" && (
                        <div>
                          <span className={`pill ${contributed > 0n ? "green" : "gray"}`}>
                            {contributed > 0n
                              ? `Contributed ${money(contributed)}`
                              : "Not contributed yet"}
                          </span>
                          {contributed === 0n && member.toLowerCase() !== me.toLowerCase() && (
                            <div className="member-actions">
                              <button
                                className="text-button"
                                disabled={waiting}
                                onClick={() => void remind(member)}
                              >
                                Remind
                              </button>
                              {waiting && (
                                <small>
                                  Can remind again after{" "}
                                  {new Date(next).toLocaleTimeString("en-GB", {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </small>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                }}
              </ShowMore>
            </section>
          )}
        </>
      )}
      {tab === "requests" && tabs.some(([value]) => value === "requests") && (
        <Requests
          key={address}
          fund={address}
          onChainOnly={onChainOnly}
          onToggleView={() => setSearchParams(toggledRequestsView(onChainOnly))}
          proposalStatuses={
            new Map(
              proposals.map(({ id, value }) => [
                id.toString(),
                stateView(value.state, value.proposal, now).label,
              ]),
            )
          }
          renderProposals={() => null}
        />
      )}
      {tab === "history" && <History address={address} nameOf={nameOf} reportsLink={false} />}
    </div>
  );
}

const presets: PolicyPresetId[] = ["simple", "balanced", "strict"];

function ProposalForm({
  fund,
  address,
  wallet,
  nameOf,
  busy,
  action,
  track,
  onDone,
}: {
  fund: SharedFundInfo;
  address: Address;
  wallet: EvmWallet;
  nameOf: (address: string) => string;
  busy: boolean;
  action: (work: () => Promise<void>) => Promise<void>;
  track: (label: string) => (stage: TxStage) => void;
  onDone: (message: string) => void;
}) {
  const [kind, setKind] = useState<number>(SharedKind.Spend);
  const [target, setTarget] = useState("");
  const [other, setOther] = useState("");
  const [value, setValue] = useState("");
  const [preset, setPreset] = useState<PolicyPresetId | "demo">("balanced");
  const [description, setDescription] = useState("");
  const n = fund.members.length;
  const memberSet = new Set(fund.members.map((member) => member.toLowerCase()));
  const recipientIsMember =
    (kind === SharedKind.Spend || kind === SharedKind.Dissolve) &&
    paysApprover(target, fund.members);

  function build(): { target: Address; value: bigint; rows: [string, string][] } {
    const address0 = target.trim();
    switch (kind) {
      case SharedKind.AddMember:
        if (!validAddress(address0)) throw new Error("Enter a valid wallet address");
        if (memberSet.has(address0.toLowerCase()))
          throw new Error("This wallet is already a member");
        return {
          target: getAddress(address0),
          value: 0n,
          rows: [["Add member", getAddress(address0)]],
        };
      case SharedKind.RemoveMember:
        if (!validAddress(address0)) throw new Error("Choose a member to remove");
        return {
          target: getAddress(address0),
          value: 0n,
          rows: [
            ["Remove member", `${nameOf(address0)} · ${getAddress(address0)}`],
            ["Their share", "They receive their share of member capital"],
          ],
        };
      case SharedKind.SetThreshold: {
        const next = Number(value);
        if (!isValidThreshold(next, n))
          throw new Error(`Required approvals must be between ${minThreshold(n)} and ${n}`);
        if (BigInt(next) === fund.threshold)
          throw new Error("This is already the current threshold");
        return { target: ZERO, value: BigInt(next), rows: [["New threshold", `${next} of ${n}`]] };
      }
      case SharedKind.SetPolicy: {
        const next: FundPolicy =
          preset === "demo"
            ? { ...sharedPolicyPreset("balanced", n), timelock: 120 }
            : sharedPolicyPreset(preset, n);
        const problem = sharedPolicyError(next);
        if (problem) throw new Error(problem);
        if (samePolicy(next, fund.policy)) throw new Error("These are already the current rules");
        return {
          target: ZERO,
          value: packPolicy(next),
          rows: describePolicy(next, n, Number(fund.threshold)).map(
            (line, index): [string, string] => [index === 0 ? "New policy" : "", line],
          ),
        };
      }
      case SharedKind.ReplaceMember: {
        if (!validAddress(address0)) throw new Error("Choose the member whose wallet is replaced");
        if (!validAddress(other.trim())) throw new Error("Enter a valid new wallet address");
        if (n < 3) throw new Error("Replacing a wallet needs at least 3 members");
        const fresh = getAddress(other.trim());
        return {
          target: getAddress(address0),
          value: BigInt(fresh),
          rows: [
            ["Old wallet", `${nameOf(address0)} · ${getAddress(address0)}`],
            ["New wallet", fresh],
            ["Waiting period", formatDuration(Math.max(fund.policy.timelock, RECOVERY_DELAY))],
          ],
        };
      }
      case SharedKind.Dissolve:
        if (!validAddress(address0)) throw new Error("Enter who receives the common pool");
        return {
          target: getAddress(address0),
          value: 0n,
          rows: [
            ["Dissolve the fund", "Every member then claims their own share"],
            ["Common pool now", money(fund.commonPool)],
            ["Common pool goes to", `${nameOf(address0)} · ${getAddress(address0)}`],
          ],
        };
      default: {
        if (!validAddress(address0)) throw new Error("Enter a valid recipient");
        if (address0.toLowerCase() === address.toLowerCase())
          throw new Error("The recipient cannot be the fund itself");
        const spend = amount(value);
        return {
          target: getAddress(address0),
          value: spend,
          rows: [
            ["Amount", money(spend)],
            ["Recipient", `${nameOf(address0)} · ${getAddress(address0)}`],
          ],
        };
      }
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    await action(async () => {
      const built = build();
      const text = description.trim();
      const bytes = new TextEncoder().encode(text).length;
      if (bytes < 1 || bytes > 280) throw new Error("The description must be 1 to 280 bytes.");
      const ok = await askConfirm({
        title: "Create this proposal?",
        rows: [
          ...built.rows,
          ...(recipientIsMember ? ([["Note", RECIPIENT_IS_APPROVER]] as [string, string][]) : []),
          ["Approvals needed", `${approvalsNeeded(fund, kind, built.value)} of ${n}`],
          ["Description", text],
        ],
        message:
          kind === SharedKind.Dissolve
            ? "When the fund is dissolved, the whole common pool goes to this address. Each member then claims their own share."
            : "Creating a proposal does not count as your vote.",
        confirmLabel: "Sign and create",
      });
      if (!ok) return;
      const { receipt } = await send(
        wallet,
        address,
        sharedFundAbi,
        "createProposal",
        [kind, built.target, built.value, text],
        track("Create proposal"),
      );
      const id = createdId(receipt, address);
      // R-35: the proposer has no vote yet; offer it as a second transaction.
      if (
        id !== null &&
        (await askConfirm({
          title: `Approve proposal #${id} now?`,
          message: "This sends a second transaction with your approval vote.",
          confirmLabel: "Approve now",
        }))
      )
        await send(wallet, address, sharedFundAbi, "vote", [id, true], track("Approve"));
      onDone(id !== null ? `Proposal #${id} created.` : "Proposal created.");
    });
  }

  return (
    <form className="form-card" onSubmit={submit}>
      <label>
        Type
        <select value={kind} onChange={(event) => setKind(Number(event.target.value))}>
          <option value={SharedKind.Spend}>Payment</option>
          <option value={SharedKind.AddMember}>Add member</option>
          <option value={SharedKind.RemoveMember}>Remove member</option>
          <option value={SharedKind.SetThreshold}>Change approvals required</option>
          <option value={SharedKind.SetPolicy}>Change approval rules</option>
          <option value={SharedKind.ReplaceMember}>Replace a member's wallet</option>
          <option value={SharedKind.Dissolve}>Dissolve the fund</option>
        </select>
      </label>
      {(kind === SharedKind.RemoveMember || kind === SharedKind.ReplaceMember) && (
        <label>
          Member
          <select value={target} onChange={(event) => setTarget(event.target.value)}>
            <option value="">Choose a member</option>
            {fund.members.map((member) => (
              <option key={member} value={member}>
                {nameOf(member)} · {shortAddress(member)}
              </option>
            ))}
          </select>
        </label>
      )}
      {(kind === SharedKind.Spend ||
        kind === SharedKind.AddMember ||
        kind === SharedKind.Dissolve) && (
        <label>
          {kind === SharedKind.Spend
            ? "Recipient wallet"
            : kind === SharedKind.Dissolve
              ? "Who receives the common pool"
              : "New member wallet"}
          <input
            value={target}
            placeholder="0x…"
            onChange={(event) => setTarget(event.target.value)}
          />
        </label>
      )}
      {recipientIsMember && <Notice message={RECIPIENT_IS_APPROVER} />}
      {kind === SharedKind.ReplaceMember && (
        <label>
          New wallet
          <input
            value={other}
            placeholder="0x…"
            onChange={(event) => setOther(event.target.value)}
          />
        </label>
      )}
      {kind === SharedKind.Spend && (
        <label>
          {`Amount (${TOKEN_SYMBOL})`}
          <input
            inputMode="decimal"
            value={value}
            placeholder="300"
            onChange={(event) => setValue(event.target.value)}
          />
        </label>
      )}
      {kind === SharedKind.SetThreshold && (
        <label>
          Approvals required
          <select value={value} onChange={(event) => setValue(event.target.value)}>
            <option value="">Choose</option>
            {Array.from({ length: n - minThreshold(n) + 1 }, (_, i) => minThreshold(n) + i).map(
              (count) => (
                <option key={count} value={count}>
                  {count} of {n}
                </option>
              ),
            )}
          </select>
        </label>
      )}
      {kind === SharedKind.SetPolicy && (
        <label>
          Rules
          <select
            value={preset}
            onChange={(event) => setPreset(event.target.value as PolicyPresetId | "demo")}
          >
            {presets.map((id) => (
              <option key={id} value={id}>
                {policyPresetLabels[id].title}
              </option>
            ))}
            {localDemo && <option value="demo">Demo: wait 2 minutes</option>}
          </select>
        </label>
      )}
      <label>
        Description
        <textarea
          value={description}
          maxLength={280}
          onChange={(event) => setDescription(event.target.value)}
        />
      </label>
      <button className="primary" disabled={busy}>
        {busy ? "Sending…" : "Create proposal"}
      </button>
    </form>
  );
}
