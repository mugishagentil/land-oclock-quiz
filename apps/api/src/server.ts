// Local development entry. On Vercel, api/index.ts exports the app instead.
import { fileURLToPath } from "node:url";

try {
  process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
} catch {
  // no apps/api/.env yet; fine for routes that don't need the database
}

const { app } = await import("./app.js");
// API_PORT, not PORT: dev tools often set PORT for the web server, which would clash.
// Must match the proxy target in apps/web/vite.config.ts.
const port = Number(process.env.API_PORT ?? 4000);

app.listen(port, () => {
  console.log(`Land O'clock Quiz API → http://localhost:${port}/api/health`);
});
