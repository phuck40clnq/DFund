import { fundDisplayName } from "../fundDisplayName";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getAddress, type Address, type Hex } from "viem";
import {
  counted,
  MAX_MEMBERS,
  NO_POLICY,
  clampThreshold,
  fitPolicy,
  formatDuration,
  isValidThreshold,
  minThreshold,
  policyError,
  policyPreset,
  policyPresetLabels,
  samePolicy,
  sharedPolicyError,
  sharedPolicyPreset,
  type FundPolicy,
} from "@dfund/shared";
import { PolicyEditor } from "../components/PolicyEditor";
import { isDraftPresetId, presetAt, presetPolicy, type DraftPresetId } from "../draftPolicy";
import { FundFriendInvites } from "../components/FundFriendInvites";
import { AddressDetails, CopyButton, Notice, TxProgress } from "../ui";
import { askConfirm } from "../confirm";
import { useAutoRefresh } from "../hooks";
import { copyText } from "../clipboard";
import {
  api,
  fetchConfig,
  json,
  type Draft,
  type DraftFriendInvite,
  type DraftMember,
  type ServerConfig,
} from "../api";

const inviteLink = (token: string) => `${location.origin}/invite/${token}`;
import {
  createdFund,
  factoryAbi,
  localDemo,
  publicClient,
  send,
  validAddress,
  type EvmWallet,
  type TxStage,
} from "../chain";

