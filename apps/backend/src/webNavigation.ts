import type { FastifyInstance } from "fastify";

/** These page URLs also have JSON API routes on the shared web/API server. */
export function registerWebNavigation(app: FastifyInstance) {
  app.addHook("onRequest", async (request, reply) => {
    const path = request.url.split("?")[0] ?? "";
    if (request.method !== "GET" || !/^\/(organizations(?:\/[^/]+)?|requests\/[^/]+)$/.test(path))
      return;
    const vary = String(reply.getHeader("Vary") ?? "");
    reply.header("Vary", vary ? `${vary}, Accept` : "Accept");
    // Browser navigation gets React; fetch() keeps the existing API/auth behavior.
    if (request.headers.accept?.includes("text/html"))
      return reply.type("text/html").sendFile("index.html");
  });
}
