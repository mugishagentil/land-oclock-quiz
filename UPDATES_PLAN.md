# Updates Plan: Password, Home Page, Password Eye, Timed Reveal, Keeping All Data

> **Status: deployed 2 Dec 2026 (07:17 UTC), commits `50c3ebd` + `1a4887a`.**
> **Decisions:** no off-server backup copy yet; Change password built; password `admin@2025`; no auto-deploy.
>
> **Data:**
> - Before: 1 user, 1 quiz, 1 player, 20 answers. After: the same, plus one archived "Deploy check" quiz used to test the live site.
> - A pre-deploy backup and the first monthly backup were taken, and the restore test passed.
> - The earlier sample quiz `8U6KY5` had been deleted before this update (with the old Delete button); it is still in `backups/landoclock_quiz-2026-12-02.sql.gz`.

Five changes requested on 2 Dec 2026 for https://test.landoclock.com.

| # | Change | Where |
|---|---|---|
| U1 | Set the admin password to `admin@2025` | VPS (a script, no code shortcuts) |
| U2 | Remove "Trainer? Sign in to create a quiz" from the home page | Web |
| U3 | 👁 Show/hide button on password fields | Web |
| U4 | After a student answers, **wait until the timer ends**, then show the result and go to the next question | API + Web |
| U5 | Database stays connected, and **every piece of data is kept** (no deleting, better backups) | API + DB + VPS |

**Current state (checked read-only):**
- The API is healthy and the database is up; PostgreSQL starts on boot.
- Live data: 1 trainer, 1 quiz, 1 player, 20 answers.
- One backup exists so far (2 Dec).

---

## U1: Admin password → `admin@2025`

> ⚠️ **Heads-up:** `admin@2025` is short and easy to guess, and the login page is public on the internet. Sign-in is limited to 10 tries per minute per device, which slows guessing but doesn't stop it. I'll set it as you asked, but I recommend changing it to something longer later. Step U1.3 makes that easy.

| Step | What |
|---|---|
| U1.1 | Add a small server script `apps/api/scripts/set-password.ts`, run as `npm run admin:set-password -w @loc/api -- admin@landoclock.com`. It **asks for the password** (hidden typing, typed twice) instead of taking it on the command line, so it never ends up in the server's shell history. It hashes the password with bcrypt and updates only that user. |
| U1.2 | Run it on the VPS for `admin@landoclock.com` with `admin@2025`. Then **remove `ADMIN_PASSWORD` from the server's `.env`**: it's only used for the very first setup, and keeping an old password in a file is a risk. |
| U1.3 | *(Recommended)* Add **Change password** to the avatar menu: current password + new password (twice, at least 8 characters) → `POST /api/auth/password`. Then you can change it yourself any time, without the server. |
| U1.4 | Check: the old password fails, `admin@2025` works, and existing sessions keep working. |

---

## U2: Clean home page
- Remove the "Trainer? Sign in to create a quiz" line from `JoinPage.tsx`.
- Trainers still sign in at **`https://test.landoclock.com/admin`** (bookmark it). Nothing else links to it from the student side.
- The "Student? Join a quiz" link on the trainer login page stays.

---

## U3: Show/hide password (👁)
- `GameField` gets a built-in eye button whenever `type="password"`.
- One tap switches between hidden ●●●● and visible text; the eye icon changes to eye-with-line.
- Accessibility: it's a real button with `aria-label` "Show password" / "Hide password" and `aria-pressed`. It's 44×44 px and keyboard focusable, and it doesn't submit the form.
- The password field keeps `autocomplete="current-password"`, so password managers still work.
- It's used on the trainer login page, and in the Change password form if U1.3 is built.

---

## U4: Wait for the timer, then reveal (like Kahoot)

### What students will see
1. A student taps an answer → the tile stays bright, the others dim, and a banner says **"Answer locked in ✓"**. The **timer keeps running** and the student can't change the answer.
2. When the timer hits 0 → the result screen appears: **Correct / Incorrect / Time's up**, points, streak, and the right answer.
3. After about 3 seconds (or tapping **Next**) → the next question, with a fresh timer.
4. A student who doesn't answer sees the same result screen at 0 ("Time's up", +0).

### Why the server must hold the result back (not just the screen)
If the server sent "correct / wrong" straight away and the page only *hid* it, a student could open the browser tools, see the result early and tell a neighbour. The projector scoreboard would also jump as soon as someone answered right, giving it away. So:

