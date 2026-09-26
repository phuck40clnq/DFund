import Fastify from "fastify";

const port = Number(process.env.PORT ?? 3001);

const app = Fastify({ logger: true });

app.get("/health", async () => ({ status: "ok", service: "dfund-backend" }));

await app.listen({ port });
