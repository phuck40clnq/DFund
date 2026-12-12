// Google sign-in (A7, docs/plan-1112/adr/ADR-013-google-login.md #3): checks a Google ID token with
// Google's public keys. Google only proves who signs in; it never unlocks a wallet (ADR-013 #1).
import { createPublicKey, verify, type JsonWebKey, type KeyObject } from "node:crypto";
import { ClientError } from "./validation.js";

export type GoogleIdentity = { sub: string; email: string; nonce: string };
type KeySet = { keys: (JsonWebKey & { kid?: string })[]; maxAgeSeconds: number };

const issuers = new Set(["accounts.google.com", "https://accounts.google.com"]);
const failed = () => new ClientError("Google sign-in failed. Please try again.", 401);

export const googleClientId = () => process.env.GOOGLE_CLIENT_ID?.trim() || null;

async function fetchGoogleKeys(): Promise<KeySet> {
  const response = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!response.ok) throw new Error(`Google keys: HTTP ${response.status}`);
  const maxAge = /max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "")?.[1];
  return {
    ...((await response.json()) as Pick<KeySet, "keys">),
    maxAgeSeconds: Number(maxAge ?? 3600),
  };
}

// An unknown `kid` refetches at most this often, so junk tokens cannot make us hammer Google.
const REFETCH_MS = 5 * 60_000;
let source: () => Promise<KeySet> = fetchGoogleKeys;
let cache: { keys: Map<string, KeyObject>; expires: number; fetched: number } | undefined;

/** Tests only: replace Google's key endpoint. */
export function setGoogleKeySource(next: () => Promise<KeySet>) {
  source = next;
  cache = undefined;
}

async function keyFor(kid: string): Promise<KeyObject | undefined> {
  const now = Date.now();
  const rotated = cache && !cache.keys.has(kid) && now - cache.fetched >= REFETCH_MS;
  if (!cache || cache.expires <= now || rotated) {
    const set = await source();
    const keys = new Map<string, KeyObject>();
    for (const jwk of set.keys)
      if (jwk.kid && jwk.kty === "RSA")
        keys.set(jwk.kid, createPublicKey({ key: jwk, format: "jwk" }));
    cache = { keys, expires: now + Math.min(set.maxAgeSeconds, 86_400) * 1000, fetched: now };
  }
  return cache.keys.get(kid);
}

const decode = (part: string) =>
  JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as Record<string, unknown>;

/** Signature (RS256, Google's keys by `kid`), `iss`, `aud`, `exp`, `email_verified` and a `nonce`; else 401. */
export async function verifyGoogleIdToken(
  token: unknown,
  clientId: string,
): Promise<GoogleIdentity> {
  if (typeof token !== "string" || token.length > 8192)
    throw new ClientError("Invalid Google sign-in");
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) throw failed();
  const [head, body, signature] = parts as [string, string, string];
  let header: Record<string, unknown>, claims: Record<string, unknown>;
  try {
    header = decode(head);
    claims = decode(body);
  } catch {
    throw failed();
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw failed();
  const key = await keyFor(header.kid);
  if (
    !key ||
    !verify("RSA-SHA256", Buffer.from(`${head}.${body}`), key, Buffer.from(signature, "base64url"))
  )
    throw failed();
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (
    !issuers.has(String(claims.iss)) ||
    !audience.includes(clientId) ||
    typeof claims.exp !== "number" ||
    claims.exp * 1000 <= Date.now() ||
    (claims.email_verified !== true && claims.email_verified !== "true") ||
    typeof claims.sub !== "string" ||
    !claims.sub ||
    typeof claims.email !== "string" ||
    typeof claims.nonce !== "string" ||
    !claims.nonce
  )
    throw failed();
  return { sub: claims.sub, email: claims.email.toLowerCase(), nonce: claims.nonce };
}