| Part | Change |
|---|---|
| **Timing and points** | Still measured **when the student taps** (faster = more points), exactly as now. Only the *reveal* waits. |
| `POST /api/play/:code/answer` | Saves the answer as now, but replies only `{ locked: true, revealAt }`, with **no correct/points** in the reply. |
| `GET /api/play/:code/state` | New states: **`waiting`** (answered, timer still running: question, the chosen answer, `revealAt`, `serverNow`) and **`reveal`** (after the timer: correct?, points, the right answer, new score, streak, and whether the quiz is finished). Otherwise `question`, `finished` and `not_joined` stay as they are. |
| `POST /api/play/:code/next` *(new)* | The student taps Next, or the page moves on by itself after 3 seconds. The server **only allows it after `revealAt`**. This replaces moving to the next question at answer time. |
| Database | `Player` gets `revealPending` (the question waiting to be revealed). `Answer` already has `servedAt` and the time limit, so `revealAt = servedAt + timeLimit`. Additive migration; no existing data changes. |
| Scoreboard / final rank | Points for an answer only count on the leaderboard **after its reveal time**, so the projector can't give answers away early. |
| Refresh / reconnect | Refreshing during "waiting" shows "waiting" with the correct remaining time; refreshing during "reveal" shows the result again. Nobody can skip ahead or answer twice. |
| Shared contract | Update `packages/shared/src/schemas.ts` first (the new states + the answer reply), then the API and web. The `.strict()` check that blocks answer leaks stays. |

### Tests to add
- Answering doesn't reveal correctness or points in the reply.
- `state` is `waiting` before `revealAt` and `reveal` after.
- `next` before `revealAt` is refused (`409 NOT_YET`); after, it serves the next question.
- Points still depend on tap time, not reveal time.
- The leaderboard doesn't include points for answers that haven't been revealed yet.
- A timeout (no answer) reveals at 0 with 0 points.
- A refresh during waiting/reveal resumes correctly.

---

## U5: Database connected and every piece of data kept

### U5.1 Stop deleting data
- **"Delete quiz" becomes "Archive quiz".** Add `Quiz.archivedAt`. An archived quiz:
  - is hidden from "Your quizzes" (a "Show archived" toggle brings it back)
  - is closed to new players
  - **keeps all players and answers**
- An **Unarchive** button restores it.
- The API's `DELETE /api/quizzes/:id` is removed. Nothing in the app can permanently delete quiz results any more.
- The database relations change from "delete children too" to "**refuse to delete** if anything depends on it", so even a manual mistake can't wipe results.

### U5.2 Backups (keep everything, also off the server)
Today there's one copy per night on the same VPS, kept for 14 days. If the VPS disk failed, the backups would go with it.

