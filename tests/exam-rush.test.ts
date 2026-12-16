import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";

process.env.DATABASE_URL = "file::memory:?cache=shared";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
process.env.BETTER_AUTH_URL = "http://localhost:3000";
delete process.env.TURSO_AUTH_TOKEN;
let api: typeof import("@/services/exams");
let db: typeof import("@/db").db;
let s: typeof import("@/db").schema;
const students = Array.from({ length: 40 }, (_, i) => ({ id: `rush-${i}` }));
const questionIds = Array.from({ length: 10 }, (_, i) => `rq-${i}`);
const startsAt = Math.floor(Date.now() / 60000) * 60000;
const endsAt = startsAt + 45 * 60000;
before(async () => {
  ({ db, schema: s } = await import("@/db"));
  for (const file of [
    "0000_peaceful_scarecrow",
    "0002_exam_audience",
    "0005_exam_schedule",
  ])
    await db.$client.executeMultiple(
      readFileSync(`drizzle/${file}.sql`, "utf8"),
    );
  api = await import("@/services/exams");
  await db.insert(s.user).values(
    students.map(({ id }) => ({
      id,
      name: id,
      email: `${id}@example.test`,
      createdAt: new Date(),
      updatedAt: new Date(),
    })),
  );
  await db.insert(s.courses).values({
    id: "c",
    slug: "course",
    certCode: "C",
    title: "Course",
    status: "published",
  });
  await db
    .insert(s.questionPools)
    .values({ id: "pool", title: "Topic", domainCode: "D", certCode: "C" });
  await db.insert(s.questions).values(
    questionIds.map((id) => ({
      id,
      poolId: "pool",
      type: "true_false",
      stemMd: "True?",
      options: {},
      answer: { value: true },
    })),
  );
  await db.insert(s.exams).values({
    id: "rush",
    title: "Whole class",
    mode: "simulation",
    courseId: "c",
    certCode: "C",
    audience: "everyone",
    status: "published",
    startsAt,
    endsAt,
    shuffleQuestions: true,
    blueprint: [{ poolId: "pool", count: questionIds.length, questionIds }],
  });
});
after(() => db?.$client.close());

test("a class starting together gets one paper each from a single write, never an open transaction", async (t) => {
  const transaction = t.mock.method(db.$client, "transaction");
  // Every student presses Start three times at once: a double click plus a retry.
  const started = await Promise.all(
    students.map((student) =>
      Promise.all([1, 2, 3].map(() => api.startAttempt(student, "rush"))),
    ),
  );
  assert.equal(
    transaction.mock.callCount(),
    0,
    "a start must not hold a transaction open across round trips",
  );
  for (const mine of started) {
    assert.equal(new Set(mine.map((r) => r.attemptId)).size, 1);
    assert.equal(mine.filter((r) => !r.resumed).length, 1);
  }
  const attempts = await db.query.examAttempts.findMany();
  assert.equal(attempts.length, students.length);
  assert.equal(new Set(attempts.map((a) => a.userId)).size, students.length);
  const responses = await db.query.attemptResponses.findMany();
  assert.equal(responses.length, students.length * questionIds.length);
  const orders = attempts.map((a) => a.questionSet.map((q) => q.qid).join());
  for (const attempt of attempts) {
    assert.deepEqual(
      attempt.questionSet.map((q) => q.qid).sort(),
      [...questionIds].sort(),
    );
    assert.equal(attempt.deadlineAt, endsAt);
    assert.equal(attempt.status, "in_progress");
    const mine = responses.filter((r) => r.attemptId === attempt.id);
    assert.deepEqual(
      mine.sort((a, b) => a.position - b.position).map((r) => r.questionId),
      attempt.questionSet.map((q) => q.qid),
    );
  }
  assert.equal(
    new Set(orders).size,
    students.length,
    "students who start in the same instant still get different question orders",
  );
  // The runner opens the paper it just created.
  const state = await api.getRunnerState(students[0], started[0][0].attemptId);
  assert.equal(state.questions.length, questionIds.length);
});

test("when time runs out for everyone, each paper is graded once in a single write", async (t) => {
  const attempts = await db.query.examAttempts.findMany();
  const idOf = new Map(attempts.map((a) => [a.userId, a.id]));
  // Half the class answered the first question correctly.
  await Promise.all(
    students.map((student, i) =>
      i % 2
        ? null
        : api.saveResponse(student, idOf.get(student.id)!, questionIds[0], {
            value: true,
          }),
    ),
  );
  await db.update(s.examAttempts).set({ deadlineAt: Date.now() - 2000 });
  await assert.rejects(
    api.saveResponse(students[1], idOf.get(students[1].id)!, questionIds[0], {
      value: true,
    }),
    { status: 409 },
  );
  const transaction = t.mock.method(db.$client, "transaction");
  // Every client submits at the deadline, some twice, while the server's own sweep runs.
  const results = await Promise.all([
    ...students.map((student) =>
      api.submitAttempt(student, idOf.get(student.id)!),
    ),
    ...students.map((student) =>
      api.submitAttempt(student, idOf.get(student.id)!),
    ),
    api.sweepOverdue(),
  ]);
  assert.equal(transaction.mock.callCount(), 0);
  for (const result of results.slice(0, -1))
    assert.deepEqual(
      [
        (result as { scaled: unknown }).scaled,
        (result as { passed: unknown }).passed,
      ],
      [null, null],
      "no score reaches a student while the window is open",
    );
  const graded = await db.query.examAttempts.findMany();
  assert.deepEqual(
    [...new Set(graded.map((a) => a.status))],
    ["auto_submitted"],
  );
  for (const attempt of graded) {
    const answered = students.findIndex((x) => x.id === attempt.userId) % 2 === 0;
    assert.equal(attempt.scaledScore, answered ? 100 : 0);
    assert.equal(attempt.rawScore, answered ? 1 : 0);
    assert.equal(attempt.submittedAt, attempt.deadlineAt);
  }
  // Racing graders must not count an attempt twice in the item statistics.
  for (const question of await db.query.questions.findMany())
    assert.deepEqual(question.stats, {
      attempts: students.length,
      correct: question.id === questionIds[0] ? students.length / 2 : 0,
    });
  const marked = await db.query.attemptResponses.findMany({
    where: eq(s.attemptResponses.isCorrect, true),
  });
  assert.equal(marked.length, students.length / 2);
  await assert.rejects(api.startAttempt(students[0], "rush"), { status: 409 });
});
