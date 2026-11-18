import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getAddress, type PublicClient } from "viem";
import { auditFund, formatDuration, type AuditReport, type FundEvent } from "@dfund/shared";
import { CopyButton, ExplorerLink, Notice } from "../ui";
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
import { AuditFundPicker, type AuditFundOption } from "../components/AuditFundPicker";
import { statePills } from "../proposalText";
import { BrandMark } from "../components/BrandMark";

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
      auditFund(publicClient as unknown as PublicClient, address, {
        chunk: localDemo ? 100_000n : 2_000n,
        onProgress: (progress) => {
          if (!cancelled) setVerification({ address, progress });
        },
      })
        .then((report) => {
          if (!cancelled) setVerification({ address, report });
        })
        .catch((cause: unknown) => {
          if (!cancelled)
            setVerification({
              address,
              error: cause instanceof Error ? cause.message : "Verification failed. Try again.",
            });
        });
    });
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
  const progress = current?.progress ?? "";
  const error = raw && !address ? "Invalid fund address." : (current?.error ?? "");
  const failed = report?.checks.filter((check) => !check.ok).length ?? 0;
  return (
    <div className="site-shell gardens-shell">
      <header className="topbar">
        <Link className="brand" to="/">
          <span className="brand-mark" aria-hidden="true">
            <BrandMark />
          </span>
          <span>DFund</span>
        </Link>
        <Link className="secondary-link" to="/">
          Back to workspace
        </Link>
      </header>
      <main className="page audit-page">
        <div className="page-heading">
          <div>
            <h1>Verify</h1>
          </div>
        </div>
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
        {address && !report && !error && (
          <div className="card form-card">Verifying… {progress}</div>
        )}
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
            <div className="stats">
              <div className="stat primary-stat">
                <span>{report.name}</span>
                <strong>{money(report.balance)}</strong>
                <small>on-chain balance</small>
              </div>
              <div className="stat">
                <span>Approval rules</span>
                <strong>
                  {report.threshold.toString()} / {report.members.length}
                </strong>
                <small>
                  voting period {formatDuration(Number(report.votingDuration))}
                  {report.policy.timelock > 0 &&
                    ` · waiting period ${formatDuration(report.policy.timelock)}`}
                  {report.policy.vetoThreshold > 0 && ` · ${report.policy.vetoThreshold} vetoes`}
                </small>
              </div>
              <div className="stat">
                <span>Proposals</span>
                <strong>{report.proposals.length}</strong>
                <small>rule changes {report.epoch} times</small>
              </div>
            </div>
            <section className="card form-card">
              <h2>Checks</h2>
              <div className="audit-checks">
                {report.checks.map((check) => (
                  <div className={`audit-check ${check.ok ? "ok" : "bad"}`} key={check.id}>
                    <span aria-hidden>{check.ok ? "✔" : "✖"}</span>
                    <div>
                      <strong>{check.label}</strong>
                      <small>{check.detail}</small>
                    </div>
                  </div>
                ))}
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
                  <ExplorerLink type="address" value={report.token}>
                    {report.token}
                  </ExplorerLink>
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
                {report.members.map((member) => (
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
                ))}
              </div>
            </section>
            <section className="card form-card">
              <h2>Proposals</h2>
              {report.proposals.length ? (
                [...report.proposals].reverse().map((proposal) => (
                  <div className="proposal-row static" key={proposal.id.toString()}>
                    <div>
                      <strong>
                        #{proposal.id.toString()} · {proposal.description}
                      </strong>
                      <small>
                        {kindLabels[proposal.kind]} · {proposal.approvals} approvals /{" "}
                        {proposal.rejections} rejections · requires {proposal.required.toString()}
                        {proposal.vetoes > 0 && ` · ${proposal.vetoes} vetoes`}
                        {proposal.kind === 0 && ` · ${money(proposal.amount)}`}
                      </small>
                    </div>
                    <span className={`pill ${statePills[proposal.state] ?? ""}`}>
                      {stateLabels[proposal.state]}
                    </span>
                  </div>
                ))
              ) : (
                <p>No proposals yet.</p>
              )}
            </section>
            <section className="card form-card">
              <h2>On-chain activity</h2>
              {[...report.events]
                .reverse()
                .slice(0, 200)
                .map((event) => (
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
                ))}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
