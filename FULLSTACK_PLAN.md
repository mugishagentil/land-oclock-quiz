# Land O'clock Quiz: Full-Stack Plan

**Goal:** turn the single-file `index.html` quiz into a real product for the **AI Accelerator** program: a **React + Tailwind** frontend, a **Node.js (Express) + Prisma + Postgres** backend, **Land O'clock** branding, and one-click deploys on **Vercel**.

This plan is written so **two people (or two sessions) can build the frontend and backend at the same time.** Both sides share one API contract and one types package, and the frontend uses mock data until the real API is ready.

---

## 0. What changes, and why

| Today (`index.html` + Firebase) | Full-stack version |
|---|---|
| Correct answers are in the browser (hashed); a determined student can find them | **Correct answers never leave the server.** The server checks each answer and computes points. |
| The timer runs on the student's phone | **The server records when each question was shown**, so a slow, paused or fake clock earns nothing. |
| Anyone with the browser that made the quiz is the "admin" | **Trainer login** (email + password). Each trainer sees only their own quizzes. |
| Data lives in Firebase, with no reports | **Postgres** keeps every quiz, player and answer, so you get history, CSV exports and per-question stats. |
| One HTML file, no build | A monorepo with clear folders, types and tests, ready for a team. |

What stays the same: CSV/.dat upload, a share link + QR code, a random question order **and** answer order for each student, the Kahoot-style coloured shape tiles, points by speed, a live leaderboard, a podium, and closing a quiz.

---

## 1. Brand: Land O'clock

The logo files are copied into `brand/` (from `Documents/Land O'clock/Land O'clock Logo/`):

| File | Use |
|---|---|
| `brand/logo-on-light.png` | Black wordmark with orange "L" and "O'": headers on light pages (admin) |
| `brand/logo-on-dark.png` | Light-grey wordmark with orange accents: play screens and projector (dark) |
| `brand/icon.png` | The orange **O'** mark: favicon, app icon, loading spinner, podium |

> The PNGs are 1563×1563 with lots of empty space around the logo. In step F0, crop them to the wordmark, export `logo-*.svg` (or trimmed PNGs at 2×), and make `favicon.ico` / `apple-touch-icon.png` from `icon.png`.

### Colour tokens (Tailwind theme)
The colours were taken from the logo artwork by eye. Before launch, confirm the orange against the brand guide.

