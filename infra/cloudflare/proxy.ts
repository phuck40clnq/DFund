// Cloudflare Pages in front, Render behind (ADR-014 #2): one origin, so session cookies stay first-party.

const builtFile = /^\/(assets\/.+|[^/]+\.(?:js|css|svg|webp|png|jpg|ico|txt|webmanifest))$/;

/** Same rule as apps/backend/src/webNavigation.ts (page loads ask for HTML), plus the built files. */
export function isPageRequest(request: Request): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  if (builtFile.test(new URL(request.url).pathname)) return true;
  return (request.headers.get("accept") ?? "").includes("text/html");
}

/** The backend origin from configuration, or null when it is missing, a placeholder or not HTTPS. */
export function backendOrigin(value: string | undefined): URL | null {
  try {
    const url = new URL(value ?? "");
    // Plain http only for a backend on this machine (wrangler pages dev rehearsal).
    const local = ["127.0.0.1", "localhost"].includes(url.hostname);
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) return null;
    if (url.pathname !== "/" || url.search || url.username) return null;
    if (url.hostname.includes("replace-me")) return null;
    return url;
  } catch {
    return null;
  }
}

/** Copies a browser request to the backend. The client IP comes only from Cloudflare, never the caller. */
export async function toBackend(request: Request, origin: URL): Promise<Request> {
  const incoming = new URL(request.url);
  const target = new URL(incoming.pathname + incoming.search, origin);
  const headers = new Headers(request.headers);
  headers.delete("host");
  headers.delete("x-forwarded-for");
  headers.delete("x-forwarded-host");
  headers.delete("x-real-ip");
  const client = request.headers.get("cf-connecting-ip");
  if (client) headers.set("x-forwarded-for", client);
  headers.set("x-forwarded-proto", "https");
  const body =
    request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
  return new Request(target, { method: request.method, headers, body, redirect: "manual" });
}

export const notConfigured = () =>
  Response.json(
    { error: "The DFund API is not configured on this site yet. Set BACKEND_ORIGIN." },
    { status: 503 },
  );
