// PM2 process for the quiz API on the VPS.
//   pm2 start deploy/ecosystem.config.cjs && pm2 save
// Layout: ~/landoclock-quiz/app (this repo) and ~/landoclock-quiz/logs.
// Settings (port, database, secrets) come from apps/api/.env, which server.ts loads.
const path = require("node:path");

const appRoot = path.resolve(__dirname, "..");
const logs = path.resolve(appRoot, "..", "logs");

module.exports = {
  apps: [
    {
      name: "landoclock-quiz-api",
      cwd: path.join(appRoot, "apps/api"),
      script: "src/server.ts",
      interpreter: "node",
      node_args: "--import tsx",
      env: { NODE_ENV: "production" },
      instances: 1,
      exec_mode: "fork",
      max_memory_restart: "400M",
      kill_timeout: 12000, // server.ts closes cleanly within 10 s
      out_file: path.join(logs, "api.out.log"),
      error_file: path.join(logs, "api.err.log"),
      merge_logs: true,
      time: true,
    },
  ],
};
