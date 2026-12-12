import { fundDisplayName } from "../fundDisplayName";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getAddress } from "viem";
import {
  ProposalState,
  formatDuration,
  waitFor,
  treasuryAbi,
  fundingRequestDigest,
  type FundingRequestContent,
} from "@dfund/shared";
import { AddressDetails, ExplorerLink, Notice, TxProgress } from "../ui";
import { EvidencePanel } from "../components/Evidence";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { api, fetchConfig, fetchMemberNames, json } from "../api";
import { askConfirm } from "../confirm";
import { useAutoRefresh, useFundKind } from "../hooks";
import { SharedProposalPage } from "./SharedProposal";
import { paysApprover, RECIPIENT_IS_APPROVER } from "../recipientNote";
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
  stateLabels,
  validAddress,
  type EvmWallet,
  type TxStage,
} from "../chain";

type ProposalInfo = Awaited<ReturnType<typeof readProposal>>;
type FundInfo = Awaited<ReturnType<typeof readFund>>;
const date = (seconds: bigint | number) => new Date(Number(seconds) * 1000).toLocaleString("en-GB");

/** Time left until `target`, measured against the chain's clock (which the demo can move forward). */
function remaining(target: bigint, now: bigint, over = "expired") {
  const seconds = Number(target - now);
  if (seconds <= 0) return over;
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const unit = (value: number, name: string) => `${value} ${name}${value === 1 ? "" : "s"}`;
  if (days) return `${unit(days, "day")}, ${unit(hours, "hour")} left`;
  if (hours) return `${unit(hours, "hour")}, ${unit(minutes, "minute")} left`;
  return `${unit(Math.max(minutes, 1), "minute")} left`;
}

type Action = "vote" | "queue" | "veto" | "cancel" | "execute";

/** SharedFund proposals have their own page (05-app.md SC-08); old ones keep this one. */
export function ProposalPage({ wallet }: { wallet: EvmWallet }) {
  const { address: rawAddress, id: rawId } = useParams();
  const address = rawAddress && validAddress(rawAddress) ? getAddress(rawAddress) : null;
  const id = rawId && /^\d+$/.test(rawId) ? BigInt(rawId) : null;
  const shared = useFundKind(address);
  if (address && id !== null && shared === null) return <div>Loading proposal…</div>;
  if (address && id !== null && shared)
    return (
      <SharedProposalPage key={`${address}-${id}`} address={address} id={id} wallet={wallet} />
    );
  return <LegacyProposalPage wallet={wallet} />;
}

