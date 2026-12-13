// The `user` that sign-in routes and /me return, and usernames shared by password and MetaMask-only accounts.
import { getAddress } from "viem";
import type { QueryClient } from "./db.js";
import { ClientError } from "./validation.js";

export const usernameTaken = "This username is already taken.";

export type PublicUser = {
  address: string;
  username: string | null;
  displayName: string;
  keySeenByServer: boolean;
  /** False for a MetaMask-only account (A6): it has a username but no password or key box. */
  hasPassword: boolean;
};

export const userOf = (
  address: string,
  username: string | null,
  displayName: string,
  keySeen: boolean,
  hasPassword: boolean,
): PublicUser => ({
  address: getAddress(address),
  username,
  displayName,
  keySeenByServer: keySeen,
  hasPassword,
});

/** The account at `address`, with its username of either kind; null when there is none. */
export async function publicUser(client: QueryClient, address: string) {
  const { rows } = await client.query<{
    display_name: string;
    username: string | null;
    key_seen_by_server: boolean | null;
    has_password: boolean;
  }>(
    `SELECT u.display_name, a.username, p.key_seen_by_server, p.address IS NOT NULL AS has_password
       FROM users u LEFT JOIN account_usernames a ON a.address=u.address
       LEFT JOIN password_accounts p ON p.address=u.address WHERE u.address=$1`,
    [address.toLowerCase()],
  );
  const row = rows[0];
  return row
    ? userOf(
        address,
        row.username,
        row.display_name,
        row.key_seen_by_server ?? false,
        row.has_password,
      )
    : null;
}

/** Holds `username` until the transaction ends, then refuses it if any account already has it. */
export async function claimUsername(client: QueryClient, username: string) {
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [username]);
  const taken = await client.query("SELECT 1 FROM account_usernames WHERE username=$1", [username]);
  if (taken.rows.length) throw new ClientError(usernameTaken, 409);
}

export const isUniqueViolation = (error: unknown) =>
  typeof error === "object" && error !== null && "code" in error && error.code === "23505";
