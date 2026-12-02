# Deploy Plan: test.landoclock.com on the Hostinger VPS

> **Status: live since 2 Dec 2026** at https://test.landoclock.com
> - API: PM2 `landoclock-quiz-api` on 127.0.0.1:4100
> - Database: `landoclock_quiz`
> - HTTPS: Let's Encrypt, auto-renews (next expiry 2 Mar 2027)
> - Backups: nightly at 02:30
>
> **Note:** Certbot added the HTTPS server block to `/etc/nginx/sites-available/test.landoclock.com.conf` on the server. The copy in `deploy/nginx/` is the HTTP-only starting point, so **don't copy it over the server file again** (that would remove HTTPS).
>
> **Fixes made during the deploy:**
> - Install dev packages even though `.env` sets `NODE_ENV=production`
> - `allowScripts` for npm 11.19 (only Prisma and esbuild may run install scripts)
> - `deploy.sh` restarts itself after `git pull`
> - Published web files are made readable by Nginx

**Goal:** run the Land O'clock Quiz (React web app + Express API + Postgres) publicly at **https://test.landoclock.com** on your existing Hostinger VPS. Everything for this project lives in `~/landoclock-quiz` on the server.

This replaces the Vercel section of `FULLSTACK_PLAN.md` (§8) for this deployment.

---

## 0. What I found (checked read-only on 2 Dec 2026)

| Item | Value |
|---|---|
| VPS | Hostinger **KVM 2**, `srv1862017.hstgr.cloud`, **Ubuntu 24.04**, 2 CPU / 8 GB RAM / 100 GB disk, running |
| VPS IP | IPv4 **191.218.163.48**, IPv6 `2a02:4780:79:1296::1` |
| Already live on this VPS | **`landoclock.com`, `www`, `portal`, `api`** all point to 191.218.163.48 |
| `test.landoclock.com` | Does not exist yet (no DNS record) |
| Other subdomains | `app`, `learning`, `accelerator` point to the Hostinger CDN, not this VPS (no change) |
| GitHub repo | `mugishagentil/land-oclock-quiz`, **public**, `main` = commit `075be48` ("first commit"), and it matches this folder. No `.env` or database files are in it ✅ |
| SSH access | The VPS only trusts one key, `github-actions-deploy`. **This Mac's key (`~/.ssh/id_ed25519`) is not on the VPS yet.** |
| Hostinger connection | It can manage DNS and SSH keys, but **it cannot run commands on the VPS**. Its only script feature runs when the VPS is *rebuilt*, which would erase it. So the install runs over **SSH from this Mac**. |

> ⚠️ **The VPS already serves your live sites (main site, portal, API).** Every step below is designed to *add* the quiz next to them without touching them:
> - a separate Nginx site file
> - a separate PM2 process
> - a separate database and database user
> - a port that isn't already in use
>
> Nginx is always tested (`nginx -t`) before it reloads.

### Server inspection (Step 1 done, read-only, 2 Dec 2026)
| Check | Result |
|---|---|
| Login | `root`, so `~` = `/root`. Web files are therefore published to **`/var/www/test.landoclock.com`**. |
| Already installed | Node **24.21**, npm 11.19, PM2 7.0.4 (starts on boot ✔), PostgreSQL **16.15**, Nginx 1.24, Certbot 2.9 (renewal timer active ✔), git, rsync. **Nothing to install.** |
| Ports in use | 22, 80, 443, 3000, 4000, 4010, 5432 (local), 8000, 8001, 8088. **4100 is free**, so `API_PORT=4100`. |
| Live sites (Nginx) | agbface.com, api/app/portal/landoclock.com, atlas, themebase.site, property-management. **Nothing uses `test.landoclock.com`.** Current `nginx -t` passes. |
| PM2 apps | portal-backend, property-management-system, themebase-api (left untouched) |
| Databases | 9 existing, none named `landoclock_quiz`. Password logins are allowed on 127.0.0.1 only. |
| Firewall (ufw) | Active. 22/80/443 allowed. **4100 and 5432 stay closed to the internet.** |
| Resources | 33 GB disk free, ~4 GB RAM available |

---

## 1. How it will run

```
Browser ──HTTPS──► Nginx (already on the VPS)
                    │  server_name test.landoclock.com   (new site file)
                    ├── /            → static React build   (apps/web/dist)
                    └── /api/*       → http://127.0.0.1:<API_PORT>  (Express API under PM2)
                                              │
                                              └──► PostgreSQL (local) · database: landoclock_quiz
```

| Part | Choice |
|---|---|
| Web | The Vite build (`apps/web/dist`), served directly by Nginx, with a fallback to `index.html` so links like `/q/CODE` work |
| API | `apps/api` run by **PM2** as `landoclock-quiz-api`, listening **only on 127.0.0.1**, so it isn't reachable from the internet except through Nginx |
| Database | The **local PostgreSQL** on the VPS: a new database `landoclock_quiz` with its own user `landoclock_quiz` and a strong random password |
| HTTPS | A free **Let's Encrypt** certificate via Certbot, covering only `test.landoclock.com` (the existing certificates aren't changed) |
| Node | **Node 22 LTS**. If the VPS already has a different Node version for the portal, we keep it and use the existing setup as long as it is ≥ 20.19. |
| API port | **4100** by default. We confirm it's free first (the portal API may already use 4000). |

