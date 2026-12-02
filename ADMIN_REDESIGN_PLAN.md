# Admin Redesign Plan: Game Style for Trainers

> **Status: done.** Steps R1–R8 are built. One addition beyond the plan: a red `danger` button style, used in the delete confirmation.

**Goal:** give the trainer side (`/admin/*`) the same look students see: the deep purple patterned background, white cards with small 4px corners, chunky "pressable" blocks with a darker bottom edge, bold Poppins, and coral, ink, amber and green from the Land O'clock palette. The whole product should feel like one game, not a portal plus a game.

**Scope:** visual and layout only. No API, database or behaviour changes, and every page keeps its current features. This is about **2 days of work** for one developer.

---

## 1. Where we are now

| Area | Student / projector (target look) | Admin (today) |
|---|---|---|
| Background | `.bg-game`: deep purple + faint shapes | `#F5F5F5` grey (portal) |
| Cards | `.game-card`: white, 4px corners, hard drop shadow | White, 24px corners, soft shadow |
| Buttons | `look="game"`: 4px corners, 3D bottom edge | Rounded pills |
| Navigation | n/a | Purple gradient sidebar (portal) |
| Typography | Poppins 700–800, big | Poppins 600–700, smaller |
| Colour roles | Coral = action, ink = strong, tiles in 4 colours | Coral buttons, purple links |

Everything needed is already in the code. The admin pages will reuse the game building blocks instead of adding new ones:
- **From `styles.css`:** `.bg-game`, `.game-card`, `.press-3d`, `--radius-game`, `--color-game-night`, `--color-game-deep`
- **From `components/game.tsx`:** `AnswerTile`, `Shape`, `Pill`, `JoinQr`, `Countdown`
- **From `components/ui.tsx`:** `Button look="game"`

---

## 2. Design rules for the admin side

1. **Background:** every admin page uses `.bg-game`, the same deep purple with shapes. Content sits on white `.game-card` panels, so long text and tables stay readable (dark text on white).
2. **Corners:** 4px everywhere (`--radius-game`). The only round things are pills, avatars and the timer.
3. **Depth:** clickable blocks use `.press-3d` (darker bottom edge that sinks when pressed). Static panels use the `.game-card` drop shadow. No soft blurry shadows.
4. **Colour roles:**
   - **Coral `#FF6033`:** the one main action on each screen (Create quiz, Copy link)
   - **Ink `#1E1E2C`:** strong secondary actions (Open host screen, Sign in), the top bar
   - **White blocks:** neutral actions (Download CSV, Cancel)
   - **Green `#16A34A` / Red `#EF4444`:** Open/Closed, correct/wrong, success/error only
   - **Amber `#D97706`:** warnings (rows that need fixing)
   - **Purple `#5A67BA`:** links and focus inside white cards
5. **Type:** Poppins. Page titles are 800 weight in white on the purple. Card titles are 800 in ink. Numbers (codes, scores, counts) are 800 with tabular figures. Body text is 500.
6. **Shapes as decoration:** use the ▲ ◆ ● ■ answer shapes for icons and empty states (for example, an empty quiz list shows the four shapes). This ties the admin side to the game.
7. **Accessibility stays:** visible focus rings, ≥ 44px tap targets, white text only on ink, coral, green or red backgrounds (all ≥ 3:1 for bold text), and `prefers-reduced-motion` respected.

---

## 3. Shared pieces to build first

| # | Piece | What it is | File |
|---|---|---|---|
| S1 | `GameAdminShell` | Replaces `AdminShell`. A full-height `.bg-game` page with a slim **ink top bar** (logo-on-dark left; nav as chunky tabs **Quizzes · New quiz · Join page**; avatar + Sign out right). On phones the nav becomes a row of tabs under the bar. **The purple sidebar goes away**, so the page looks like the game screens. | `components/ui.tsx` |
| S2 | `PageTitle` | Big white 800-weight title on the purple + an optional subtitle + an optional coral action on the right | `components/ui.tsx` |
| S3 | `GameCard` | React wrapper around `.game-card` with `padding` and `as` props, replacing `Card` on admin pages | `components/ui.tsx` |
| S4 | `GameField` | Text and password input: 2px border, 4px corners, ink focus border, bold text (same as the student nickname box) | `components/ui.tsx` |
| S5 | `StatusChip` | Square-ish chip, green Open / red Closed / grey Draft, white bold text | `pages/admin/QuizzesPage.tsx` → `ui.tsx` |
| S6 | `ShapeIcon` | Reuses `Shape` at icon size, coloured with the tile colours | `components/game.tsx` |
| S7 | `ScoreBar` | The host scoreboard bar (coral leader, white others) made reusable | `pages/HostPage.tsx` → `game.tsx` |

`Card`, `AdminShell` and pill buttons stay in the code until every page has moved over, then get removed (step R7).

---

## 4. Page by page

### 4.1 Sign in: `/admin/login`
- `.bg-game` full screen, logo-on-dark centred above (like the join page).
- A white `.game-card` (max 360px) with "Trainer sign in" (800 weight) and two `GameField`s.
- A **dark ink "Sign in"** game button, full width.
- Errors appear in a red block inside the card. The "Student? Join a quiz" link goes below the card in white.
- *Matches the student join screen, so it's one familiar pattern.*

