/**
 * Question-file parser (CSV or .dat; comma, semicolon or tab separated).
 * Ported from legacy/index.html so the browser preview and the server import
 * apply exactly the same rules.
 *
 * Columns: question, answer1, answer2, answer3, answer4, correct, time
 *  - header row optional (also accepts Kahoot's spreadsheet template headers)
 *  - correct = answer number 1–4, or the exact answer text
 *  - time    = seconds 5–120 (default 20)
 */
import Papa from "papaparse";
import { LIMITS } from "./constants.js";
import type { CreateQuizBody } from "./types.js";

export interface ParsedRow {
  /** 1-based line number in the file, for error messages. */
  line: number;
  text: string;
  options: string[];
  /** 0-based index into `options`, or -1 when invalid. */
  correctIndex: number;
  timeLimitSec: number;
  errors: string[];
}

export interface ParseResult {
  rows: ParsedRow[];
  hasHeader: boolean;
  validCount: number;
  errorCount: number;
}

type Col = "question" | "answer1" | "answer2" | "answer3" | "answer4" | "correct" | "time";
const COLS: Col[] = ["question", "answer1", "answer2", "answer3", "answer4", "correct", "time"];

/** Header matchers on the normalized header (lowercase, letters+digits only). Prefixes so
 *  long headers like Kahoot's "Time limit (sec) – 5, 10, 20…" still match. */
const answerCol = (n: number) => (h: string) =>
  h.startsWith(`answer${n}`) || h.startsWith(`option${n}`) || h === `a${n}`;
const HEADER_MATCH: Record<Col, (h: string) => boolean> = {
  question: (h) => h.startsWith("question"),
  answer1: answerCol(1),
  answer2: answerCol(2),
  answer3: answerCol(3),
  answer4: answerCol(4),
  correct: (h) => h.startsWith("correct") || h === "answer",
  time: (h) => h.startsWith("time") || h === "seconds" || h === "sec",
};

const normalizeHeader = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

export function parseQuestions(input: string): ParseResult {
  const text = input.replace(/^﻿/, "");
  const parsed = Papa.parse<string[]>(text, { skipEmptyLines: "greedy", delimiter: "" });
  let data = parsed.data.map((r) => r.map((c) => String(c ?? "").trim()));
  if (!data.length) return { rows: [], hasHeader: false, validCount: 0, errorCount: 0 };

  let idx: Record<Col, number> = Object.fromEntries(COLS.map((c, i) => [c, i])) as Record<Col, number>;
  const head = (data[0] ?? []).map(normalizeHeader);
  const hasHeader = head.some((h) => h.startsWith("question"));
  if (hasHeader) {
    idx = Object.fromEntries(
      COLS.map((c) => [c, head.findIndex(HEADER_MATCH[c])]),
    ) as Record<Col, number>;
    data = data.slice(1);
  }

  const rows = data.map((r, n): ParsedRow => {
    const get = (k: Col) => (idx[k] >= 0 ? (r[idx[k]] ?? "") : "");
    const raw = [get("answer1"), get("answer2"), get("answer3"), get("answer4")];
    const errors: string[] = [];

    const q = get("question");
    if (!q) errors.push("question is empty");
    else if (q.length > LIMITS.questionMax) errors.push(`question is over ${LIMITS.questionMax} characters`);

    if (!raw[0] || !raw[1]) errors.push("answer1 and answer2 are required");
    if (!raw[2] && raw[3]) errors.push("answer4 is filled but answer3 is empty");
    const options = raw.filter(Boolean);
    if (options.some((a) => a.length > LIMITS.answerMax))
      errors.push(`an answer is over ${LIMITS.answerMax} characters`);
    const lower = options.map((o) => o.toLowerCase());
    if (new Set(lower).size !== lower.length) errors.push("two answers are the same");

    const c = get("correct");
    let correctIndex = -1;
    if (/^\d+$/.test(c)) {
      const num = Number(c);
      correctIndex = num - 1;
      if (correctIndex < 0 || correctIndex >= options.length) {
        correctIndex = -1;
        errors.push(
          num >= 1 && num <= LIMITS.maxAnswers && options.length >= LIMITS.minAnswers
            ? `correct = ${c} but answer${c} is empty`
            : `correct must be a number from 1 to ${Math.max(options.length, LIMITS.minAnswers)}`,
        );
      }
    } else if (/^\d+(\s*[,;]\s*\d+)+$/.test(c)) {
      errors.push("only one correct answer per question is supported");
    } else if (c) {
      correctIndex = lower.indexOf(c.toLowerCase());
      if (correctIndex < 0) errors.push(`correct "${c}" doesn't match any answer`);
    } else {
      errors.push("correct is empty");
    }

    let timeLimitSec: number = LIMITS.defaultTimeSec;
    const t = get("time");
    if (t) {
      const v = Number(t);
      if (!Number.isFinite(v) || v < LIMITS.timeMinSec || v > LIMITS.timeMaxSec) {
        errors.push(`time must be ${LIMITS.timeMinSec}–${LIMITS.timeMaxSec} seconds`);
      } else timeLimitSec = Math.round(v);
    }

    return { line: n + (hasHeader ? 2 : 1), text: q, options, correctIndex, timeLimitSec, errors };
  });

  if (rows.length > LIMITS.maxQuestions) {
    rows.slice(LIMITS.maxQuestions).forEach((r) => r.errors.push(`a quiz can have at most ${LIMITS.maxQuestions} questions`));
  }

  const errorCount = rows.filter((r) => r.errors.length).length;
  return { rows, hasHeader, validCount: rows.length - errorCount, errorCount };
}

/** Turn a clean parse into the POST /api/quizzes body. Throws if any row has errors. */
export function toCreateQuizBody(title: string, result: ParseResult): CreateQuizBody {
  if (result.errorCount > 0) throw new Error(`${result.errorCount} rows still have errors`);
  return {
    title,
    questions: result.rows.map((r) => ({
      text: r.text,
      options: r.options,
      correctIndex: r.correctIndex,
      timeLimitSec: r.timeLimitSec,
    })),
  };
}

/** Rows of objects → CSV text (used for the results export). */
export function toCsv(rows: Array<Record<string, string | number | null | undefined>>): string {
  return Papa.unparse(rows, { newline: "\r\n" });
}

export const SAMPLE_CSV =`question,answer1,answer2,answer3,answer4,correct,time
What does AI stand for?,Advanced Information,Artificial Intelligence,Apple Internet,Automatic Internet,2,20
AI sometimes gives wrong answers that sound correct. What is this called?,Hallucination,Overfitting,Buffering,Phishing,1,20
Which of these is a large language model?,Excel,Claude,Photoshop,Zoom,2,15
"A prompt is…",A message you give to an AI,A computer virus,A type of keyboard,A charging cable,1,15
AI can read and understand images.,True,False,,,1,10
`;
