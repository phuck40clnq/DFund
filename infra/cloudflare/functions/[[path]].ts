import { backendOrigin, isPageRequest, notConfigured, toBackend } from "../proxy.js";

type Context = {
  request: Request;
  env: { BACKEND_ORIGIN?: string; ASSETS: { fetch(request: Request): Promise<Response> } };
};

// Pages serves the app's HTML; every API call goes to the Render backend (ADR-014 #2).
export async function onRequest({ request, env }: Context): Promise<Response> {
  if (isPageRequest(request)) return env.ASSETS.fetch(request);
  const origin = backendOrigin(env.BACKEND_ORIGIN);
  if (!origin) return notConfigured();
  return fetch(await toBackend(request, origin));
}
