# Google Sign-in Plan: "Continue with Google"

> **Status (3 Dec 2026): set up and live on https://test.landoclock.com.** The code was already deployed (commit `0330472`); today the Google Cloud side was configured and the client ID added to the server.
>
> | What | Value |
> |---|---|
> | Google Cloud project | **Land O'clock Quiz** (`landoclock-quiz`), owned by landoclockrw@gmail.com, no billing. Separate from the older **Land Oclock** project, which another app uses and was not changed. |
> | Branding | App name "Land O'clock Quiz"; support and developer email landoclockrw@gmail.com; home, `/privacy` and `/terms` links on test.landoclock.com; authorised domain `landoclock.com`; no logo |
> | Audience | External, **In production** (no Google review needed: basic scopes, no logo) |
> | Client | "Quiz website", Web application, ID `980106250821-hhu7g2ona0hpbqsdqle4i372v19puaka.apps.googleusercontent.com`; JavaScript origins `https://test.landoclock.com`, `http://localhost:5173`, `http://localhost`; no redirect URIs. The client secret Google showed was not copied anywhere (not needed). |
> | Server | `GOOGLE_CLIENT_ID` added to the VPS `.env` (backup `~/landoclock-quiz/env-backup-20261203-091517`), PM2 reloaded, health OK, `/api/auth/config` returns `googleEnabled: true`. Also added to the local `apps/api/.env`. |
> | Checked | The real Google button renders on `/signup` (local, same client ID) with no origin error. **Still to do by you:** one real sign-in on the live site (section 4). |

**Goal:** on `/signup` and `/login`, a person taps **Continue with Google**, picks their Google account and lands on their dashboard. A new person gets a creator account; someone who already has an account with the same email is signed in to it.

---

## 1. What's already built

| Part | Where | What it does |
|---|---|---|
| Button | `apps/web/src/components/auth.tsx` → `GoogleButton` | Loads Google Identity Services (`accounts.google.com/gsi/client`) only on the sign-in pages and shows Google's own button in **popup mode** (no page redirect). |
| Shown when | `GET /api/auth/config` | The button appears only when the server has `GOOGLE_CLIENT_ID` **and** Admin → Settings → "Continue with Google" is on (it is by default). |
| Server check | `apps/api/src/lib/google.ts` | Checks the ID token Google gives the button: signed by Google (keys from `googleapis.com/oauth2/v3/certs`), issued for **our** client ID, not expired, and the email is verified by Google. |
| Account rules | `POST /api/auth/google` in `apps/api/src/routes/auth.ts` | 1) Same Google account as before → sign in. 2) Same email as an existing account → link Google to it and sign in (if that account's email was never confirmed, its password is removed first, so nobody who typed someone else's email at sign-up can keep access). 3) New email → new **creator** account, email already confirmed (Google confirmed it), so they can publish straight away. Suspended or waiting-for-approval accounts are refused. |
| Limits | same route | 20 tries per minute per IP. Every link and sign-up is in Admin → Activity. |
| Tests | `apps/api/test/accounts.test.ts` | Covers new user, linking, wrong audience, unverified email, suspended account, setting off. |

**No client secret is needed.** This flow only uses the public **Client ID**. If Google shows a client secret when the client is created, it is not copied anywhere.

## 2. Google Cloud setup (done in your Chrome, signed in as you)

Google's console now calls this **Google Auth Platform** (Branding, Audience, Data access, Clients).

| Step | Setting |
|---|---|
| **Project** | Use a project for the quiz, e.g. **"Land O'clock Quiz"** (create it if there is none). No billing account is needed. |
| **Branding** | App name **Land O'clock Quiz**; user support email and developer contact: **landoclockrw@gmail.com**; home page `https://test.landoclock.com`; privacy policy `https://test.landoclock.com/privacy`; terms `https://test.landoclock.com/terms`; authorised domain **`landoclock.com`**. **No logo for now:** uploading one starts a brand review that can take days. |
| **Audience** | User type **External**. Then **Publish app** (status **In production**). While it says "Testing", only test users listed there can sign in. |
| **Data access (scopes)** | Only `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`. These basic scopes need **no Google verification**. |
| **Client** | Type **Web application**, name "Quiz website". **Authorised JavaScript origins:** `https://test.landoclock.com`, `http://localhost:5173`, `http://localhost`. **Authorised redirect URIs: none** (popup mode doesn't use them). |
| **Copy** | The **Client ID** (`…apps.googleusercontent.com`). It is public by design: it ships in the web page. |

## 3. Server setting

Add one line to `~/landoclock-quiz/app/apps/api/.env` on the VPS (back up the file first, keep it `chmod 600`):

```ini
GOOGLE_CLIENT_ID="<client id>.apps.googleusercontent.com"
```

Then `pm2 reload landoclock-quiz-api` and check `https://test.landoclock.com/api/auth/config` returns `"googleEnabled": true`. No rebuild or deploy is needed: the web app reads the client ID from that endpoint.

For local development, add the same line to `apps/api/.env` on the Mac (`http://localhost:5173` is already an allowed origin).

## 4. Checks

- [ ] `/api/auth/config` shows the client ID and `googleEnabled: true`
- [ ] `/login` and `/signup` show the Google button, on a laptop and on a phone
- [ ] **You** sign in with Google with a Google account (we don't create accounts on the live site for you)
  - with the admin's email → it links to the admin account and opens `/admin`
  - with another account → a new creator account opens `/dashboard`, email shown as confirmed
- [ ] Admin → Activity shows the Google sign-up or link
- [ ] Admin → Settings → turn "Continue with Google" off → the button disappears; turn it back on

## 5. If something goes wrong

| Symptom | Cause | Fix |
|---|---|---|
| Button doesn't appear | No `GOOGLE_CLIENT_ID`, or the setting is off | Check `/api/auth/config`; check Admin → Settings |
| Popup says **"origin is not allowed"** / `origin_mismatch` | The site's address isn't in Authorised JavaScript origins | Add it exactly (scheme + host, no path, no trailing slash). Changes can take a few minutes |
| "Access blocked: app is in testing" | Audience still in **Testing** | Publish the app (In production) |
| "Google sign-in failed" after picking an account | The server's client ID differs from the button's, or the server clock is off | Same ID in `.env`; `timedatectl` on the VPS |
| Popup closes and nothing happens | Browser blocks third-party popups / cookies | Try again, or use email + password; Safari needs popups allowed |

**Undo:** remove the `GOOGLE_CLIENT_ID` line and reload PM2, or just turn the switch off in Admin → Settings. Accounts already created with Google stay; they can add a password from **My account** or use **Forgot password**.

## 6. Later

- **New domain** (e.g. `quiz.landoclock.com`): add it to Authorised JavaScript origins **before** switching, or the button stops working there.
- **Logo** on Google's consent screen: upload it once the site is final; Google reviews the brand (a few days) and the button keeps working meanwhile.
