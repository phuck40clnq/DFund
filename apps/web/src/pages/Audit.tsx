import { useEffect, useState, type FormEvent } from "react";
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
import { statePills } from "../proposalText";

function describe(event: FundEvent) {
  switch (event.name) {
    case "Contribution":
      return `${shortAddress(event.member)} góp ${money(event.amount)}`;
    case "ProposalCreated":
      return `${shortAddress(event.proposer)} tạo đề xuất #${event.id} (${kindLabels[event.kind] ?? event.kind})`;
    case "VoteCast":
      return `${shortAddress(event.member)} ${event.approve ? "đồng ý" : "từ chối"} #${event.id}`;
    case "ProposalExecuted":
      return `${shortAddress(event.executor)} thực thi #${event.id}`;
    case "MemberAdded":
      return `${shortAddress(event.member)} trở thành thành viên`;
    case "MemberRemoved":
      return `${shortAddress(event.member)} ${event.voluntary ? "rời quỹ" : "bị loại"}, nhận lại ${money(event.refund)}`;
    case "ThresholdChanged":
      return `Ngưỡng duyệt là ${event.threshold} phiếu`;
    case "ProposalQueued":
      return `${shortAddress(event.member)} xếp hàng #${event.id}, cần ${event.required} phiếu`;
    case "VetoCast":
      return `${shortAddress(event.member)} phủ quyết #${event.id} (${event.vetoes} phiếu)`;
    case "ProposalCancelled":
      return `${shortAddress(event.proposer)} hủy #${event.id}`;
    case "PolicyChanged":
      return `Chính sách: ${
        event.policy.largeSpendBps
          ? `chi trên ${event.policy.largeSpendBps / 100}% cần ${event.policy.largeThreshold} phiếu`
          : "không phân tầng"
      }, ${event.policy.timelock ? `chờ ${formatDuration(event.policy.timelock)}` : "không chờ"}, ${
        event.policy.vetoThreshold
          ? `${event.policy.vetoThreshold} phiếu phủ quyết`
          : "không phủ quyết"
      }`;
  }
}

/**
 * Public, login-free page. It talks only to the blockchain node (never the DFund server) and
 * replays the fund's event log to confirm the contract's numbers add up.
 */
