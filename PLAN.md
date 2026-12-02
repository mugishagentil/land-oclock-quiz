# AI Accelerator Quiz: Build Plan

A small, Kahoot-style quiz website for the **AI Accelerator** program. Students open one shared link, type a nickname, and answer fun multiple-choice questions that check theory. Each student gets the questions in a **different random order**, so they can't copy from the person next to them.

---

## 1. How Kahoot works (research summary)

Kahoot's support pages block automated reading (HTTP 403), and kahoot.it only renders with JavaScript. So this summary comes from Kahoot's widely documented behaviour and the two screenshots you shared.

### 1.1 Live game (the mode in your screenshots)
| Part | What happens |
|---|---|
| **Host screen** | The teacher projects the game. The top bar shows "Join at kahoot.it/408211" (the **game PIN**), the number of players, and the controls. |
| **Join** | Students go to kahoot.it on their phones, enter the PIN and then a **nickname**. They don't need an account. |
| **Question intro** | The question appears on the big screen with a counter like "3 / 10" before the answers open. |
| **Answer phase** | Up to 4 answers appear as **coloured tiles with shapes** (▲ ◆ ● ■). A countdown runs (the "8" in your screenshot) next to a live "Answers" counter. Phones show only the coloured shapes, so everyone has to watch the main screen. |
| **Scoring** | A correct answer earns up to ~1000 points, and faster answers earn more. Answer streaks give a bonus. A wrong answer or no answer earns 0. |
| **Between questions** | A bar chart shows how many students picked each answer, then a **leaderboard** of the top 5. |
| **End** | A **podium** for the top 3 and a results report for the host. |

**Weakness for your case:** everyone sees the **same question at the same moment**, so a student can watch a neighbour's choice.

### 1.2 Assigned / self-paced ("Challenge") mode
- The host shares a link or PIN with a deadline. Each student plays **at their own speed** on their own device.
- The question and answers show on the student's own screen, with no shared projector screen.
- The host watches a results report and can show a leaderboard.
- **This is the mode we copy.** It fits "share a link, everyone answers, nobody can copy".

### 1.3 Importing questions
Kahoot offers an Excel template with these columns:
`Question | Answer 1 | Answer 2 | Answer 3 | Answer 4 | Time limit (sec) | Correct answer(s)`
- 2 to 4 answers per question. Answers 3 and 4 are optional.
- The correct answer is written as a **number** (1–4). Several numbers can be given, comma-separated.
- The time limit is picked from fixed values (5, 10, 20, 30, 60, 90, 120, 240 seconds).
- Text has length limits: about 120 characters for a question and 75 for an answer.

### 1.4 Randomizing
Kahoot can shuffle **answer order** in some modes and plans. Shuffling **question order per player** is limited. Our version will do both for every student.

---

## 2. What we build (and what we leave out)

### In scope (v1)
1. **Admin page:** upload a CSV/.dat file, preview the questions, create a quiz, and get a shareable link.
2. **Student page:** open the link, enter a nickname, answer questions one at a time with a timer, and see their score at the end.
3. **Per-student randomization:** both question order and answer order.
4. **Live leaderboard:** the admin projects it while students play.
5. Kahoot look: 4 coloured shape tiles, a countdown, a "3 / 10" progress pill, and points by speed.

### Out of scope (keep it simple)
- No accounts or logins for students.
- No images or video in questions, no music, no polls or word clouds.
- No synced "everyone on question 3 now" live mode.
- No question editor inside the app. The CSV is the editor.

---

## 3. Architecture

```
┌────────────────────┐        ┌──────────────────────────┐
│  index.html        │  read  │  Firebase Realtime DB    │
│  (one static file) │◄──────►│  (free "Spark" plan)     │
│  admin + student   │  write │  quizzes / players       │
└────────────────────┘        └──────────────────────────┘
         ▲
         │ hosted free on GitHub Pages or Netlify
         │
   share link: https://<site>/index.html#quiz=K7P2QX
```

