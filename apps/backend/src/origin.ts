import type { FastifyInstance, FastifyRequest } from "fastify";
import { ClientError } from "./validation.js";

export function requestOriginAllowed(
  request: FastifyRequest,
  expectedOrigin: string,
  sharedLocal = false,
) {
  const origin = request.headers.origin;
  if (origin === expectedOrigin) return true;
  // Browsers always send Origin on POST/PUT/PATCH/DELETE; in production a missing one is not a browser.
  if (!origin) return process.env.NODE_ENV !== "production";
  if (!sharedLocal) return false;
  const expected = new URL(expectedOrigin);
  if (expected.protocol !== "https:" || !expected.hostname.endsWith(".devtunnels.ms")) return false;
  const peer = request.raw.socket.remoteAddress;
  if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(peer ?? "")) return false;
  // Trust forwarded metadata only on the explicitly enabled, loopback-bound demo.
  if (
    request.headers["x-forwarded-host"] !== expected.host ||
    request.headers["x-forwarded-proto"] !== "https"
  )
    return false;
  const rewrittenOrigins = new Set([
    "http://localhost",
    "https://localhost",
    "http://localhost:3001",
    "https://localhost:3001",
    "http://127.0.0.1:3001",
    "https://127.0.0.1:3001",
  ]);
  if (!rewrittenOrigins.has(origin)) return false;
  // Forwarded Host identifies the destination, not the initiating website.
  // Preserve browser CSRF protection even when the proxy rewrites Origin.
  const site = request.headers["sec-fetch-site"];
  if (site !== undefined) return site === "same-origin";
  try {
    return new URL(request.headers.referer ?? "").origin === expectedOrigin;
  } catch {
    return false;
  }
}

export function registerOriginGuard(app: FastifyInstance, origin: string, sharedLocal = false) {
  app.addHook("onRequest", async (request) => {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
    if (!requestOriginAllowed(request, origin, sharedLocal))
      throw new ClientError("Request origin is not allowed", 403);
  });
}
