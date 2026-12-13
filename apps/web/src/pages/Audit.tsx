import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getAddress, type PublicClient } from "viem";
import {
  counted,
  auditFund,
  auditSharedFund,
  formatDuration,
  type AuditReport,
  type FundEvent,
  type SharedAuditReport,
} from "@dfund/shared";
import { CopyButton, ExplorerLink, Notice, ShowMore } from "../ui";
import {
  kindLabels,
  localDemo,
  money,
  publicClient,
  shortAddress,
  stateLabels,
  validAddress,
} from "../chain";
import { api } from "../api";
import { isSharedFund } from "../sharedChain";
import { AuditFundPicker, type AuditFundOption } from "../components/AuditFundPicker";
import { SharedAuditReportView } from "../components/SharedAuditReport";
import { statePills } from "../proposalText";

function describe(event: FundEvent) {
  switch (event.name) {
    case "Contribution":
      return `${shortAddress(event.member)} contributed ${money(event.amount)}`;
    case "ProposalCreated":
      return `${shortAddress(event.proposer)} created proposal #${event.id} (${kindLabels[event.kind] ?? event.kind})`;
    case "VoteCast":
      return `${shortAddress(event.member)} ${event.approve ? "approved" : "rejected"} #${event.id}`;
    case "ProposalExecuted":
      return `${shortAddress(event.executor)} executed #${event.id}`;
    case "MemberAdded":
      return `${shortAddress(event.member)} became an approver`;
    case "MemberRemoved":
      return `${shortAddress(event.member)} ${event.voluntary ? "left the fund" : "was removed"}, refunded ${money(event.refund)}`;
    case "ThresholdChanged":
      return `Required approvals: ${event.threshold} votes`;
    case "ProposalQueued":
      return `${shortAddress(event.member)} queued #${event.id}, requiring ${event.required} votes`;
    case "VetoCast":
      return `${shortAddress(event.member)} vetoed #${event.id} (${event.vetoes} votes)`;
    case "ProposalCancelled":
      return `${shortAddress(event.proposer)} cancelled #${event.id}`;
    case "PolicyChanged":
      return `Policy: ${
        event.policy.largeSpendBps
          ? `payments over ${event.policy.largeSpendBps / 100}% requires ${event.policy.largeThreshold} votes`
          : "no payment tiers"
      }, ${event.policy.timelock ? `wait ${formatDuration(event.policy.timelock)}` : "no waiting period"}, ${
        event.policy.vetoThreshold ? `${event.policy.vetoThreshold} vetoes` : "vetoes disabled"
      }`;
  }
}

/**
 * Verification replays blockchain events independently. An optional authenticated
 * server list helps select a fund; it never supplies verification results.
 */