export function DraftPage({ wallet }: { wallet: EvmWallet }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [readiness, setReadiness] = useState<{
    ready: boolean;
    reason: string | null;
    inProgress?: boolean;
  }>({
    ready: false,
    reason: null,
  });
  const [members, setMembers] = useState<DraftMember[]>([]);
  const [friendInvites, setFriendInvites] = useState<DraftFriendInvite[]>([]);
  const [inviteFriendsOpen, setInviteFriendsOpen] = useState(false);
  const [threshold, setThreshold] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [tx, setTx] = useState<TxStage | null>(null);
  // Background refreshes must not overwrite a threshold the owner is still choosing.
  const thresholdTouched = useRef(false);
  const [policy, setPolicy] = useState<FundPolicy>(NO_POLICY);
  // The suggested level the rules come from (null: set by hand); it is sized to the members (SC-02).
  const [presetId, setPresetId] = useState<DraftPresetId | null>(null);
  const policyTouched = useRef(false);
  const [config, setConfig] = useState<ServerConfig | null>(null);
  useEffect(() => {
    fetchConfig()
      .then(setConfig)
      .catch(() => undefined);
  }, []);
  const refresh = useCallback(async () => {
    if (!id) return;
    const data = await api<{
      draft: Draft;
      members: DraftMember[];
      friendInvites?: DraftFriendInvite[];
      activation: { ready: boolean; reason: string | null; inProgress?: boolean };
    }>(`/drafts/${id}`);
    const confirmedCount = data.members.filter((member) => member.accepted_at).length;
    setDraft(data.draft);
    setReadiness(data.activation);
    setMembers(data.members);
    setFriendInvites(data.friendInvites ?? []);
    if (!policyTouched.current) {
      setPolicy({
        largeSpendBps: data.draft.large_spend_bps,
        largeThreshold: data.draft.large_threshold,
        timelock: data.draft.timelock,
        vetoThreshold: data.draft.veto_threshold,
      });
      setPresetId(isDraftPresetId(data.draft.policy_preset) ? data.draft.policy_preset : null);
    }
    // Drafts saved before more members joined may hold a threshold that is no longer a majority.
    if (!thresholdTouched.current)
      setThreshold(
        confirmedCount >= 2
          ? clampThreshold(data.draft.threshold, confirmedCount)
          : data.draft.threshold,
      );
  }, [id]);
  useAutoRefresh(refresh, busy || Boolean(draft?.fund_address));
  useEffect(() => {
    queueMicrotask(() => {
      refresh().catch((cause: Error) => setError(cause.message));
    });
  }, [refresh]);
  const confirmed = members.filter((member) => member.accepted_at && member.address);
  const pending = members.filter((member) => !member.accepted_at);
  const totalSlots = members.length + friendInvites.length;
  const friendSyncKey = `${confirmed.map((member) => member.address ?? "").join(",")}|${friendInvites.map((item) => item.id).join(",")}`;
  const lowestThreshold = minThreshold(confirmed.length);
  const unsavedThreshold = draft !== null && confirmed.length >= 2 && threshold !== draft.threshold;
  // A SharedFund always waits at least a minute (03-contract.md §2.3); old funds keep their check.
  const sharedDraft = config !== null && !config.fallbackMode;
  const presetFn = sharedDraft ? sharedPolicyPreset : policyPreset;
  const template = draft?.template ?? "club";
  const choiceIds: DraftPresetId[] = [
    "simple",
    "balanced",
    "strict",
    ...(localDemo ? ["demo" as const] : []),
  ];
  const levelOf = (choice: DraftPresetId) =>
    presetPolicy(choice, template, confirmed.length, presetFn);
  // SC-02: a suggested level is sized to the real member count; rules set by hand are kept. Until
  // /config says which kind of fund this is, the saved rules are shown as they are.
  const sized = presetId !== null && config !== null;
  const shownPolicy = fitPolicy(sized ? levelOf(presetId) : policy, confirmed.length, threshold);
  const savedPolicy: FundPolicy = {
    largeSpendBps: draft?.large_spend_bps ?? 0,
    largeThreshold: draft?.large_threshold ?? 0,
    timelock: draft?.timelock ?? 0,
    vetoThreshold: draft?.veto_threshold ?? 0,
  };
  const unsavedPolicy =
    draft !== null &&
    (!samePolicy(shownPolicy, savedPolicy) || presetId !== (draft.policy_preset ?? null));
  const invalidPolicy = sharedDraft ? sharedPolicyError(shownPolicy) : policyError(shownPolicy);
  const presetChoices: [DraftPresetId, string, FundPolicy][] = choiceIds.map((choice) => [
    choice,
    choice === "demo" ? "Demo: wait 2 minutes" : policyPresetLabels[choice].title,
    levelOf(choice),
  ]);
  const currentPreset = presetId && choiceIds.includes(presetId) ? presetId : undefined;
  async function invite() {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<{ inviteToken: string }>(`/drafts/${id}/invites`, {
        method: "POST",
      });
      await refresh();
      const copied = await copyText(inviteLink(result.inviteToken));
      setStatus(copied ? "Invite link copied." : "Invite created.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the invite");
    } finally {
      setBusy(false);
    }
  }
  async function cancelInvite(token: string) {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      await api(`/drafts/${id}/invites/${token}`, { method: "DELETE" });
      await refresh();
      setStatus("Unused invite cancelled.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel the invite");
    } finally {
      setBusy(false);
    }
  }
  async function cancelFriendInvite(inviteId: string) {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      await api(`/drafts/${id}/friend-invites/${inviteId}`, { method: "DELETE" });
      await refresh();
      setStatus("Friend invite cancelled.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel the friend invite");
    } finally {
      setBusy(false);
    }
  }
  async function saveThreshold() {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      await api(`/drafts/${id}/threshold`, { method: "PATCH", body: json({ threshold }) });
      thresholdTouched.current = false;
      await refresh();
      setStatus("Approvals saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the approval threshold");
    } finally {
      setBusy(false);
    }
  }
  async function savePolicy() {
    if (!id) return;
    setBusy(true);
    setError("");
    try {
      await api(`/drafts/${id}/policy`, {
        method: "PATCH",
        body: json({ ...shownPolicy, policyPreset: presetId }),
      });
      policyTouched.current = false;
      await refresh();
      setStatus("Approval policy saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the policy");
    } finally {
      setBusy(false);
    }
  }
  async function finishDeployment(hash: Hex, factory: Address) {
    if (!id) return;
    const receipt = await publicClient.getTransactionReceipt({ hash });
    if (receipt.status !== "success") {
      const token = localStorage.getItem(`dfund-activation-${id}`);
      if (token) await releaseActivation(token);
      localStorage.removeItem(`dfund-deploy-${id}`);
      throw new Error("The activation transaction reverted. Review setup and try again.");
    }
    const fundAddress = createdFund(receipt.logs, factory);
    if (!fundAddress) throw new Error("Fund address not found in the transaction");
    await api(`/drafts/${id}/deployed`, {
      method: "POST",
      body: json({
        fundAddress,
        transactionHash: hash,
        activationToken: localStorage.getItem(`dfund-activation-${id}`) ?? undefined,
      }),
    });
    localStorage.removeItem(`dfund-deploy-${id}`);
    localStorage.removeItem(`dfund-activation-${id}`);
    navigate(`/fund/${fundAddress}`);
  }
  async function releaseActivation(token: string) {
    if (!id) return;
    await api(`/drafts/${id}/activation`, {
      method: "DELETE",
      body: json({ activationToken: token }),
    });
    localStorage.removeItem(`dfund-activation-${id}`);
    await refresh();
  }
  async function cancelActivation() {
    if (!id || localStorage.getItem(`dfund-deploy-${id}`)) return;
    const token = localStorage.getItem(`dfund-activation-${id}`);
    if (!token) return;
    const ok = await askConfirm({
      title: "Cancel activation?",
      message: "Only cancel if no activation transaction was sent.",
      confirmLabel: "Cancel activation",
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      await releaseActivation(token);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not cancel activation.");
    } finally {
      setBusy(false);
    }
  }
  async function deploy() {
    if (!id || !draft || busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    let token = "",
      signing = false;
    try {
      const latest = await api<{ draft: Draft; members: DraftMember[]; activationToken: string }>(
        `/drafts/${id}/activation`,
        { method: "POST" },
      );
      token = latest.activationToken;
      localStorage.setItem(`dfund-activation-${id}`, token);
      const latestPolicy = {
        largeSpendBps: latest.draft.large_spend_bps,
        largeThreshold: latest.draft.large_threshold,
        timelock: latest.draft.timelock,
        vetoThreshold: latest.draft.veto_threshold,
      };
      const addressesOf = (items: DraftMember[]) =>
        items
          .filter((member) => member.address && member.accepted_at)
          .map((member) => member.address?.toLowerCase() ?? "")
          .sort()
          .join(",");
      if (
        latest.draft.name !== draft.name ||
        latest.draft.threshold !== threshold ||
        latest.draft.voting_duration !== draft.voting_duration ||
        !samePolicy(latestPolicy, shownPolicy) ||
        addressesOf(latest.members) !== addressesOf(confirmed)
      )
        throw new Error("Setup changed. Review the approvers and rules before activation.");
      const addresses = confirmed.map((member) => getAddress(member.address ?? ""));
      const ok = await askConfirm({
        title: `Activate fund "${draft.name}"`,
        rows: [
          ...confirmed.map((member, index): [string, string] => [
            `Approver ${index + 1}`,
            `${member.display_name ?? "Approver"} · ${getAddress(member.address ?? "")}`,
          ]),
          ["Required approvals", `${threshold} / ${confirmed.length} approvals`],
          ["Voting period", formatDuration(draft.voting_duration)],
          [
            "Large payments",
            shownPolicy.largeSpendBps
              ? `Over ${shownPolicy.largeSpendBps / 100}% of the balance require ${counted(shownPolicy.largeThreshold, "vote")}`
              : "no payment tiers",
          ],
          [
            "Waiting period",
            shownPolicy.timelock ? formatDuration(shownPolicy.timelock) : "no waiting period",
          ],
          [
            "Veto threshold",
            shownPolicy.vetoThreshold ? counted(shownPolicy.vetoThreshold, "vote") : "none",
          ],
        ],
        message:
          "Check each wallet address. Future changes to approvers or approval rules require a vote.",
        confirmLabel: "Sign and activate",
      });
      if (!ok) {
        await releaseActivation(token);
        return;
      }
      const config = await api<{ factoryAddress: string | null }>("/config");
      if (!config.factoryAddress || !validAddress(config.factoryAddress))
        throw new Error(
          `Fund factory not configured on ${localDemo ? "Local Anvil" : "Base Sepolia"}`,
        );
      const factory = getAddress(config.factoryAddress);
      const result = await send(
        wallet,
        factory,
        factoryAbi,
        "createFund",
        [
          draft.name,
          addresses,
          BigInt(threshold),
          BigInt(draft.voting_duration),
          {
            largeSpendBps: shownPolicy.largeSpendBps,
            largeThreshold: shownPolicy.largeThreshold,
            timelock: shownPolicy.timelock,
            vetoThreshold: shownPolicy.vetoThreshold,
          },
        ],
        (stage) => {
          setTx(stage);
          if (stage.step === "signing") signing = true;
          // Remember the hash before confirmation, so a reload recovers it instead of deploying twice.
          if (stage.step === "confirming") localStorage.setItem(`dfund-deploy-${id}`, stage.hash);
        },
      );
      setStatus("Transaction confirmed. Saving your fund…");
      await finishDeployment(result.hash, factory);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not activate the fund.");
      // Before signing, no chain transaction exists. After signing, keep the
      // durable lock/hash so an uncertain network outcome is not mistaken for failure.
      if (token && !signing && !localStorage.getItem(`dfund-deploy-${id}`)) {
        try {
          await releaseActivation(token);
        } catch {
          setError(
            "Activation is paused. Cancel it or finish the saved transaction before editing setup.",
          );
        }
      }
    } finally {
      setBusy(false);
      await refresh().catch(() => undefined);
    }
  }
  async function retrySave() {
    if (!id) return;
    const hash = localStorage.getItem(`dfund-deploy-${id}`);
    if (!hash) return;
    setBusy(true);
    setError("");
    try {
      const config = await api<{ factoryAddress: string | null }>("/config");
      if (!config.factoryAddress || !validAddress(config.factoryAddress))
        throw new Error("Factory address is missing");
      await finishDeployment(hash as Hex, getAddress(config.factoryAddress));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the transaction");
    } finally {
      setBusy(false);
    }
  }
  if (!draft)
    return (
      <div className="narrow">
        {error ? <Notice message={error} kind="error" /> : "Loading fund draft…"}
      </div>
    );
  if (draft.fund_address)
    return (
      <div className="narrow">
        <h1>{fundDisplayName(draft.name)}</h1>
        <span className="pill green">Active</span>
        <Link className="primary" to={`/fund/${draft.fund_address}`}>
          Open fund
        </Link>
      </div>
    );
  return (
    <div className="narrow">
      <Link className="back-link" to="/">
        Back to workspace
      </Link>
      <div className="page-heading">
        <div>
          <span className="draft-status">Draft</span>
          <h1>{fundDisplayName(draft.name)}</h1>
        </div>
        <Link
          className="secondary-link"
          to={draft.organization_id ? `/organizations/${draft.organization_id}` : "/organizations"}
        >
          Organizations
        </Link>
      </div>
      <div className="card form-card">
        <div className="section-title">
          <h2>
            Approvers <span className="pill">{confirmed.length}</span>
          </h2>
          <div className="button-row">
            <button
              type="button"
              className="secondary"
              aria-expanded={inviteFriendsOpen}
              disabled={readiness.inProgress}
              onClick={() => setInviteFriendsOpen((open) => !open)}
            >
              Invite friends
            </button>
            <button
              type="button"
              className="secondary"
              disabled={busy || readiness.inProgress || totalSlots >= MAX_MEMBERS}
              onClick={invite}
            >
              Invite
            </button>
          </div>
        </div>
        {inviteFriendsOpen && id && (
          <div className="draft-friend-invites">
            <p className="field-help">
              Friends you invite can join as approvers before the fund is activated.
            </p>
            <FundFriendInvites
              endpoint={`/drafts/${id}/friend-invites`}
              disabled={busy || readiness.inProgress || totalSlots >= MAX_MEMBERS}
              syncKey={friendSyncKey}
              onInvited={() => void refresh()}
            />
          </div>
        )}
        <div className="member-list">
          {members.map((member, index) => (
            <div className="member-row" key={member.address ?? member.invite_token ?? index}>
              <div>
                <strong>{member.display_name ?? `Invite ${index + 1}`}</strong>
                {member.address && <AddressDetails value={member.address} />}
              </div>
              <span className={`pill ${member.accepted_at ? "green" : "amber"}`}>
                {member.accepted_at ? "Confirmed" : "Pending"}
              </span>
              {member.invite_token && !member.accepted_at && (
                <div className="member-actions">
                  <input
                    className="invite-link"
                    readOnly
                    value={inviteLink(member.invite_token)}
                    aria-label="Invite link"
                    onFocus={(event) => event.target.select()}
                  />
                  <CopyButton value={inviteLink(member.invite_token)} label="Copy link" />
                  <button
                    className="text-button"
                    disabled={busy || readiness.inProgress}
                    onClick={() => cancelInvite(member.invite_token!)}
                  >
                    Cancel invite
                  </button>
                </div>
              )}
            </div>
          ))}
          {friendInvites.map((friendInvite) => (
            <div className="member-row" key={`friend-${friendInvite.id}`}>
              <div>
                <strong>{friendInvite.display_name}</strong>
                {friendInvite.username && <small>@{friendInvite.username}</small>}
              </div>
              <span className="pill amber">Pending</span>
              <div className="member-actions">
                <button
                  type="button"
                  className="text-button"
                  disabled={busy || readiness.inProgress}
                  onClick={() => void cancelFriendInvite(friendInvite.id)}
                >
                  Cancel invite
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="card form-card">
        <h2>Approval rules</h2>
        <div className="review-grid">
          <span>Voting period</span>
          <strong>{formatDuration(draft.voting_duration)}</strong>
        </div>
        {confirmed.length >= 2 && (
          <label>
            Approvals required
            <select
              disabled={busy || readiness.inProgress}
              value={threshold}
              onChange={(event) => {
                thresholdTouched.current = true;
                setThreshold(Number(event.target.value));
              }}
            >
              {Array.from(
                { length: Math.max(0, confirmed.length - lowestThreshold + 1) },
                (_, offset) => lowestThreshold + offset,
              ).map((value) => (
                <option value={value} key={value}>
                  {value} of {confirmed.length}
                </option>
              ))}
            </select>
          </label>
        )}
        {confirmed.length >= 2 && unsavedThreshold && (
          <button
            className="secondary"
            disabled={busy || readiness.inProgress || !unsavedThreshold}
            onClick={saveThreshold}
          >
            Save approvals
          </button>
        )}
        {confirmed.length >= 2 && sharedDraft && (
          <label>
            Suggested rules
            <select
              disabled={busy || readiness.inProgress}
              value={currentPreset ?? "custom"}
              onChange={(event) => {
                const chosen = presetChoices.find(([id]) => id === event.target.value);
                if (!chosen) return;
                policyTouched.current = true;
                setPresetId(chosen[0]);
                setPolicy(chosen[2]);
              }}
            >
              {!currentPreset && <option value="custom">Custom</option>}
              {presetChoices.map(([id, title]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
            <small className="field-help">
              To change the rules after the fund is created, members vote on a rule-change proposal.
            </small>
          </label>
        )}
        {confirmed.length >= 2 && (
          <>
            <details className="advanced-rules">
              <summary>Advanced rules</summary>
              <PolicyEditor
                value={shownPolicy}
                onChange={(next) => {
                  policyTouched.current = true;
                  // A level button keeps the level; any other edit makes the rules hand-set.
                  setPresetId(presetAt(next, template, confirmed.length, presetFn, choiceIds));
                  setPolicy(next);
                }}
                members={confirmed.length}
                threshold={threshold}
                disabled={busy || readiness.inProgress}
                shared={sharedDraft}
              />
              {unsavedPolicy && (
                <button
                  className="secondary"
                  disabled={
                    busy || readiness.inProgress || !unsavedPolicy || Boolean(invalidPolicy)
                  }
                  onClick={savePolicy}
                >
                  Save advanced rules
                </button>
              )}
            </details>
          </>
        )}
        {(unsavedThreshold || unsavedPolicy || invalidPolicy || readiness.reason) && (
          <Notice
            message={
              unsavedThreshold || unsavedPolicy
                ? "Save rule changes before activation."
                : (invalidPolicy ?? readiness.reason ?? "")
            }
          />
        )}
        {readiness.inProgress &&
          id &&
          localStorage.getItem(`dfund-activation-${id}`) &&
          !localStorage.getItem(`dfund-deploy-${id}`) && (
            <button className="text-button" disabled={busy} onClick={() => void cancelActivation()}>
              Cancel activation
            </button>
          )}
        <TxProgress stage={tx} label="Activate fund" />
        {status && <Notice message={status} kind="success" />}
        {error && <Notice message={error} kind="error" />}
        {id && localStorage.getItem(`dfund-deploy-${id}`) ? (
          <button className="primary" disabled={busy} onClick={retrySave}>
            Finish activation
          </button>
        ) : (
          <button
            className="primary"
            disabled={
              busy ||
              !readiness.ready ||
              confirmed.length < 2 ||
              pending.length > 0 ||
              friendInvites.length > 0 ||
              unsavedThreshold ||
              unsavedPolicy ||
              Boolean(invalidPolicy) ||
              !isValidThreshold(threshold, confirmed.length)
            }
            onClick={deploy}
          >
            {busy ? "Processing..." : "Activate fund"}
          </button>
        )}
      </div>
    </div>
  );
}

export function InvitePage() {
  const { token } = useParams();
  const [invite, setInvite] = useState<{
    name: string;
    description: string;
    inviter: string;
    accepted_at: string | null;
    fund_address: string | null;
  } | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (token)
      api<{ invite: typeof invite }>(`/invites/${token}`)
        .then((data) => setInvite(data.invite))
        .catch((cause: Error) => setError(cause.message));
  }, [token]);
  async function accept() {
    try {
      await api(`/invites/${token}/accept`, { method: "POST" });
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not accept the invite");
    }
  }
  return (
    <div className="narrow">
      <div className="card invitation">
        {invite ? (
          <>
            <h1>{fundDisplayName(invite.name)}</h1>
            <p>{invite.description}</p>
            <div className="review-grid">
              <span>Invited by</span>
              <strong>{invite.inviter}</strong>
            </div>
            {invite.accepted_at || invite.fund_address || done ? (
              <>
                <Notice
                  message="Joined. The creator can activate the fund when setup is ready."
                  kind="success"
                />
              </>
            ) : (
              <button className="primary" onClick={accept}>
                Join fund
              </button>
            )}
          </>
        ) : (
          <p>Loading invite…</p>
        )}
        {error && <Notice message={error} kind="error" />}
      </div>
    </div>
  );
}
