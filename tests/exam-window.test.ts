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
test("fixed-time exams cannot publish without a schedule", async () => {
  const { upsertExam } = await import("@/services/studio");
  for (const mode of ["exam", "simulation"])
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
  const { markExamPresence } = await import("@/services/monitor");
  await markExamPresence(
    "client",
    { ...learner, role: "student" },
    { id: attemptId, opened: true },
  );
  const heartbeat = await db.query.activityLog.findFirst({
    where: eq(s.activityLog.id, "paper:" + attemptId),
  });
  assert.equal(heartbeat?.action, "here");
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
    practice: [],
    blockedUntil: null,
    open: [],
  });
  now = startsAt;
  assert.deepEqual((await api.examLobby(learner)).open, [
    { id, title: "New scheduled exam", endsAt },
  ]);
  now = endsAt;
  assert.deepEqual(await api.examLobby(learner), {
    now,
    next: null,
    open: [],
    practice: [],
    blockedUntil: null,
  });
});
test("monitor only lists live exams and assigned students, including at both boundaries", async (t) => {
  const { monitor } = await import("@/services/monitor");
  const { upsertExam } = await import("@/services/studio");
  const startsAt = Math.ceil(Date.now() / 60000) * 60000 + 86400000,
    endsAt = startsAt + 600000;
  let now = startsAt - 1;
  t.mock.method(Date, "now", () => now);
  await db.insert(s.batches).values({ id: "d", name: "Section D" });
  await db
    .insert(s.batchMembers)
    .values({ id: "member", batchId: "d", userId: learner.id });
  const { id } = await upsertExam(admin, {
    ...base,
    audience: "batch",
    batchId: "d",
    startsAt,
    endsAt,
  });
  const empty = async (requested?: string) =>
    assert.deepEqual(await monitor(admin, requested), {
      now,
      exam: null,
      exams: [],
      rows: [],
    });
  await empty();
  await empty(id);
  await empty("all");
  now = startsAt;
  for (const requested of [undefined, id, "all"]) {
    const snapshot = await monitor(admin, requested);
    assert.deepEqual(
      snapshot.exams.map((e) => e.id),
      [id],
    );
    assert.deepEqual(
      snapshot.rows.map((r) => [r.id, r.batch]),
      [[learner.id, "Section D"]],
    );
  }
  const second = await upsertExam(admin, {
    ...base,
    startsAt: startsAt + 60000,
    endsAt: endsAt + 60000,
  });
  now = endsAt - 1;
  assert.equal((await monitor(admin, id)).rows.length, 1);
  assert.equal((await monitor(admin, second.id)).rows.length, 2);
  now = endsAt;
  const next = await monitor(admin, id);
  assert.deepEqual(
    next.exams.map((e) => e.id),
    [second.id],
  );
  assert.equal(next.exam?.id, second.id);
  now += 60000;
  await empty();
  await empty(second.id);
});
test("practice starts a personal timer, resumes, scores and allows unlimited fresh attempts outside Live Monitor", async (t) => {
  const { upsertExam } = await import("@/services/studio");
  const { monitor } = await import("@/services/monitor");
  let now = Math.ceil(Date.now() / 60000) * 60000 + 2 * 86400000;
  t.mock.method(Date, "now", () => now);
  const paper = {
    ...base,
    title: "Cloud review",
    mode: "practice",
    durationMinutes: 10,
    audience: "course",
  };
  const { id } = await upsertExam(admin, paper);
  await assert.rejects(upsertExam(admin, { ...paper, durationMinutes: 0 }), {
    status: 422,
  });
  await assert.rejects(api.startAttempt(other, id), { status: 404 });
  assert.equal((await api.examLobby(other)).practice.length, 0);
  assert.equal((await api.examLobby(learner)).practice[0].durationMinutes, 10);
  assert.equal((await monitor(admin)).rows.length, 0);
  now += 123456;
  const ids = new Set<string>();
  for (let n = 1; n <= 3; n++) {
    const { attemptId } = await api.startAttempt(learner, id, true);
    ids.add(attemptId);
    const end = now + 600000;
    assert.equal(
      (await api.getRunnerState(learner, attemptId)).attempt.deadlineAt,
      end,
    );
    if (n !== 1) now += 90000;
    assert.equal(
      (await api.startAttempt(learner, id, true)).attemptId,
      attemptId,
    );
    assert.equal(
      (await api.getRunnerState(learner, attemptId)).attempt.deadlineAt,
      end,
    );
    await api.saveResponse(learner, attemptId, "q", { value: n === 1 });
    await assert.rejects(api.getResult(learner, attemptId), { status: 409 });
    if (n === 2) {
      now = end;
      await api.sweepOverdue();
    } else {
      await api.submitAttempt(learner, attemptId);
    }
    const result = await api.getResult(learner, attemptId);
    if (n === 1) assert.equal(result.attempt.submittedAt, end - 600000);
    assert.equal(result.attempt.scaledScore, n === 1 ? 0 : 1000);
    assert.equal(result.review[0].explanationMd, "hidden");
    assert.equal(result.trend.length, n);
    assert.equal((await api.examLobby(learner)).practice[0].id, id);
    now += 12000;
  }
  assert.equal(ids.size, 3);
  assert.equal(
    (await api.listMyResults(learner)).filter((x) => x.title === paper.title)
      .length,
    3,
  );
  await assert.rejects(
    upsertExam(admin, {
      ...paper,
      id,
      mode: "exam",
      startsAt: now,
      endsAt: now + 600000,
    }),
    { status: 422 },
  );
  assert.deepEqual((await monitor(admin, id)).rows, []);
});
test("assigned schedule blocks practice through early submission, but not for other batches", async (t) => {
  const { upsertExam } = await import("@/services/studio");
  const { monitor } = await import("@/services/monitor");
  const startsAt = Math.ceil(Date.now() / 60000) * 60000 + 4 * 86400000,
    endsAt = startsAt + 600000;
  let now = startsAt - 60000;
  t.mock.method(Date, "now", () => now);
  const { id: p } = await upsertExam(admin, {
    ...base,
    title: "Revision",
    mode: "practice",
    durationMinutes: 20,
  });
  const { attemptId: ongoing } = await api.startAttempt(learner, p, true);
  await db.insert(s.batches).values({ id: "examGroup", name: "Assigned" });
  await db
    .insert(s.batchMembers)
    .values({ id: "examMember", batchId: "examGroup", userId: learner.id });
  const { id: final } = await upsertExam(admin, {
    ...base,
    title: "Final",
    mode: "exam",
    startsAt,
    endsAt,
    audience: "batch",
    batchId: "examGroup",
  });
  const waiting = await api.examLobby(learner);
  assert.equal(waiting.next?.title, "Final");
  assert.deepEqual(waiting.practice, []);
  assert.equal(await api.activePaper(learner), undefined);
  await assert.rejects(api.getRunnerState(learner, ongoing), { status: 423 });
  await assert.rejects(
    api.saveResponse(learner, ongoing, "q", { value: false }),
    { status: 423 },
  );
  await assert.rejects(api.startAttempt(learner, p, true), { status: 409 });
  assert.ok((await api.examLobby(other)).practice.some((e) => e.id === p));
  await api.startAttempt(other, p, true);
  now = startsAt;
  assert.deepEqual((await api.examLobby(learner)).practice, []);
  const { attemptId } = await api.startAttempt(learner, final, true);
  assert.notEqual(attemptId, ongoing);
  assert.deepEqual(
    (await monitor(admin)).exams.map((x) => x.id),
    [final],
  );
  now += 180000;
  await api.submitAttempt(learner, attemptId);
  const submitted = await api.examLobby(learner);
  assert.deepEqual(submitted.open, []);
  assert.deepEqual(submitted.practice, []);
  assert.equal(submitted.blockedUntil, endsAt);
  await assert.rejects(api.startAttempt(learner, p, true), { status: 409 });
  now = endsAt;
  assert.equal((await api.startAttempt(learner, p, true)).attemptId, ongoing);
  assert.equal(
    (await api.getRunnerState(learner, ongoing)).attempt.deadlineAt,
    startsAt - 60000 + 1200000,
  );
});
test("Exam activity: owner only, dedupe, report network gaps and preserve the timeline after cutoff", async (t) => {
  const { upsertExam } = await import("@/services/studio");
  const { monitor } = await import("@/services/monitor");
  const { recordSignal, activityFor } =
    await import("@/services/exam-activity");
  let now = Math.ceil(Date.now() / 60000) * 60000 + 10 * 86400000;
  t.mock.method(Date, "now", () => now);
  const { id } = await upsertExam(admin, {
    ...base,
    startsAt: now,
    endsAt: now + 600000,
  });
  const { attemptId } = await api.startAttempt(learner, id);
  const student = { ...learner, role: "student" };
  const log = () => activityFor(admin, attemptId);
  const row = async () =>
    (await monitor(admin, id)).rows.find((r) => r.id === student.id)!;
  await assert.rejects(activityFor(student, attemptId), { status: 403 });
  await assert.rejects(recordSignal(student, attemptId, "submitted"), {
    status: 422,
  });
  await recordSignal({ ...other, role: "student" }, attemptId, "away");
  assert.deepEqual(
    (await log()).map((e) => e.kind),
    ["started"],
  );
  await recordSignal(student, attemptId, "here");
  now += 5000;
  await recordSignal(student, attemptId, "away");
  now += 500;
  await recordSignal(student, attemptId, "away");
  assert.equal((await row()).alert, "away");
  now += 4000;
  await recordSignal(student, attemptId, "here");
  assert.equal((await row()).alert, null);
  now += 61000;
  assert.equal((await row()).alert, "missing");
  await recordSignal(student, attemptId, "here");
  now += 3000;
  await recordSignal(student, attemptId, "offline");
  assert.equal((await row()).alert, "offline");
  now += 5000;
  await recordSignal(student, attemptId, "here");
  now += 5000;
  await recordSignal(student, attemptId, "left");
  now += 2000;
  await recordSignal(student, attemptId, "here");
  assert.deepEqual(
    (await log()).map((e) => e.kind),
    [
      "started",
      "away",
      "rejoined",
      "missing",
      "restored",
      "offline",
      "restored",
      "left",
      "rejoined",
    ],
  );
  now += 120000;
  await api.submitAttempt(learner, attemptId);
  await recordSignal(student, attemptId, "left");
  assert.equal((await row()).alert, null);
  assert.equal((await log()).at(-1)?.kind, "submitted");
  const late = await api.startAttempt(other, id);
  now += 600000;
  await api.submitAttempt(other, late.attemptId);
  assert.equal(
    (await activityFor(admin, late.attemptId)).at(-1)?.kind,
    "auto_submitted",
  );
  assert.equal((await log()).at(-1)?.kind, "submitted");
  assert.doesNotMatch(
    JSON.stringify(await log()),
    /answer|token|response|question|score/,
  );
});
test("Fixed draft retains its IST schedule when an editor omits both timestamps", async () => {
  const { upsertExam } = await import("@/services/studio");
  const { fromIST, istField } = await import("@/lib/exam-time");
  const startsAt = fromIST("2032-12-16T14:30")!,
    endsAt = fromIST("2032-12-16T15:30")!;
  const data = { ...base, status: "draft", durationMinutes: 60 };
  const { id } = await upsertExam(admin, { ...data, startsAt, endsAt });
  await upsertExam(admin, { ...data, id, title: "Renamed" });
  const row = await db.query.exams.findFirst({ where: eq(s.exams.id, id) });
  assert.equal(istField(row?.startsAt), "2032-12-16T14:30");
  assert.equal(istField(row?.endsAt), "2032-12-16T15:30");
  assert.equal(row?.status, "draft");
});

