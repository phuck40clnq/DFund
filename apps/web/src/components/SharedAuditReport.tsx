import {
  counted,
  formatDuration,
  type SharedAuditReport,
  type SharedFundEvent,
} from "@dfund/shared";
import { localDemo, money, shortAddress } from "../chain";
import { useNow } from "../hooks";
import { stateView } from "../sharedState";
import { sharedProposalSummary } from "../sharedText";
import { CopyButton, ExplorerLink, Notice, ShowMore } from "../ui";

// SC-13 for a SharedFund (plan-1112 B6): every value below comes from `auditSharedFund`, read from the chain.

type FundEvent = SharedAuditReport["events"][number];

function describe(event: FundEvent) {
  const e = event as SharedFundEvent;
  switch (e.name) {
    case "Contributed":
      return `${shortAddress(e.member)} contributed ${money(e.amount)}`;
    case "SharesReset":
      return "Ownership units restarted, because member capital had run out";
    case "Donated":
      return `${shortAddress(e.donor)} donated ${money(e.amount)} to the common pool`;
    case "MemberExited":
      return e.reason === 2
        ? `${shortAddress(e.member)} claimed ${money(e.payout)} after dissolution`
        : `${shortAddress(e.member)} ${e.reason === 1 ? "was removed" : "left the fund"} with ${money(e.payout)}`;
    case "ProposalCreated":
      return `${shortAddress(e.proposer)} created #${e.id}: ${sharedProposalSummary(e, shortAddress)}`;
    case "VoteCast":
      return `${shortAddress(e.member)} ${e.approve ? "approved" : "rejected"} #${e.id}`;
    case "ProposalApproved":
      return `#${e.id} had enough approvals; executable from ${new Date(Number(e.executableAt) * 1000).toLocaleString()}`;
    case "ProposalRejected":
      return `#${e.id} was rejected`;
    case "VetoCast":
      return `${shortAddress(e.member)} vetoed #${e.id}`;
    case "ProposalVetoed":
      return `#${e.id} was stopped by vetoes`;
    case "ProposalCancelled":
      return `${shortAddress(e.proposer)} cancelled #${e.id}`;
    case "ProposalExecuted":
      return `${shortAddress(e.executor)} executed #${e.id}`;
    case "MemberAdded":
      return `${shortAddress(e.member)} joined the fund`;
    case "MemberReplaced":
      return `${shortAddress(e.oldMember)} moved to a new wallet ${shortAddress(e.newMember)}`;
    case "ThresholdChanged":
      return `Required approvals: ${e.threshold}`;
    case "PolicyChanged":
      return `Rules: wait ${formatDuration(e.policy.timelock)}, ${
        e.policy.vetoThreshold
          ? `${counted(e.policy.vetoThreshold, "veto", "vetoes")} ${e.policy.vetoThreshold === 1 ? "stops" : "stop"} a proposal`
          : "vetoes disabled"
      }${e.policy.largeSpendBps ? `, payments over ${e.policy.largeSpendBps / 100}% need ${e.policy.largeThreshold} approvals` : ""}`;
    case "EvidenceAttached":
      return `${shortAddress(e.member)} attached "${e.label}" to #${e.id}`;
    case "EpochAdvanced":
      return "Members or rules changed: open proposals are superseded";
    case "FundClosed":
      return `Fund dissolved; ${money(e.commonPoolPaid)} of donations went to ${shortAddress(e.commonPoolRecipient)}`;
    default:
      return "";
  }
}

export function SharedAuditReportView({ report }: { report: SharedAuditReport }) {
  const now = useNow();
  const failed = report.checks.filter((check) => !check.ok).length;
  return (
    <>
      <Notice
        kind={failed ? "error" : "success"}
        message={
          failed
            ? `${failed} of ${report.checks.length} checks failed. Review the details.`
            : `All ${report.checks.length} checks passed across ${report.events.length} events and ${report.transfers} token transfers (blocks ${report.fromBlock} to ${report.toBlock}).`
        }
      />
      <dl className="fund-metrics audit-metrics">
        <div className="fund-metric">
          <dt>On-chain balance</dt>
          <dd>{money(report.balance)}</dd>
          <dd className="audit-metric-note">
            member capital {money(report.memberCapital)} · common pool {money(report.commonPool)}
          </dd>
        </div>
        <div className="fund-metric">
          <dt>Approval rules</dt>
          <dd>
            {report.closed
              ? "Dissolved"
              : `${report.threshold.toString()} / ${report.members.length}`}
          </dd>
          <dd className="audit-metric-note">
            voting period {formatDuration(Number(report.votingDuration))} · waiting period{" "}
            {formatDuration(report.policy.timelock)}
            {report.policy.vetoThreshold > 0 &&
              ` · ${counted(report.policy.vetoThreshold, "veto", "vetoes")}`}
          </dd>
        </div>
        <div className="fund-metric">
          <dt>Proposals</dt>
          <dd>{report.proposals.length}</dd>
          <dd className="audit-metric-note">Rule and member changes {report.epoch}</dd>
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
        <h2>Members</h2>
        {report.members.length ? (
          <div className="member-list">
            <ShowMore items={report.members} limit={5} noun="members">
              {(member) => (
                <div className="member-row" key={member.address}>
                  <div>
                    <strong title={member.address}>{member.address}</strong>
                  </div>
                  <div>
                    <span className="pill">Contributed {money(member.contributed)}</span>
                    <span className="pill">
                      {report.closed ? "Can claim" : "Leaves with"} {money(member.exitValue)}
                    </span>
                  </div>
                </div>
              )}
            </ShowMore>
          </div>
        ) : (
          <p>Every member has claimed their share.</p>
        )}
      </section>
      <section className="card form-card">
        <h2>Proposals</h2>
        {report.proposals.length ? (
          <ShowMore items={[...report.proposals].reverse()} limit={5} noun="proposals">
            {(proposal) => {
              const view = stateView(proposal.state, proposal, now);
              return (
                <div className="proposal-row static" key={proposal.id.toString()}>
                  <div>
                    <strong>
                      #{proposal.id.toString()} · {proposal.description}
                    </strong>
                    <small>
                      {sharedProposalSummary(proposal, shortAddress)} · {proposal.approvals}{" "}
                      approvals / {proposal.rejections} rejections · requires {proposal.required}
                      {proposal.vetoes > 0 && ` · ${counted(proposal.vetoes, "veto", "vetoes")}`}
                    </small>
                  </div>
                  <span className={`pill ${view.tone}`}>{view.label}</span>
                </div>
              );
            }}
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
  );
}
