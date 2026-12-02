// Vercel Function entry: every /api/* request is rewritten here (see vercel.json).
// Express keeps the original URL, so routes match on /api/... as in local dev.
import { app } from "../apps/api/src/app.js";

export default app;
