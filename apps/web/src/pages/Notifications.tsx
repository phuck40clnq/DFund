import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, json } from "../api";
import {
  fetchNotifications,
  NOTIFICATIONS_READ,
  notificationText,
  type NotificationItem,
} from "../notifications";
import { FundArt } from "../components/FundArt";
import { Notice, ShowMore } from "../ui";

// SC-14 of docs/plan-1112/05-app.md: reminders (M2) and the four O16 notices. Nothing here moves money.

const linkOf = (item: NotificationItem) =>
  item.proposalId && item.kind !== "reminder" && item.kind !== "N-08"
    ? `/fund/${item.fund.address}/proposal/${item.proposalId}`
    : `/fund/${item.fund.address}`;

export function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    const page = await fetchNotifications();
    setItems(page.notifications);
    if (page.unread > 0) {
      await api("/notifications/read", { method: "POST", body: json({ all: true }) });
      window.dispatchEvent(new Event(NOTIFICATIONS_READ));
    }
  }, []);
  useEffect(() => {
    queueMicrotask(() => {
      load().catch((cause: Error) => setError(cause.message));
    });
  }, [load]);
  return (
    <div className="narrow">
      <header className="page-heading">
        <h1>Notifications</h1>
      </header>
      {error && <Notice message={error} kind="error" />}
      {items === null ? (
        <p>Loading notifications…</p>
      ) : items.length ? (
        <ul className="notification-list">
          <ShowMore items={items} limit={10} noun="notifications" listItem>
            {(item) => (
              <li key={item.id} className={item.readAt ? "" : "unread"}>
                <FundArt seed={item.fund.address} theme={item.fund.theme} />
                <Link to={linkOf(item)}>{notificationText(item)}</Link>
                <time dateTime={item.createdAt}>
                  {new Date(item.createdAt).toLocaleString("en-GB")}
                </time>
              </li>
            )}
          </ShowMore>
        </ul>
      ) : (
        <p className="muted">No notifications yet.</p>
      )}
    </div>
  );
}