| Change | Detail |
|---|---|
| Keep longer | **Daily backups for 60 days**, plus **the 1st of every month forever** (they're small: about 5 KB now, maybe a few MB after a year) |
| Copy off the server | Every night, also copy the backup **off the VPS**. Options (you choose): **(a)** your Google Drive folder "Land O'clock Backups", using `rclone` with a Drive account you approve; **(b)** Hostinger's weekly VPS backup/snapshot (in hPanel, may cost extra); **(c)** download to this Mac weekly. |
| Restore test | Once a month, the backup script restores the newest backup into a temporary database, counts rows, and deletes the temporary copy. This proves the backups actually work. |
| Before every deploy | `deploy.sh` takes a fresh backup **before** running migrations, so a bad update can always be rolled back. |

### U5.3 Connection health
- `GET /api/health?db=1` already checks the database. A small cron job checks it every 5 minutes and **restarts the API if it fails twice in a row**, writing to `~/landoclock-quiz/logs/health.log`.
- Prisma uses a connection pool of 5 (plenty for a class). PostgreSQL starts on boot (✔ checked) and PM2 restarts the API on boot (✔).
- Migration rules (written into README):
  - only `prisma migrate deploy` on the server
  - never `migrate reset` / `db push`
  - only additive changes (add columns/tables; never drop or rename data)

---

## Order of work

| Step | Work | Est. |
|---|---|---|
| 1 | U2 + U3 (home link, password eye) | 30 min |
| 2 | U4 contract + API (waiting/reveal/next, delayed leaderboard points) + tests | 2.5 h |
| 3 | U4 web (locked-in screen, reveal at 0, auto-next) | 1.5 h |
| 4 | U5.1 archive instead of delete (migration + API + UI) + tests | 1.5 h |
| 5 | U1.1 password script, *(U1.3 change-password form)* | 1 h |
| 6 | U5.2/U5.3 backup + health scripts | 1 h |
| 7 | Local checks: `typecheck`, `test`, `build`, play through in the browser on phone size | 30 min |
| 8 | Push and deploy to https://test.landoclock.com (§ Push & deploy below) | 45 min |
| 9 | *(Optional)* Automatic deploys on every push (§ Auto-deploy below) | 30 min |

**Total: about 9–9.5 hours.** All existing quizzes, players and answers stay exactly as they are.

---

## Push & deploy

The same path as the first deploy: **this Mac → GitHub `main` → VPS `~/landoclock-quiz/deploy.sh`**. Every step stops if something fails, and the live data is backed up before anything changes.

### D1: Before pushing (on this Mac)
```bash
npm run db:start
```
```bash
npm run typecheck && npm test && npm run build
```
- All checks must pass. The tests include the new U4 reveal tests and the U5 archive tests.
- Play one quiz in the browser at phone size: answer → "locked in" → result at 0 → next question.
- `git status` must show no `.env` or `.pgdata` files.

### D2: Record the live data counts (read-only)
```bash
ssh root@191.218.163.48 'cd ~/landoclock-quiz/app && set -a && . apps/api/.env && set +a && psql "$DATABASE_URL" -Atc "select count(*) from \"User\", count(*) from \"Quiz\"…"'
```
This saves the number of users, quizzes, players and answers into `~/landoclock-quiz/logs/counts-before.txt`. Today that's **1 user, 1 quiz, 1 player, 20 answers**.

### D3: Commit and push
```bash
git add -A && git commit -m "Updates: password tools, home link, password eye, timed reveal, archive instead of delete, backups" && git push origin main
```
- One commit per finished step (U2/U3, U4, U5.1, U1, U5.2/3), so each can be rolled back on its own.

### D4: Deploy on the VPS
```bash
ssh root@191.218.163.48 "~/landoclock-quiz/deploy.sh"
```
`deploy.sh` is extended in this update (step U5.2) to do, in order:
1. **Back up the database first** (`backup.sh pre-deploy` → `backups/landoclock_quiz-YYYY-MM-DD-HHMM-predeploy.sql.gz`)
2. `git pull` (reset to `origin/main`)
3. `npm ci` (with build tools)
4. Build the shared package
5. `prisma generate` + **`prisma migrate deploy`**, which adds `Quiz.archivedAt`, `Player.revealPending` and the safer delete rules. Additive only, so no data is removed.
6. Build the web app and publish it to `/var/www/test.landoclock.com`
7. `pm2 reload landoclock-quiz-api` (no downtime)
8. Health check (`/api/health?db=1` must say `"db":"up"`), or it stops and prints the last log lines

> Students in the middle of a quiz during the deploy only see a short reload. Their answers are already saved.

### D5: One-time server steps (only for this update)
| Step | Command |
|---|---|
| Set the admin password (U1) | `ssh -t root@191.218.163.48 "cd ~/landoclock-quiz/app && npm run admin:set-password -w @loc/api -- admin@landoclock.com"`. It asks for the new password twice (hidden). |
| Remove the old password from `.env` | `ssh root@191.218.163.48 "sed -i '/^ADMIN_PASSWORD=/d' ~/landoclock-quiz/app/apps/api/.env"` |
| Install the new cron jobs (U5.2/U5.3) | Nightly backup with 60-day + monthly retention, the off-server copy (your choice of destination), the monthly restore test, and the 5-minute health check. Each line is replaced, never duplicated. |
| Off-server backup setup | Depends on decision 1 below. For Google Drive, `rclone config` needs you to sign in to Google once. |

### D6: Check the live site
- [ ] `https://test.landoclock.com` home page: no trainer link
- [ ] `/admin` sign-in with `admin@landoclock.com` / `admin@2025` works; the eye shows/hides the password; the old password is refused
- [ ] Play the sample quiz on a phone: locked in → result at 0 → next question. Do this on 2 phones at once and check the projector scoreboard only changes after each reveal.
- [ ] Archive a test quiz, then unarchive it: its results are still there
- [ ] **Data check:** counts are equal to or higher than `counts-before.txt`. **Nothing may be lower.**
- [ ] `~/landoclock-quiz/backups` has the pre-deploy backup; the off-server copy exists
- [ ] Your other sites (`landoclock.com`, `portal`, `api`, `themebase.site`, …) respond as before; the other PM2 apps are unchanged

### D7: If something goes wrong (rollback)
```bash
ssh root@191.218.163.48 "cd ~/landoclock-quiz/app && git reset --hard <previous-commit> && QUIZ_DEPLOY_PULLED=1 ~/landoclock-quiz/deploy.sh"
```
- The code goes back to the previous version. The new database columns stay; they're unused by the old code and do no harm.
- **Never restore the database backup over live data unless you decide to.** Restoring a backup goes back in time and loses answers saved after it. If it's ever needed, restore into a *new* database first and compare.

---

## Auto-deploy on every push (optional)

To skip step D4 next time, a **GitHub Action** can run `deploy.sh` automatically whenever `main` changes.

| Part | Detail |
|---|---|
| Workflow | `.github/workflows/deploy.yml`, triggered on push to `main` (and a manual "Run workflow" button) |
| Safety | It runs the tests first (with a temporary Postgres in GitHub), and **only deploys if they pass** |
| How it reaches the VPS | SSH as root to `191.218.163.48`, then runs `~/landoclock-quiz/deploy.sh`. The VPS already trusts a key called **`github-actions-deploy`** (from your other projects). We can reuse it or, safer, create a **new key only for this repo**. |
| GitHub secrets needed | `VPS_HOST` = `191.218.163.48`, `VPS_SSH_KEY` = the private key, `VPS_KNOWN_HOSTS` = the server's fingerprint (so GitHub can't be tricked into talking to a fake server) |
| One deploy at a time | `concurrency: deploy-test` makes two quick pushes deploy one after the other, never at the same time |
| You stay in control | The **Actions** tab on GitHub shows every deploy, its log, and whether it passed. A failed health check marks the run red. |

