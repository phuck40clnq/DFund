import { isAddress, zeroAddress } from "viem";

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Expected a JSON object from the API");
  return value as Record<string, unknown>;
}

export async function checkPublicDeployment(
  origin: string,
  expectedFactory: string,
  request: typeof fetch = fetch,
) {
  const url = new URL(origin);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error("Supply an HTTPS origin without credentials, path, query or fragment");
  if (!isAddress(expectedFactory) || expectedFactory.toLowerCase() === zeroAddress)
    throw new Error("Supply the expected deployed factory address");
  const checked: string[] = [];
  async function get(path: string, accept: string) {
    const response = await request(new URL(path, url), {
      headers: { Accept: accept },
      redirect: "error",
      signal: AbortSignal.timeout(90_000),
    });
    if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
    if (!response.headers.get("content-type")?.includes(accept))
      throw new Error(`${path}: unexpected content type`);
    return response;
  }
  const health = object(await (await get("/health", "application/json")).json());
  if (health.status !== "ok" || health.service !== "dfund-backend")
    throw new Error("/health: unexpected DFund health response");
  checked.push("API and database health");
  const config = object(await (await get("/config", "application/json")).json());
  if (
    config.chainId !== 84532 ||
    typeof config.factoryAddress !== "string" ||
    config.factoryAddress.toLowerCase() !== expectedFactory.toLowerCase()
  )
    throw new Error("/config: chain or factory does not match the expected deployment");
  if (
    typeof config.sharedFactoryAddress !== "string" ||
    config.sharedFactoryAddress.toLowerCase() !== expectedFactory.toLowerCase()
  )
    throw new Error("/config: new funds must use the expected SharedFundFactory");
  if (config.fallbackMode !== false) throw new Error("/config: fallback mode must be off");
  // ADR-014 #6: no vote relay hot key on the public server.
  if (config.relayer !== false) throw new Error("/config: the vote relay must be off");
  checked.push("Base Sepolia, expected SharedFundFactory, fallback and relay off");
  const html = await (await get("/", "text/html")).text();
  if (!html.includes('id="root"')) throw new Error("/: DFund application mount is missing");
  const script = html.match(/<script\b[^>]*\bsrc="(\/assets\/[^"?#]+\.js)"/i)?.[1];
  if (!script) throw new Error("/: compiled frontend entry is missing");
  const asset = await request(new URL(script, url), {
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (!asset.ok || !/(?:javascript|ecmascript)/i.test(asset.headers.get("content-type") ?? ""))
    throw new Error("Frontend JavaScript asset could not be loaded");
  checked.push("Frontend HTML and compiled JavaScript asset");
  const deepLink = await (await get(`/audit/${expectedFactory}`, "text/html")).text();
  if (deepLink !== html) throw new Error("Audit deep link does not serve the frontend application");
  checked.push("SPA deep-link fallback");
  return checked;
}
