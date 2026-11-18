import { fundDisplayName, fundDisplayDescription } from "../fundDisplayName";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Notice } from "../ui";
import { api, json, type Draft } from "../api";
import { getAddress } from "viem";
import { proposalStates } from "../proposalData";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { MemberCount } from "../components/MemberCount";
import { FundArt } from "../components/FundArt";
import { money, readFund } from "../chain";

type Fund = Draft & { fund_address: string };

/** Balance and open proposals come from the contract, not from the backend's copy. */
function FundStats({ address }: { address: string }) {
  const [failed, setFailed] = useState(false);
  const [stats, setStats] = useState<{ balance: bigint; open: number } | null>(null);
  useEffect(() => {
    let cancelled = false;
    const fund = getAddress(address);
    readFund(fund)
      .then(async (info) => {
        const states = (await proposalStates(fund, info.proposalCount)).map((row) => row.state);
        if (!cancelled)
          setStats({
            balance: info.balance,
            // Still being voted on, or approved and waiting to be queued or executed.
            open: states.filter((state) => state === 0 || state === 1 || state === 6).length,
          });
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [address]);
  if (!stats)
    return (
      <div className="fund-balance muted">
        {failed ? "Balance unavailable" : "Loading balance…"}
      </div>
    );
  return (
    <div className="fund-card-stats">
      <span className="fund-balance-label">Balance</span>
      <div className="fund-balance">{money(stats.balance)}</div>
      {stats.open > 0 && (
        <span className="pill amber">
          {stats.open} open {stats.open === 1 ? "proposal" : "proposals"}
        </span>
      )}
    </div>
  );
}

export function Home() {
  const [searchParams] = useSearchParams();
  const [funds, setFunds] = useState<Fund[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const search = query.trim().toLocaleLowerCase("en");
  const allFunds: Draft[] = [...drafts, ...funds].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
  const visibleFunds = search
    ? allFunds.filter((fund) => fundDisplayName(fund.name).toLocaleLowerCase("en").includes(search))
    : allFunds;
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
    <div className="fund-workspace">
      <header className="workspace-heading workspace-garden">
        <div className="workspace-garden-copy">
          <h1>Workspace</h1>
          <Link to="/create" className="primary">
            Create
          </Link>
        </div>
      </header>
      {error && <Notice message={error} kind="error" />}
      {drafts.some((draft) => draft.id === searchParams.get("created")) && (
        <Notice message="Draft saved." kind="success" />
      )}
      <section className="section fund-collection">
        <div className="section-title">
          <div>
            <h2>Collection {!loading && <span className="pill">{allFunds.length}</span>}</h2>
          </div>
          {allFunds.length > 3 && (
            <div className="fund-search">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <circle cx="10.5" cy="10.5" r="6.5" />
                <path d="m16 16 4 4" />
              </svg>
              <input
                className="search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search by name"
              />
            </div>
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
              <Link
                className="fund-card"
                to={fund.fund_address ? `/fund/${fund.fund_address}` : `/draft/${fund.id}`}
                key={fund.id}
              >
                <div className="fund-card-top">
                  <FundArt seed={fund.fund_address ?? fund.id} />
                  <h3>{fundDisplayName(fund.name)}</h3>
                  <span className={fund.fund_address ? "fund-status" : "pill amber"}>
                    {fund.fund_address ? "Active" : "Draft"}
                  </span>
                </div>
                {fundDisplayDescription(fund.description) && (
                  <div className="fund-card-copy">
                    <p title={fund.description}>{fundDisplayDescription(fund.description)}</p>
                  </div>
                )}
                {fund.fund_address && <FundStats address={fund.fund_address} />}

                <div className="fund-card-footer">
                  <MemberCount count={fund.member_count} />
                  {!fund.fund_address && (
                    <span className="card-link">
                      Set up
                      <span aria-hidden="true">↗</span>
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        ) : allFunds.length ? (
          <p className="muted">No matches for “{query}”.</p>
        ) : (
          <div className="empty">
            <h3>Nothing here yet</h3>
            <Link to="/create" className="secondary">
              Create
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}

export function CreateDraft() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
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
        body: json({
          name,
          description,
          votingDuration: days * 86400,
          organizationId: params.get("organization") || undefined,
        }),
      });
      const organization = params.get("organization");
      navigate(
        organization
          ? `/organizations/${organization}?created=${result.id}`
          : `/?created=${result.id}`,
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the fund");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="narrow">
      <Breadcrumbs items={[{ label: "Workspace", to: "/" }, { label: "Create" }]} />
      <div className="page-heading">
        <div>
          <h1>Create a fund</h1>
        </div>
        <Link className="secondary-link" to="/organizations">
          Organizations
        </Link>
      </div>
      <form className="card form-card" onSubmit={submit}>
        <label>
          Name
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            minLength={2}
            maxLength={80}
            required
            placeholder="For example: Community learning fund"
          />
        </label>
        <label>
          Description
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            minLength={2}
            maxLength={500}
            required
            rows={3}
            placeholder="What will this support?"
          />
        </label>
        <label>
          Voting period
          <select value={days} onChange={(event) => setDays(Number(event.target.value))}>
            <option value={1}>1 day</option>
            <option value={3}>3 days</option>
            <option value={7}>7 days</option>
            <option value={14}>14 days</option>
            <option value={30}>30 days</option>
          </select>
        </label>

        {error && <Notice message={error} kind="error" />}
        <button className="primary" disabled={busy}>
          {busy ? "Creating..." : "Create"}
        </button>
      </form>
    </div>
  );
}
