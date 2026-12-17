import Fastify from "fastify";
import fs from "node:fs";
import path from "node:path";

const PORT = Number(process.env.PORT ?? 3000);
const API_KEY = process.env.API_KEY ?? "change-me-in-dokploy";
const DATA_DIR = process.env.DATA_DIR ?? "./data";

fs.mkdirSync(DATA_DIR, { recursive: true });
const SNAPSHOT_FILE = path.join(DATA_DIR, "latest_snapshot.json");

const app = Fastify({ logger: true });

app.get("/health", async () => ({ ok: true, service: "xro-gym-sync-server" }));

app.post("/api/sync/push", async (req, reply) => {
  const key = req.headers["x-api-key"];
  if (key !== API_KEY) {
    return reply.code(401).send({ error: "unauthorized" });
  }
  const payload = {
    received_at: new Date().toISOString(),
    data: req.body,
  };
  fs.writeFileSync(SNAPSHOT_FILE, JSON.stringify(payload, null, 2), "utf8");
  return { ok: true, received_at: payload.received_at };
});

app.get("/api/stats", async (req, reply) => {
  const key = req.headers["x-api-key"];
  if (key !== API_KEY) {
    return reply.code(401).send({ error: "unauthorized" });
  }
  if (!fs.existsSync(SNAPSHOT_FILE)) {
    return { synced: false, data: null };
  }
  const raw = JSON.parse(fs.readFileSync(SNAPSHOT_FILE, "utf8"));
  return { synced: true, ...raw };
});

app.listen({ host: "0.0.0.0", port: PORT }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