**Why a small database?** A plain HTML file can't see what other students' browsers are doing. To share a quiz by link and show a leaderboard, all students need one shared place to read and write. Firebase Realtime Database works directly from a static HTML page, costs nothing at class size, and needs no server code.

- **Single file:** `index.html` holds the HTML, CSS and JS. It loads two libraries from a CDN: Firebase and PapaParse (for CSV parsing).
- **Routing by URL hash:**
  - `index.html#admin`: upload a CSV and create a quiz
  - `index.html#quiz=K7P2QX`: student play
  - `index.html#board=K7P2QX`: leaderboard for the projector

*Alternative with no Firebase:* a Google Sheet plus a Google Apps Script web app as the backend. It's free and familiar, but slower (about 1 second per request) and fiddlier to deploy. Choose this only if you'd rather avoid Firebase.

---

## 4. Question file format

### 4.1 CSV (recommended)
The first row is a header. Columns are separated by commas, semicolons or tabs, and the app detects which one.

```csv
question,answer1,answer2,answer3,answer4,correct,time
What does AI stand for?,Advanced Information,Artificial Intelligence,Apple Internet,Automatic Internet,2,20
AI sometimes gives wrong answers that sound correct. What is this called?,Hallucination,Overfitting,Buffering,Phishing,1,20
Which of these is a large language model?,Excel,Claude,Photoshop,Zoom,2,15
```

| Column | Rule |
|---|---|
| `question` | Required. Up to 200 characters. Wrap it in "quotes" if it contains a comma. |
| `answer1`–`answer2` | Required. |
| `answer3`–`answer4` | Optional. Leave empty for a 2- or 3-answer question (for example True/False). |
| `correct` | Required. The number of the right answer (`1`–`4`). The app also accepts the exact answer text. |
| `time` | Optional. Seconds, default `20`, allowed range 5–120. |

### 4.2 `.dat` files
These are treated as the same delimited text with the same columns. If a `.dat` file has no header row, the app assumes the column order above.

### 4.3 Validation on upload
The admin sees a preview table. Rows with problems are shown in red with the reason, for example "correct = 3 but answer3 is empty". The admin can only create the quiz once every row is valid.

---

## 5. Data model (Firebase)

```json
quizzes/
  K7P2QX/
    title: "AI Accelerator – Week 3"
    createdAt: 1764583200000
    open: true
    questions: [ { q, answers: [..], time } ]
    key: [ "a1b2...", ... ]          // hashed correct answers (see §7)
players/
  K7P2QX/
    <playerId>/
      name: "Aline"
      order: [4,0,7,2,...]           // this student's question order
      current: 3
      score: 2450
      correct: 3
      finishedAt: null
      answers: { "4": {choice: 1, ms: 3200, ok: true} }
```

- The quiz code is 6 characters without look-alike letters (no O/0, I/1).
- `playerId` is a random ID kept in the browser's `localStorage`. A refresh resumes the same student, so they can't restart to improve their score.

---

## 6. Student flow & randomization

1. Open the link and enter a nickname. Names are unique per quiz; if one is taken, the app suggests "Aline 2".
2. Build this student's question order with a **Fisher–Yates shuffle** of the question indexes, and save it to `players/.../order`.
3. For each question, also shuffle the **answer order**. Keep each answer's original index so scoring still works.
4. Show the question, the "n / total" progress pill, the countdown and the 4 coloured shape tiles.
5. On tap, or when time runs out: mark the answer right or wrong, award points, and flash green or red for about 1.5 s with the correct answer. Then go to the next question.
6. At the end, show the score, the number correct out of the total, and the student's rank, which updates live.

**Scoring (Kahoot-like):**
```
points = correct ? round(1000 * (1 - (elapsedMs / timeMs) / 2)) : 0
```
A correct answer earns between 500 and 1000 points, more for faster answers. A streak bonus (+100 per consecutive correct answer, capped at +500) is optional and fun to add.

**Why students can't copy:** two students side by side will almost never be on the same question, and even when they are, the answers sit in different colours and positions. "Press the blue diamond" doesn't help anyone.

---