test("Multiple batches share one fixed paper; roster and starts follow reassignment", async (t) => {
  const { upsertExam } = await import("@/services/studio");
  const { monitor } = await import("@/services/monitor");
  const startsAt = Math.ceil(Date.now() / 60000) * 60000 + 16 * 86400000;
  t.mock.method(Date, "now", () => startsAt + 1000);
  await db.insert(s.batches).values([
    { id: "one", name: "Section 1" },
    { id: "two", name: "Section 2" },
    { id: "three", name: "Empty" },
  ]);
  await db.insert(s.batchMembers).values([
    { id: "m1", batchId: "one", userId: learner.id },
    { id: "m2", batchId: "two", userId: other.id },
  ]);
  const data = {
    ...base,
    startsAt,
    endsAt: startsAt + 600000,
    audience: "batch",
    batchIds: ["one", "two"],
  };
  const { id } = await upsertExam(admin, { ...data, status: "draft" });
  await assert.rejects(api.startAttempt(other, id), { status: 404 });
  await upsertExam(admin, { ...data, id });
  const roster = async () =>
    (await monitor(admin, id)).rows.map((r) => r.id).sort();
  assert.deepEqual(await roster(), [other.id, learner.id]);
  for (const batchIds of [[], ["bad"], ["one", "one"]])
    await assert.rejects(upsertExam(admin, { ...data, id, batchIds }), {
      status: 422,
    });
  await upsertExam(admin, { ...data, id, batchIds: ["one", "three"] });
  assert.deepEqual(await roster(), [learner.id]);
  await assert.rejects(api.startAttempt(other, id), { status: 404 });
  await api.startAttempt(learner, id);
});
test("Unassigned batch drafts stay private and cannot go live with an empty audience", async () => {
  const { upsertExam } = await import("@/services/studio");
  const { examAudience } = await import("@/lib/exam-audience");
  const startsAt = Math.ceil(Date.now() / 60000) * 60000 + 18 * 86400000;
  const draft = {
    ...base,
    status: "draft",
    audience: "batch",
    batchIds: [],
    startsAt,
    endsAt: startsAt + 600000,
  };
  const { id } = await upsertExam(admin, draft);
  const row = await db.query.exams.findFirst({ where: eq(s.exams.id, id) });
  assert.deepEqual(examAudience(row), { mode: "batch", ids: [] });
  await assert.rejects(
    upsertExam(admin, { ...draft, id, status: "published" }),
    { status: 422 },
  );
  await assert.rejects(api.startAttempt(other, id), { status: 404 });
});