# Creators Plan: Sign-up, Google Sign-in, Quiz Builder, Timers and Admin Console

> **Status: built and deployed to https://test.landoclock.com on 2 Dec 2026 (commit `0330472`).** Migration applied, pre-deploy backup `landoclock_quiz-2026-12-02-2138-predeploy.sql.gz`, health check OK, data counts unchanged (1 user, 2 quizzes, 9 players, 143 answers before and after).
> **Email (3 Dec 2026):** the live site sends through **Gmail** (`landoclockrw@gmail.com`, app password, `smtp.gmail.com:587` with STARTTLS) instead of the Hostinger mailbox planned in §3.5 and D0/D4. Sign-in to Gmail was verified from the VPS. Gmail allows roughly 500 emails a day from one account.
> **Still to do:** create the Google OAuth client and add `GOOGLE_CLIENT_ID` (D0, D4). Until then the "Continue with Google" button stays hidden.
> Open decisions in §11 were built with the recommended defaults: publishing needs a confirmed email, suspending closes the person's open quizzes, the home page links to sign-up, all timers are in, 2–4 answers per question, no .xlsx upload and no Turnstile.
> **Decided:** emails are sent through the **landoclock.com mailbox's SMTP** (Hostinger Email).

**Goal:** today only the admin (and trainers the admin adds by API) can make quizzes. After this update:
1. **Anyone can sign up** as a **quiz creator**, with email + password or **Continue with Google**.
2. Each creator gets **their own dashboard** and can **upload** a quiz (CSV, as today) or **build one from blank**: question, 4 answers, tick the right one.
3. **Timers everywhere**: per question, "apply to all", a result-screen timer, and an optional open/close schedule and total time limit for the quiz.
4. The **admin gets a console** to manage everything: users, all quizzes, activity, and site settings.
5. Deployed to the same Hostinger VPS (**https://test.landoclock.com**) with the same safety rules as before: backup first, additive migrations only, nothing deleted.

**Estimate:** about **44 hours (5–6 working days)** for one developer, built in 9 small steps (§9). The live quiz keeps working the whole time.

---

## 1. Where we are now (read from the code)

| Area | Today | File |
|---|---|---|
| Roles | `ADMIN` and `TRAINER` in the `Role` enum. Only the admin exists in production. | `apps/api/prisma/schema.prisma` |
| Accounts | Email + bcrypt password only. No sign-up page. The admin can add users with `POST /api/users` (no UI). | `apps/api/src/routes/auth.ts` |
| Sessions | 7-day JWT in an `HttpOnly` cookie. `requireAuth` re-reads the user on every request, so changes to a user apply at once. | `apps/api/src/lib/auth.ts` |
| Ownership | `findOwnedQuiz` already allows "owner, or any quiz for ADMIN". The quiz list shows the admin **everyone's** quizzes. | `apps/api/src/lib/quizService.ts`, `routes/quizzes.ts` |
| Creating quizzes | Upload only (CSV/.dat parsed in the browser, re-checked on the server). Saved straight as `OPEN`. **No editing after creation.** | `pages/admin/NewQuizPage.tsx`, `packages/shared/src/csv.ts` |
| Answers per question | 2 to 4 (`LIMITS.minAnswers`/`maxAnswers`), one correct. | `packages/shared/src/constants.ts` |
| Timers | Per question only: `Question.timeLimitSec`, 5–120 s, default 20, set from the CSV `time` column. The result screen moves on after a fixed 3 s in the browser. | `schemas.ts`, `PlayPage.tsx` |
| Quiz status | `DRAFT` / `OPEN` / `CLOSED` + `archivedAt`. `DRAFT` already exists and is hidden from players, but nothing uses it yet. | `schema.prisma`, `routes/play.ts` |
| Web pages | `/`, `/q/:code`, `/host/:code`, `/admin/login`, `/admin`, `/admin/quizzes/new`, `/admin/quizzes/:id` | `apps/web/src/main.tsx` |
| Email | The app sends **no email** today. | — |
| Deploy | `deploy.sh` on the VPS: backup → pull → install → migrate → build → publish → PM2 reload → health check. | `deploy/deploy.sh` |

**Good news:** the foundations fit this well. Ownership checks, the `DRAFT` status, the shared Zod contract, the "never delete" rules and the deploy script all carry over. Most of the work is new pages and a few new API routes.

---

## 2. Who can do what

Public sign-ups get the existing **`TRAINER`** role, shown as **"Creator"** in the app. No new role is needed, and the current permission checks already do the right thing for it.

| Action | Student (no account) | Creator | Admin |
|---|---|---|---|
| Join and play a quiz with a code | ✅ | ✅ | ✅ |
| Sign up / sign in (email or Google) | — | ✅ | ✅ |
| Create, edit, publish, close, archive **own** quizzes | — | ✅ | ✅ |
| See results of **own** quizzes, host screen, CSV export | — | ✅ | ✅ |
| See or change **other people's** quizzes | — | ❌ (404) | ✅ |
| Admin console: users, all quizzes, activity, settings | — | ❌ | ✅ |
| Suspend / reactivate users, make someone admin | — | ❌ | ✅ |

**Account status** (new): `ACTIVE`, `PENDING` (waiting for admin approval, only if that setting is on) or `SUSPENDED`.
- A suspended user can't sign in, and is signed out everywhere at once.
- Their open quizzes are closed (recommended, §11). Their data is **kept**, as always.

**Safety rules for admins:** an admin can't suspend or demote themselves, and the **last admin can never be demoted**.

---

## 3. Sign-up and sign-in

### 3.1 Pages (new URLs)
| URL | What |
|---|---|
| `/signup` | Name, email, password (with the 👁 eye) **or** a **Continue with Google** button |
| `/login` | Email + password **or** Continue with Google · "Forgot password?" · "New here? Create an account" |
| `/verify-email?token=…` | Opened from the email; confirms the address and goes to the dashboard |
| `/forgot-password` | Email box → "If an account exists, we sent a link" (same answer either way, so nobody can test which emails are registered) |
| `/reset-password?token=…` | New password twice |
| `/privacy`, `/terms` | Short pages. Google's consent screen asks for them, and we now store personal data from the public. |

- `/admin/login` redirects to `/login`, so the old bookmark still works.
- After sign-in: **admins go to `/admin`**, creators go to **`/dashboard`**. A `?next=` link still wins.
- **Home page:** add one small line under the code box, **"Make your own quiz → Sign up"**. (In the last update the trainer link was removed on purpose; this one is for the public. See §11.)

### 3.2 Email + password
- Password rules: at least 8 characters (as today), bcrypt cost 12 (as today).
- **Email check:** after sign-up we email a link, valid for 24 hours. A creator can sign in and build **drafts** straight away, but must **verify the email before publishing** a quiz. This keeps sign-up quick and stops fake addresses from running public quizzes.
- **Forgot password:** an emailed link, valid for 1 hour, single use.
- Tokens are random (32 bytes). Only their **sha256** is stored (same idea as the player cookie today).
- A password change or reset **signs the user out on other devices** (a `sessionVersion` number in the user row and in the JWT).

### 3.3 Continue with Google
Uses **Google Identity Services** (the official "Sign in with Google" button), in pop-up mode. No redirect pages and no Google secret are needed.

1. The browser loads Google's script **only on `/login` and `/signup`**, and shows Google's official button.
2. The user picks their Google account. Google gives the page a signed **ID token**.
3. The page sends it to `POST /api/auth/google`.
4. The API checks the token with **`jose`** (already installed) against Google's public keys:
   - the issuer is Google
   - the audience is **our** client ID
   - it hasn't expired
   - `email_verified` is true
5. Then:
   - **Known Google account** (`googleId` matches) → sign in.
   - **Email already registered with a password** → link Google to that account and sign in. Safe because Google has verified the email.
   - **New** → create a creator account (name and photo from Google, email marked verified, no password) and sign in.
6. The session cookie is the same as for email sign-in.

- A Google-only user can add a password later in **Change password** (it skips "current password" when the account has none).
- Settings needed: **one** value, `GOOGLE_CLIENT_ID`. The web app reads it from `GET /api/auth/config`, so there's nothing extra at build time.

### 3.4 Abuse protection (the sign-up page is public)
| Protection | Detail |
|---|---|
| Rate limits | Sign-up 5 per hour per IP, login 10 per minute (as today), forgot-password 5 per hour, Google 20 per minute |
| Honeypot | A hidden form field that people never fill in; bots do, and are refused quietly |
| Creator limits | At most 50 quizzes per creator and 200 questions per quiz (as today). The admin can change the first number in Settings. |
| Admin switches | **Sign-ups on/off**, **new creators need approval** (off by default), **Google sign-in on/off** |
| *(Optional)* Cloudflare Turnstile | A free "are you human" check on sign-up, if bots ever show up (§11) |

### 3.5 Sending email
The app needs to send two kinds of mail: "confirm your email" and "reset your password".
- Built with **`nodemailer`** over SMTP, with plain, branded HTML + text versions.
- **If mail fails,** the sign-up still works and the error goes to the API log. The creator sees "Didn't get it? Send again".
- **In tests and local dev,** emails are written to the console instead of being sent.
- **Sent through the landoclock.com SMTP** (Hostinger Email): `smtp.hostinger.com`, port **465** (SSL), signed in as a landoclock.com mailbox such as `no-reply@landoclock.com`.
- Settings: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` (`Land O'clock Quiz <no-reply@landoclock.com>`).
- Hostinger mailboxes have a daily sending limit (it depends on the email plan). That's far more than sign-ups and password resets need, but the admin console shows failed sends so a limit problem is easy to spot.

---

## 4. Creator dashboard (`/dashboard`)

Same game look as the admin pages today (`GameAdminShell`, purple background, white `GameCard`s). The current `/admin` quiz pages **move here** and become the home for every creator, the admin included.

| URL | Page |
|---|---|
| `/dashboard` | **My quizzes** (today's quiz list, only my own): code, title, status chip (Draft / Open / Scheduled / Closed), questions, players, date. "Show archived" toggle. Empty state: **Create your first quiz**. |
| `/dashboard/quizzes/new` | **Create quiz:** two big choices, **Start from blank** and **Upload a file** |
| `/dashboard/quizzes/:id/edit` | **Quiz builder** (§5), for drafts, and for open quizzes nobody has played yet |
| `/dashboard/quizzes/:id` | **Quiz details** (today's page) + a new **Settings** card for timers and schedule (§6) |
| `/dashboard/account` | Name, photo, email status ("Verified ✓" or "Send link again"), password, linked Google account |

- **Top bar tabs:** creators see **My quizzes · Create quiz**. Admins also see **Admin**.
- **Old links keep working:** `/admin/quizzes/:id` → `/dashboard/quizzes/:id`, and the host page's "Quiz details →" link is updated.
- **Banner** while the email isn't verified: "Check your inbox to confirm your email. You need it to publish. [Send again]".

---

## 5. Building a quiz

### 5.1 Start from blank (quiz builder)
```
┌───────────────────────────────────────────────────────────┐
│ Quiz title  [ AI Accelerator – Week 3              ]      │
│ Timer for new questions  (10s) (20s●) (30s) (60s) [Apply to all] │
├───────────────────────────────────────────────────────────┤
│ Question 1                         ⏱ 20s ▾   ⧉  ↑ ↓  🗑     │
│ [ What does AI stand for?                          ]      │
│  ▲ [ Advanced Information      ] ○                         │
│  ◆ [ Artificial Intelligence   ] ● correct                 │
│  ● [ Apple Internet            ] ○                         │
│  ■ [ Automatic Internet        ] ○                         │
├───────────────────────────────────────────────────────────┤
│                 [ + Add question ]                        │
└───────────────────────────────────────────────────────────┘
  sticky bar:  3 questions · 1 needs fixing   [Save draft]  [Publish ▶]
```
- **Answers:** each question shows **4 answer boxes** in the 4 tile colours and shapes, exactly as students will see them. One tap on a circle marks the correct answer. Answers 3 and 4 may be left empty for True/False questions (the same rule as uploads today: at least 2 answers).
- **Per question:** a timer drop-down (5, 10, 15, 20, 30, 45, 60, 90, 120 s), **Duplicate**, **Move up/down**, **Remove**. On a phone the buttons go into a ⋯ menu.
- **Checks as you type**, using the **same Zod rules as the server** (`newQuestionSchema`): empty question, fewer than 2 answers, two answers the same, no correct answer picked, over the length limits. The problem shows in red under the box, and the sticky bar counts them.
- **Save draft** saves to the server as `DRAFT` (players can't see it). It also saves on its own every 10 seconds while you type, and keeps a copy in the browser so a closed tab doesn't lose work.
- **Publish:** the quiz becomes `OPEN` (or `Scheduled`, §6), and you go to the details page with the code and QR. Publishing needs a verified email.
- **Keyboard:** Enter in an answer box goes to the next one; Ctrl/⌘+Enter adds a question.
- **Preview as student:** opens the question the way it looks on a phone, without saving any answers.

### 5.2 Upload a file
- The same CSV / .dat upload as today (column rules unchanged, the sample download stays).
- After the preview there are two buttons: **Create quiz** (as today, now saved as a draft first, then published) and **Open in builder**, which loads the questions into §5.1 to fix or change them.
- *(Optional, §11)* Also accept **Excel `.xlsx`**, including Kahoot's spreadsheet template.

### 5.3 Editing rules (results must stay honest)
| Quiz state | Can edit questions? |
|---|---|
| Draft | ✅ Anything |
| Open, **no players yet** | ✅ Anything |
| Has players | ❌ Only the title, timers for the future and the schedule. The page offers **Duplicate quiz**: a new draft copy with a new code, which can be edited freely. |

Changing questions after people have answered would make old results point at questions that no longer exist, so we don't allow it.

> **Data rule note:** editing a draft or an unplayed quiz replaces its questions and options. That's the only place rows are removed, and only rows that **no answer points to** (the database's `Restrict` rules would refuse anything else). Quizzes, players and answers are still never deleted.

---

## 6. Timers for everything

| Timer | Where it's set | Default | Effect |
|---|---|---|---|
| **Question timer** | Each question in the builder, or the CSV `time` column | 20 s | Already exists: time to answer, points by speed, reveal at 0 |
| **Timer for new questions + "Apply to all"** | Top of the builder, and the Settings card | 20 s | New questions start with it. "Apply to all" sets every question at once. |
| **Result screen time** | Settings card: 3 / 5 / 10 s, or "wait for Next" | 3 s | How long the Correct/Incorrect screen stays before the next question. Today this is a fixed 3 s in the browser. |
| **Opens at** *(optional)* | Settings card, date + time | none | Before this time the join page shows **"Opens in 12:30"** with a countdown, and joining is refused. The quiz opens by itself. |
| **Closes at** *(optional)* | Settings card, date + time | none | At this time the quiz closes by itself: no new players, no new answers. Shown to students as "Closes in 5:00" in the last 10 minutes. |
| **Total time per player** *(optional)* | Settings card, minutes | off | From the moment a student joins, they have N minutes for the whole quiz. When it runs out, the rest count as "Time's up" and they see their final score. A small clock shows the time left. |

**How it's enforced (so nobody can cheat by changing the clock on their phone):**
- **The server decides everything.** The browser only draws countdowns, and already gets `serverNow` to correct for a wrong phone clock (the same as the question timer today).
- **Schedule:** checked whenever a quiz is loaded (`opensAt ≤ now < closesAt`). It needs **no cron job**, so a stopped job can never leave a quiz open by mistake.
- **Total time:** checked in `GET /state` and `POST /answer`. Past the limit, the remaining questions are saved as unanswered (0 points) and the player is finished.
- **Times are stored in UTC** and shown in the creator's own time zone. The settings show the zone name, e.g. "Kigali time (CAT)".
- **Limits:** question 5–120 s (as today), result screen 3–10 s, total time 1–180 minutes, and "closes at" must be after "opens at".

---

## 7. Admin console (`/admin`, admins only)

| Page | What the admin sees and can do |
|---|---|
| **Overview** | Tiles: creators (total / new this week), quizzes (open / draft / archived), players and answers (today / all time), sign-ups waiting for approval. A list of recent activity. |
| **Users** | Search by name or email; filter by role, status, sign-in type (email / Google), verified. Each row: name, email, role, status, number of quizzes, last sign-in, joined date. |
| **User details** | Their quizzes (open any of them), and actions: **Suspend / Reactivate**, **Approve** (if pending), **Make admin / Remove admin**, **Send password-reset email**, **Mark email verified**, **Sign out everywhere**. Each action asks for confirmation and is written to the activity log. **There is no delete**, in line with the data rules. |
| **All quizzes** | Every quiz on the site, with search and filters (owner, status, archived, date). Open results or the host screen, **close / reopen**, **archive / restore**, **move to another owner**. |
| **Activity** | The log (§8.3): who did what and when, filtered by person, type and date. Sign-ups, publishes, archives and every admin action. |
| **Settings** | Sign-ups on/off · New creators need approval · Google sign-in on/off · Max quizzes per creator · Default question timer for new quizzes |
| **Add user** | The existing `POST /api/users` gets a form: add a creator or admin by hand (they get an email to set a password). |

- The admin's own quizzes stay in **`/dashboard`**, like everyone else's, so the admin's list doesn't fill up with every creator's quizzes. **All quizzes** is where the admin sees everything.
- **Mobile:** the console uses the same shell. Tables turn into stacked cards under 640 px.

---

## 8. Technical design

### 8.1 Database changes (one migration, additive only)
```prisma
enum UserStatus { ACTIVE PENDING SUSPENDED }
enum TokenType  { VERIFY_EMAIL RESET_PASSWORD }

model User {
  // existing: id, email, name, role, quizzes, createdAt
  passwordHash    String?      // was required; null = Google-only account
  googleId        String?      @unique
  avatarUrl       String?
  emailVerifiedAt DateTime?
  status          UserStatus   @default(ACTIVE)
  sessionVersion  Int          @default(0)   // +1 signs the user out everywhere
  lastLoginAt     DateTime?
  updatedAt       DateTime     @updatedAt
  tokens          AuthToken[]
}

model Quiz {
  // existing fields stay
  defaultTimeLimitSec Int       @default(20)
  revealSec           Int       @default(3)   // 0 = wait for "Next"
  opensAt             DateTime?
  closesAt            DateTime?
  totalTimeLimitSec   Int?
  publishedAt         DateTime?
  updatedAt           DateTime  @updatedAt
}

model AuthToken {           // email-confirm and password-reset links
  id        String    @id @default(cuid())
  userId    String
  user      User      @relation(fields: [userId], references: [id], onDelete: Restrict)
  type      TokenType
  tokenHash String    @unique   // sha256; the token itself is only in the email
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime  @default(now())
  @@index([userId, type])
}

model AuditLog {
  id         String   @id @default(cuid())
  actorId    String?            // null = system / anonymous
  action     String             // "user.signup", "quiz.publish", "admin.user.suspend", …
  targetType String?
  targetId   String?
  meta       Json?
  ip         String?
  createdAt  DateTime @default(now())
  @@index([createdAt])
  @@index([actorId])
}

model Setting {             // admin switches, one row per key
  key         String   @id
  value       Json
  updatedAt   DateTime @updatedAt
  updatedById String?
}
```
- **Existing data:** the current admin becomes `ACTIVE`, with `emailVerifiedAt = createdAt` (one `UPDATE` in the migration). The existing quiz gets the new defaults. **Nothing is dropped or renamed.**
- Making `passwordHash` optional is safe for old code too: the current login code already falls back to a dummy hash when there's no hash, so a rollback can't crash on Google-only users (they just can't use a password).
- `QuizStatus` keeps `DRAFT / OPEN / CLOSED`. "Scheduled" is **worked out** from `opensAt`, not stored, so it can never get out of step.

### 8.2 API (contract first in `packages/shared/src/schemas.ts`, as the README requires)
| Method + path | Who | What |
|---|---|---|
| `GET /api/auth/config` | public | `{ googleClientId, signupsEnabled, googleEnabled }` |
| `POST /api/auth/signup` | public | name, email, password (+ honeypot) → session + verification email |
| `POST /api/auth/google` | public | `{ credential }` → session |
| `POST /api/auth/verify-email` | public | `{ token }` |
| `POST /api/auth/resend-verification` | signed in | sends the link again (max 3 per hour) |
| `POST /api/auth/forgot-password` | public | always `204` |
| `POST /api/auth/reset-password` | public | `{ token, newPassword }` |
| `POST /api/auth/password` | signed in | existing; `currentPassword` is optional when the account has no password yet |
| `PATCH /api/auth/me` | signed in | name |
| `POST /api/quizzes` | creator | now takes `status: DRAFT | OPEN`, `defaultTimeLimitSec`, and allows saving an **unfinished** draft |
| `PUT /api/quizzes/:id/content` | owner | replace the title + questions (§5.3 rules; `409 QUIZ_HAS_PLAYERS` otherwise) |
| `POST /api/quizzes/:id/publish` | owner | checks the questions are complete and the email is verified, then `OPEN` |
| `POST /api/quizzes/:id/duplicate` | owner | a new draft copy |
| `PATCH /api/quizzes/:id` | owner | existing + `revealSec`, `opensAt`, `closesAt`, `totalTimeLimitSec`, `applyTimeLimitSec` (sets all questions) |
| `GET /api/quizzes` | creator | **own quizzes only**, the admin included (changed) |
| `GET /api/admin/stats` | admin | overview numbers |
| `GET /api/admin/users`, `GET /api/admin/users/:id` | admin | list (search, filters, pages of 50) and details |
| `PATCH /api/admin/users/:id` | admin | `status`, `role`, `emailVerified`, `signOutEverywhere` |
| `POST /api/admin/users` | admin | add a user (replaces `POST /api/users`) |
| `POST /api/admin/users/:id/send-reset` | admin | sends a reset email |
| `GET /api/admin/quizzes` | admin | all quizzes, filters, pages of 50 |
| `PATCH /api/admin/quizzes/:id` | admin | status, archive, `ownerId` (transfer) |
| `GET /api/admin/activity` | admin | the audit log, newest first |
| `GET/PATCH /api/admin/settings` | admin | the switches in §7 |
| `GET /api/play/:code` | public | adds `opensAt`, `closesAt` so the join page can count down |
| `GET /api/play/:code/state` | player | the reveal state adds `revealSec`; states add `endsAt` when there's a total time limit |

New error codes: `EMAIL_NOT_VERIFIED`, `ACCOUNT_SUSPENDED`, `ACCOUNT_PENDING`, `SIGNUPS_CLOSED`, `QUIZ_HAS_PLAYERS`, `QUIZ_NOT_OPEN_YET`, `TOKEN_INVALID`.

### 8.3 Code changes by file
| Area | Files |
|---|---|
| Contract | `packages/shared/src/schemas.ts`, `constants.ts` (new limits: `revealSecOptions`, `totalTimeMaxMin`, `quizzesPerCreator`), `types.ts` |
| Auth | `apps/api/src/lib/auth.ts` (status + `sessionVersion` check in `requireAuth`, `requireVerified`), new `lib/google.ts` (ID-token check with `jose`), new `lib/mailer.ts`, new `lib/tokens.ts`, new `lib/audit.ts`, new `lib/settings.ts`, `routes/auth.ts` |
| Quizzes | `lib/quizService.ts` (drafts, replace content, duplicate, publish), new `lib/schedule.ts` (`effectiveStatus(quiz, now)`), `routes/quizzes.ts`, `routes/play.ts` (schedule + total time + `revealSec`) |
| Admin | new `routes/admin.ts`, mounted at `/api/admin` behind `requireRole("ADMIN")` |
| Web: routes | `apps/web/src/main.tsx` (new routes + redirects from old `/admin/*` links) |
| Web: auth | new `pages/auth/{Login,Signup,VerifyEmail,ForgotPassword,ResetPassword}Page.tsx`, new `components/GoogleButton.tsx` (loads Google's script on demand) |
| Web: dashboard | `pages/admin/*` moves to `pages/dashboard/*`; new `QuizBuilderPage.tsx`, `CreateQuizPage.tsx` (Blank / Upload), `AccountPage.tsx`, a `QuizSettingsCard` on the details page |
| Web: admin | new `pages/admin/{AdminLayout,Overview,Users,UserDetail,AllQuizzes,Activity,Settings}Page.tsx` |
| Web: play | `JoinPage.tsx` (sign-up link, "Opens in…"), `PlayPage.tsx` (`revealSec`, total-time clock) |
| Web: shell | `components/ui.tsx` (`GameAdminShell` tabs by role, email banner) |
| Dependencies | **Add only `nodemailer`** (+ `@types/nodemailer`). Google sign-in uses `jose`, which is already installed. |

### 8.4 Tests to add (Vitest + supertest, as today)
- **Sign-up:** creates a `TRAINER`, hashes the password, sends a verification email (captured in tests), refuses a duplicate email, refuses when sign-ups are off, rate-limits.
- **Verify / reset:** a token works once; expired and used tokens are refused; a reset signs out other sessions.
- **Google:** with a test key pair standing in for Google's keys, a wrong audience, wrong issuer, expired token or unverified email is refused; a new user is created; an existing email is linked; a suspended user is refused.
- **Suspension:** a suspended user's existing cookie stops working at once; their open quizzes close.
- **Ownership:** creator A gets `404` for creator B's quiz on **every** quiz route (details, results, CSV, patch, content, duplicate). Creators get `403` on every `/api/admin/*` route.
- **Builder:** a draft can be saved unfinished; publish refuses unfinished questions and unverified emails; content can't be replaced once a player has joined; duplicate copies everything except players.
- **Timers:** apply-to-all updates every question; joining before `opensAt` or after `closesAt` is refused; answers after `closesAt` are refused; total time runs out → remaining questions saved as unanswered and the player is finished; `revealSec` reaches the reveal state.
- **Admin:** the last admin can't be demoted; an admin can't suspend themselves; every admin action writes an `AuditLog` row; ownership transfer works.
- **Contract:** the `.strict()` checks that stop `isCorrect` leaking to students stay green.
- **Browser check** (in the preview at 375 px and desktop): sign up → verify (link from the dev console) → build a 3-question quiz → publish → play on a phone-size window → results.

---

## 9. Order of work

Each step is its own commit and leaves the app working. Steps 1–3 come first because everything else depends on them.

| # | Step | Est. |
|---|---|---|
| 1 | Contract (shared schemas, limits, error codes) + database migration + backfill | 3 h |
| 2 | Email + password sign-up, verify email, forgot/reset password, mailer, rate limits, `sessionVersion`, audit log helper | 6 h |
| 3 | Continue with Google (API check + button) | 3 h |
| 4 | Dashboard: move pages to `/dashboard`, own-quizzes-only list, redirects, account page, email banner, home-page link, privacy/terms | 4 h |
| 5 | Quiz builder: drafts, autosave, checks, publish, duplicate, edit rules, "Open in builder" from upload | 9 h |
| 6 | Timers: apply to all, result-screen time, opens/closes at, total time per player | 5 h |
| 7 | Admin console: overview, users, user details, all quizzes, activity, settings, add user | 8 h |
| 8 | Tests (§8.4), browser checks at phone and desktop sizes, README update | 4 h |
| 9 | Deploy (§10) | 2 h |

**Total: about 44 hours.** Optional extras (Excel upload, Turnstile) add about 3 hours each.

---

## 10. Deploy plan (Hostinger VPS, test.landoclock.com)

The same path as the earlier updates: **this Mac → GitHub `main` → VPS `~/landoclock-quiz/deploy.sh`**. The new parts are the Google client, a mail account and a few new `.env` values.

### D0: Set up once, before the deploy (needs your accounts)
| What | Who | Detail |
|---|---|---|
| **Google OAuth client** | You, in [Google Cloud Console](https://console.cloud.google.com/) (I'll give exact clicks) | New project "Land O'clock Quiz" → **OAuth consent screen**: External, app name, support email, links to `/privacy` and `/terms`, scopes `openid email profile` only (these basic scopes need no Google review; uploading a logo starts a brand check, so leave the logo out at first) → **Credentials → OAuth client ID → Web application**. **Authorized JavaScript origins:** `https://test.landoclock.com` and `http://localhost:5173`. No redirect URIs are needed. Copy the **Client ID** (it's public, not a secret). Then set the consent screen to **In production**, otherwise only test users can sign in. |
| **Mailbox** | You, in hPanel → Emails → landoclock.com | Create (or pick) the sending mailbox, e.g. **`no-reply@landoclock.com`**, with its own strong password. Using a separate mailbox rather than a personal one means its password can sit on the server without exposing anyone's inbox. SMTP: `smtp.hostinger.com`, port 465, SSL. |
| **Email DNS check** | Me, read-only, with your OK | Hostinger Email normally sets up **SPF, DKIM and DMARC** for `landoclock.com` itself. I'll only **check** that they're there (SPF includes `_spf.mail.hostinger.com`, the `hostingermail-*._domainkey` DKIM records exist, a DMARC record exists). If something is missing, I'll show the exact record and change nothing without your OK. ⚠️ `landoclock.com` is your live domain: it must keep **only one SPF record**, and its MX records are never touched. |

### D1: Before pushing (on this Mac)
```bash
npm run db:start
```
```bash
npm run typecheck && npm test && npm run build
```
- All checks pass, including the new tests in §8.4.
- In the browser preview: sign up, verify, build and publish a quiz, play it at phone size, and use each admin action once.
- `git status` shows no `.env` or `.pgdata` files.

### D2: Record the live data (read-only)
```bash
ssh root@191.218.163.48 'cd ~/landoclock-quiz/app && set -a && . apps/api/.env && set +a && psql "$DATABASE_URL" -Atc "select (select count(*) from \"User\"), (select count(*) from \"Quiz\"), (select count(*) from \"Player\"), (select count(*) from \"Answer\")" | tee ~/landoclock-quiz/logs/counts-before-creators.txt'
```

### D3: Commit and push (with your OK)
One commit per step in §9, then push `main`. Pushing alone doesn't change the live site.

### D4: New server settings (once)
Add to `~/landoclock-quiz/app/apps/api/.env` (stays `chmod 600`, never in git):
```ini
GOOGLE_CLIENT_ID=<from D0>.apps.googleusercontent.com
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_USER=no-reply@landoclock.com
SMTP_PASS=<typed by you, see below>
MAIL_FROM=Land O'clock Quiz <no-reply@landoclock.com>
APP_URL=https://test.landoclock.com     # already set; used in email links
```
- **You type the mail password yourself** with a prompt that hides it and writes it straight into the file, so it never appears in chat or in shell history:
```bash
ssh -t root@191.218.163.48 'read -rsp "SMTP password: " P && echo && printf "SMTP_PASS=%s\n" "$P" >> ~/landoclock-quiz/app/apps/api/.env && chmod 600 ~/landoclock-quiz/app/apps/api/.env'
```
- Check that the VPS can reach the mail server: `nc -zv smtp.hostinger.com 465`. (Port 25 is often blocked on VPSs; 465 isn't affected.)

### D5: Deploy
```bash
ssh root@191.218.163.48 "~/landoclock-quiz/deploy.sh"
```
No changes to `deploy.sh` are needed. It already:
1. backs up the database **first**
2. pulls `main` and installs (now including `nodemailer`)
3. runs `prisma migrate deploy` (the additive migration in §8.1)
4. builds and publishes the web app
5. reloads PM2 without downtime
6. runs the health check

**Nginx:** no change needed. Google's button loads from `accounts.google.com` in the browser, and the site sends no Content-Security-Policy header today. If one is added later, it must allow `https://accounts.google.com/gsi/`. *(Optional)* add an Nginx `limit_req` on `/api/auth/` as a second layer against sign-up bots. That's an edit to the **certbot-managed server file in place** (never copy `deploy/nginx/` over it), then `nginx -t` and `reload`.

### D6: One-time steps after the deploy
| Step | How |
|---|---|
| Send yourself a test email | `npm run mail:test -w @loc/api -- <your address>` (a small script added in step 2) |
| Link Google to the admin account | Sign in once with **Continue with Google** using the admin's email (only if it's a Google account) |
| Check admin settings | Admin → Settings: sign-ups **on**, approval **off** (or as decided in §11) |

### D7: Checks on the live site
- [ ] `https://test.landoclock.com` home page shows the code box and "Make your own quiz → Sign up"
- [ ] **Sign up with email** → the email arrives (not in spam) → the link verifies → dashboard
- [ ] **Continue with Google** on a phone and on a laptop → dashboard; the account shows "Verified ✓"
- [ ] Forgot password → the email arrives → reset works → the old session on another browser is signed out
- [ ] **Build a quiz from blank** (4 answers, pick the correct one, mixed timers) → publish → code + QR
- [ ] **Upload** `samples/ai-accelerator-questions.csv` → Open in builder → publish
- [ ] Play on 2 real phones: question timers, result-screen time, "Opens in…" before the start time, closed after the end time, the total-time clock
- [ ] Creator A can't open creator B's quiz (`/dashboard/quizzes/<B's id>` shows "Quiz not found")
- [ ] **Admin console:** the new creators appear; suspend one → they're signed out and their quiz closes; reactivate; every action is in Activity
- [ ] `admin@landoclock.com` still signs in with the current password; the **existing quiz and its results are unchanged**
- [ ] **Data check:** counts are equal to or higher than `counts-before-creators.txt`. **Nothing may be lower.**
- [ ] The pre-deploy backup exists in `~/landoclock-quiz/backups`
- [ ] Your other sites (`landoclock.com`, `portal`, `api`, `themebase.site`, …) respond as before, and the other PM2 apps are unchanged

### D8: If something goes wrong (rollback)
```bash
ssh root@191.218.163.48 "cd ~/landoclock-quiz/app && git reset --hard <previous-commit> && QUIZ_DEPLOY_PULLED=1 ~/landoclock-quiz/deploy.sh"
```
- The old code ignores the new columns and tables, so going back is safe.
- Accounts created in the meantime stay in the database and work again once the new code returns. (Google-only users can't sign in on the old code, which has no Google button.)
- **Never restore a backup over live data** unless you decide to. Restore into a new database first and compare.

### D9: Later
- **Moving to a real domain** (e.g. `quiz.landoclock.com`): new Nginx site + certificate as in `DEPLOY_VPS_PLAN.md`, change `APP_URL`, and **add the new address to the Google client's Authorized JavaScript origins**, or Google sign-in stops working there.
- **Off-server backups** become more important once the public stores data here (still open from `UPDATES_PLAN.md`).
- **Auto-deploy** with a GitHub Action (also still open from `UPDATES_PLAN.md`).

---

## 11. Needs your decision
1. ~~**Mail service**~~ **Decided:** the landoclock.com SMTP (Hostinger Email). Still to pick: the sending address (`no-reply@landoclock.com` suggested).
2. **New creators:** can they publish **straight away** after confirming their email (recommended), or does the **admin approve** each new creator first?
3. **Home page link:** add "Make your own quiz → Sign up" under the code box (recommended), or keep the home page students-only and share `/signup` by link?
4. **When a creator is suspended:** close their open quizzes (recommended), or leave them open?
5. **Timers:** build all of §6 now, or only the question timer + apply to all + result-screen time first, and the schedule and total time later? (Saves about 3 hours.)
6. **Extras:** Excel `.xlsx` upload, and Cloudflare Turnstile on sign-up: now, or only if needed?
7. **Answers:** keep "at least 2, up to 4" (True/False works), or **require exactly 4** answers in the builder?
