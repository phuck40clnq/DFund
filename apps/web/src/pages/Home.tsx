import { fundDisplayDescription, fundDisplayName } from "../fundDisplayName";
import { useEffect, useState, type FormEvent } from "react";
import { createSearchParams, Link, useNavigate, useSearchParams } from "react-router-dom";
import { Notice } from "../ui";
import { api, fetchConfig, json, type Draft } from "../api";
import { getAddress } from "viem";
import { fundThemes, ProposalState, type FundTemplate, type FundTheme } from "@dfund/shared";
import { startingPolicy, startingPreset } from "../startingPolicy";
import { proposalStates } from "../proposalData";
import { MemberCount } from "../components/MemberCount";
import { FundArt } from "../components/FundArt";
import { WorkspaceIcon } from "../components/WorkspaceIcon";
import { money, readFund } from "../chain";
import { isSharedFund, sharedOpenStates } from "../sharedChain";
import { ThemePill } from "../components/ThemePill";

type Fund = Draft & { fund_address: string };
type FundStats = { balance: bigint; token: string; open?: number };
type FundOrganization = { id: string; name: string; role: string };
type Filter = "all" | "active" | "drafts";

const filters: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "drafts", label: "Drafts" },
];

function displayBalance(value: bigint) {
  return money(value).replace(/\d+/, (whole) => BigInt(whole).toLocaleString("en-US"));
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
  const organizationId = searchParams.get("organization") || null;
  return (
    <FundWorkspace
      key={organizationId}
      organizationId={organizationId}
      createdId={searchParams.get("created")}
    />
  );
}

function FundWorkspace({
  organizationId,
  createdId,
}: {
  organizationId: string | null;
  createdId: string | null;
}) {
  const [funds, setFunds] = useState<Fund[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [organization, setOrganization] = useState<FundOrganization | null>(null);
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
    const belongsToScope = (fund: Draft) =>
      !organizationId || fund.organization_id === organizationId;
    Promise.all([
      api<{ funds: Fund[] }>("/funds"),
      api<{ drafts: Draft[] }>("/drafts"),
      organizationId ? api<{ organizations: FundOrganization[] }>("/organizations") : null,
    ])
      .then(([fundResult, draftResult, organizationResult]) => {
        if (cancelled) return;
        const scope = organizationResult?.organizations.find(({ id }) => id === organizationId);
        if (organizationId && !scope) throw new Error("Organization unavailable.");
        const activeFunds = fundResult.funds.filter(belongsToScope);
        const activeIds = new Set(activeFunds.map(({ id }) => id));
        setOrganization(scope ?? null);
        setFunds(activeFunds);
        setDrafts(
          draftResult.drafts.filter(
            (draft) => !draft.fund_address && !activeIds.has(draft.id) && belongsToScope(draft),
          ),
        );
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
  }, [organizationId]);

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
              const shared = await isSharedFund(fund);
              const open = states.filter(({ state }) =>
                shared
                  ? sharedOpenStates.includes(state)
                  : state === ProposalState.Active ||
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
      {drafts.some((draft) => draft.id === createdId) && (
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
          {(!organizationId || organization?.role === "admin") && (
            <Link
              to={
                organization
                  ? `/create?${createSearchParams({ organization: organization.id })}`
                  : "/create"
              }
              className="primary workspace-create"
              aria-label="Create a fund"
            >
              Create fund
            </Link>
          )}
        </aside>
        <section className="fund-collection" aria-labelledby="workspace-funds">
          <div className="workspace-collection-heading">
            <div>
              <h2 id="workspace-funds">Funds</h2>
              {organizationId && (
                <div className="workspace-fund-scope">
                  {organization && (
                    <Link to={`/organizations/${organization.id}`}>
                      {fundDisplayName(organization.name)}
                    </Link>
                  )}
                  <Link to="/">All funds</Link>
                </div>
              )}
            </div>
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
                  className={fund.theme ? "fund-card themed" : "fund-card"}
                  data-theme={fund.theme ?? undefined}
                  to={fund.fund_address ? "/fund/" + fund.fund_address : "/draft/" + fund.id}
                  key={fund.id}
                >
                  <FundArt seed={fund.fund_address ?? fund.id} theme={fund.theme} />
                  <div className="workspace-card-body">
                    <ThemePill theme={fund.theme} />
                    <h3>{fundDisplayName(fund.name)}</h3>
                    {fund.description && (
                      <p className="fund-card-description">
                        {fundDisplayDescription(fund.description)}
                      </p>
                    )}
                    {fund.fund_address ? (
                      <FundBalance stats={stats[fund.fund_address]} />
                    ) : (
                      <span className="pill">Draft</span>
                    )}
                    <div className="fund-card-footer">
                      <MemberCount count={fund.member_count} />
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
  // SC-02 steps 1–2: the theme suggests a template; the R-03 question can override it.
  const [theme, setTheme] = useState<FundTheme>("friends");
  const [template, setTemplate] = useState<FundTemplate>("friends");
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    fetchConfig()
      .then((config) => setFallback(Boolean(config.fallbackMode)))
      .catch(() => undefined);
  }, []);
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
          theme,
          template: fallback ? "club" : template,
          // The draft page sizes this level to the real member count (SC-02).
          ...(fallback
            ? {}
            : { policy: startingPolicy(template), policyPreset: startingPreset(template) }),
        }),
      });
      const params = createSearchParams({ created: result.id });
      if (organization) params.set("organization", organization);
      navigate(`/?${params}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the fund");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="narrow">
      {organization && (
        <Link className="fund-back" to={`/?${createSearchParams({ organization })}`}>
          <span aria-hidden="true">&larr;</span> Back to funds
        </Link>
      )}
      <header className="page-heading">
        <h1>Create a fund</h1>
      </header>
      <form className="card form-card" onSubmit={submit}>
        <fieldset className="plain-fieldset">
          <legend>What is the fund for?</legend>
          <div className="theme-choices">
            {fundThemes.map((item) => (
              <button
                type="button"
                key={item.code}
                className="theme-choice"
                data-theme={item.code}
                aria-pressed={theme === item.code}
                onClick={() => {
                  setTheme(item.code);
                  setTemplate(item.template);
                }}
              >
                <FundArt seed={item.code} theme={item.code} />
                <strong>{item.name}</strong>
                <small>{item.description}</small>
              </button>
            ))}
          </div>
        </fieldset>
        {fallback ? (
          <Notice message="New funds use the club rules for now." />
        ) : (
          <fieldset className="plain-fieldset">
            <legend>Is the money still yours after you put it in, or is it a gift?</legend>
            <label className="acknowledge">
              <input
                type="radio"
                name="template"
                checked={template === "friends"}
                onChange={() => setTemplate("friends")}
              />
              <span>
                Still mine: members contribute and can leave with their share (Friends rules).
              </span>
            </label>
            <label className="acknowledge">
              <input
                type="radio"
                name="template"
                checked={template === "club"}
                onChange={() => setTemplate("club")}
              />
              <span>A gift: people donate and a board approves spending (Club rules).</span>
            </label>
            <small className="field-help">
              The theme is only a label; the money rules come from this answer.
            </small>
          </fieldset>
        )}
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
