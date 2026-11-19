import { fundDisplayName } from "../fundDisplayName";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Notice } from "../ui";
import { api, json, type Draft } from "../api";
import { getAddress } from "viem";
import { ProposalState } from "@dfund/shared";
import { proposalStates } from "../proposalData";
import { MemberCount } from "../components/MemberCount";
import { FundArt } from "../components/FundArt";
import { WorkspaceIcon } from "../components/WorkspaceIcon";
import { money, readFund } from "../chain";

type Fund = Draft & { fund_address: string };
type FundStats = { balance: bigint; token: string; open?: number };
type Filter = "all" | "active" | "drafts";

const filters: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "drafts", label: "Drafts" },
];

function displayBalance(value: bigint) {
  return money(value).replace(/^\d+/, (whole) => BigInt(whole).toLocaleString("en-US"));
}

function FundBalance({ stats }: { stats: FundStats | null | undefined }) {
  if (stats == null)
    return (
      <span className="muted">{stats === null ? "Balance unavailable" : "Loading balance…"}</span>
    );

  return (
    <div className="fund-card-stats">
      <div className="fund-balance">{displayBalance(stats.balance)}</div>
      {stats.open !== undefined && stats.open > 0 && (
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
  const [stats, setStats] = useState<Partial<Record<string, FundStats | null>>>({});
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, setLoading] = useState(true);
  const search = query.trim().toLocaleLowerCase("en");
  const allFunds = [...drafts, ...funds].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const visibleFunds = allFunds.filter(
    (fund) =>
      (filter === "all" || (filter === "active" ? fund.fund_address : !fund.fund_address)) &&
      fundDisplayName(fund.name).toLocaleLowerCase("en").includes(search),
  );
  const activeStats = funds.map((fund) => stats[fund.fund_address]);
  const balances = activeStats.filter((stat) => stat != null);
  const summary =
    loading || activeStats.includes(undefined)
      ? "Loading…"
      : error || activeStats.includes(null) || new Set(balances.map((stat) => stat.token)).size > 1
        ? "Unavailable"
        : displayBalance(balances.reduce((sum, stat) => sum + stat.balance, 0n));

  useEffect(() => {
    let cancelled = false;
    Promise.all([api<{ funds: Fund[] }>("/funds"), api<{ drafts: Draft[] }>("/drafts")])
      .then(([fundResult, draftResult]) => {
        if (cancelled) return;
        setFunds(fundResult.funds);
        setDrafts(draftResult.drafts.filter((draft) => !draft.fund_address));
      })
      .catch((cause: Error) => {
        if (!cancelled) setError(cause.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    for (const { fund_address: address } of funds) {
      const update = (data: FundStats | null) => {
        if (!cancelled) setStats((previous) => ({ ...previous, [address]: data }));
      };
      void Promise.resolve()
        .then(async () => {
          const fund = getAddress(address);
          return { fund, ...(await readFund(fund)) };
        })
        .then(
          async ({ fund, balance, token, proposalCount }) => {
            if (cancelled) return;
            update({ balance, token });
            try {
              const states = await proposalStates(fund, proposalCount);
              const open = states.filter(
                ({ state }) =>
                  state === ProposalState.Active ||
                  state === ProposalState.Approved ||
                  state === ProposalState.Queued,
              );
              update({ balance, token, open: open.length });
            } catch {
              // A failed proposal read should not hide the confirmed balance.
            }
          },
          () => update(null),
        );
    }
    return () => {
      cancelled = true;
    };
  }, [funds]);

  return (
    <div className="fund-workspace">
      <label className="workspace-search">
        <WorkspaceIcon name="search" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search funds…"
          aria-label="Search by name"
        />
      </label>
      {error && <Notice message={error} kind="error" />}
      {drafts.some((draft) => draft.id === searchParams.get("created")) && (
        <Notice message="Draft saved." kind="success" />
      )}
      <div className="workspace-dashboard">
        <header className="workspace-hero">
          <h1>Workspace</h1>
        </header>
        <aside className="workspace-summary" aria-label="Fund overview">
          <div className="workspace-balance">
            <WorkspaceIcon name="funds" />
            <div>
              <span>Total balance</span>
              <strong>{summary}</strong>
            </div>
          </div>
          <Link to="/create" className="primary workspace-create" aria-label="Create a fund">
            <WorkspaceIcon name="plus" />
            Create fund
          </Link>
        </aside>
        <section className="fund-collection" aria-labelledby="workspace-funds">
          <div className="workspace-collection-heading">
            <h2 id="workspace-funds">Funds</h2>
            <div className="workspace-filters" role="group" aria-label="Filter funds">
              {filters.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {loading ? (
            <div className="cards" aria-label="Loading funds" role="status">
              {[0, 1, 2].map((index) => (
                <div className="fund-card skeleton" key={index} aria-hidden="true" />
              ))}
            </div>
          ) : visibleFunds.length ? (
            <div className="cards">
              {visibleFunds.map((fund) => (
                <Link
                  className="fund-card"
                  to={fund.fund_address ? "/fund/" + fund.fund_address : "/draft/" + fund.id}
                  key={fund.id}
                >
                  <FundArt seed={fund.fund_address ?? fund.id} />
                  <div className="workspace-card-body">
                    <h3>{fundDisplayName(fund.name)}</h3>
                    {fund.fund_address ? (
                      <FundBalance stats={stats[fund.fund_address]} />
                    ) : (
                      <span className="pill">Draft</span>
                    )}
                    <div className="fund-card-footer">
                      <MemberCount count={fund.member_count} />
                      <WorkspaceIcon name="arrow" />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="workspace-empty muted">
              {error
                ? "Funds unavailable."
                : search
                  ? 'No matches for "' + query.trim() + '".'
                  : filter === "drafts"
                    ? "No drafts yet."
                    : "No funds yet."}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

export function CreateDraft() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const organization = params.get("organization");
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
          organizationId: organization || undefined,
        }),
      });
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
      {organization && (
        <Link className="fund-back" to={`/organizations/${organization}`}>
          <span aria-hidden="true">&larr;</span> Back to organization
        </Link>
      )}
      <header className="page-heading">
        <h1>Create a fund</h1>
      </header>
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
