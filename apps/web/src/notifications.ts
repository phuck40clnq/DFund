import { useEffect, useState } from "react";
import { api } from "./api";
import { shortAddress } from "./chain";
import { fundDisplayName } from "./fundDisplayName";

// Data and sentences for SC-14 (docs/plan-1112/05-app.md §3.2).

export type NotificationItem = {
  id: string;
  kind: "reminder" | "N-01" | "N-03" | "N-04" | "N-08";
  fund: { address: string; name: string; theme: string | null };
  proposalId: string | null;
  sender: { address: string; displayName: string | null } | null;
  subject: { address: string; displayName: string | null } | null;
  exit?: "left" | "removed";
  createdAt: string;
  readAt: string | null;
};
export type NotificationPage = { notifications: NotificationItem[]; unread: number };

export const NOTIFICATIONS_READ = "dfund:notifications-read";
export const fetchNotifications = () => api<NotificationPage>("/notifications");

const person = (value: NotificationItem["sender"]) =>
  value ? (value.displayName ?? shortAddress(value.address)) : "Someone";

/** The sentences of 05-app.md §3.2. They never contain an amount. */
export function notificationText(item: NotificationItem) {
  const fund = fundDisplayName(item.fund.name);
  switch (item.kind) {
    case "reminder":
      return `${person(item.sender)} reminded you to contribute to ${fund}.`;
    case "N-01":
      return `${fund}: new proposal #${item.proposalId} needs your vote.`;
    case "N-03":
      return `${fund}: proposal #${item.proposalId} has enough approvals; the waiting period has started.`;
    case "N-04":
      return `${fund}: the waiting period of proposal #${item.proposalId} is over. Anyone can execute it.`;
    default:
      return item.exit === "removed"
        ? `${fund}: ${person(item.subject)} was removed from the fund.`
        : `${fund}: ${person(item.subject)} left the fund.`;
  }
}

/** Unread count for the bell: on load, every 30 seconds while the tab is visible, and after reading. */
export function useUnreadNotifications() {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const poll = () => {
      if (document.hidden) return;
      fetchNotifications()
        .then((page) => {
          if (!cancelled) setUnread(page.unread);
        })
        .catch(() => undefined);
    };
    const cleared = () => setUnread(0);
    queueMicrotask(poll);
    const timer = setInterval(poll, 30_000);
    window.addEventListener(NOTIFICATIONS_READ, cleared);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_READ, cleared);
    };
  }, []);
  return unread;
}
