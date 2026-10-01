import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Notice } from "../ui";
import { api, json, type Draft } from "../api";
import { getAddress } from "viem";
import { Inbox } from "../components/Inbox";
import { fundAbi, money, publicClient, readFund, shortAddress, type EvmWallet } from "../chain";

type Fund = Draft & { fund_address: string };

/** Balance and open proposals come from the contract, not from the backend's copy. */
function FundStats({ address }: { address: string }) {
  const [stats, setStats] = useState<{ balance: bigint; open: number; threshold: bigint } | null>(
    null,
  );
  useEffect(() => {
    let cancelled = false;
    const fund = getAddress(address);
    readFund(fund)
      .then(async (info) => {
        const start = info.proposalCount > 30n ? info.proposalCount - 30n : 0n;
        const states = await Promise.all(
          Array.from({ length: Number(info.proposalCount - start) }, (_, index) =>
            publicClient.readContract({
              address: fund,
              abi: fundAbi,
              functionName: "state",
              args: [start + BigInt(index)],
            }),
          ),
        );
        if (!cancelled)
          setStats({
            balance: info.balance,
            // Still being voted on, or approved and waiting to be queued or executed.
            open: states.filter((state) => state === 0 || state === 1 || state === 6).length,
            threshold: info.threshold,
          });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [address]);
  if (!stats) return <div className="fund-balance muted">Đang đọc số dư…</div>;
  return (
    <>
      <div className="fund-balance">{money(stats.balance)}</div>
      {stats.open > 0 && <span className="pill amber">{stats.open} đề xuất đang mở</span>}
      <span className="pill">{stats.threshold.toString()} phiếu để duyệt</span>
    </>
  );
}

export function Home({ wallet }: { wallet: EvmWallet }) {
  const [funds, setFunds] = useState<Fund[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const search = query.trim().toLocaleLowerCase("vi");
  const visibleFunds = search
    ? funds.filter((fund) => fund.name.toLocaleLowerCase("vi").includes(search))
    : funds;
  useEffect(() => {
    Promise.all([api<{ funds: Fund[] }>("/funds"), api<{ drafts: Draft[] }>("/drafts")])
      .then(([fundResult, draftResult]) => {
        setFunds(fundResult.funds);
        setDrafts(draftResult.drafts.filter((draft) => !draft.fund_address));
      })
      .catch((cause: Error) => setError(cause.message))
      .finally(() => setLoading(false));
  }, []);
  return (
    <>
      <section className="page-heading">
        <div>
          <span className="eyebrow">KHÔNG GIAN CỦA BẠN</span>
          <h1>Quỹ của tôi</h1>
          <p>Cùng theo dõi và quyết định những khoản chi của nhóm.</p>
        </div>
        <Link to="/create" className="primary">
          + Tạo quỹ mới
        </Link>
      </section>
      {error && <Notice message={error} kind="error" />}
      <Inbox funds={funds} wallet={wallet} />
      {drafts.length > 0 && (
        <section className="section">
          <h2>Bản nháp đang chuẩn bị</h2>
          <div className="cards">
            {drafts.map((draft) => (
              <Link className="fund-card draft-card" to={`/draft/${draft.id}`} key={draft.id}>
                <span className="pill amber">Chờ triển khai</span>
                <h3>{draft.name}</h3>
                <p>{draft.description}</p>
                <span className="card-link">Tiếp tục chuẩn bị →</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      <section className="section">
        <div className="section-title">
          <h2>Quỹ đang tham gia</h2>
          {funds.length > 3 && (
            <input
              className="search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Tìm quỹ theo tên…"
              aria-label="Tìm quỹ theo tên"
            />
          )}
        </div>
        {loading ? (
          <div className="cards">
            {[0, 1, 2].map((index) => (
              <div className="fund-card skeleton" key={index} aria-hidden="true" />
            ))}
          </div>
        ) : visibleFunds.length ? (
          <div className="cards">
            {visibleFunds.map((fund) => (
              <Link className="fund-card" to={`/fund/${fund.fund_address}`} key={fund.id}>
                <div className="fund-card-top">
                  <FundStats address={fund.fund_address} />
                </div>
                <h3>{fund.name}</h3>
                <p>{fund.description}</p>
                <div className="fund-meta">
                  <span>{shortAddress(fund.fund_address)}</span>
                </div>
                <span className="card-link">Xem quỹ →</span>
              </Link>
            ))}
          </div>
        ) : funds.length ? (
          <p className="muted">Không có quỹ nào khớp “{query}”.</p>
        ) : (
          <div className="empty">
            <div className="empty-icon">◎</div>
            <h3>Chưa có quỹ nào</h3>
            <p>Tạo quỹ đầu tiên hoặc mở liên kết mời từ bạn bè.</p>
            <Link to="/create" className="secondary">
              Tạo quỹ
            </Link>
          </div>
        )}
      </section>
    </>
  );
}

export function CreateDraft() {
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string }>("/drafts", {
        method: "POST",
        body: json({ name, description, votingDuration: days * 86400 }),
      });
      navigate(`/draft/${result.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Không thể tạo bản nháp");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="narrow">
      <div className="page-heading">
        <div>
          <span className="eyebrow">BƯỚC 1 / 3</span>
          <h1>Tạo quỹ mới</h1>
          <p>Đặt tên và quy tắc bỏ phiếu. Bạn sẽ mời thành viên trước khi triển khai.</p>
        </div>
      </div>
      <form className="card form-card" onSubmit={submit}>
        <label>
          Tên quỹ
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            minLength={2}
            maxLength={80}
            required
            placeholder="Ví dụ: Chuyến đi Đà Lạt"
          />
        </label>
        <label>
          Mô tả
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            minLength={2}
            maxLength={500}
            required
            rows={3}
            placeholder="Quỹ này dùng để làm gì?"
          />
        </label>
        <label>
          Thời hạn bỏ phiếu cho mỗi đề xuất
          <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
            <option value={1}>1 ngày</option>
            <option value={3}>3 ngày</option>
            <option value={7}>7 ngày</option>
            <option value={14}>14 ngày</option>
            <option value={30}>30 ngày</option>
          </select>
        </label>
        <Notice message="Sau khi triển khai, thành viên và quy tắc sẽ không thể sửa." />
        {error && <Notice message={error} kind="error" />}
        <button className="primary" disabled={busy}>
          {busy ? "Đang lưu…" : "Tiếp tục mời thành viên →"}
        </button>
      </form>
    </div>
  );
}