function LegacyProposalPage({ wallet }: { wallet: EvmWallet }) {
  const { address: rawAddress, id: rawId } = useParams();
  const address = rawAddress && validAddress(rawAddress) ? getAddress(rawAddress) : null;
  const id = rawId && /^\d+$/.test(rawId) ? BigInt(rawId) : null;
  const [value, setValue] = useState<ProposalInfo | null>(null);
  const [fund, setFund] = useState<FundInfo | null>(null);
  const [requestProof, setRequestProof] = useState<{
    digest: string;
    request: FundingRequestContent | null;
    verified: boolean;
  } | null>(null);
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
    const digest = info.treasury
      ? await publicClient.readContract({
          address,
          abi: treasuryAbi,
          functionName: "requestHash",
          args: [id],
        })
      : "0x" + "0".repeat(64);
    if (digest !== "0x" + "0".repeat(64)) {
      const linked = await api<{ request: FundingRequestContent | null }>(
        `/funds/${address}/proposals/${id}/request`,
      ).catch(() => ({ request: null }));
      const row = linked.request;
      const verified =
        row !== null &&
        fundingRequestDigest(row) === digest &&
        row.fund_address.toLowerCase() === address.toLowerCase() &&
        row.recipient.toLowerCase() === proposal.proposal.recipient.toLowerCase() &&
        BigInt(row.amount) === proposal.proposal.amount &&
        proposal.proposal.kind === Kind.Spend;
      setRequestProof({ digest, request: row, verified });
    } else setRequestProof(null);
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
  const nameOf = (member: string) => {
    const known = names.get(member.toLowerCase());
    if (known) return known;
    const index =
      fund?.members.findIndex((item) => item.toLowerCase() === member.toLowerCase()) ?? -1;
    return index >= 0 ? `Approver ${index + 1}` : "External wallet";
  };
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
      if (!txFailed.current) setError(cause instanceof Error ? cause.message : "Action failed");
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
  if (!address || id === null) return <Notice message="Invalid proposal" kind="error" />;
  if (!value || !fund)
    return error ? <Notice message={error} kind="error" /> : <div>Loading proposal…</div>;
  const required = value.required;
  const approvals = value.proposal.approvals;
  const kind = value.proposal.kind;
  const state = value.state;
  const policy = fund.policy;
  const summary = proposalSummary(value.proposal, nameOf);
  const spends = kind === Kind.Spend;
  const recipientIsMember = spends && paysApprover(value.proposal.recipient, fund.members);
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
  const requestBlocked = requestProof !== null && !requestProof.verified;
  const detailRows: [string, string][] = spends
    ? [
        ["Amount", money(value.proposal.amount)],
        ["Recipient", nameOf(value.proposal.recipient)],
        ["Recipient wallet", value.proposal.recipient],
        ...(recipientIsMember ? ([["Note", RECIPIENT_IS_APPROVER]] as [string, string][]) : []),
      ]
    : [
        ["Details", summary],
        ...(kind === Kind.AddMember || kind === Kind.RemoveMember || kind === Kind.ReplaceMember
          ? [["Approver wallet", value.proposal.recipient] as [string, string]]
          : []),
        ...(recovering
          ? [["New wallet", addressOfValue(value.proposal.amount)] as [string, string]]
          : []),
      ];
  const titleRow: [string, string] = [
    "Proposal",
    `#${id} · ${kindLabels[kind]} · ${value.proposal.description}`,
  ];
  const castVote = (approve: boolean) =>
    run(async () => {
      if (approve && requestBlocked)
        throw new Error("Verify the linked request details before approving");
      const ok = await askConfirm({
        title: approve ? "Approve this proposal?" : "Reject this proposal?",
        rows: [
          titleRow,
          ...detailRows,
          ["Your vote", approve ? "✓ Approved" : "✕ Rejected"],
          ["Approvals required", `${required} / ${fund.members.length}`],
          ["Network fee", relayVote ? "Sponsored (you only sign)" : "Your wallet"],
        ],
        message: "Each approver can vote once. Votes cannot be changed after signing.",
        confirmLabel: approve ? "Sign approval" : "Sign rejection",
        tone: approve ? "primary" : "danger",
      });
      if (!ok) return;
      const label = approve ? "Approve proposal" : "Reject proposal";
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
          const message = cause instanceof Error ? cause.message : "Could not submit your vote";
          setTx({ label, stage: { step: "failed", message } });
          txFailed.current = true;
          throw cause;
        }
        setStatus("Your signed vote was submitted. The network fee was sponsored.");
        return;
      }
      await transact(label, "vote", [id, approve]);
      setStatus("Your vote was recorded on the blockchain.");
    });
  const queueIt = () =>
    run(async () => {
      const ok = await askConfirm({
        title: "Start the waiting period?",
        rows: [
          titleRow,
          ...detailRows,
          ["Waiting period", formatDuration(delay)],
          [
            "During the waiting period",
            recovering
              ? "the old wallet can veto its replacement"
              : policy.vetoThreshold
                ? `Veto votes required to block: ${policy.vetoThreshold}`
                : "vetoes are disabled",
          ],
        ],
        message: "Once queued, only a veto, cancellation or rule change can stop the proposal.",
        confirmLabel: "Sign and queue",
      });
      if (!ok) return;
      await transact("Queue proposal", "queue", [id]);
      setStatus(`Proposal queued. It can be executed after ${formatDuration(delay)}.`);
    });
  const vetoIt = () =>
    run(async () => {
      const ok = await askConfirm({
        title: "Veto this proposal?",
        rows: [
          titleRow,
          ...detailRows,
          [
            "Current vetoes",
            ownRecovery ? "a veto from the old wallet is sufficient" : `${vetoes} / ${vetoLimit}`,
          ],
        ],
        message: "Enough vetoes permanently block the proposal. Your veto cannot be withdrawn.",
        confirmLabel: "Sign veto",
        tone: "danger",
      });
      if (!ok) return;
      await transact("Veto proposal", "veto", [id]);
      setStatus("Your veto was recorded.");
    });
  const cancelIt = () =>
    run(async () => {
      const ok = await askConfirm({
        title: "Cancel your proposal?",
        rows: [titleRow, ...detailRows],
        message: "A cancelled proposal cannot be executed. Create a new proposal if needed.",
        confirmLabel: "Sign cancellation",
        tone: "danger",
      });
      if (!ok) return;
      await transact("Cancelled", "cancel", [id]);
      setStatus("Proposal cancelled.");
    });
  const executeIt = () =>
    run(async () => {
      const ok = await askConfirm({
        title: spends ? "Send payment" : `Execute: ${kindLabels[kind]}`,
        rows: spends
          ? [
              ["Fund", fundDisplayName(fund.name)],
              ["Amount", money(value.proposal.amount)],
              ["Recipient", `${nameOf(value.proposal.recipient)} · ${value.proposal.recipient}`],
              ["Fund balance after payment", money(fund.balance - value.proposal.amount)],
            ]
          : [
              ["Fund", fundDisplayName(fund.name)],
              ["Details", summary],
            ],
        message: spends
          ? "Tokens are sent directly to the recipient. This cannot be undone."
          : "The rules change on the blockchain and other open proposals become invalid.",
        confirmLabel: spends ? "Sign and send payment" : "Sign and execute",
      });
      if (!ok) return;
      await transact("Execute proposal", "execute", [id]);
      setStatus(
        spends
          ? `Sent ${money(value.proposal.amount)} to ${nameOf(value.proposal.recipient)}.`
          : `Executed: ${summary}.`,
      );
    });
  const canCancel =
    isProposer &&
    (state === ProposalState.Active ||
      state === ProposalState.Approved ||
      state === ProposalState.Queued);
  const executeBlocked = busy || vote !== 1 || shortOfFunds || requestBlocked;
  return (
    <div className="proposal-workspace">
      <Breadcrumbs
        items={[{ label: fundDisplayName(fund.name), to: `/fund/${address}?tab=proposals` }]}
      />
      <header className="page-heading proposal-heading">
        <div>
          <span className="eyebrow">Proposal #{id.toString()}</span>
          <h1>{value.proposal.description}</h1>
          <p>Proposed by {nameOf(value.proposal.proposer)}</p>
        </div>
      </header>
      <div className="proposal-layout">
        <div className="proposal-content">
          <section className="card form-card proposal-intro">
            <h2>{kindLabels[kind]}</h2>
            <p>{summary}</p>
            {recipientIsMember && <Notice message={RECIPIENT_IS_APPROVER} />}
          </section>
          {requestProof && (
            <section className="card form-card">
              <h2>Funding request</h2>
              {requestProof.verified && requestProof.request ? (
                <>
                  <span className="pill green">Details match the on-chain hash</span>
                  <h3>{requestProof.request.title}</h3>
                  <p className="preserve-lines">{requestProof.request.details}</p>
                  <Link className="secondary-link" to={`/requests/${requestProof.request.id}`}>
                    Open request and discussion
                  </Link>
                  <small className="field-help">
                    Verified version {requestProof.request.version}.
                  </small>
                </>
              ) : (
                <Notice
                  kind="error"
                  message="The request is missing or its details do not match the on-chain hash. Approval and payment are paused in this interface. Open the fund's Requests tab to verify or recover the link, then refresh this page."
                />
              )}
            </section>
          )}
          <EvidencePanel
            fund={address}
            id={id}
            wallet={wallet}
            isMember={isMember}
            nameOf={nameOf}
            requestDigest={requestProof?.digest}
          />
          <section className="card form-card">
            <h2>Approver votes</h2>
            <div className="member-list">
              {ballots.map((ballot) => (
                <div className="member-row" key={ballot.member}>
                  <div>
                    <strong>
                      {nameOf(ballot.member)}
                      {ballot.member.toLowerCase() === wallet.address.toLowerCase() && " (you)"}
                    </strong>
                    <AddressDetails value={ballot.member} />
                  </div>
                  <span
                    className={`pill ${ballot.vote === 1 ? "green" : ballot.vote === 2 ? "red" : "gray"}`}
                  >
                    {ballot.vote === 1
                      ? "✓ Approved"
                      : ballot.vote === 2
                        ? "✕ Rejected"
                        : "○ Not voted"}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
        <section className="card proposal-detail proposal-sidebar">
          <div className="section-title">
            <span className="eyebrow">PROPOSAL #{id.toString()}</span>
            <span className={`pill ${statePills[state] ?? ""}`}>{stateLabels[state]}</span>
          </div>
          <h2>Review and decide</h2>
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
            aria-label={`${approvals} of ${required} approvals required`}
          >
            <div className="vote-meter-bar">
              <span style={{ width: `${Math.min(100, (approvals / required) * 100)}%` }} />
            </div>
            <small>
              {approvals} / {required} approvals required · {value.proposal.rejections} rejected
            </small>
          </div>
          {tiered && (
            <small className="field-help">
              {spends
                ? `This payment exceeds ${policy.largeSpendBps / 100}% of the balance and requires ${required} approvals instead of ${fund.threshold.toString()}.`
                : `Rule changes require ${required} approvals instead of ${fund.threshold.toString()}.`}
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
              aria-label={`${vetoes} of ${vetoLimit} vetoes`}
            >
              <div className="vote-meter-bar">
                <span style={{ width: `${Math.min(100, (vetoes / vetoLimit) * 100)}%` }} />
              </div>
              <small>
                {vetoes} / {vetoLimit} vetoes to block
              </small>
            </div>
          )}
          <div className="review-grid">
            {recovering && (
              <>
                <span>New wallet</span>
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
                  {spends ? "Recipient" : recovering ? "Approver being replaced" : "Approver"}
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
            <span>Proposed by</span>
            <strong>{nameOf(value.proposal.proposer)}</strong>
            <span>Voting deadline</span>
            <strong>
              {date(value.proposal.deadline)}
              {state === ProposalState.Active &&
                chainNow > 0n &&
                ` · ${remaining(value.proposal.deadline, chainNow)}`}
            </strong>
            {state === ProposalState.Queued && (
              <>
                <span>Executable after</span>
                <strong className="countdown">
                  {date(executableAt)}
                  {chainNow > 0n && ` · ${remaining(executableAt, chainNow, "ready")}`}
                </strong>
              </>
            )}
            <span>Your vote</span>
            <strong>{vote === 1 ? "Approve" : vote === 2 ? "Reject" : "Not voted"}</strong>
          </div>
          {recovering && (
            <Notice
              message={
                ownRecovery
                  ? "This proposal replaces YOUR wallet. If you did not request it, veto it during the waiting period."
                  : `Wallet replacement requires the other approvers' agreement and a waiting period of at least ${formatDuration(delay)}. The old wallet can veto during that period.`
              }
            />
          )}
          {state === ProposalState.Active && isMember && vote === 0 && (
            <div className="vote-actions">
              {relayEnabled && (
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={relayVote}
                    onChange={(event) => setRelayChoice(event.target.checked)}
                  />
                  <span>
                    Sponsor the network fee
                    {gas === 0n && "(your wallet has no test ETH)"}
                  </span>
                </label>
              )}
              <button
                className="primary"
                disabled={busy || requestBlocked}
                onClick={() => castVote(true)}
              >
                Approve
              </button>
              <button className="secondary" disabled={busy} onClick={() => castVote(false)}>
                Reject
              </button>
            </div>
          )}
          {state === ProposalState.Active && !isMember && (
            <Notice message="Only fund approvers can vote." />
          )}
          {state === ProposalState.Active && vote !== 0 && (
            <Notice message="Your vote is recorded." />
          )}
          {state === ProposalState.Superseded && (
            <Notice message="The approvers or approval rules changed after this proposal was created. Create a new proposal to proceed." />
          )}
          {state === ProposalState.Cancelled && (
            <Notice message="The proposer cancelled this proposal. It cannot be executed." />
          )}
          {state === ProposalState.Vetoed && (
            <Notice message="Enough vetoes were received. This proposal is permanently blocked." />
          )}
          {state === ProposalState.Approved && delay > 0 && (
            <div className="vote-actions">
              <Notice
                message={
                  vote !== 1
                    ? "Approved. An approver who voted to approve must queue it."
                    : `Approved. Waiting period: ${formatDuration(delay)}. Queue the proposal to start the countdown${recovering ? " (the old wallet can veto)" : policy.vetoThreshold ? " (approvers can veto)" : ""}.`
                }
              />
              <button
                className="primary"
                disabled={busy || vote !== 1 || requestBlocked}
                onClick={queueIt}
              >
                Start waiting period
              </button>
            </div>
          )}
          {state === ProposalState.Queued && (
            <div className="vote-actions">
              <Notice
                message={
                  !waitOver
                    ? `Waiting: cannot execute before ${date(executableAt)}. ${policy.vetoThreshold ? "Approvers can veto now. " : ownRecovery ? "You can veto now. " : ""}Review the proposal before the waiting period ends.`
                    : vote !== 1
                      ? "The waiting period has ended. An approver who voted to approve can execute it."
                      : shortOfFunds
                        ? `The fund has ${money(fund.balance)}, which is not enough. Add funds and try again.`
                        : changesRules(kind)
                          ? "The waiting period has ended. Executing this rule change invalidates other open proposals."
                          : "The waiting period has ended. You can execute this proposal once."
                }
              />
              {(policy.vetoThreshold > 0 || ownRecovery) && !waitOver && isMember && (
                <button className="secondary" disabled={busy || vetoedByMe} onClick={vetoIt}>
                  {vetoedByMe ? "You have vetoed" : "Veto proposal"}
                </button>
              )}
              <button
                className="primary"
                disabled={executeBlocked || !waitOver}
                onClick={executeIt}
              >
                {spends ? "Send payment" : "Execute proposal"}
              </button>
            </div>
          )}
          {state === ProposalState.Approved && delay === 0 && (
            <div className="vote-actions">
              <Notice
                message={
                  vote !== 1
                    ? "Approved. An approver who voted to approve can execute it."
                    : shortOfFunds
                      ? `The fund has ${money(fund.balance)}, which is not enough. Add funds and try again.`
                      : changesRules(kind)
                        ? "Approved. Executing this rule change invalidates other open proposals."
                        : "Approved. You can execute this proposal once."
                }
              />
              <button className="primary" disabled={executeBlocked} onClick={executeIt}>
                {spends ? "Send payment" : "Execute proposal"}
              </button>
            </div>
          )}
          {canCancel && (
            <div className="button-row">
              <button className="text-button" disabled={busy} onClick={cancelIt}>
                Cancel proposal
              </button>
            </div>
          )}
          <TxProgress stage={tx?.stage ?? null} label={tx?.label} />
          {status && <Notice message={status} kind="success" />}
          {error && <Notice message={error} kind="error" />}
        </section>
      </div>
    </div>
  );
}