### Folder layout on the VPS
```
~/landoclock-quiz/
├── app/                 ← git clone of github.com/mugishagentil/land-oclock-quiz
│   ├── apps/api/.env    ← server settings (chmod 600, never in git)
│   └── apps/web/dist/   ← built website that Nginx serves
├── backups/             ← nightly database backups (kept 14 days)
├── logs/                ← API logs from PM2
└── deploy.sh            ← one command to update: pull → install → migrate → build → restart
```
> If the SSH login is `root`, `~` is `/root`, which Nginx can't read. In that case `deploy.sh` also copies the built site to `/var/www/test.landoclock.com/`, and Nginx serves it from there. Everything else stays in `~/landoclock-quiz`.

---

## 2. Small code changes first (on this Mac, then push to GitHub)

The app needs a few production pieces before it can run on a VPS.

| # | Change | Why |
|---|---|---|
| C1 | `apps/api/src/server.ts`: listen on `API_HOST` (set to `127.0.0.1` in production) | Keeps the API private behind Nginx |
| C2 | `apps/api/package.json`: add `"start": "tsx src/server.ts"` | So PM2 has one command to start the API |
| C3 | Add `deploy/ecosystem.config.cjs` | Tells PM2 how to run the API, with logs going to `~/landoclock-quiz/logs` |
| C4 | Add `deploy/nginx/test.landoclock.com.conf` | The Nginx site: static files, `/api` proxy, no caching for `index.html`, long caching for `/assets/*`, request size limit 2 MB, security headers |
| C5 | Add `deploy/deploy.sh` | A repeatable update script (§6) |
| C6 | Add `deploy/backup.sh` + cron line | Nightly `pg_dump` into `~/landoclock-quiz/backups`, keeping 14 days |
| C7 | Update `README.md` with a "Production" section | So anyone can redeploy |