**Setup steps:**
1. Create a new SSH key for this repo.
2. Add its public half to the VPS through Hostinger (needs your OK).
3. Add the three secrets in GitHub → Settings → Secrets → Actions. You add the private key there yourself; I'll give you the exact steps.
4. Commit the workflow file.
5. Push a small change and watch it deploy.

> With auto-deploy on, **every push to `main` goes live**. If you want to try things first, work on another branch and merge to `main` when ready.

---

## Done when
- [ ] `admin@landoclock.com` / `admin@2025` signs in; the old password doesn't; `ADMIN_PASSWORD` is gone from the server's `.env`
- [ ] The home page shows only the logo, the code box and Enter
- [ ] The password eye shows and hides the password, with mouse, touch and keyboard
- [ ] After tapping an answer: "Answer locked in", the timer keeps running, and the result appears only at 0, then the next question
- [ ] The network tab shows no correct/points before the timer ends, and the projector scoreboard doesn't change before the reveal
- [ ] Faster correct answers still score more
- [ ] "Archive" replaces "Delete"; archived quizzes and their results are still in the database and can be restored
- [ ] The database has the same (or more) rows after deploying: **1 user, 1 quiz, 1 player, 20 answers as of today**
- [ ] Nightly backup works, an off-server copy exists, and the restore test passes
- [ ] All tests pass; the live site and your other sites work as before

---

## Needs your decision
1. **Off-server backups:** (a) Google Drive, (b) Hostinger VPS backups, or (c) this Mac?
2. **U1.3 Change password form:** build it now (recommended) or later?
3. Keep `admin@2025` as asked, or use a longer one?
4. **Auto-deploy:** set up the GitHub Action now, or keep deploying with one command (D4)?
5. **When to deploy:** right after the local checks pass, or at a time you pick (outside class hours, so nobody is mid-quiz)?

## What needs your OK while running
- **Pushing** to GitHub `main` (D3). With auto-deploy on, that also makes it live.
- Running `deploy.sh` and the one-time server steps on the VPS (D4–D5)
- Adding a new SSH key to the VPS (auto-deploy only)
- Signing in to Google for `rclone` (Drive backups only, done by you)
