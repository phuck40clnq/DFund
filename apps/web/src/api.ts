const base = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "http://localhost:3001" : "");

export interface User {
  address: string;
  displayName: string;
}
export interface Draft {
  id: string;
  owner_address: string;
  name: string;
  description: string;
  threshold: number;
  voting_duration: number;
  fund_address: string | null;
  transaction_hash: string | null;
  created_at: string;
}
export interface DraftMember {
  address: string | null;
  display_name: string | null;
  invite_token: string | null;
  accepted_at: string | null;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body !== undefined && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  const response = await fetch(`${base}${path}`, {
    ...options,
    credentials: "include",
    headers,
  });
  const data: unknown = await response.json();
  if (!response.ok) {
    const message =
      typeof data === "object" && data && "error" in data ? String(data.error) : "Yêu cầu thất bại";
    throw new Error(message);
  }
  return data as T;
}

export const json = (value: unknown) => JSON.stringify(value);

/** Display names keyed by lowercase address. Names are off-chain labels only. */
export async function fetchMemberNames(fund: string): Promise<Map<string, string>> {
  const result = await api<{ members: { address: string; displayName: string }[] }>(
    `/funds/${fund}/members`,
  );
  return new Map(
    result.members.map((member) => [member.address.toLowerCase(), member.displayName]),
  );
}