### 4.2 Quiz list: `/admin`
- `PageTitle` "Your quizzes", with a coral **New quiz** game button.
- Each quiz is a **chunky white bar** (`press-3d`, full width), like a scoreboard row:
  `[◆ shape in tile colour] CODE (800, ink) · Title · StatusChip · 20 questions · 3 players · date →`
- The shape colour cycles through the 4 tile colours, so the list feels like answer tiles.
- **Empty state:** a white card with the four shapes in a row, "No quizzes yet" and a coral **Upload questions** button.
- **Phone:** the bars wrap to two lines (code + status on top; title and counts below).

### 4.3 New quiz: `/admin/quizzes/new`
- `PageTitle` "New quiz".
- **Step 1 card:** quiz title (`GameField`).
- **Step 2 card:** the upload area becomes a **big dashed block** with the four shapes, "Drop your CSV or .dat here" and a white **Choose file** game button. Dragging a file over it turns the border coral.
- **Preview card:**
  - A summary strip: a green "20 questions ready" or amber "2 rows need fixing" block.
  - Each question as a **mini question preview**: question text in bold, then its answers as small coloured `AnswerTile`s (size `sm`, not clickable), with the correct one marked ✓. Rows with errors get a red left edge and the reasons in red.
  - *Trainers see exactly what students will see, and it's easier to read than a table.*
- A sticky bottom bar with a coral **Create quiz** button (disabled until valid) and a white "Download sample CSV" button.

### 4.4 Quiz details: `/admin/quizzes/:id`
- **Lobby card**, the same as the projector screen's: "Join at <site> | Quiz code (huge) | QR".
- **Action row of game buttons:** coral **Copy link** · ink **Open host screen ↗** · white **Close quiz / Reopen quiz** · StatusChip.
- **Results:** a **Scoreboard** title chip (same as the projector), then `ScoreBar` rows (rank, nickname, correct x/y, status, score) with the leader in coral. A white **Download CSV** game button sits on the right of the title.
- **Questions:** one white card per question, showing:
  - the text (bold), the time limit as a pill, and the 4 answers as small tiles with ✓ on the right one
  - a **% correct** bar: thick (12px), square ends, green ≥ 50%, coral below 50%, and the average time as a pill
- **Danger zone:** a white card at the bottom with a red-outlined **Delete quiz** button and a confirm dialog.

### 4.5 Confirm dialog and toasts
- **Confirm dialog:** replace `window.confirm` with a `.game-card` modal on a dimmed purple backdrop: title, message, red **Delete** and white **Cancel** game buttons. Esc closes it, and focus is trapped inside.
- **Toasts:** ink blocks with 4px corners, white bold text and a coral left edge (red for errors).

---

## 5. Build steps

Each step is a small PR that leaves the app working.

| # | Step | Files | Est. |
|---|---|---|---|
| R1 | Shared pieces S1–S7. Add `GameAdminShell` next to the old shell. | `components/ui.tsx`, `components/game.tsx` | 3 h |
| R2 | Sign in page (4.1) | `pages/admin/LoginPage.tsx` | 1 h |
| R3 | Switch `AdminLayout` to `GameAdminShell`, then the quiz list (4.2) | `pages/admin/AdminLayout.tsx`, `QuizzesPage.tsx` | 2 h |
| R4 | New quiz page with the tile preview (4.3) | `pages/admin/NewQuizPage.tsx` | 3 h |
| R5 | Quiz details page (4.4), reusing the lobby card and `ScoreBar` from the host page | `pages/admin/QuizDetailPage.tsx`, `HostPage.tsx` | 3 h |
| R6 | Confirm dialog + toast restyle (4.5) | `components/toast.tsx`, new `components/confirm.tsx` | 1.5 h |
| R7 | Clean-up: remove the old `AdminShell`, `Card`, the pill-button look if unused, and `.bg-brand-gradient` / `.glass-active` if unused. Update the README screenshots. | `components/ui.tsx`, `styles.css` | 1 h |
| R8 | QA pass (§6) | — | 1.5 h |

**Total: about 16 hours (2 days).**

---

## 6. Done when
- [ ] Every `/admin` page uses the purple game background, `.game-card` panels and 4px corners. No 24px corners or pill buttons remain on admin pages.
- [ ] Each screen has one coral main action; the other buttons are ink or white game buttons.
- [ ] The quiz list, results and question stats use chunky bars and small answer tiles, like the student and projector screens.
- [ ] The CSV preview shows questions as tiles, with ✓ on the correct answer and errors in red.
- [ ] It works at 375px (phone), 768px (tablet) and 1366×650 (laptop) with no sideways scrolling, and the nav is usable on phones.
- [ ] Keyboard: every action is reachable with Tab, focus rings are visible, and the dialog traps focus and closes on Esc.
- [ ] Contrast: body text on white is ≥ 4.5:1, and white bold text on coloured blocks is ≥ 3:1.
- [ ] `npm run typecheck`, `npm test` and `npm run build` pass; there are no console errors on any admin page.

---

## 7. Decided, but easy to change
- **The purple sidebar is removed** in favour of an ink top bar, so admin and game pages look the same. If you'd rather keep a sidebar for when more admin pages arrive (cohorts, question banks), make it ink `#1E1E2C` with chunky white tabs instead of the portal gradient.
- **The admin side stops matching the Land O'clock Portal** and matches the quiz game instead. The colours, logo and font stay the same, so it still clearly belongs to Land O'clock.