export function AuditPage({ signedIn = false }: { signedIn?: boolean }) {
  const { address: raw } = useParams();
  const navigate = useNavigate();
  const [funds, setFunds] = useState<AuditFundOption[]>([]);
  const [listLoading, setListLoading] = useState(signedIn);
  const [listFailed, setListFailed] = useState(false);
  const [listAttempt, setListAttempt] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [verification, setVerification] = useState<{
    address: string;
    report?: AuditReport;
    shared?: SharedAuditReport;
    progress?: string;
    error?: string;
  } | null>(null);
  const address = raw && validAddress(raw) ? getAddress(raw) : null;

  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setListLoading(true);
      setListFailed(false);
      api<{ funds: AuditFundOption[] }>("/funds")
        .then((data) => {
          if (!cancelled) setFunds(data.funds.filter((fund) => validAddress(fund.fund_address)));
        })
        .catch(() => {
          if (!cancelled) setListFailed(true);
        })
        .finally(() => {
          if (!cancelled) setListLoading(false);
        });
    });
    return () => {
      cancelled = true;
    };
  }, [signedIn, listAttempt]);

  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setVerification({ address, progress: "" });
      // R-75: the old checks are for the old contracts. Ask sharedFundVersion() first (05-app.md §2.6).
      // A failed read says nothing about the kind, so run neither set of checks on it.
      void isSharedFund(address).then(
        (shared) => {
          if (cancelled) return;
          if (shared) runSharedAudit();
          else runAudit();
        },
        () => {
          if (!cancelled)
            setVerification({
              address,
              error: "Could not read this fund from the blockchain. Try again.",
            });
        },
      );
    });
    const options = {
      // https://sepolia.base.org refuses eth_getLogs over more than 200 blocks.
      chunk: localDemo ? 100_000n : 200n,
      onProgress: (progress: string) => {
        if (!cancelled) setVerification({ address, progress });
      },
    };
    const failed = (cause: unknown) => {
      if (!cancelled)
        setVerification({
          address,
          error: cause instanceof Error ? cause.message : "Verification failed. Try again.",
        });
    };
    const runSharedAudit = () =>
      auditSharedFund(publicClient as unknown as PublicClient, address, options)
        .then((shared) => {
          if (!cancelled) setVerification({ address, shared });
        })
        .catch(failed);
    const runAudit = () =>
      auditFund(publicClient as unknown as PublicClient, address, options)
        .then((report) => {
          if (!cancelled) setVerification({ address, report });
        })
        .catch(failed);
    return () => {
      cancelled = true;
    };
  }, [address, attempt]);

  function verify(target: string) {
    const next = getAddress(target);
    if (next === address) setAttempt((value) => value + 1);
    else navigate(`/audit/${next}`);
  }
  // Never display another fund's results while the route/request changes.
  const current = verification?.address === address ? verification : null;
  const report = current?.report ?? null;
  const shared = current?.shared ?? null;
  const progress = current?.progress ?? "";
  const error = raw && !address ? "Invalid fund address." : (current?.error ?? "");
  const failed = report?.checks.filter((check) => !check.ok).length ?? 0;
  return (
    <div className="audit-page">
      <header className="page-heading">
        <h1>Verify</h1>
      </header>
      <AuditFundPicker
        key={raw ?? ""}
        funds={funds}
        signedIn={signedIn}
        loading={listLoading}
        failed={listFailed}
        initialAddress={raw ?? ""}
        onVerify={verify}
        onRetry={() => setListAttempt((value) => value + 1)}
      />
      {error && <Notice message={error} kind="error" />}
      {address && !report && !shared && !error && <Notice message={`Verifying… ${progress}`} />}
      {shared && <SharedAuditReportView report={shared} />}
      {report && (
        <>
          <Notice
            kind={failed ? "error" : "success"}
            message={
              failed
                ? `${failed} of ${report.checks.length} checks failed. Review the details.`
                : `All ${report.checks.length} checks passed across ${report.events.length} events (blocks ${report.fromBlock} to ${report.toBlock}).`
            }
          />
          <dl className="fund-metrics audit-metrics">
            <div className="fund-metric">
              <dt>On-chain balance</dt>
              <dd>{money(report.balance)}</dd>
              <dd className="audit-metric-note">{report.name}</dd>
            </div>
            <div className="fund-metric">
              <dt>Approval rules</dt>
              <dd>
                {report.threshold.toString()} / {report.members.length}
              </dd>
              <dd className="audit-metric-note">
                voting period {formatDuration(Number(report.votingDuration))}
                {report.policy.timelock > 0 &&
                  ` · waiting period ${formatDuration(report.policy.timelock)}`}
                {report.policy.vetoThreshold > 0 &&
                  ` · ${counted(report.policy.vetoThreshold, "veto", "vetoes")}`}
              </dd>
            </div>
            <div className="fund-metric">
              <dt>Proposals</dt>
              <dd>{report.proposals.length}</dd>
              <dd className="audit-metric-note">Rule changes {report.epoch}</dd>
            </div>
          </dl>
          <section className="card form-card">
            <h2>Checks</h2>
            <div className="audit-checks">
              <ShowMore
                items={[...report.checks].sort((x, y) => Number(x.ok) - Number(y.ok))}
                limit={Math.max(4, report.checks.filter((check) => !check.ok).length)}
                noun="checks"
              >
                {(check) => (
                  <div className={`audit-check ${check.ok ? "ok" : "bad"}`} key={check.id}>
                    <span role="img" aria-label={check.ok ? "Passed" : "Failed"}>
                      {check.ok ? "✔" : "✖"}
                    </span>
                    <div>
                      <strong>{check.label}</strong>
                      <small>{check.detail}</small>
                    </div>
                  </div>
                )}
              </ShowMore>
            </div>
          </section>
          <section className="card form-card">
            <h2>Contract details</h2>
            <div className="review-grid">
              <span>Contract</span>
              <strong>
                <span className="address-chip" title={report.fund}>
                  {report.fund}
                  <CopyButton value={report.fund} label="Copy address" className="" />
                </span>
              </strong>
              <span>Token</span>
              <strong>
                <span className="address-chip" title={report.token}>
                  <ExplorerLink type="address" value={report.token}>
                    {report.token}
                  </ExplorerLink>
                </span>
              </strong>
              <span>Contract size</span>
              <strong>{report.codeSize} bytes; no upgrade or owner privileges</strong>
            </div>
            <p>
              Verify from the command line: <code>pnpm verify:fund {report.fund}</code>
            </p>
          </section>
          <section className="card form-card">
            <h2>Approvers</h2>
            <div className="member-list">
              <ShowMore items={report.members} limit={5} noun="members">
                {(member) => (
                  <div className="member-row" key={member.address}>
                    <div>
                      <strong title={member.address}>{member.address}</strong>
                    </div>
                    <div>
                      <span className="pill">Contributed {money(member.contributed)}</span>
                      {!report.treasury && (
                        <span className="pill">Withdrawable share {money(member.share)}</span>
                      )}
                    </div>
                  </div>
                )}
              </ShowMore>
            </div>
          </section>
          <section className="card form-card">
            <h2>Proposals</h2>
            {report.proposals.length ? (
              <ShowMore items={[...report.proposals].reverse()} limit={5} noun="proposals">
                {(proposal) => (
                  <div className="proposal-row static" key={proposal.id.toString()}>
                    <div>
                      <strong>
                        #{proposal.id.toString()} · {proposal.description}
                      </strong>
                      <small>
                        {kindLabels[proposal.kind]} · {proposal.approvals} approvals /{" "}
                        {proposal.rejections} rejections · requires {proposal.required.toString()}
                        {proposal.vetoes > 0 && ` · ${counted(proposal.vetoes, "veto", "vetoes")}`}
                        {proposal.kind === 0 && ` · ${money(proposal.amount)}`}
                      </small>
                    </div>
                    <span className={`pill ${statePills[proposal.state] ?? ""}`}>
                      {stateLabels[proposal.state]}
                    </span>
                  </div>
                )}
              </ShowMore>
            ) : (
              <p>No proposals yet.</p>
            )}
          </section>
          <section className="card form-card">
            <h2>On-chain activity</h2>
            <ShowMore items={[...report.events].reverse().slice(0, 200)} limit={5} noun="events">
              {(event) => (
                <div className="history-row" key={`${event.transactionHash}-${event.logIndex}`}>
                  <span className="history-dot" />
                  <div>
                    <strong>{event.name}</strong>
                    <span className="history-text">{describe(event)}</span>
                    <small>Block #{event.blockNumber.toString()}</small>
                  </div>
                  <ExplorerLink type="tx" value={event.transactionHash}>
                    {localDemo ? undefined : "View transaction"}
                  </ExplorerLink>
                </div>
              )}
            </ShowMore>
          </section>
        </>
      )}
    </div>
  );
}
