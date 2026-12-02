# Land O'clock Quiz

Fun, Kahoot-style theory quizzes for the **AI Accelerator** program. It uses React + Tailwind for the frontend, Express + Prisma + Postgres for the backend, and deploys on Vercel.

The full plan is in [FULLSTACK_PLAN.md](FULLSTACK_PLAN.md). The original one-file version is in [legacy/](legacy).

## Status
- ✅ **Phase 0 (foundations):** the monorepo, the shared API contract, the CSV parser and scoring, the Prisma schema and the Vercel config.
- ✅ **Phase 1 (app):** trainer sign-in, CSV upload with preview, quiz list and details, the student play flow, the host screen with QR code, live leaderboard and podium, results with a CSV export, and server-side scoring. There are 45 automated tests.
- ⏳ **Next:** push to GitHub, connect Vercel, add Neon Postgres, then test with real phones (Phase 2). This needs your accounts.

## Layout
```
apps/web         React + Vite + Tailwind (frontend)      → http://localhost:5173
apps/api         Express + Prisma (backend)              → http://localhost:4000/api/health
packages/shared  @loc/shared: Zod API contract, CSV parser, scoring, codes
api/index.ts     Vercel Function entry (wraps apps/api)
samples/         Question files (ai-accelerator-questions.csv, sample-questions.csv)
brand/           Original Land O'clock logo files
legacy/          The first single-file HTML version
```

## Run locally
Use Node 20.19 or newer. Install once:

```bash
npm install
```

Start the shared package watcher, the API and the web app together:

```bash
npm run dev
```

Open http://localhost:5173. To check the API and database, open http://localhost:5173/api/health?db=1.

### Database
For local development, the project uses its own Postgres in `.pgdata/` on port 54329. That folder is gitignored and kept separate from any other Postgres on the machine. Start it before `npm run dev`:

```bash
npm run db:start
```

Stop it when you're done:

```bash
npm run db:stop
```

First-time setup on a new machine (needs PostgreSQL from Homebrew):

```bash
initdb -D .pgdata -U quiz --auth=trust -E UTF8 --locale=en_US.UTF-8
```

```bash
npm run db:start && psql -h localhost -p 54329 -U quiz -d postgres -c "create database quiz;" -c "create database quiz_test;"
```

Then copy `apps/api/.env.example` to `apps/api/.env`, point both URLs at `postgresql://quiz@localhost:54329/quiz`, and run:

```bash
npm run db:migrate -w @loc/api
```

```bash
npm run db:seed -w @loc/api
```

The seed creates the admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `apps/api/.env`, plus a sample 20-question quiz.

## Pages
| URL | Who |
|---|---|
| `/` | Students: enter a quiz code |
| `/q/CODE` | Students: nickname → questions → score and rank |
| `/host/CODE` | Projector: join link, QR code, live leaderboard, podium (controls show for the quiz owner) |
| `/signup`, `/login` | Quiz creators: sign up or sign in with email + password, or Continue with Google |
| `/verify-email`, `/forgot-password`, `/reset-password` | Links from emails: confirm the email address, choose a new password, accept an invite |
| `/dashboard` | Creators: my quizzes, create from blank (builder) or upload a CSV, timers and schedule, results, my account |
| `/admin` | Admins only: overview, users (add, approve, suspend, make admin), all quizzes, activity log, site settings |
| `/privacy`, `/terms` | Privacy policy and terms |

Old links still work: `/admin/login` goes to `/login`, and `/admin/quizzes/:id` goes to `/dashboard/quizzes/:id`.

### Emails in development
With `SMTP_HOST` empty (the default in `apps/api/.env`), every email (confirm email, password reset, invite) is printed in the `npm run dev` console with its link, so you can click through the flows without a mailbox. To check real sending with the SMTP settings filled in:

```bash
npm run mail:test -w @loc/api -- you@example.com
```

## Checks
The API tests use the `quiz_test` database, so run `npm run db:start` first.

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run build
```

## Rules for working in parallel
- **The API contract lives in `packages/shared/src/schemas.ts`.** To change a request or response shape, change it there first, in a small PR, and then update both apps.
- The API validates every response with `out(schema, value)`, so if a response doesn't match the contract (for example, it leaks `isCorrect` to a student), the server returns an error instead of sending the data.
- The web app validates every response in `src/api/client.ts`.

## Production (Hostinger VPS)
Live at **https://test.landoclock.com**. The full first-time setup is in [DEPLOY_VPS_PLAN.md](DEPLOY_VPS_PLAN.md).

| Piece | Where |
|---|---|
| Code | `~/landoclock-quiz/app` (clone of this repo) |
| Settings | `~/landoclock-quiz/app/apps/api/.env` (`chmod 600`, never in git) |
| Web files | `/var/www/test.landoclock.com` (copied by `deploy.sh`) |
| API | PM2 process `landoclock-quiz-api` on `127.0.0.1:$API_PORT` ([deploy/ecosystem.config.cjs](deploy/ecosystem.config.cjs)) |
| Nginx | [deploy/nginx/test.landoclock.com.conf](deploy/nginx/test.landoclock.com.conf) |
| Database | Local PostgreSQL, database `landoclock_quiz` |
| Backups | `~/landoclock-quiz/backups`: nightly at 02:30 and before every deploy, kept 60 days; the first of each month kept **forever** in `backups/monthly/` ([deploy/backup.sh](deploy/backup.sh)). The monthly restore test is in [deploy/restore-test.sh](deploy/restore-test.sh). |
| Health | Every 5 minutes; restarts the API after 2 failed checks ([deploy/health-check.sh](deploy/health-check.sh)) |
| Cron | [deploy/crontab.txt](deploy/crontab.txt) |

To update the live site, push to `main` and then run this on the VPS:

```bash
~/landoclock-quiz/deploy.sh
```

### Data rules: everything is kept
- **Nothing deletes quiz data.** Trainers *archive* quizzes (hidden + closed); players and answers stay. The database also refuses deletes that would remove results.
- On the server, only `npm run db:deploy -w @loc/api` (`prisma migrate deploy`). **Never** `migrate reset`, `db push` or `migrate dev`.
- Migrations only add things (tables, columns). Never drop or rename columns that hold data.
- Change a trainer password on the server with:

```bash
cd ~/landoclock-quiz/app && npm run admin:set-password -w @loc/api -- <email>
```

Trainers can also change their own password in the avatar menu → **Change password**.
