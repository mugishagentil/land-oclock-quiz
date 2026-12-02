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
| `/admin` | Trainers: sign in, quiz list, new quiz (CSV upload), details and results |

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
