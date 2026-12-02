// Node entry for local dev and the VPS (PM2). On Vercel, api/index.ts exports the app instead.
import { fileURLToPath } from "node:url";

try {
  process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
} catch {
  // no apps/api/.env yet; fine for routes that don't need the database
}

const { app } = await import("./app.js");
const { prisma } = await import("./lib/prisma.js");

// API_PORT, not PORT: dev tools often set PORT for the web server, which would clash.
// Must match the proxy target in apps/web/vite.config.ts (dev) / the Nginx upstream (production).
const port = Number(process.env.API_PORT ?? 4000);
// Production sets API_HOST=127.0.0.1 so the API is only reachable through Nginx.
const host = process.env.API_HOST || undefined;

const onListen = () => console.log(`Land O'clock Quiz API → http://${host ?? "localhost"}:${port}/api/health`);
const server = host ? app.listen(port, host, onListen) : app.listen(port, onListen);

// Graceful shutdown so `pm2 reload` doesn't cut requests off mid-way.
let closing = false;
function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  console.log(`${signal} received, closing…`);
  server.close(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
