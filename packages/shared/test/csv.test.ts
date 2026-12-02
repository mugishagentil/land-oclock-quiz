import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createQuizBodySchema, parseQuestions, SAMPLE_CSV, toCreateQuizBody } from "../src/index.js";

const sample = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../../samples/${name}`, import.meta.url)), "utf8");

describe("parseQuestions", () => {
  it("parses the 20-question AI Accelerator file with no errors", () => {
    const r = parseQuestions(sample("ai-accelerator-questions.csv"));
    expect(r.hasHeader).toBe(true);
    expect(r.rows).toHaveLength(20);
    expect(r.errorCount).toBe(0);
    expect(r.rows[0]).toMatchObject({
      line: 2,
      text: "What does AI stand for?",
      correctIndex: 1,
      timeLimitSec: 15,
    });
    // quoted cell containing commas
    expect(r.rows[5]!.text).toContain("doesn't exist");
    // True/False question has 2 options
    expect(r.rows[19]!.options).toEqual(["True", "False"]);
  });

  it("output passes the API create-quiz schema", () => {
    const body = toCreateQuizBody("Week 3", parseQuestions(sample("ai-accelerator-questions.csv")));
    expect(createQuizBodySchema.safeParse(body).success).toBe(true);
  });

  it("accepts tab- and semicolon-separated .dat files", () => {
    const tab = parseQuestions(SAMPLE_CSV.replace(/,/g, "\t"));
    const semi = parseQuestions(SAMPLE_CSV.replace(/,/g, ";"));
    expect(tab.validCount).toBe(5);
    expect(semi.validCount).toBe(5);
  });

  it("works without a header row (positional columns)", () => {
    const r = parseQuestions("Is AI cool?,Yes,No,,,1,10\n");
    expect(r.hasHeader).toBe(false);
    expect(r.rows[0]).toMatchObject({ line: 1, options: ["Yes", "No"], correctIndex: 0, timeLimitSec: 10 });
  });

  it("accepts the correct answer as text and defaults the time", () => {
    const r = parseQuestions("question,answer1,answer2,correct\nPick B,A,B,b\n");
    expect(r.rows[0]).toMatchObject({ correctIndex: 1, timeLimitSec: 20, errors: [] });
  });

  it("reads Kahoot's spreadsheet template headers", () => {
    const r = parseQuestions(
      "Question - max 120 characters,Answer 1 - max 75 characters,Answer 2 - max 75 characters,Answer 3 - max 75 characters,Answer 4 - max 75 characters,Time limit (sec) – 5、10、20、30、60、90、120、240 sec,Correct answer(s) - choose at least one\nQ?,A,B,C,D,30,3\n",
    );
    expect(r.rows[0]).toMatchObject({ correctIndex: 2, timeLimitSec: 30, errors: [] });
  });

  it("flags every kind of bad row with a clear reason", () => {
    const r = parseQuestions(
      [
        "question,answer1,answer2,answer3,answer4,correct,time",
        ",A,B,,,1,20", // empty question
        "Q,A,,,,1,20", // missing answer2
        "Q,A,B,,D,1,20", // gap
        "Q,A,B,,,3,20", // correct points to empty
        "Q,A,B,,,1;2,20", // multiple correct
        "Q,A,B,,,Z,20", // text not matching
        "Q,A,B,,,1,999", // bad time
        "Q,A,a,,,1,20", // duplicate answers
        "Q,A,B,,,,20", // correct empty
      ].join("\n"),
    );
    const errs = r.rows.map((x) => x.errors.join("; "));
    expect(r.errorCount).toBe(9);
    expect(errs[0]).toMatch(/question is empty/);
    expect(errs[1]).toMatch(/answer1 and answer2 are required/);
    expect(errs[2]).toMatch(/answer4 is filled but answer3 is empty/);
    expect(errs[3]).toMatch(/correct = 3 but answer3 is empty/);
    expect(errs[4]).toMatch(/only one correct answer/);
    expect(errs[5]).toMatch(/doesn't match any answer/);
    expect(errs[6]).toMatch(/time must be 5–120/);
    expect(errs[7]).toMatch(/two answers are the same/);
    expect(errs[8]).toMatch(/correct is empty/);
    expect(() => toCreateQuizBody("x", r)).toThrow();
  });

  it("strips a UTF-8 BOM (Excel exports)", () => {
    const r = parseQuestions("﻿" + SAMPLE_CSV);
    expect(r.hasHeader).toBe(true);
    expect(r.validCount).toBe(5);
  });
});
