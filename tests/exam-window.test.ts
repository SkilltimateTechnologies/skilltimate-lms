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
const learner = { id: "student" },
  other = { id: "other" };
before(async () => {
  ({ db, schema: s } = await import("@/db"));
  await db.$client.executeMultiple(
    readFileSync("drizzle/0000_peaceful_scarecrow.sql", "utf8"),
  );
  await db.$client.executeMultiple(
    readFileSync("drizzle/0002_exam_audience.sql", "utf8"),
  );
  const { examScheduleReady } = await import("@/services/exam-ready");
  assert.equal(await examScheduleReady(), false);
  await db.$client.executeMultiple(
    readFileSync("drizzle/0005_exam_schedule.sql", "utf8"),
  );
  assert.equal(await examScheduleReady(), true);
  api = await import("@/services/exams");
  await db.insert(s.user).values(
    [learner, other, { id: "staff" }].map(({ id }) => ({
      id,
      role: id === "staff" ? "admin" : "student",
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
  await db.insert(s.accessGrants).values({
    id: "grant",
    courseId: "c",
    userId: learner.id,
    source: "admin",
  });
  await db
    .insert(s.questionPools)
    .values({ id: "pool", title: "Topic", domainCode: "D", certCode: "C" });
  await db.insert(s.questions).values({
    id: "q",
    poolId: "pool",
    type: "true_false",
    stemMd: "True?",
    options: { answer: "hidden" },
    answer: { value: false },
    explanationMd: "hidden",
  });
});
after(() => db.$client.close());
const admin = { id: "staff", role: "admin" };
const base = {
  title: "Session",
  mode: "simulation",
  courseId: "c",
  certCode: "C",
  audience: "everyone",
  status: "published",
  durationMinutes: 10,
  blueprint: [{ poolId: "pool", count: 1 }],
};
test("a published paper must have a real schedule, including practice", async () => {
  const { upsertExam } = await import("@/services/studio");
  for (const mode of ["practice", "simulation"])
    await assert.rejects(upsertExam(admin, { ...base, mode }), { status: 422 });
});

test("shared cutoff, no early start, no restart and deadline auto-score", async (t) => {
  const { upsertExam } = await import("@/services/studio");
  const startsAt = Math.ceil(Date.now() / 60000) * 60000 + 60000,
    endsAt = startsAt + 600000;
  let now = startsAt - 1;
  t.mock.method(Date, "now", () => now);
  const input = { ...base, startsAt, endsAt };
  await assert.rejects(upsertExam(admin, { ...input, endsAt: startsAt }), {
    status: 422,
  });
  const { id } = await upsertExam(admin, input);
  await assert.rejects(api.startAttempt(learner, id), { status: 409 });
  now = startsAt;
  const { attemptId } = await api.startAttempt(learner, id);
  await assert.rejects(
    upsertExam(admin, {
      ...input,
      id,
      startsAt: startsAt + 60000,
      endsAt: endsAt + 60000,
    }),
    { status: 422 },
  );
  now = endsAt - 120000;
  const late = await api.startAttempt(other, id);
  assert.equal(
    (await api.getRunnerState(other, late.attemptId)).attempt.deadlineAt,
    endsAt,
  );
  await api.saveResponse(other, late.attemptId, "q", { value: false });
  await api.submitAttempt(learner, attemptId);
  await assert.rejects(api.startAttempt(learner, id), { status: 409 });
  assert.equal((await api.getResult(learner, attemptId)).review.length, 0);
  now = endsAt;
  await assert.rejects(
    api.saveResponse(other, late.attemptId, "q", { value: true }),
    { status: 409 },
  );
  await assert.rejects(api.startAttempt(other, id), { status: 409 });
  await api.sweepOverdue();
  const result = await api.getResult(other, late.attemptId);
  assert.equal(result.attempt.submittedAt, endsAt);
  assert.equal(result.attempt.scaledScore, 1000);
  assert.equal((await api.getResult(learner, attemptId)).review.length, 1);
  assert.equal(await api.hasScheduledExam(learner), false);
});
test("admin roster separates browser, secure activity, stale signals and completed attempts", async (t) => {
  const { monitor, markPresence } = await import("@/services/monitor");
  const { upsertExam } = await import("@/services/studio");
  const startsAt = Math.floor(Date.now() / 60000) * 60000;
  let now = startsAt + 20000;
  t.mock.method(Date, "now", () => now);
  const { id } = await upsertExam(admin, {
    ...base,
    startsAt,
    endsAt: startsAt + 600000,
  });
  await assert.rejects(monitor({ ...learner, role: "student" }, id), {
    status: 403,
  });
  await assert.rejects(monitor({ ...admin, role: "instructor" }, id), {
    status: 403,
  });
  await db.insert(s.session).values(
    ["lms", "client"].map((key) => ({
      id: key,
      token: key,
      userId: learner.id,
      expiresAt: new Date(now + 900000),
      createdAt: new Date(now),
      updatedAt: new Date(now),
    })),
  );
  await markPresence("lms", false);
  const row = async () =>
    (await monitor(admin, id)).rows.find((r) => r.id === learner.id)!;
  assert.equal((await row()).connection, "LMS");
  assert.equal((await row()).state, "Not started");
  const { attemptId } = await api.startAttempt(learner, id);
  await markPresence("client", true);
  await api.saveResponse(learner, attemptId, "q", { value: true });
  const snapshot = await monitor(admin, id);
  assert.equal(snapshot.rows.length, 2);
  assert.equal((await row()).answered, 1);
  assert.equal((await row()).state, "Writing");
  assert.doesNotMatch(
    JSON.stringify(snapshot),
    /token|questionSet|hidden|response|@example/,
  );
  now += 61000;
  await markPresence("lms", false);
  assert.equal((await row()).connection, "LMS");
  assert.equal((await row()).state, "Disconnected");
  now += 180000;
  await api.submitAttempt(learner, attemptId);
  assert.equal((await row()).state, "Submitted");
  assert.equal((await row()).connection, "Offline");
  const course = await upsertExam(admin, {
    ...base,
    startsAt,
    endsAt: startsAt + 600000,
    audience: "course",
  });
  assert.deepEqual(
    (await monitor(admin, course.id)).rows.map((r) => r.id),
    [learner.id],
  );
});
test("desktop shows the name with the countdown, then Start only in the window", async (t) => {
  const { upsertExam } = await import("@/services/studio");
  const startsAt = Math.ceil(Date.now() / 60000) * 60000 + 3600000,
    endsAt = startsAt + 600000;
  let now = startsAt - 1;
  t.mock.method(Date, "now", () => now);
  const { id } = await upsertExam(admin, {
    ...base,
    title: "New scheduled exam",
    startsAt,
    endsAt,
    mode: undefined,
  });
  const waiting = await api.examLobby(learner);
  assert.deepEqual(waiting, {
    now,
    next: { title: "New scheduled exam", startsAt },
    open: [],
  });
  now = startsAt;
  assert.deepEqual((await api.examLobby(learner)).open, [
    { id, title: "New scheduled exam", endsAt },
  ]);
  now = endsAt;
  assert.deepEqual(await api.examLobby(learner), { now, next: null, open: [] });
});
test("all-students activity includes unassigned students and the right batch", async () => {
  const { monitor } = await import("@/services/monitor");
  await db.insert(s.batches).values({ id: "d", name: "Section D" });
  await db
    .insert(s.batchMembers)
    .values({ id: "member", batchId: "d", userId: learner.id });
  const all = await monitor(admin, "all");
  assert.equal(all.rows.length, 2);
  assert.equal(all.rows.find((r) => r.id === learner.id)?.batch, "Section D");
  assert.equal(all.rows.find((r) => r.id === other.id)?.batch, null);
});
