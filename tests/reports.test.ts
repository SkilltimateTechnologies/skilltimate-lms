import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
process.env.DATABASE_URL = "file::memory:?cache=shared";
delete process.env.TURSO_AUTH_TOKEN;
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
after(async () => {
  const { db } = await import("../src/db");
  db.$client.close();
});

test("Reports: Practice is one row per student and test, Exam results leave practice out, LMS filter", async () => {
  const { db, schema: s } = await import("../src/db");
  for (const file of ["0000_peaceful_scarecrow", "0001_account_phone", "0002_exam_audience", "0005_exam_schedule"])
    await db.$client.executeMultiple(readFileSync(`drizzle/${file}.sql`, "utf8"));
  const { studentReport } = await import("../src/services/reports");
  const users = [
    { id: "admin", role: "admin", banned: false },
    { id: "ana", role: "student", banned: false },
    { id: "bob", role: "student", banned: true },
  ];
  await db.insert(s.user).values(users.map((u) => ({ ...u, name: u.id, email: `${u.id}@example.invalid`, createdAt: new Date(), updatedAt: new Date() })));
  await db.insert(s.courses).values({ id: "c", slug: "c", title: "Course", certCode: "AI-901" });
  await db.insert(s.batches).values({ id: "b", name: "CSE - A" });
  await db.insert(s.batchMembers).values([{ id: "m1", batchId: "b", userId: "ana" }]);
  const exam = (id: string, mode: string) => ({ id, courseId: "c", title: id, certCode: "AI-901", mode, blueprint: [], passScaled: 700 });
  await db.insert(s.exams).values([exam("fixed", "exam"), exam("p1", "practice"), exam("p2", "practice")]);
  let n = 0;
  const attempt = (userId: string, examId: string, at: number, score: number | null, status = "submitted", preview = false) => ({
    id: `a${n++}`, userId, examId, status, startedAt: at - 1000, deadlineAt: at + 1000, submittedAt: score === null ? null : at,
    scaledScore: score, passed: score === null ? null : score >= 700,
    questionSet: preview ? [{ qid: "q", adminPreview: true }] : [{ qid: "q" }],
  });
  await db.insert(s.examAttempts).values([
    attempt("ana", "fixed", 100, 820),
    attempt("ana", "p1", 200, 900),
    attempt("ana", "p1", 300, 600),
    attempt("ana", "p1", 400, null, "in_progress"),
    attempt("ana", "p2", 250, 500),
    attempt("bob", "p1", 500, 650),
    attempt("bob", "p1", 600, 999, "submitted", true),
  ]);
  const admin = { id: "admin", role: "admin" };
  const none = { course: "", student: "", batch: "" };

  const exams = await studentReport(admin, "exams", none);
  assert.deepEqual(exams.map((r) => ("exam" in r ? r.exam : "")), ["fixed"]);

  const practice = await studentReport(admin, "practice", none);
  const row = (u: string, e: string) => practice.find((r) => r.userId === u && "exam" in r && r.exam === e) as Record<string, unknown>;
  assert.equal(practice.length, 3);
  assert.deepEqual(
    [row("ana", "p1").attempts, row("ana", "p1").best, row("ana", "p1").latest, row("ana", "p1").last],
    [2, 900, 600, 300],
  );
  assert.deepEqual([row("bob", "p1").attempts, row("bob", "p1").best], [1, 650]); // admin preview left out
  assert.equal(row("ana", "p2").pass, 700);
  assert.equal(practice[0].userId, "bob"); // newest first

  assert.deepEqual((await studentReport(admin, "practice", { ...none, lms: "off" })).map((r) => r.userId), ["bob"]);
  assert.equal((await studentReport(admin, "practice", { ...none, lms: "on" })).length, 2);
  assert.equal((await studentReport(admin, "practice", { ...none, batch: "b" })).length, 2);
  await assert.rejects(studentReport({ id: "ana", role: "student" }, "practice", none), { status: 403 });
});
