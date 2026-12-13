import { fundDisplayName } from "../fundDisplayName";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { createSearchParams, Link, useNavigate, useParams } from "react-router-dom";
import { api, json, type Draft } from "../api";
import { type EvmWallet } from "../chain";
import { Notice, CopyButton, AddressDetails } from "../ui";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { MemberCount } from "../components/MemberCount";
import { FundArt } from "../components/FundArt";
import { AttentionBar } from "../components/AttentionBar";
import { FundCard } from "../components/FundCard";
import { useFundStats } from "../fundStats";

type Organization = {
  id: string;
  name: string;
  description: string;
  role: string;
  member_count: string;
};
export function Organizations() {
  const [items, setItems] = useState<Organization[]>([]),
    [name, setName] = useState(""),
    [description, setDescription] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  useEffect(() => {
    api<{ organizations: Organization[] }>("/organizations")
      .then((data) => setItems(data.organizations))
      .catch((e) => setError(e.message));
  }, []);
  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { id } = await api<{ id: string }>("/organizations", {
        method: "POST",
        body: json({ name, description }),
      });
      navigate(`/organizations/${id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the organization");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <header className="page-heading">
        <div>
          <h1>Organizations</h1>
        </div>
      </header>
      {error && <Notice message={error} kind="error" />}
      <div className="organization-list">
        {items.map((item) => (
          <Link className="organization-row" key={item.id} to={`/organizations/${item.id}`}>
            <FundArt seed={item.id} />
            <h2>{fundDisplayName(item.name)}</h2>
            <MemberCount count={Number(item.member_count)} />
            <span className="pill">{item.role === "admin" ? "Admin" : "Member"}</span>
          </Link>
        ))}
      </div>
      <details className="card form-card organization-create">
        <summary>Create</summary>
        <form onSubmit={create}>
          <label>
            Name
            <input
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Purpose
            <textarea
              required
              minLength={2}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />
          </label>
          <button className="primary" disabled={busy}>
            {busy ? "Creating…" : "Create organization"}
          </button>
        </form>
      </details>
    </>
  );
}

type OrganizationFund = Draft & { fund_address: string };
const noFunds: OrganizationFund[] = [];

type OrganizationData = {
  organization: Organization;
  role: string;
  members: { address: string; role: string; display_name: string }[];
};
export function OrganizationPage({ wallet }: { wallet: EvmWallet }) {
  const { id } = useParams();
  const [data, setData] = useState<OrganizationData | null>(null),
    [error, setError] = useState(""),
    [invite, setInvite] = useState(""),
    [busy, setBusy] = useState(false),
    [funds, setFunds] = useState<OrganizationFund[] | null>(null),
    [fundsError, setFundsError] = useState(false);
  const stats = useFundStats(funds ?? noFunds);
  // SC-11 (GAP-27): the funds of this organization, same filter as the workspace view.
  useEffect(() => {
    let cancelled = false;
    api<{ funds: OrganizationFund[] }>("/funds")
      .then(({ funds: all }) => {
        if (!cancelled) setFunds(all.filter((fund) => fund.organization_id === id));
      })
      .catch(() => {
        if (!cancelled) {
          setFunds(noFunds);
          setFundsError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id]);
  const load = useCallback(
    async () => setData(await api<OrganizationData>(`/organizations/${id}`)),
    [id],
  );
  useEffect(() => {
    queueMicrotask(() => {
      void load().catch((e) => setError(e.message));
    });
  }, [load]);
  async function createInvite() {
    setBusy(true);
    setError("");
    try {
      const { token } = await api<{ token: string }>(`/organizations/${id}/invites`, {
        method: "POST",
      });
      setInvite(`${location.origin}/organization-invites/${token}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the invite");
    } finally {
      setBusy(false);
    }
  }
  if (!data)
    return <Notice message={error || "Loading organization…"} kind={error ? "error" : undefined} />;
  return (
    <>
      <Breadcrumbs items={[{ label: "Organizations", to: "/organizations" }]} />
      <header className="page-heading">
        <div>
          <h1>{fundDisplayName(data.organization.name)}</h1>
          <p>{data.organization.description}</p>
        </div>
        <Link
          className="primary"
          to={`/?${createSearchParams({ organization: data.organization.id })}`}
        >
          View funds
        </Link>
      </header>
      {error && <Notice message={error} kind="error" />}
      {funds && funds.length > 0 && <AttentionBar funds={funds} wallet={wallet} />}
      <section className="fund-workspace organization-funds" aria-labelledby="organization-funds">
        <h2 id="organization-funds">Funds</h2>
        {funds === null ? (
          <div className="cards" aria-label="Loading funds" role="status">
            {[0, 1, 2].map((index) => (
              <div className="fund-card skeleton" key={index} aria-hidden="true" />
            ))}
          </div>
        ) : funds.length ? (
          <div className="cards">
            {funds.map((fund) => (
              <FundCard fund={fund} stats={stats[fund.fund_address]} key={fund.id} />
            ))}
          </div>
        ) : (
          <p className="workspace-empty muted">
            {fundsError ? "Funds unavailable." : "No funds in this organization yet."}
          </p>
        )}
      </section>
      <section className="card form-card organization-members">
        <div className="section-title">
          <h2>Members ({data.members.length})</h2>
          {data.role === "admin" && (
            <button className="secondary" disabled={busy} onClick={createInvite}>
              Invite member
            </button>
          )}
        </div>
        {invite && (
          <div className="invite-result">
            <p>Single use · Expires in 7 days</p>
            <CopyButton value={invite} label="Copy invitation" />
            <input aria-label="Invitation link" readOnly value={invite} />
          </div>
        )}
        {data.members.map((member) => (
          <div className="member-row" key={member.address}>
            <div>
              <strong>{member.display_name}</strong>
              <AddressDetails value={member.address} />
            </div>
            <span className="pill">{member.role === "admin" ? "Admin" : "Member"}</span>
          </div>
        ))}
      </section>
    </>
  );
}

export function OrganizationInvite() {
  const { token } = useParams(),
    navigate = useNavigate();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function accept() {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ organizationId: string }>(
        `/organization-invites/${token}/accept`,
        { method: "POST" },
      );
      navigate(`/organizations/${result.organizationId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not accept the invitation");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="narrow card form-card">
      <span className="eyebrow">ORGANIZATION INVITATION</span>
      <h1>Join this organization</h1>
      <p>Joining does not grant payment approval rights.</p>
      {error && <Notice kind="error" message={error} />}
      <button className="primary" disabled={busy} onClick={accept}>
        {busy ? "Joining…" : "Accept invitation"}
      </button>
    </div>
  );
}
