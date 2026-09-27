import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { registerAuthRoutes } from "./auth.js";
import { registerDraftRoutes } from "./drafts.js";
import { db, initializeDatabase } from "./db.js";
import { registerHistoryRoutes, syncAllFunds } from "./indexer.js";
import { chain } from "./chain.js";

const app = Fastify({
  logger: { level: process.env.DEMO_LOCAL === "1" ? "warn" : "info" },
  bodyLimit: 32_768,
});
await app.register(cors, {
  origin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
  credentials: true,
});
await app.register(cookie);
await initializeDatabase();

app.setErrorHandler((error, _request, reply) => {
  app.log.error(error);
  const message = error instanceof Error ? error.message : "Máy chủ gặp lỗi. Vui lòng thử lại.";
  const clientError = /không hợp lệ|phải |cần đăng nhập|Không |Chưa |Đã |Hết |Thiếu |Lời mời/.test(
    message,
  );
  reply
    .code(clientError ? 400 : 500)
    .send({ error: clientError ? message : "Máy chủ gặp lỗi. Vui lòng thử lại." });
});
app.get("/health", async () => {
  await db.query("SELECT 1");
  return { status: "ok", service: "dfund-backend" };
});
app.get("/config", async () => ({
  chainId: chain.id,
  factoryAddress: process.env.FACTORY_ADDRESS ?? null,
  explorer: process.env.DEMO_LOCAL === "1" ? null : "https://sepolia.basescan.org",
}));
registerAuthRoutes(app);
registerDraftRoutes(app);
registerHistoryRoutes(app);

await app.listen({ port: Number(process.env.PORT ?? 3001), host: process.env.HOST ?? "127.0.0.1" });
let syncing = false;
async function sync() {
  if (syncing) return;
  syncing = true;
  try {
    await syncAllFunds(app);
  } catch (error) {
    app.log.error({ error }, "Không thể đồng bộ sự kiện blockchain");
  } finally {
    syncing = false;
  }
}
void sync();
setInterval(() => {
  void sync();
}, 30_000).unref();