Then: `npm run typecheck`, `npm test` and `npm run build` must pass, then **commit and push to `main`** (I'll ask before pushing).

---

## 3. Access (needs your OK)

To run commands on the VPS, this Mac needs SSH access. Choose one:

- **A. Recommended:** I add this Mac's **public** key (`~/.ssh/id_ed25519.pub`, fingerprint `SHA256:x++ELMUDC39…`) to the VPS through your Hostinger connection. The existing `github-actions-deploy` key stays. You can remove the key later in hPanel → VPS → SSH keys.
- **B.** You add the key yourself in hPanel → VPS → Settings → SSH keys.
- **C.** You run the commands yourself in a terminal, and I prepare each block for you.

> I'll never type the VPS root password. The private key never leaves this Mac.

---

## 4. Steps on the server

Each step starts with a **look-only check** and changes nothing until the check is clean.

### Step 1: Inspect (read-only)
```bash
ssh root@191.218.163.48 'lsb_release -ds; whoami; echo $HOME; node -v; npm -v; pm2 -v; nginx -v; psql --version; ss -ltnp | grep -E ":(80|443|4000|4100|5432)\b"; ls /etc/nginx/sites-enabled; pm2 ls; ufw status'
```
This records what is already running (Nginx sites, PM2 apps, Postgres, ports, firewall) so nothing gets overwritten. **The plan pauses here if something looks different from expected.**

### Step 2: Install only what's missing
- **Node 22 LTS** (NodeSource) and **PM2**, only if missing
- **PostgreSQL 16** (`apt install postgresql`), only if missing
- **Certbot** (`apt install certbot python3-certbot-nginx`), only if missing
- `git`, `rsync` (usually already there)

### Step 3: Folder
```bash
mkdir -p ~/landoclock-quiz/{backups,logs}
```

### Step 4: Database
```bash
DB_PASS=$(openssl rand -base64 32 | tr -d '/+=')
sudo -u postgres psql -v ON_ERROR_STOP=1 \
  -c "CREATE ROLE landoclock_quiz LOGIN PASSWORD '$DB_PASS';" \
  -c "CREATE DATABASE landoclock_quiz OWNER landoclock_quiz;"
```
- A new user and database only. Existing databases aren't touched.
- The password goes straight into the `.env` file (Step 6) and is never printed or put in git.
- Postgres stays local-only (`localhost`). No port is opened to the internet.

### Step 5: Get the code
```bash
cd ~/landoclock-quiz
git clone https://github.com/mugishagentil/land-oclock-quiz.git app
```

### Step 6: Server settings (`~/landoclock-quiz/app/apps/api/.env`, `chmod 600`)
```ini
NODE_ENV=production
API_HOST=127.0.0.1
API_PORT=4100                         # or the free port found in Step 1
DATABASE_URL=postgresql://landoclock_quiz:<DB_PASS>@localhost:5432/landoclock_quiz
DIRECT_URL=postgresql://landoclock_quiz:<DB_PASS>@localhost:5432/landoclock_quiz
JWT_SECRET=<openssl rand -base64 48>
ADMIN_EMAIL=<your choice, e.g. trainer@landoclock.com>
ADMIN_NAME=Land O'clock Admin
ADMIN_PASSWORD=<generated, 20 chars>
APP_URL=https://test.landoclock.com
```
The secrets are generated on the server. You'll read the admin password yourself with one command over SSH; it won't be pasted into chat.

### Step 7: Install, set up the database, build
```bash
cd ~/landoclock-quiz/app
npm ci
npm run build -w @loc/shared
npm run db:generate -w @loc/api
npm run db:deploy -w @loc/api        # creates the tables
npm run db:seed -w @loc/api          # first admin + the 20-question sample quiz
npm run build -w @loc/web            # → apps/web/dist
```

### Step 8: Start the API with PM2
```bash
pm2 start deploy/ecosystem.config.cjs
pm2 save
pm2 startup        # only if PM2 isn't already set to start on boot
curl -s http://127.0.0.1:4100/api/health?db=1      # expect {"ok":true,…,"db":"up"}
```

### Step 9: DNS (Hostinger connection)
- Add **one** record: `A  test  →  191.218.163.48`, TTL 300.
- It's added with `overwrite: false`, after a validation call, so no other record changes.
- Wait until `dig +short test.landoclock.com` returns the IP (usually 1–10 minutes).

### Step 10: Nginx site
```bash
sudo cp deploy/nginx/test.landoclock.com.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/test.landoclock.com.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx     # reload ONLY if the test passes
```
`reload` (not `restart`) keeps the live sites serving without interruption.

### Step 11: HTTPS
```bash
sudo certbot --nginx -d test.landoclock.com --redirect --non-interactive --agree-tos -m <your email>
```
This only requests a certificate for `test.landoclock.com`; existing certificates are left alone. It renews automatically (certbot timer). Certbot asks for an email for expiry notices; I'll ask you which one to use.

### Step 12: Backups
Cron at 02:30 daily runs `deploy/backup.sh`: `pg_dump` → `~/landoclock-quiz/backups/landoclock_quiz-YYYY-MM-DD.sql.gz`, then deletes files older than 14 days.

### Step 13: Firewall check
If `ufw` is active, make sure 80 and 443 are allowed (they should be already, for the live sites). **Don't open** 4100 or 5432.

---

## 5. Checks before calling it live
- [ ] `https://test.landoclock.com` shows the join page with a valid padlock, and `http://` redirects to `https://`
- [ ] `https://test.landoclock.com/api/health?db=1` → `"ok":true,"db":"up"`
- [ ] Trainer sign-in at `/admin` works (the session cookie is `Secure` + `HttpOnly`)
- [ ] Upload `samples/ai-accelerator-questions.csv` → quiz created → QR shows `https://test.landoclock.com/q/CODE`
- [ ] **2 real phones** on mobile data (not Wi-Fi) join and get different question orders; the projector leaderboard updates
- [ ] A refresh on `/q/CODE` and `/admin/quizzes/…` works (no 404)
- [ ] `curl -I http://191.218.163.48:4100` from outside **fails** (the API is private)
- [ ] **The existing sites still work:** `landoclock.com`, `www`, `portal`, `api` return the same as before (checked before and after)
- [ ] `pm2 ls` shows `landoclock-quiz-api` online, and the other PM2 apps are unchanged
- [ ] A reboot test (optional, only with your OK): everything comes back on its own

---

## 6. Updating later
On this Mac: change the code → commit → push to `main`. Then on the VPS:
```bash
~/landoclock-quiz/deploy.sh
```
The script:
1. runs `git pull`
2. runs `npm ci`
3. builds `shared`
4. runs `prisma generate` and `migrate deploy`
5. builds `web`
6. copies the built site to `/var/www/…` if needed
7. restarts the API with `pm2 reload landoclock-quiz-api` (no downtime)
8. runs the health check

Later (optional): add a GitHub Action that runs `deploy.sh` over SSH on every push to `main`. The VPS already trusts a `github-actions-deploy` key, which can be reused.

**Rollback:** `cd ~/landoclock-quiz/app && git checkout <previous-commit> && ../deploy.sh`. Database changes so far only add things, so rolling back the code is safe.

---

## 7. What needs your OK, and when

| When | Action | Why it needs your OK |
|---|---|---|
| §2 | Commit + **push** the deployment files to GitHub | It publishes to your repo |
| §3 | **Add this Mac's SSH key** to the VPS (option A) | It changes who can log in to the server |
| §4 Step 2 | Install packages on the VPS (only if missing) | It changes a server that runs live sites |
| §4 Step 9 | **Add the DNS record** `test → 191.218.163.48` | You asked for it; I'll confirm the exact record first |
| §4 Step 11 | Certbot needs an **email** and acceptance of the Let's Encrypt terms | Terms are yours to accept |
| §4 Step 6 | Choose the **admin email** for the trainer login | Your choice |

---

## 8. Time
About **1–1.5 hours** once access is ready. Most of it is installs, DNS propagation and the live-site checks.
