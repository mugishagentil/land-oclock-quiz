# AI Accelerator Quiz

A simple Kahoot-style quiz in one HTML file. Students open a link, type a nickname and answer timed multiple-choice questions. Each student gets the questions **and** the answer positions in a different random order. The design is in [PLAN.md](PLAN.md).

| File | What it is |
|---|---|
| `index.html` | The whole app: join page, admin (upload), student quiz, host leaderboard |
| `sample-questions.csv` | Example question file to copy |
| `database.rules.json` | Security rules to paste into Firebase |

## Pages
- `index.html#admin`: upload a CSV/.dat file and create a quiz
- `index.html#board=CODE`: host screen to project (link, QR code, live leaderboard, podium, close quiz, download results)
- `index.html#quiz=CODE`: the link students open
- `index.html`: join page where students type a code

## Try it now (demo mode)
With no Firebase settings, everything is saved in **this browser only**. Open the admin page, upload `sample-questions.csv` and create the quiz. Then open the student link in a few **tabs**; each tab acts as a different student.

Opening `index.html` by double-clicking may block some features. Serve the folder instead:

```bash
python3 -m http.server 8080
```

Then go to http://localhost:8080/#admin

## Go live for students (≈20 minutes, free)
1. Go to https://console.firebase.google.com, click **Add project** and give it any name. Google Analytics is not needed.
2. **Build → Authentication → Get started → Sign-in method → Anonymous → Enable.**
3. **Build → Realtime Database → Create database**. Choose a location, then **Start in locked mode**.
4. In the database's **Rules** tab, replace everything with the contents of `database.rules.json` and click **Publish**.
5. Open **Project settings (⚙) → General → Your apps → Web (`</>`)**, register an app, and copy the `firebaseConfig` object.
6. In `index.html`, replace `const FIREBASE_CONFIG = null;` with that object. Make sure it includes `databaseURL`.
7. Host the folder for free with **Netlify Drop** (drag the folder onto https://app.netlify.com/drop) or with **GitHub Pages**.
8. Open `https://<your-site>/#admin`, upload your questions and share the link or QR code from the host screen.

The Spark (free) plan easily covers a class: 100 people connected at once and 1 GB of storage.

## Question file
```csv
question,answer1,answer2,answer3,answer4,correct,time
What does AI stand for?,Advanced Information,Artificial Intelligence,Apple Internet,Automatic Internet,2,20
AI can read and understand images.,True,False,,,1,10
```
- `correct` is the answer **number** (1–4). The exact answer text also works.
- `time` is seconds, from 5 to 120. It defaults to 20.
- Leave `answer3` and `answer4` empty for 2-answer questions.
- Columns may be separated by commas, semicolons or tabs. This also works for `.dat` files.
- If a question contains a comma, put it in "double quotes".
- Kahoot's own spreadsheet template also imports, after you save it as CSV. It must have one correct answer per question.

## Scoring
A correct answer earns 500–1000 points; faster answers earn more. Each correct answer in a row adds a +100 streak bonus, up to +500. Wrong answers and timeouts earn 0.

## Known limits (fine for a fun quiz)
- The browser checks answers against hashes, so a technical student could still work them out in DevTools. Real protection would need server-side scoring.
- A student who clears their browser data, or switches to another browser, can join again under a new name.
- Only the browser that created a quiz can close it or reopen it.
