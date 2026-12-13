const base = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "http://localhost:3001" : "");

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export interface User {
  address: string;
  displayName: string;
  username?: string | null;
  /** The server once held this account's key (seed accounts, R-66). */
  keySeenByServer?: boolean;
  /** False for a MetaMask-only account (A6): it has a username but no password or key box. */
  hasPassword?: boolean;
}
export interface Draft {
  id: string;
  organization_id?: string | null;
  member_count?: number;
  owner_address: string;
  name: string;
  description: string;
  threshold: number;
  voting_duration: number;
  large_spend_bps: number;
  large_threshold: number;
  timelock: number;
  veto_threshold: number;
  fund_address: string | null;
  transaction_hash: string | null;
  created_at: string;
  /** plan-1112 (05-app.md §3.1, §7): money rules, theme and the kind of contract once deployed. */
  template?: "friends" | "club";
  theme?: string;
  kind?: "shared" | "legacy" | null;
  goal?: FundGoal | null;
  /** 05-app SC-02: suggested level the rules came from; null when they were set by hand. */
  policy_preset?: string | null;
}
export interface FundGoal {
  amount: string;
  deadline: string;
  updatedBy: string | null;
  updatedAt: string | null;
}
export interface DraftMember {
  address: string | null;
  display_name: string | null;
  invite_token: string | null;
  accepted_at: string | null;
}
export interface DraftFriendInvite {
  id: string;
  address: string;
  display_name: string;
  username: string | null;
  expires_at: string;
}

export type FundRecipient = { address: string; username: string | null; displayName: string };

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
      typeof data === "object" && data && "error" in data ? String(data.error) : "Request failed";
    throw new ApiError(message, response.status);
  }
  return data as T;
}

export const json = (value: unknown) => JSON.stringify(value);

export async function fetchFundRecipients(fund: string, options?: RequestInit) {
  return (await api<{ recipients: FundRecipient[] }>(`/funds/${fund}/recipients`, options))
    .recipients;
}

/** Downloads a stored file as raw bytes; `api` would try to parse it as JSON. */
export async function apiBlob(path: string): Promise<Blob> {
  const response = await fetch(`${base}${path}`, { credentials: "include" });
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(data?.error ?? "Could not download the file");
  }
  return response.blob();
}

export interface ServerConfig {
  chainId: number;
  factoryAddress: string | null;
  sharedFactoryAddress?: string | null;
  legacyFactoryAddress?: string | null;
  fallbackMode?: boolean;
  relayer: boolean;
}
let configPromise: Promise<ServerConfig> | null = null;
/** Server settings that never change while the page is open. */
export function fetchConfig(): Promise<ServerConfig> {
  configPromise ??= api<ServerConfig>("/config").catch((cause: unknown) => {
    configPromise = null;
    throw cause;
  });
  return configPromise;
}

/** Display names keyed by lowercase address. Names are off-chain labels only. */
export async function fetchMemberNames(fund: string): Promise<Map<string, string>> {
  const result = await api<{ members: { address: string; displayName: string }[] }>(
    `/funds/${fund}/members`,
  );
  return new Map(
    result.members.map((member) => [member.address.toLowerCase(), member.displayName]),
  );
}
