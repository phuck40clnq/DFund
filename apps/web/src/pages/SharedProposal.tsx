import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getAddress, type Address } from "viem";
import { fundingRequestDigest, type FundingRequestContent } from "@dfund/shared";
import { api, fetchMemberNames } from "../api";
import { askConfirm } from "../confirm";
import { useAutoRefresh, useNow } from "../hooks";
import { fundDisplayName } from "../fundDisplayName";
import {
  localDemo,
  money,
  publicClient,
  send,
  shortAddress,
  type EvmWallet,
  type TxStage,
} from "../chain";
import { AddressDetails, Notice, TxProgress } from "../ui";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { EvidencePanel } from "../components/Evidence";
import { ThemePill } from "../components/ThemePill";
import { policySentences } from "../proposalText";
import {
  formatRemaining,
  readSharedProposal,
  SharedKind,
  sharedFundAbi,
  SharedState,
  stateView,
  type SharedProposalInfo,
} from "../sharedChain";
import { sharedProposalSummary } from "../sharedText";
import { paysApprover, RECIPIENT_IS_APPROVER } from "../recipientNote";

// SC-08 of docs/plan-1112/05-app.md for a SharedFund proposal.

const kindNames = [
  "Payment",
  "Add member",
  "Remove member",
  "Change approvals required",
  "Change approval rules",
  "Replace a member's wallet",
  "Dissolve the fund",
];
const ZERO_HASH = `0x${"0".repeat(64)}`;

