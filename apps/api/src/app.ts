import express from "express";
import cookieParser from "cookie-parser";
import { errorHandler, notFound } from "./lib/errors.js";
import { authRouter, usersRouter } from "./routes/auth.js";
import { healthRouter } from "./routes/health.js";
import { playRouter } from "./routes/play.js";
import { quizzesRouter } from "./routes/quizzes.js";

/**
 * Builds the Express app without listening, so the same app runs in
 * local dev (src/server.ts), in tests (supertest) and on Vercel (api/index.ts).
 */
export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1); // Vercel sits in front; needed for secure cookies and client IPs
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  const api = express.Router();
  api.use((_req, res, next) => {
    res.setHeader("Cache-Control", "no-store"); // all API data is live
    next();
  });
  api.use("/health", healthRouter);
  api.use("/auth", authRouter);
  api.use("/users", usersRouter);
  api.use("/quizzes", quizzesRouter);
  api.use("/play", playRouter);
  app.use("/api", api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

export const app = createApp();
