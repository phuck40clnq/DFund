import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchFundRecipients, type FundRecipient } from "../api";
import { money } from "../chain";
import { relationshipLabels, sendFriendRequest, useFriendships } from "../friendships";
import { useAutoRefresh } from "../hooks";
import { AddressDetails, Notice } from "../ui";

type Props = {
  fund: string;
  viewer: string;
  approvers: readonly string[];
  nameOf: (address: string) => string;
  contributions: ReadonlyMap<string, bigint>;
};

export function FundMemberList({ fund, viewer, approvers, nameOf, contributions }: Props) {
  const [directory, setDirectory] = useState<FundRecipient[] | null>(null);
  const [directoryError, setDirectoryError] = useState("");
  const [sending, setSending] = useState<string | null>(null);
  const [requestError, setRequestError] = useState("");
  const [status, setStatus] = useState("");
  const { relationships, listError, refresh } = useFriendships();
  useAutoRefresh(refresh, sending !== null);
  useEffect(() => {
    const controller = new AbortController();
    void fetchFundRecipients(fund, { signal: controller.signal })
      .then((members) => {
        if (!controller.signal.aborted) setDirectory(members);
      })
      .catch(() => {
        if (!controller.signal.aborted) setDirectoryError("Could not load all fund members.");
      });
    return () => controller.abort();
  }, [fund]);

  const usernames = new Map(
    directory?.map((member) => [member.address.toLowerCase(), member.username]),
  );
  const knownRelationships = new Map(relationships?.map((row) => [row.username, row.status]));
  const approverAddresses = new Set(approvers.map((address) => address.toLowerCase()));
  const otherMembers = directory?.filter(
    (member) => !approverAddresses.has(member.address.toLowerCase()),
  );

  async function send(username: string) {
    setSending(username);
    setRequestError("");
    setStatus("");
    try {
      await sendFriendRequest(username);
      setStatus("Friend request sent.");
    } catch (cause) {
      setRequestError(cause instanceof Error ? cause.message : "Could not send a friend request.");
    } finally {
      await refresh();
      setSending(null);
    }
  }

  function renderMember(address: string, name: string, isApprover: boolean) {
    const key = address.toLowerCase();
    const isYou = key === viewer.toLowerCase();
    const username = isYou ? null : usernames.get(key);
    const relationship = username && knownRelationships.get(username);
    return (
      <div className="member-row" key={key}>
        <div>
          <strong>
            {name}
            {isYou && " (you)"}
          </strong>
          {isApprover && <AddressDetails value={address} />}
        </div>
        <div className="fund-member-actions">
          {isApprover && (
            <span className="pill">Contributed {money(contributions.get(key) ?? 0n)}</span>
          )}
          {relationship === "incoming" ? (
            <Link className="secondary-link" to="/friends">
              {relationshipLabels.incoming}
            </Link>
          ) : relationship ? (
            <span className="pill">{relationshipLabels[relationship]}</span>
          ) : (
            username &&
            relationships && (
              <button
                className="secondary"
                type="button"
                aria-label={`Add ${name} as a friend`}
                disabled={sending !== null || Boolean(listError)}
                onClick={() => void send(username)}
              >
                {sending === username ? "Sending…" : "Add friend"}
              </button>
            )
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {(requestError || directoryError || listError) && (
        <Notice message={requestError || directoryError || listError} kind="error" />
      )}
      {status && <Notice message={status} kind="success" />}
      {!!otherMembers?.length && (
        <details className="fund-rules">
          <summary>Other members ({otherMembers.length.toLocaleString("en")})</summary>
          <div className="member-list fund-member-list">
            {otherMembers.map((member) => renderMember(member.address, member.displayName, false))}
          </div>
        </details>
      )}
      <h3>Approvers</h3>
      <div className="member-list fund-member-list">
        {approvers.map((address) => renderMember(address, nameOf(address), true))}
      </div>
    </>
  );
}
