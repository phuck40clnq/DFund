import { fundDisplayName, fundDisplayDescription } from "../fundDisplayName";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, json } from "../api";
import { Notice, CopyButton, AddressDetails } from "../ui";
import { Breadcrumbs } from "../components/Breadcrumbs";
import { MemberCount } from "../components/MemberCount";
import { FundArt } from "../components/FundArt";

type Organization = {
  id: string;
  name: string;
  description: string;
  role: string;
  member_count: string;
};
export function Organizations({
  organizationId,
  embedded = false,
}: {
  organizationId?: string | null;
  embedded?: boolean;
}) {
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
      {!embedded && (
        <Breadcrumbs items={[{ label: "Workspace", to: "/" }, { label: "Organizations" }]} />
      )}
      <header className={embedded ? "section-title" : "page-heading"}>
        <div>{embedded ? <h2>Organizations</h2> : <h1>Organizations</h1>}</div>
      </header>
      {error && <Notice message={error} kind="error" />}
      <div className="organization-list">
        {[...items]
          .sort((a, b) => Number(b.id === organizationId) - Number(a.id === organizationId))
          .map((item) => (
            <Link
              className="organization-row"
              key={item.id}
              to={`/organizations/${item.id}`}
              aria-current={item.id === organizationId ? "true" : undefined}
            >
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

type OrganizationData = {
  organization: Organization;
  role: string;
  members: { address: string; role: string; display_name: string }[];
  funds: {
    id: string;
    name: string;
    description: string;
    fund_address: string | null;
    member_count?: number;
  }[];
};
export function OrganizationPage() {
  const [params] = useSearchParams();
  const { id } = useParams();
  const [data, setData] = useState<OrganizationData | null>(null),
    [error, setError] = useState(""),
    [invite, setInvite] = useState(""),
    [busy, setBusy] = useState(false);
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
      <Breadcrumbs
        items={[
          { label: "Workspace", to: "/" },
          { label: "Organizations", to: "/organizations" },
          { label: fundDisplayName(data.organization.name) },
        ]}
      />
      <header className="page-heading">
        <div>
          <span className="eyebrow">
            ORGANIZATION · {data.members.length} {data.members.length === 1 ? "MEMBER" : "MEMBERS"}
          </span>
          <h1>{fundDisplayName(data.organization.name)}</h1>
          <p>{data.organization.description}</p>
        </div>
        {data.role === "admin" && (
          <Link className="primary" to={`/create?organization=${id}`}>
            Create
          </Link>
        )}
      </header>
      {error && <Notice message={error} kind="error" />}
      {data.funds.some((fund) => !fund.fund_address && fund.id === params.get("created")) && (
        <Notice message="Draft saved." kind="success" />
      )}
      <div className="two-columns">
        <section className="card form-card">
          <h2>Collection</h2>
          {data.funds.length ? (
            data.funds.map((fund) => (
              <Link
                className="proposal-row"
                key={fund.id}
                to={fund.fund_address ? `/fund/${fund.fund_address}` : `/draft/${fund.id}`}
              >
                <div>
                  <strong>{fundDisplayName(fund.name)}</strong>
                  {fundDisplayDescription(fund.description) && (
                    <small>{fundDisplayDescription(fund.description)}</small>
                  )}
                  <MemberCount count={fund.member_count} />
                </div>
                <span className="pill">{fund.fund_address ? "Active" : "Draft"}</span>
              </Link>
            ))
          ) : (
            <p>Nothing here yet.</p>
          )}
        </section>
        <section className="card form-card">
          <div className="section-title">
            <h2>Members</h2>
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
      </div>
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
