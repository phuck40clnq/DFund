import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { decodeEventLog, getAddress, type Address, type Hex } from "viem";
import {
  treasuryAbi,
  fundEventAbi,
  formatToken,
  TOKEN_SYMBOL,
  fundingRequestDigest,
} from "@dfund/shared";
import { api, fetchFundRecipients, json, type FundRecipient } from "../api";
import { proposalExecuted, requestsInView } from "../requestState";
import { publicClient, send, type EvmWallet, type TxStage } from "../chain";
import { isSharedFund, sharedFundAbi } from "../sharedChain";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { askConfirm } from "../confirm";
import { Notice, TxProgress, CopyButton, AddressDetails } from "../ui";
import { useAutoRefresh } from "../hooks";
import { paysApprover, RECIPIENT_IS_APPROVER } from "../recipientNote";

/** R-73: the fund's members, read from the chain; both contracts share `members()`. */
const readMembers = (fund: string) =>
  publicClient.readContract({
    address: getAddress(fund),
    abi: sharedFundAbi,
    functionName: "members",
  }) as Promise<readonly Address[]>;

type FundingRequest = {
  id: string;
  fund_address: string;
  creator: string;
  title: string;
  details: string;
  recipient: string;
  amount: string;
  version: number;
  digest: Hex;
  status: string;
  review_note: string;
  proposal_id: string | null;
  result: string;
  display_name?: string;
};
const statusLabels: Record<string, string> = {
  submitted: "Under review",
  changes_requested: "Changes requested",
  ready: "Ready for approval",
  declined: "Declined",
  linked: "On-chain proposal",
};
export function Requests({
  fund,
  onChainOnly,
  onToggleView,
  proposalStatuses,
  renderProposals,
}: {
  fund: string;
  onChainOnly: boolean;
  onToggleView: () => void;
  proposalStatuses: ReadonlyMap<string, string>;
  renderProposals: (linked: ReadonlySet<string>) => ReactNode;
}) {
  const [items, setItems] = useState<FundingRequest[] | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState(""),
    [details, setDetails] = useState(""),
    [recipient, setRecipient] = useState(""),
    [amount, setAmount] = useState("");
  const [recipients, setRecipients] = useState<FundRecipient[]>([]);
  const [recipientChoice, setRecipientChoice] = useState("");
  const [recipientError, setRecipientError] = useState("");
  const [loadingRecipients, setLoadingRecipients] = useState(true);
  const navigate = useNavigate();
  const loadRecipients = useCallback(async () => {
    setLoadingRecipients(true);
    setRecipientError("");
    try {
      setRecipients(await fetchFundRecipients(fund));
    } catch {
      setRecipientError("Could not load members. Retry or enter a wallet address.");
    } finally {
      setLoadingRecipients(false);
    }
  }, [fund]);
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (showForm && !cancelled) void loadRecipients();
    });
    return () => {
      cancelled = true;
    };
  }, [showForm, loadRecipients]);
  const load = useCallback(async () => {
    setItems((await api<{ requests: FundingRequest[] }>(`/funds/${fund}/requests`)).requests);
  }, [fund]);
  useEffect(() => {
    queueMicrotask(() => {
      void load().catch((e: Error) => {
        setError(e.message);
        setItems((previous) => previous ?? []);
      });
    });
  }, [load]);
  useAutoRefresh(load, busy, 15000);
  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string }>(`/funds/${fund}/requests`, {
        method: "POST",
        body: json({
          title,
          details,
          recipient: recipientChoice === "manual" ? recipient : recipientChoice,
          amount,
        }),
      });
      navigate(`/requests/${result.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not submit the request");
    } finally {
      setBusy(false);
    }
  }
  const linked = new Set(items?.flatMap(({ proposal_id }) => proposal_id ?? []));
  const visibleRequests = items && requestsInView(items, onChainOnly);
  const proposalRows = items && renderProposals(linked);
  return (
    <section className="card form-card">
      <div className="section-title">
        <h2>{onChainOnly ? "On-chain proposals" : "Funding requests"}</h2>
        <div className="button-row">
          <button type="button" className="secondary" onClick={onToggleView}>
            {onChainOnly ? "All requests" : "On-chain"}
          </button>
          {!onChainOnly && (
            <button type="button" className="primary" onClick={() => setShowForm((v) => !v)}>
              {showForm ? "Close form" : "New request"}
            </button>
          )}
        </div>
      </div>
      {error && <Notice message={error} kind="error" />}
      {!onChainOnly && showForm && (
        <form onSubmit={create}>
          <label>
            Title
            <input
              required
              minLength={2}
              maxLength={80}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            What will this fund support?
            <textarea
              required
              minLength={10}
              maxLength={5000}
              rows={5}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Explain the goal, budget and expected outcome."
            />
          </label>
          <div className="two-columns">
            <label>
              {`Amount (${TOKEN_SYMBOL})`}
              <input
                required
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <div>
              <label>
                Recipient
                <select
                  required
                  value={recipientChoice}
                  disabled={busy}
                  onChange={(event) => setRecipientChoice(event.target.value)}
                >
                  <option value="" disabled>
                    {loadingRecipients ? "Loading members..." : "Choose a member"}
                  </option>
                  {recipients.map((person) => (
                    <option key={person.address} value={person.address}>
                      {person.username ? `@${person.username}` : person.displayName}
                    </option>
                  ))}
                  <option value="manual">Other wallet</option>
                </select>
              </label>
              {recipientChoice === "manual" ? (
                <label>
                  Wallet address
                  <input
                    required
                    value={recipient}
                    disabled={busy}
                    placeholder="0x..."
                    onChange={(event) => setRecipient(event.target.value)}
                  />
                </label>
              ) : (
                recipientChoice && <AddressDetails value={recipientChoice} />
              )}
              {recipientError && (
                <>
                  <p role="status">{recipientError}</p>
                  <button
                    className="text-button"
                    type="button"
                    disabled={loadingRecipients}
                    onClick={() => void loadRecipients()}
                  >
                    Retry members
                  </button>
                </>
              )}
            </div>
          </div>
          <button className="primary" disabled={busy}>
            {busy ? "Submitting…" : "Submit request"}
          </button>
        </form>
      )}
      <div>
        {visibleRequests?.map((item) => (
          <Link className="proposal-row" key={item.id} to={`/requests/${item.id}`}>
            <div>
              <strong>{item.title}</strong>
              <small>
                {item.display_name ?? "Member"} · {formatToken(BigInt(item.amount))}
              </small>
            </div>
            <span className="pill">
              {(item.proposal_id && proposalStatuses.get(item.proposal_id)) ||
                statusLabels[item.status]}
            </span>
          </Link>
        ))}
      </div>
      {proposalRows}
      {!items && <p role="status">Loading requests…</p>}
      {items && !visibleRequests?.length && !proposalRows && (onChainOnly || !showForm) && (
        <p>{onChainOnly ? "No proposals yet." : "No requests yet."}</p>
      )}
    </section>
  );
}

type RequestData = {
  request: FundingRequest;
  canReview: boolean;
  /** Which contract numbering `proposalState` uses (SharedFund and old funds differ). */
  fundKind: "shared" | "legacy";
  proposalState: number | null;
  comments: { id: string; body: string; display_name: string; created_at: string }[];
};
export function RequestPage({ wallet }: { wallet: EvmWallet }) {
  const { id } = useParams(),
    navigate = useNavigate();
  const [data, setData] = useState<RequestData | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [comment, setComment] = useState(""),
    [note, setNote] = useState(""),
    [revision, setRevision] = useState(""),
    [outcome, setOutcome] = useState(""),
    [stage, setStage] = useState<TxStage | null>(null),
    [recoveryId, setRecoveryId] = useState(""),
    [approverRecipient, setApproverRecipient] = useState(false);
  const load = useCallback(async () => {
    const next = await api<RequestData>(`/requests/${id}`);
    setData(next);
    // A failed chain read shows no label; the confirmation reads again before signing.
    setApproverRecipient(
      await readMembers(next.request.fund_address).then(
        (members) => paysApprover(next.request.recipient, members),
        () => false,
      ),
    );
  }, [id]);
  useEffect(() => {
    queueMicrotask(() => {
      void load().catch((e) => setError(e.message));
    });
  }, [load]);
  useAutoRefresh(load, busy, 15000);
  async function act(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed");
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return <Notice message={error || "Loading request…"} kind={error ? "error" : undefined} />;
  const row = data.request,
    isAuthor = row.creator.toLowerCase() === wallet.address.toLowerCase();
  async function sponsor() {
    if (fundingRequestDigest(row) !== row.digest)
      throw new Error(
        "The request details do not match their saved hash. Refresh and verify the request before submitting it.",
      );
    const members = await readMembers(row.fund_address).catch(() => {
      throw new Error("Could not read the fund's members from the blockchain. Nothing was signed.");
    });
    if (
      !(await askConfirm({
        title: "Create an on-chain proposal?",
        rows: [
          ["Request", row.title],
          ["Amount", formatToken(BigInt(row.amount))],
          ["Recipient", row.recipient],
          ...(paysApprover(row.recipient, members)
            ? ([["Note", RECIPIENT_IS_APPROVER]] as [string, string][])
            : []),
        ],
        message:
          "The request details are locked by their hash. Approvers must vote separately before any payment.",
        confirmLabel: "Sign and submit",
      }))
    )
      return;
    // 05-app.md SC-12: same function and event on both contracts; call each with its own ABI.
    const shared = await isSharedFund(row.fund_address);
    const { receipt } = await send(
      wallet,
      getAddress(row.fund_address),
      shared ? sharedFundAbi : treasuryAbi,
      "createRequestProposal",
      [getAddress(row.recipient), BigInt(row.amount), row.title, row.digest],
      setStage,
    );
    let proposalId: bigint | undefined;
    for (const log of receipt.logs) {
      try {
        const event = decodeEventLog({ abi: fundEventAbi, data: log.data, topics: log.topics });
        if (event.eventName === "ProposalCreated") proposalId = event.args.id;
      } catch {
        /* Other events. */
      }
    }
    if (proposalId === undefined)
      throw new Error(
        "Proposal created but its ID could not be read. Use the recovery field below.",
      );
    setRecoveryId(proposalId.toString());
    await api(`/requests/${id}/link`, {
      method: "POST",
      body: json({ proposalId: proposalId.toString() }),
    });
    navigate(`/fund/${getAddress(row.fund_address)}/proposal/${proposalId}`);
  }
  return (
    <>
      <Breadcrumbs
        items={[
          { label: "Fund requests", to: `/fund/${getAddress(row.fund_address)}?tab=requests` },
        ]}
      />
      <header className="page-heading">
        <div>
          <span className="eyebrow">FUNDING REQUEST · VERSION {row.version}</span>
          <h1>{row.title}</h1>
          <p>{statusLabels[row.status]}</p>
        </div>
        <strong className="detail-amount">{formatToken(BigInt(row.amount))}</strong>
      </header>
      {error && <Notice message={error} kind="error" />}
      <TxProgress stage={stage} />
      <div className="two-columns">
        <section className="card form-card">
          <h2>Plan and budget</h2>
          <p className="preserve-lines">{row.details}</p>
          <div className="review-grid">
            <span>Recipient</span>
            <div className="request-address">
              <code>{row.recipient}</code>
              <CopyButton value={row.recipient} label="Copy address" />
            </div>
          </div>
          {approverRecipient && <Notice message={RECIPIENT_IS_APPROVER} />}
          <details>
            <summary>Verify request details</summary>
            <p>The on-chain proposal records this version's details hash.</p>
            <div className="request-address">
              <code>{row.digest}</code>
              <CopyButton value={row.digest} label="Copy hash" />
            </div>
          </details>
          {row.review_note && <Notice message={row.review_note} />}
          <h3 className="section-gap">Discussion</h3>
          {data.comments.map((item) => (
            <div className="request-comment" key={item.id}>
              <strong>{item.display_name}</strong>
              <p className="preserve-lines">{item.body}</p>
            </div>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act(async () => {
                await api(`/requests/${id}/comments`, {
                  method: "POST",
                  body: json({ body: comment }),
                });
                setComment("");
              });
            }}
          >
            <label>
              Add a comment
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                maxLength={2000}
                required
                rows={3}
              />
            </label>
            <button className="secondary" disabled={busy}>
              Post comment
            </button>
          </form>
        </section>
        <section className="card form-card">
          <h2>Next step</h2>
          {row.proposal_id !== null ? (
            <>
              <Link
                className="primary"
                to={`/fund/${getAddress(row.fund_address)}/proposal/${row.proposal_id}`}
              >
                Open on-chain proposal
              </Link>
            </>
          ) : (
            <p>
              {row.status === "ready"
                ? "Ready for an approver to submit."
                : row.status === "declined"
                  ? "This request was declined."
                  : row.status === "changes_requested"
                    ? "Update the plan and resubmit."
                    : "Awaiting review."}
            </p>
          )}
          {data.canReview && ["submitted", "changes_requested", "ready"].includes(row.status) && (
            <>
              <label>
                Review note
                <textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={2000}
                  rows={3}
                />
              </label>
              <div className="button-row">
                {row.status !== "ready" && (
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      void act(async () => {
                        await api(`/requests/${id}/review`, {
                          method: "POST",
                          body: json({ status: "ready", note }),
                        });
                      })
                    }
                  >
                    Mark ready for approval
                  </button>
                )}
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      await api(`/requests/${id}/review`, {
                        method: "POST",
                        body: json({ status: "changes_requested", note }),
                      });
                    })
                  }
                >
                  Request changes
                </button>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      await api(`/requests/${id}/review`, {
                        method: "POST",
                        body: json({ status: "declined", note }),
                      });
                    })
                  }
                >
                  Decline
                </button>
              </div>
              {row.status === "ready" && (
                <>
                  <button className="primary" disabled={busy} onClick={() => void act(sponsor)}>
                    Submit for on-chain approval
                  </button>
                  <details>
                    <summary>Link an already submitted proposal</summary>
                    <p>Transaction succeeded but the link is missing? Enter the proposal ID.</p>
                    <label>
                      Proposal ID
                      <input
                        inputMode="numeric"
                        value={recoveryId}
                        onChange={(e) => setRecoveryId(e.target.value)}
                      />
                    </label>
                    <button
                      className="secondary"
                      disabled={busy || !recoveryId}
                      onClick={() =>
                        void act(async () => {
                          await api(`/requests/${id}/link`, {
                            method: "POST",
                            body: json({ proposalId: recoveryId }),
                          });
                        })
                      }
                    >
                      Verify and link
                    </button>
                  </details>
                </>
              )}
            </>
          )}
          {isAuthor && ["submitted", "changes_requested"].includes(row.status) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  await api(`/requests/${id}`, {
                    method: "PATCH",
                    body: json({ details: revision }),
                  });
                  setRevision("");
                });
              }}
            >
              <label>
                Revised plan
                <textarea
                  required
                  minLength={10}
                  maxLength={5000}
                  rows={5}
                  placeholder={row.details}
                  value={revision}
                  onChange={(e) => setRevision(e.target.value)}
                />
              </label>
              <button className="secondary" disabled={busy}>
                Save revision and resubmit
              </button>
            </form>
          )}
          {isAuthor && proposalExecuted(data.fundKind, data.proposalState) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void act(async () => {
                  await api(`/requests/${id}/result`, {
                    method: "POST",
                    body: json({ result: outcome }),
                  });
                  setOutcome("");
                });
              }}
            >
              <label>
                Outcome report
                <textarea
                  required
                  minLength={10}
                  maxLength={5000}
                  rows={4}
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  placeholder="Describe what was completed."
                />
              </label>
              <button className="secondary" disabled={busy}>
                Save outcome
              </button>
            </form>
          )}
          {row.result && (
            <>
              <h3 className="section-gap">Reported outcome</h3>
              <p className="preserve-lines">{row.result}</p>
              <small className="field-help">Self-reported by the requester.</small>
            </>
          )}
        </section>
      </div>
    </>
  );
}