## 7. Cheating & honesty, kept simple
- **No correct answers in plain text on the page.** The admin page stores `sha256(quizCode + questionIndex + correctIndex)` in `key`. The student page hashes the chosen answer the same way and compares. A curious student can't just read the answers in DevTools.
  (A determined student could still brute-force 4 options per question. That's fine for a fun quiz; true protection needs server-side scoring, which is out of scope.)
- **One attempt per browser,** enforced by `localStorage` plus the saved `playerId`.
- **The timer runs from server time** (`firebase.database.ServerValue.TIMESTAMP`), so changing the phone clock does nothing.
- **The admin can close a quiz** (`open: false`), and late joiners then see "Quiz closed".
- **Firebase security rules:** anyone can read a quiz and create their own player record. A player can only write their own record, and score fields can only increase.

---

## 8. Admin & leaderboard screens

**Admin (`#admin`)**
- Upload the CSV/.dat file, see a preview table and a validation summary, enter a title, then click **Create quiz**.
- The page then shows the share link, a big code, a **QR code** (from a small QR library) and a **Copy link** button.
- The admin can download a sample CSV template.
- The admin can download results as a CSV with name, score, number correct, finish time, and the answer to every question.

**Leaderboard (`#board=CODE`), for the projector**
- Shows the join link and QR at the top, and a player count like Kahoot's "👤 0" badge.
- Shows a live top 10 that re-sorts with animation as scores change.
- Shows an "X of Y finished" counter.
- A **Show podium** button reveals 3rd, then 2nd, then 1st place.

---

## 9. Look & feel (Kahoot-inspired, our own branding)
- Answer tiles use 4 colours with matching shapes (▲ red/navy, ◆ blue, ● yellow/slate, ■ green/teal). Every tile has **both a colour and a shape**, so colour-blind students can tell them apart.
- The question sits in a white card at the top, with a round countdown badge and a progress pill.
- Use a bold rounded font (for example Montserrat from Google Fonts), large tap targets, and a mobile-first layout.
- A short sound on correct or wrong answers is optional, with a mute toggle.
- Use AI Accelerator colours and logo, **not** Kahoot's name or logo.

---

## 10. Build steps

| # | Step | Est. time |
|---|---|---|
| 1 | Create a Firebase project, enable Realtime Database, set security rules, and copy the config into `index.html`. | 30 min |
| 2 | Build the page skeleton with hash routing (`#admin`, `#quiz=`, `#board=`) and shared styles. | 1 h |
| 3 | Build the admin page: PapaParse upload, validation, preview, create quiz (code + hashed key), link/QR, sample CSV download. | 2–3 h |
| 4 | Build the student flow: nickname, shuffle, question screen, timer, scoring, feedback, final screen, resume on refresh. | 3–4 h |
| 5 | Build the leaderboard: live listener, sorting, podium, results CSV export. | 2 h |
| 6 | Test with 5–10 phones at once on one quiz. Check for different question orders, no restart, closing the quiz, and mobile layout. | 1 h |
| 7 | Deploy to GitHub Pages or Netlify (drag and drop), then share the link. | 15 min |

**Total: about 1–1.5 days for one developer.**

---

## 11. Acceptance checklist
- [ ] Uploading the 3-question sample CSV creates a quiz and shows a working link and QR code.
- [ ] A `.dat` file with tab separators imports correctly.
- [ ] Bad rows (missing answers, `correct` out of range) are flagged with clear reasons.
- [ ] Two phones on the same quiz get different question orders and different answer positions.
- [ ] A faster correct answer scores more than a slower one, and a wrong answer scores 0.
- [ ] Refreshing mid-quiz resumes at the same question with the same score.
- [ ] The leaderboard updates live without a refresh, and the podium works.
- [ ] Results download as CSV.
- [ ] Closing the quiz stops new joiners.
- [ ] Everything works on a 375 px-wide phone screen.

---

## 12. Possible later additions (not v1)
- An optional "live" mode where the host moves everyone to the next question together.
- Images in questions (an image URL column).
- Question banks: draw 10 random questions from a CSV of 50, so each student also gets a **different set**.
- Team mode.