export function SharedProposalPage({
  address,
  id,
  wallet,
}: {
  address: Address;
  id: bigint;
  wallet: EvmWallet;
}) {
  const me = getAddress(wallet.address);
  const [value, setValue] = useState<SharedProposalInfo | null>(null);
  const [fund, setFund] = useState<{
    name: string;
    members: readonly Address[];
    vetoThreshold: number;
    threshold: number;
    balance: bigint;
  } | null>(null);
  const [ballots, setBallots] = useState<{ member: Address; vote: number }[]>([]);
  const [vetoedByMe, setVetoedByMe] = useState(false);
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const [theme, setTheme] = useState<string | null>(null);
  const [requestProof, setRequestProof] = useState<{
    digest: string;
    request: FundingRequestContent | null;
    verified: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [tx, setTx] = useState<{ label: string; stage: TxStage } | null>(null);
  const txFailed = useRef(false);
  const now = useNow();

  const refresh = useCallback(async () => {
    const read = <T,>(functionName: string, args: readonly unknown[] = []) =>
      publicClient.readContract({
        address,
        abi: sharedFundAbi,
        functionName: functionName as never,
        args: args as never,
      }) as Promise<T>;
    const [
      proposal,
      name,
      members,
      policy,
      threshold,
      token,
      vetoed,
      digest,
      memberNames,
      profile,
    ] = await Promise.all([
      readSharedProposal(address, id),
      read<string>("name"),
      read<readonly Address[]>("members"),
      read<readonly [number, number, number, number]>("policy"),
      read<bigint>("threshold"),
      read<Address>("token"),
      read<boolean>("vetoed", [id, me]),
      read<string>("requestHash", [id]),
      fetchMemberNames(address).catch(() => new Map<string, string>()),
      api<{ theme?: string }>(`/funds/${address}/profile`).catch(() => null),
    ]);
    const [votes, balance] = await Promise.all([
      Promise.all(members.map((member) => read<number>("votes", [id, member]))),
      publicClient.readContract({
        address: token,
        abi: [
          {
            type: "function",
            name: "balanceOf",
            stateMutability: "view",
            inputs: [{ name: "", type: "address" }],
            outputs: [{ name: "", type: "uint256" }],
          },
        ] as const,
        functionName: "balanceOf",
        args: [address],
      }),
    ]);
    if (digest !== ZERO_HASH) {
      const linked = await api<{ request: FundingRequestContent | null }>(
        `/funds/${address}/proposals/${id}/request`,
      ).catch(() => ({ request: null }));
      const row = linked.request;
      setRequestProof({
        digest,
        request: row,
        verified:
          row !== null &&
          fundingRequestDigest(row) === digest &&
          row.fund_address.toLowerCase() === address.toLowerCase() &&
          row.recipient.toLowerCase() === proposal.proposal.recipient.toLowerCase() &&
          BigInt(row.amount) === proposal.proposal.amount,
      });
    } else setRequestProof(null);
    setValue(proposal);
    setFund({
      name,
      members,
      vetoThreshold: Number(policy[3]),
      threshold: Number(threshold),
      balance,
    });
    setBallots(members.map((member, index) => ({ member, vote: Number(votes[index] ?? 0) })));
    setVetoedByMe(vetoed);
    setNames(memberNames);
    setTheme(profile?.theme ?? null);
  }, [address, id, me]);
  useEffect(() => {
    queueMicrotask(() => {
      refresh().catch((cause: Error) => setError(cause.message));
    });
  }, [refresh]);
  useAutoRefresh(refresh, busy, localDemo ? 4000 : 15000);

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

  if (!value || !fund)
    return error ? <Notice message={error} kind="error" /> : <div>Loading proposal…</div>;
  const proposal = value.proposal;
  const view = stateView(value.state, proposal, now);
  const nameOf = (member: string) =>
    member.toLowerCase() === me.toLowerCase()
      ? "You"
      : (names.get(member.toLowerCase()) ?? shortAddress(member));
  const isMember = fund.members.some((member) => member.toLowerCase() === me.toLowerCase());
  const myVote =
    ballots.find((ballot) => ballot.member.toLowerCase() === me.toLowerCase())?.vote ?? 0;
  const isProposer = proposal.proposer.toLowerCase() === me.toLowerCase();
  const oldOwner =
    proposal.kind === SharedKind.ReplaceMember &&
    proposal.recipient.toLowerCase() === me.toLowerCase();
  const recipientIsMember =
    (proposal.kind === SharedKind.Spend || proposal.kind === SharedKind.Dissolve) &&
    paysApprover(proposal.recipient, fund.members);
  const requestBlocked = requestProof !== null && !requestProof.verified;
  const canVote = isMember && myVote === 0 && view.state === SharedState.Active;
  const canVeto =
    isMember &&
    !vetoedByMe &&
    ((view.state === SharedState.Timelocked && fund.vetoThreshold > 0) ||
      (oldOwner && (view.state === SharedState.Active || view.state === SharedState.Timelocked)));
  const canCancel =
    isProposer &&
    (view.state === SharedState.Active ||
      view.state === SharedState.Timelocked ||
      view.state === SharedState.Executable);
  // R-43, O7: anyone signed in can execute once the waiting period is over, members or not.
  const canExecute = view.state === SharedState.Executable;

  async function vote(approve: boolean) {
    const ok = await askConfirm({
      title: approve ? `Approve proposal #${id}?` : `Reject proposal #${id}?`,
      rows: [
        ["Proposal", sharedProposalSummary(proposal, nameOf)],
        ["Approvals", `${proposal.approvals} of ${value!.required} needed`],
        ...(recipientIsMember ? ([["Note", RECIPIENT_IS_APPROVER]] as [string, string][]) : []),
      ],
      confirmLabel: approve ? "Sign and approve" : "Sign and reject",
    });
    if (!ok) return;
    await send(
      wallet,
      address,
      sharedFundAbi,
      "vote",
      [id, approve],
      track(approve ? "Approve" : "Reject"),
    );
    setStatus(approve ? "Your approval was recorded." : "Your rejection was recorded.");
  }
  async function veto() {
    const ok = await askConfirm({
      title: `Veto proposal #${id}?`,
      rows: [["Vetoes", `${proposal.vetoes} so far, ${fund!.vetoThreshold} block it`]],
      message: "A veto is only possible during the waiting period.",
      confirmLabel: "Sign and veto",
      tone: "danger",
    });
    if (!ok) return;
    await send(wallet, address, sharedFundAbi, "veto", [id], track("Veto"));
    setStatus("Your veto was recorded.");
  }
  async function cancel() {
    const ok = await askConfirm({
      title: `Cancel proposal #${id}?`,
      confirmLabel: "Sign and cancel",
      tone: "danger",
    });
    if (!ok) return;
    await send(wallet, address, sharedFundAbi, "cancel", [id], track("Cancel"));
    setStatus("The proposal was cancelled.");
  }
  async function execute() {
    // R-81: read the state as the next block will see it; "latest" may still carry the old block's time.
    const fresh = await readSharedProposal(address, id, "pending").catch(() => null);
    if (!fresh) throw new Error("Could not read the fund's numbers. Nothing was signed.");
    if (fresh.state !== SharedState.Executable)
      throw new Error(stateView(fresh.state, fresh.proposal, Math.floor(Date.now() / 1000)).label);
    const ok = await askConfirm({
      title: `Execute proposal #${id}?`,
      rows: [
        ["Proposal", sharedProposalSummary(fresh.proposal, nameOf)],
        ...(fresh.proposal.kind === SharedKind.Spend
          ? ([
              ["Amount", money(fresh.proposal.amount)],
              ["Recipient", getAddress(fresh.proposal.recipient)],
            ] as [string, string][])
          : []),
      ],
      message:
        "Anyone can execute after the waiting period. The amount and the recipient cannot be changed.",
      confirmLabel: "Sign and execute",
    });
    if (!ok) return;
    await send(wallet, address, sharedFundAbi, "execute", [id], track("Execute"), {
      blockTag: "pending",
    });
    setStatus(`Proposal #${id} was executed.`);
  }

  return (
    <div className="proposal-workspace themed" data-theme={theme ?? "community"}>
      <Breadcrumbs items={[{ label: fundDisplayName(fund.name), to: `/fund/${address}` }]} />
      <header className="page-heading proposal-heading">
        <div>
          <ThemePill theme={theme} />
          <span className="eyebrow">Proposal #{id.toString()}</span>
          <h1>{proposal.description}</h1>
          <p>Proposed by {nameOf(proposal.proposer)}</p>
        </div>
      </header>
      {status && <Notice message={status} kind="success" />}
      {error && <Notice message={error} kind="error" />}
      <TxProgress stage={tx?.stage ?? null} label={tx?.label} />
      <div className="proposal-layout">
        <div className="proposal-content">
          <section className="card form-card proposal-intro">
            <h2>{kindNames[proposal.kind] ?? "Proposal"}</h2>
            <p>{sharedProposalSummary(proposal, nameOf)}</p>
            {proposal.kind === SharedKind.SetPolicy &&
              policySentences(proposal.amount, fund.members.length, fund.threshold).map((line) => (
                <p key={line}>{line}</p>
              ))}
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
                </>
              ) : (
                <Notice
                  kind="error"
                  message="The request is missing or its details do not match the on-chain hash. Execution is paused in this interface."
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
            <h2>Votes</h2>
            <div className="member-list">
              {ballots.map((ballot) => (
                <div className="member-row" key={ballot.member}>
                  <div>
                    <strong>{nameOf(ballot.member)}</strong>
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
          <span className={`pill ${view.tone}`}>{view.label}</span>
          {view.until !== undefined && view.until > now && (
            <p>
              <span className="countdown" role="timer">
                {formatRemaining(view.until - now)}
              </span>{" "}
              {view.untilLabel}
            </p>
          )}
          <div className="review-grid">
            <span>Approvals</span>
            <strong>
              {proposal.approvals} of {value.required}
            </strong>
            <span>Rejections</span>
            <strong>{proposal.rejections}</strong>
            {fund.vetoThreshold > 0 && (
              <>
                <span>Vetoes</span>
                <strong>
                  {proposal.vetoes} of {fund.vetoThreshold}
                </strong>
              </>
            )}
            {proposal.kind === SharedKind.Spend && (
              <>
                <span>Fund balance</span>
                <strong>{money(fund.balance)}</strong>
              </>
            )}
          </div>
          {canVote && (
            <div className="button-row">
              <button className="primary" disabled={busy} onClick={() => action(() => vote(true))}>
                Approve
              </button>
              <button
                className="secondary"
                disabled={busy}
                onClick={() => action(() => vote(false))}
              >
                Reject
              </button>
            </div>
          )}
          {canExecute && (
            <>
              <button
                className="primary"
                disabled={busy || requestBlocked}
                onClick={() => action(execute)}
              >
                {busy ? "Sending…" : "Execute"}
              </button>
              {proposal.kind === SharedKind.Spend && fund.balance < proposal.amount && (
                <p className="field-help">
                  The fund has less than this payment right now. Execution fails until it has more.
                </p>
              )}
            </>
          )}
          {view.state === SharedState.Timelocked && (
            <p className="field-help">Not executable until the waiting period ends.</p>
          )}
          {canVeto && (
            <button className="secondary" disabled={busy} onClick={() => action(veto)}>
              Veto
            </button>
          )}
          {canCancel && (
            <button className="text-button" disabled={busy} onClick={() => action(cancel)}>
              Cancel proposal
            </button>
          )}
        </section>
      </div>
    </div>
  );
}
