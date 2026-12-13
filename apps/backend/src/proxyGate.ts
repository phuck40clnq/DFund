import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { FastifyInstance } from "fastify";
import { ClientError } from "./validation.js";

// ADR-014 #10: the public API answers only the Cloudflare Pages proxy, which adds these two headers.
export const proxySecretHeader = "x-dfund-proxy";
export const clientIpHeader = "x-dfund-client-ip";

/** PROXY_SECRET when the API runs public behind the Pages proxy; null for local, SERVE_WEB or dev. */
export function proxySecret(env: Record<string, string | undefined> = process.env) {
  if (env.DEMO_LOCAL === "1" || env.SERVE_WEB === "1" || env.NODE_ENV !== "production") return null;
  const secret = env.PROXY_SECRET ?? "";
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(secret))
    throw new Error("PROXY_SECRET must be 32-128 letters, digits, - or _ (ADR-014 #10)");
  return secret;
}

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Refuses calls that skip the proxy (403, except /health) and takes the client IP from the proxy only. */
export function registerProxyGate(app: FastifyInstance, secret: string) {
  const expected = digest(secret);
  app.addHook("onRequest", async (request) => {
    if (request.url.split("?")[0] === "/health") return;
    const sent = request.headers[proxySecretHeader];
    const ip = request.headers[clientIpHeader];
    if (
      typeof sent !== "string" ||
      !timingSafeEqual(digest(sent), expected) ||
      typeof ip !== "string" ||
      isIP(ip) === 0
    )
      throw new ClientError("Open DFund through its website; direct API calls are refused", 403);
    // Fastify's request.ip (trustProxy) reads this header, so only the proxy's value is ever used.
    request.raw.headers["x-forwarded-for"] = ip;
  });
}