| Token | Hex | Use |
|---|---|---|
| `brand` | `#FF5C33` | Land O'clock orange: primary buttons, highlights, "O'" accent |
| `brand-600` | `#E8461D` | Button hover/pressed |
| `ink` | `#0A0A0A` | Text on light; play-screen background |
| `paper` | `#F2F2F2` | Admin page background (matches the logo's light canvas) |
| `surface` | `#FFFFFF` | Cards |
| `muted` | `#6B6B6B` | Secondary text |
| `line` | `#E2E2E2` | Borders |
| `ok` / `bad` | `#14A05B` / `#E0413A` | Correct / wrong feedback |

**Answer tiles** need four colours that are clearly different, and each one always has its shape too, for colour-blind students:

| Tile | Shape | Colour |
|---|---|---|
| 1 | ▲ Triangle | `#FF5C33` (brand orange) |
| 2 | ◆ Diamond | `#2F5BEA` (blue) |
| 3 | ● Circle | `#F2A900` (amber) |
| 4 | ■ Square | `#0FA37F` (teal) |

**Type:** the logo uses a custom geometric display face. Pair it with **Sora** (headings, 600–800) and **DM Sans** (body, 400–600) from Google Fonts. Both are geometric and fit the logo's square-round shapes.

**Two looks:**
- **Admin (light):** `paper` background, white cards, black ink, orange buttons, and `logo-on-light` in the header.
- **Play + projector (dark):** `ink` background, white question card, coloured tiles, `logo-on-dark` at the top, and the orange **O'** as the countdown ring.

The product name on screen is **"Land O'clock Quiz"**, with the subtitle **"AI Accelerator"** on quiz pages.

---

## 2. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | **React 19 + Vite + TypeScript** | Fast dev server, simple static build for Vercel |
| Styling | **Tailwind CSS v4** (`@tailwindcss/vite`) | Brand tokens in one place; quick to build screens |
| Routing | **React Router** | Admin, play and host pages |
| Data fetching | **TanStack Query** | Caching, polling for the live leaderboard, loading/error states |
| Forms & validation | **Zod** (shared with backend) | One schema validates on both sides |
| CSV parsing | **PapaParse** (in the shared package) | The same parser the HTML version uses, so the preview equals the import |
| QR code | `qrcode.react` | Join QR on the host screen |
| Backend | **Node.js 22 + Express 5 + TypeScript** | Simple, well known, runs as a Vercel Function |
| ORM | **Prisma 6** | Typed DB access, migrations |
| Database | **Postgres on Neon** (via the Vercel Marketplace) | Free tier, serverless-friendly pooled connections |
| Auth | Email + password (`bcrypt`) → **JWT in an httpOnly cookie** | No third-party service needed |
| Tests | **Vitest** + **Supertest** (API), **Playwright** (one end-to-end flow) | |
| Mocks | **MSW** (Mock Service Worker) | Lets the frontend run before the backend exists |
| Monorepo | **npm workspaces** | No extra tools |

### Live updates on Vercel
Vercel Functions **can't hold WebSocket connections**. For v1 the leaderboard and student rank use **polling every 2 seconds** with TanStack Query (`refetchInterval: 2000`). That's cheap at class size (30–100 students) and needs nothing extra. If a class ever has hundreds of players, add **Pusher** or **Ably** later (see §12).

---

## 3. Repository layout

```
ai-accelerator-quiz/
├─ apps/
│  ├─ web/                     # React + Vite + Tailwind  (FRONTEND TRACK)
│  │  ├─ public/               # favicon, logos (from /brand)
│  │  ├─ src/
│  │  │  ├─ main.tsx, App.tsx, routes.tsx
│  │  │  ├─ api/               # typed fetch client (uses @loc/shared types)
│  │  │  ├─ mocks/             # MSW handlers (fake API until backend is ready)
│  │  │  ├─ components/        # Logo, Button, AnswerTile, Countdown, QR, Table…
│  │  │  ├─ pages/
│  │  │  │  ├─ JoinPage.tsx            /
│  │  │  │  ├─ PlayPage.tsx            /q/:code
│  │  │  │  ├─ HostPage.tsx            /host/:code
│  │  │  │  └─ admin/
│  │  │  │     ├─ LoginPage.tsx        /admin/login
│  │  │  │     ├─ QuizzesPage.tsx      /admin
│  │  │  │     ├─ NewQuizPage.tsx      /admin/quizzes/new
│  │  │  │     └─ QuizDetailPage.tsx   /admin/quizzes/:id
│  │  │  └─ styles.css         # @import "tailwindcss"; @theme { brand tokens }
│  │  └─ vite.config.ts        # dev proxy /api → http://localhost:4000
│  └─ api/                     # Express + Prisma  (BACKEND TRACK)
│     ├─ prisma/
│     │  ├─ schema.prisma
│     │  └─ seed.ts            # first admin + sample quiz
│     ├─ src/
│     │  ├─ app.ts             # builds the Express app (no listen)
│     │  ├─ server.ts          # local dev: app.listen(4000)
│     │  ├─ lib/ (prisma.ts, auth.ts, scoring.ts, codes.ts, errors.ts)
│     │  └─ routes/ (auth.ts, quizzes.ts, play.ts, users.ts)
│     └─ test/
├─ packages/
│  └─ shared/                  # @loc/shared  (BOTH TRACKS, built first)
│     └─ src/
│        ├─ schemas.ts         # Zod request/response schemas = the API contract
│        ├─ types.ts           # z.infer types
│        ├─ csv.ts             # parseQuestions(text) → rows + errors (from index.html)
│        └─ scoring.ts         # points(elapsedMs, limitMs, streak)
├─ api/
│  └─ index.ts                 # Vercel Function entry: export default app
├─ brand/                      # original logo files
├─ legacy/                     # the current index.html version, kept for reference
├─ vercel.json
├─ package.json                # npm workspaces
└─ .env.example
```

---

## 4. Database (Prisma schema)

```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")   // pooled (Neon -pooler host)
  directUrl = env("DIRECT_URL")     // direct, used for migrations
}

enum Role       { ADMIN TRAINER }
enum QuizStatus { DRAFT OPEN CLOSED }

model User {
  id           String   @id @default(cuid())
  email        String   @unique
  name         String
  passwordHash String
  role         Role     @default(TRAINER)
  quizzes      Quiz[]
  createdAt    DateTime @default(now())
}

model Quiz {
  id        String     @id @default(cuid())
  code      String     @unique            // 6 chars, no O/0/I/1
  title     String
  status    QuizStatus @default(OPEN)
  ownerId   String
  owner     User       @relation(fields: [ownerId], references: [id])
  questions Question[]
  players   Player[]
  createdAt DateTime   @default(now())
  closedAt  DateTime?
  @@index([ownerId])
}

model Question {
  id           String   @id @default(cuid())
  quizId       String
  quiz         Quiz     @relation(fields: [quizId], references: [id], onDelete: Cascade)
  position     Int                        // order in the uploaded file
  text         String
  timeLimitSec Int      @default(20)
  options      Option[]
  answers      Answer[]
  @@unique([quizId, position])
}

model Option {
  id         String   @id @default(cuid())
  questionId String
  question   Question @relation(fields: [questionId], references: [id], onDelete: Cascade)
  position   Int                          // 0..3 as in the file
  text       String
  isCorrect  Boolean  @default(false)     // NEVER sent to players before they answer
  answers    Answer[]
  @@unique([questionId, position])
}

model Player {
  id            String    @id @default(cuid())
  quizId        String
  quiz          Quiz      @relation(fields: [quizId], references: [id], onDelete: Cascade)
  nickname      String
  tokenHash     String    @unique         // sha256 of the cookie token
  questionOrder String[]                  // this player's shuffled question ids
  currentIndex  Int       @default(0)
  score         Int       @default(0)
  correctCount  Int       @default(0)
  streak        Int       @default(0)
  joinedAt      DateTime  @default(now())
  finishedAt    DateTime?
  answers       Answer[]
  @@unique([quizId, nickname])
  @@index([quizId, score])
}

model Answer {
  id          String    @id @default(cuid())
  playerId    String
  player      Player    @relation(fields: [playerId], references: [id], onDelete: Cascade)
  questionId  String
  question    Question  @relation(fields: [questionId], references: [id], onDelete: Cascade)
  optionOrder String[]                    // this player's shuffled option ids
  servedAt    DateTime  @default(now())   // server clock: when the question was shown
  optionId    String?                     // null = no answer / timed out
  option      Option?   @relation(fields: [optionId], references: [id])
  answeredAt  DateTime?
  elapsedMs   Int?
  isCorrect   Boolean   @default(false)
  points      Int       @default(0)
  @@unique([playerId, questionId])        // one answer per question, no retries
}
```

**Key idea:** an `Answer` row is **created when a question is served** (with `servedAt` and the shuffled `optionOrder`). It is **completed when the student answers**. This gives server-side timing, survives refreshes and blocks second attempts.

---

## 5. API contract (the source of truth for both tracks)

All routes are under `/api`. Bodies are JSON. Request and response shapes are Zod schemas in `packages/shared/src/schemas.ts`. **Agree on these first (Phase 0); after that, change them only with a PR to `shared`.**

### 5.1 Auth (trainers/admins)
| Method & path | Body | Response | Notes |
|---|---|---|---|
| `POST /auth/login` | `{email, password}` | `{user}` + sets `loc_session` cookie | httpOnly, Secure, SameSite=Lax, 7 days |
| `POST /auth/logout` | – | `204` | clears cookie |
| `GET /auth/me` | – | `{user}` or `401` | |
| `POST /users` *(ADMIN)* | `{email, name, password, role}` | `{user}` | add trainers |

### 5.2 Quizzes (trainer, logged in, owner only)
| Method & path | Body | Response |
|---|---|---|
| `GET /quizzes` | – | `[{id, code, title, status, questionCount, playerCount, createdAt}]` |
| `POST /quizzes` | `{title, questions:[{text, options:[string], correctIndex, timeLimitSec}]}` | `{id, code}`; the server **re-validates** with the shared schema |
| `GET /quizzes/:id` | – | quiz + questions + options **with** `isCorrect` |
| `PATCH /quizzes/:id` | `{title?, status?}` | updated quiz (OPEN ↔ CLOSED) |
| `DELETE /quizzes/:id` | – | `204` |
| `GET /quizzes/:id/results` | – | players ranked + per-question stats (% correct, avg time) |
| `GET /quizzes/:id/results.csv` | – | CSV download (same columns as the HTML version) |

The frontend parses the CSV/.dat file **in the browser** with `@loc/shared/csv` to show the preview table, then sends clean JSON to `POST /quizzes`. Because both sides use the same parser and schema, the preview always matches what gets saved.

### 5.3 Play (public, students)
| Method & path | Body | Response |
|---|---|---|
| `GET /play/:code` | – | `{title, questionCount, status}` |
| `POST /play/:code/join` | `{nickname}` | `{player:{nickname, score, currentIndex}}` + sets `loc_player_<code>` cookie. A taken name becomes "Name 2". Returns `403` if the quiz is closed. |
| `GET /play/:code/state` | – | One of three states, shown below. |
| `POST /play/:code/answer` | `{questionId, optionId \| null}` | `{correct, points, correctOptionId, score, streak, finished}` |
| `GET /play/:code/leaderboard` | – | `{players:[{nickname, score, progress, finished}], total, finishedCount}` (top 10 + totals) |

The three `GET /play/:code/state` responses:
- `{state:"question", index, total, question:{id, text, timeLimitSec, options:[{id, text}]}, servedAt, serverNow}`. The options are already in **this player's** shuffled order, with **no `isCorrect`**.
- `{state:"finished", score, correctCount, total, rank, playersCount}`
- `{state:"not_joined"}`

**Rules enforced by the server:**
- `state` serves the question at `player.questionOrder[currentIndex]`. It creates the `Answer` row (servedAt, shuffled optionOrder) if there isn't one; otherwise it returns the same row, so a refresh doesn't restart the timer.
- `answer` is accepted once per question. `elapsedMs = now − servedAt`. Answers later than `timeLimit + 1.5 s` grace count as wrong (0 pts).
- Points: `correct ? round(1000 × (1 − elapsed/limit / 2)) + min((streak−1)×100, 500) : 0`, from `@loc/shared/scoring`.
- The DB transaction updates `Answer`, then `Player.score/correctCount/streak/currentIndex/finishedAt`.
- Rate limit `join` and `answer` per IP (simple in-memory limiter is fine for v1).

### 5.4 Errors
All errors use `{error:{code, message}}`, for example `QUIZ_NOT_FOUND`, `QUIZ_CLOSED`, `ALREADY_ANSWERED`, `VALIDATION_FAILED` (with `details`), `UNAUTHORIZED`, `FORBIDDEN`.

---

## 6. Screens (frontend)

| Route | Who | What it shows |
|---|---|---|
| `/` | Students | Logo, "Enter quiz code", big orange **Join** button |
| `/q/:code` | Students | Nickname → question screen (progress pill "3 / 10", white question card, orange **O'** countdown ring, 4 coloured shape tiles) → green/red feedback with points & correct answer → final score + live rank |
| `/host/:code` | Trainer (projector) | Dark screen: logo, join URL + giant code + QR, player count, "X of Y finished", animated top-10 leaderboard, **Show podium** (3rd → 2nd → 1st), **Close quiz** |
| `/admin/login` | Trainers | Email + password |
| `/admin` | Trainers | Quiz list: code, title, status, players, created date. New quiz button. |
| `/admin/quizzes/new` | Trainers | Title, drag-and-drop CSV/.dat, preview table with red error rows, **Download sample CSV**, **Create quiz** |
| `/admin/quizzes/:id` | Trainers | Share link + QR, Open/Close, **Open host screen**, results table, per-question % correct (bar chart), **Download CSV**, delete |

**Shared components:** `Logo` (light/dark), `Button` (primary orange / ghost / light), `Card`, `AnswerTile` (shape + colour + text), `Countdown` (ring), `ProgressPill`, `QrCode`, `DataTable`, `FileDrop`, `Toast`, `Podium`, `EmptyState`, `Spinner` (spinning **O'**).

**Quality bar:** mobile-first (375 px with no sideways scroll), visible focus rings, `aria-label` on tiles ("Triangle: Artificial Intelligence"), `prefers-reduced-motion` respected, and tap targets ≥ 48 px.

---

## 7. Parallel build plan (frontend and backend at the same time)

### Phase 0: foundations, together (½ day, **do this first**)
One person does it, or both pair on it. Everything after depends on it.

| # | Task | Done when |
|---|---|---|
| P0.1 | Create the monorepo: root `package.json` with workspaces `apps/*`, `packages/*`. Add TypeScript, ESLint and Prettier. Move `index.html` to `legacy/`. | `npm install` works |
| P0.2 | `packages/shared`: write the Zod schemas for **every** request and response in §5, and export their types. | Types compile |
| P0.3 | Move `parseQuestions` from `index.html` into `shared/csv.ts` (typed, using PapaParse) and `points()` into `shared/scoring.ts`, with unit tests using `ai-accelerator-questions.csv` and broken rows | Tests pass |
| P0.4 | Scaffold `apps/web` (Vite React TS + Tailwind v4 + brand tokens) and `apps/api` (Express TS), and add `vercel.json`. | Both start with `npm run dev` |
| P0.5 | Commit and push to GitHub, connect the repo to Vercel (preview deploys on every PR), and add Neon Postgres from the Vercel Marketplace. | A preview URL loads the web app |

**Contract rule:** after P0, a change to an API shape is made **in `packages/shared` first**, in its own small PR that both sides review.

### Phase 1: two tracks in parallel (≈ 3–4 days each)

| Day | **Backend track** (`apps/api`) | **Frontend track** (`apps/web`) |
|---|---|---|
| 1 | **B1** Prisma schema (§4), first migration, `seed.ts` (admin user from env + sample quiz). **B2** `prisma.ts` singleton, error middleware, Zod validation middleware, cookie parser, CORS for local dev. | **F0** Brand setup: crop logos, favicon, fonts, Tailwind `@theme` tokens, `Logo`, `Button`, `Card`, `Spinner`. **F1** Router + layouts (light admin / dark play) + MSW mock handlers that return data matching `@loc/shared` schemas. |
| 2 | **B3** Auth: login/logout/me, bcrypt, JWT cookie, `requireAuth` / `requireRole`. **B4** Quizzes: create (with code generation and re-validation), list, get, patch status, delete, owner checks. | **F2** Admin: login page, quiz list, **New Quiz** page with `FileDrop` + shared `parseQuestions` preview table + sample CSV download. |
| 3 | **B5** Play: `GET /play/:code`, `join` (nickname dedupe, shuffled `questionOrder`, player cookie), `state` (serve + create Answer row with shuffled options), `answer` (timing, scoring, transaction, single attempt). | **F3** Play flow: Join page → nickname → question screen (`AnswerTile`, `Countdown` from `servedAt`/`serverNow`) → feedback → final screen. Refresh resumes through `GET /state`. |
| 4 | **B6** Leaderboard, results JSON + CSV, per-question stats. **B7** Rate limits, `api/index.ts` Vercel entry, Supertest tests for every route (including cheating cases: double answer, late answer, closed quiz, other trainer's quiz). | **F4** Host screen: QR, polling leaderboard with FLIP animation, podium, close quiz. **F5** Quiz detail page: results table, stats bar chart, CSV download, share link. |

**How the tracks stay independent:**
- The frontend runs against **MSW mocks** (`VITE_USE_MOCKS=true`). It never waits for the backend.
- The backend is driven by **Supertest** and a `requests.http` file. It never waits for the frontend.
- Both import the **same Zod schemas**, so if the mocks validate, the real API will too.

### Phase 2: integrate and harden (1–2 days, together)
| # | Task |
|---|---|
| I1 | Turn mocks off. Vite dev proxy `/api → localhost:4000`. Walk through every screen against the real API. |
| I2 | Playwright end-to-end test: trainer logs in → uploads `ai-accelerator-questions.csv` → 2 students join in 2 browser contexts → **different question orders** → finish → leaderboard and podium → CSV export. |
| I3 | Test on real phones over the Vercel preview URL with 5–10 people at once. |
| I4 | Polish: empty and error states, loading skeletons, accessibility pass, Lighthouse ≥ 90 on mobile. |
| I5 | Production deploy (§8) and create real trainer accounts. |

**Total: about 6–8 working days for two developers**, or about 10–12 for one.

---

## 8. Deploying on Vercel

### 8.1 How it runs
One Vercel project serves both parts:
- **Frontend:** Vite builds `apps/web` to static files on Vercel's CDN.
- **Backend:** `api/index.ts` exports the Express app, and Vercel runs it as a **Node.js Function**. Every `/api/*` request goes there.

```ts
// api/index.ts
import { app } from "../apps/api/src/app";
export default app;
```

```json
// vercel.json
{
  "buildCommand": "npm run vercel-build",
  "outputDirectory": "apps/web/dist",
  "rewrites": [
    { "source": "/api/(.*)", "destination": "/api" },
    { "source": "/((?!api/).*)", "destination": "/index.html" }
  ]
}
```

```json
// root package.json scripts
"vercel-build": "npm run build -w packages/shared && prisma generate --schema apps/api/prisma/schema.prisma && prisma migrate deploy --schema apps/api/prisma/schema.prisma && npm run build -w apps/web"
```

The second rewrite sends every non-API path to `index.html`, so React Router handles `/q/ABC123` and `/admin/...` on refresh.

### 8.2 Environment variables (Vercel → Project → Settings → Environment Variables)
| Name | Value |
|---|---|
| `DATABASE_URL` | Neon **pooled** connection string (`-pooler` host, `?sslmode=require`) |
| `DIRECT_URL` | Neon **direct** connection string (for migrations) |
| `JWT_SECRET` | Long random string (`openssl rand -base64 48`) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Used **once** by the seed script to create the first admin |
| `APP_URL` | `https://<your-domain>` (used in share links / QR) |

Adding Neon through the **Vercel Marketplace** fills in the database variables automatically. Copy them into `.env` for local development (`vercel env pull`).

### 8.3 Steps
1. Push the repo to GitHub, then go to **Vercel → Add New Project** and import it. Leave the framework as "Other" so `vercel.json` controls the build.
2. **Storage → Marketplace → Neon → Create** and connect it to the project.
3. Add `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `APP_URL`.
4. Deploy. Migrations run in `vercel-build`.
5. Seed the first admin once from your machine:

   ```bash
   npx prisma db seed --schema apps/api/prisma/schema.prisma
   ```
6. Optional: add a custom domain such as `quiz.landoclock.com` under Vercel → Domains.
7. Every PR now gets its own **preview URL**. Test there, then merge to `main` to ship.

---

## 9. Local development

```bash
cp .env.example .env
```

```bash
npm install
```

```bash
npx prisma migrate dev --schema apps/api/prisma/schema.prisma
```

```bash
npm run dev
```

`npm run dev` starts both apps with `concurrently`: API on :4000 and web on :5173 (with the `/api` proxy). For a local database, use a Neon dev branch or Postgres in Docker (`docker run -p 5432:5432 -e POSTGRES_PASSWORD=dev postgres:16`).

---

## 10. Security checklist
- [ ] `isCorrect` is never in any `/play/*` response before the player has answered that question (there's a test for this).
- [ ] Timing uses the server `servedAt` only, plus a 1.5 s grace period.
- [ ] One answer per question (DB unique key + `ALREADY_ANSWERED`).
- [ ] Player and session cookies are httpOnly + Secure + SameSite=Lax; the player token is stored only as a hash.
- [ ] Trainers can read and change only their own quizzes; admins can see all.
- [ ] Zod checks every request; nickname ≤ 20 chars; CSV ≤ 200 questions, 1 MB.
- [ ] Rate limits on `login`, `join` and `answer`.
- [ ] Passwords hashed with bcrypt (cost 12); no secrets in the repo (`.env` in `.gitignore`).

---

## 11. Definition of done (v1)
- [ ] A trainer logs in, uploads `ai-accelerator-questions.csv`, and gets a link, a code and a QR code.
- [ ] Bad CSV rows show clear reasons, and **Create** stays disabled until they're fixed.
- [ ] 30 phones can join; each gets a different question order and answer positions.
- [ ] Opening DevTools on a student phone doesn't reveal correct answers.
- [ ] Refreshing mid-question keeps the same question and the same remaining time.
- [ ] The host screen leaderboard updates within about 2 s; the podium works; closing the quiz blocks new joins.
- [ ] Results export as CSV and stay available afterwards in the admin page.
- [ ] Land O'clock logo, colours and fonts are used on every screen; it works at 375 px on mobile.
- [ ] Deployed on Vercel with preview deploys on PRs.

---

## 12. Later (not v1)
- **True real-time** (Pusher/Ably channels) and an optional "everyone together" live mode like Kahoot's classic game.
- **Question banks:** draw 10 random questions out of 50, so every student also gets a different set.
- Images in questions, team mode, sounds.
- A per-cohort dashboard: track each AI Accelerator student's scores across modules.
- Sign in with Google for trainers.