export function AuditPage() {
  const { address: raw } = useParams();
  const navigate = useNavigate();
  const [input, setInput] = useState(raw ?? "");
  const [report, setReport] = useState<AuditReport | null>(null);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const address = raw && validAddress(raw) ? getAddress(raw) : null;

  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setReport(null);
      setError("");
      auditFund(publicClient as unknown as PublicClient, address, {
        chunk: localDemo ? 100_000n : 2_000n,
        onProgress: (message) => !cancelled && setProgress(message),
      })
        .then((result) => !cancelled && setReport(result))
        .catch((cause: Error) => !cancelled && setError(cause.message))
        .finally(() => !cancelled && setProgress(""));
    });
    return () => {
      cancelled = true;
    };
  }, [address]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = input.trim();
    if (!validAddress(value)) return setError("Nhập địa chỉ contract quỹ hợp lệ (0x…)");
    navigate(`/audit/${getAddress(value)}`);
  }

  const failed = report?.checks.filter((check) => !check.ok).length ?? 0;
  return (
    <div className="site-shell">
      <header className="topbar">
        <Link className="brand" to="/">
          <span className="brand-mark">D</span>
          <span>DFund</span>
        </Link>
        <span className="account">Kiểm chứng công khai · không cần đăng nhập</span>
      </header>
      <main className="page">
        <div className="page-heading">
          <div>
            <span className="eyebrow">KIỂM CHỨNG ĐỘC LẬP</span>
            <h1>Đừng tin máy chủ. Hãy tự kiểm tra quỹ.</h1>
            <p>
              Trang này chỉ đọc từ nút blockchain ({localDemo ? "Anvil cục bộ" : "Base Sepolia"}),
              không hỏi máy chủ DFund. Nó dựng lại toàn bộ lịch sử quỹ từ các sự kiện rồi đối chiếu
              với số liệu hiện tại của contract.
            </p>
          </div>
        </div>
        <form className="card form-card" onSubmit={submit}>
          <label>
            Địa chỉ contract của quỹ
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="0x…"
              spellCheck={false}
            />
          </label>
          <button className="primary" type="submit">
            Kiểm chứng
          </button>
        </form>
        {error && <Notice message={error} kind="error" />}
        {address && !report && !error && (
          <div className="card form-card">Đang kiểm chứng… {progress}</div>
        )}
        {report && (
          <>
            <Notice
              kind={failed ? "error" : "success"}
              message={
                failed
                  ? `${failed} trên ${report.checks.length} kiểm tra KHÔNG đạt. Đừng tin dữ liệu hiển thị ở nơi khác cho tới khi hiểu vì sao.`
                  : `Cả ${report.checks.length} kiểm tra đều đạt trên ${report.events.length} sự kiện (block ${report.fromBlock} đến ${report.toBlock}).`
              }
            />
            <div className="stats">
              <div className="stat primary-stat">
                <span>{report.name}</span>
                <strong>{money(report.balance)}</strong>
                <small>số dư trên chuỗi</small>
              </div>
              <div className="stat">
                <span>Quy tắc chi</span>
                <strong>
                  {report.threshold.toString()} / {report.members.length}
                </strong>
                <small>
                  hạn bỏ phiếu {formatDuration(Number(report.votingDuration))}
                  {report.policy.timelock > 0 && ` · chờ ${formatDuration(report.policy.timelock)}`}
                  {report.policy.vetoThreshold > 0 &&
                    ` · ${report.policy.vetoThreshold} phiếu phủ quyết`}
                </small>
              </div>
              <div className="stat">
                <span>Đề xuất</span>
                <strong>{report.proposals.length}</strong>
                <small>luật đã đổi {report.epoch} lần</small>
              </div>
            </div>
            <section className="card form-card">
              <h2>Các kiểm tra</h2>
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
              <h2>Thông tin contract</h2>
              <div className="review-grid">
                <span>Địa chỉ quỹ</span>
                <strong>
                  <span className="address-chip" title={report.fund}>
                    {report.fund}
                    <CopyButton value={report.fund} className="" />
                  </span>
                </strong>
                <span>Token</span>
                <strong>
                  <ExplorerLink type="address" value={report.token}>
                    {report.token}
                  </ExplorerLink>
                </strong>
                <span>Kích thước bytecode</span>
                <strong>{report.codeSize} byte, không có quyền nâng cấp hay quản trị viên</strong>
              </div>
              <p>
                Tự kiểm tra bằng dòng lệnh: <code>pnpm verify:fund {report.fund}</code>
              </p>
            </section>
            <section className="card form-card">
              <h2>Thành viên</h2>
              <div className="member-list">
                {report.members.map((member) => (
                  <div className="member-row" key={member.address}>
                    <div>
                      <strong title={member.address}>{member.address}</strong>
                    </div>
                    <div>
                      <span className="pill">Đã góp {money(member.contributed)}</span>
                      <span className="pill">Rút được {money(member.share)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
            <section className="card form-card">
              <h2>Đề xuất</h2>
              {report.proposals.length ? (
                [...report.proposals].reverse().map((proposal) => (
                  <div className="proposal-row static" key={proposal.id.toString()}>
                    <div>
                      <strong>
                        #{proposal.id.toString()} · {proposal.description}
                      </strong>
                      <small>
                        {kindLabels[proposal.kind]} · {proposal.approvals} đồng ý /{" "}
                        {proposal.rejections} từ chối · cần {proposal.required.toString()}
                        {proposal.vetoes > 0 && ` · ${proposal.vetoes} phủ quyết`}
                        {proposal.kind === 0 && ` · ${money(proposal.amount)}`}
                      </small>
                    </div>
                    <span className={`pill ${statePills[proposal.state] ?? ""}`}>
                      {stateLabels[proposal.state]}
                    </span>
                  </div>
                ))
              ) : (
                <p>Chưa có đề xuất.</p>
              )}
            </section>
            <section className="card form-card">
              <h2>Nhật ký sự kiện trên chuỗi</h2>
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
                      {localDemo ? undefined : "Xem giao dịch"}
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
