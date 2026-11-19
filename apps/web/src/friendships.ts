import { useCallback, useEffect, useRef, useState } from "react";
import { api, json } from "./api";

export type Person = { username: string | null; displayName: string };
export type Relationship = Person & { id: string; status: "friend" | "incoming" | "outgoing" };

export const relationshipLabels = {
  friend: "Friends",
  incoming: "Request received",
  outgoing: "Request sent",
};

export function sendFriendRequest(username: string) {
  return api<{ id: string }>("/friendships", { method: "POST", body: json({ username }) });
}

export function useFriendships() {
  const [relationships, setRelationships] = useState<Relationship[] | null>(null);
  const [listError, setListError] = useState("");
  const activeRead = useRef<AbortController | null>(null);
  const refresh = useCallback(async () => {
    activeRead.current?.abort();
    const controller = new AbortController();
    activeRead.current = controller;
    try {
      const data = await api<{ relationships: Relationship[] }>("/friendships", {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setRelationships(data.relationships);
      setListError("");
    } catch (cause) {
      if (!controller.signal.aborted)
        setListError(cause instanceof Error ? cause.message : "Could not load your friends.");
    }
  }, []);
  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (mounted) void refresh();
    });
    return () => {
      mounted = false;
      activeRead.current?.abort();
    };
  }, [refresh]);

  return { relationships, listError, refresh };
}
