import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";

process.env.DATABASE_URL = "file::memory:?cache=shared";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
process.env.BETTER_AUTH_URL = "http://localhost:3000";
delete process.env.TURSO_AUTH_TOKEN;
process.env.LMS_REPORT_EMAIL = "on";
process.env.ZAVUDEV_API_KEY = "fixture";
process.env.ZAVU_EMAIL_FROM = "learn@example.test";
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
      emailVerified: false,
      name: id,
      email: `${id}@example.test`,
      createdAt: new Date(),
      updatedAt: new Date(),
    })),
  );
  await db.$client.executeMultiple(
    readFileSync("drizzle/0006_personal_email.sql", "utf8"),
  );
  await db
    .insert(s.personalEmails)
    .values(
      [learner, other].map(({ id }) => ({
        userId: id,
        email: `${id}-home@example.test`,
        verifiedAt: Date.now(),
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
test("email: no early release, stale recipients or duplicate reports; practice only on request", async (t) => {
  const { upsertExam } = await import("@/services/studio");
  const { resultKey } = await import("@/lib/result-key");
  const start = Math.ceil(Date.now() / 60000) * 60000,
    end = start + 600000;
  let now = start;
  t.mock.method(Date, "now", () => now);
  const sent: {
    to: string;
    text: string;
    htmlBody: string;
    subject: string;
  }[] = [];
  let fail = false;
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.zavu.dev/v2/messages");
    if (fail) return new Response(null, { status: 429 });
    sent.push(JSON.parse(String(init.body)));
    return Response.json(
      { message: { channel: "email", id: "synthetic", status: "queued" } },
      { status: 202 },
    );
  });
  const { id } = await upsertExam(admin, {
    ...base,
    title: "Cloud <Test> & Networks",
    startsAt: start,
    endsAt: end,
  });
  const first = await api.startAttempt(learner, id);
  await api.startAttempt(other, id);
  const preview = await api.startAttempt(admin, id);
  now += 180000;
  await api.submitAttempt(learner, first.attemptId);
  await api.submitAttempt(learner, first.attemptId);
  await api.submitAttempt(admin, preview.attemptId);
  const { dispatchReports, requestPracticeReport } =
    await import("@/services/report-email");
  const who = { ...learner, role: "student" };
  const token = "test-only";
  await assert.rejects(
    requestPracticeReport(who, token, resultKey(token, first.attemptId)),
    { status: 404 },
  );
  await dispatchReports();
  assert.equal(sent.length, 0);
  now = end;
  await api.sweepOverdue();
  await Promise.all([dispatchReports(), dispatchReports()]);
  await dispatchReports();
  assert.deepEqual(sent.map((x) => x.to).sort(), [
    "other-home@example.test",
    "student-home@example.test",
  ]);
  assert.match(sent[0].text, /0\/1000/);
  assert.match(sent[0].htmlBody, /Cloud &lt;Test&gt; &amp; Networks/);
  assert.ok(
    sent[0].htmlBody.includes("https://learn.skilltimate.com/learn/results"),
  );
  assert.doesNotMatch(
    JSON.stringify(sent),
    /hidden|True\?|<Test>[^ ]*<script|api\/attempts|api\/results\/pdf/,
  );
  const { id: p } = await upsertExam(admin, {
    ...base,
    title: "Revision",
    mode: "practice",
  });
  const { attemptId } = await api.startAttempt(learner, p);
  const key = resultKey(token, attemptId);
  await api.saveResponse(learner, attemptId, "q", { value: false });
  now += 180000;
  await api.submitAttempt(learner, attemptId);
  await dispatchReports();
  assert.equal(sent.length, 2);
  await assert.rejects(requestPracticeReport(who, "another-session", key), {
    status: 404,
  });
  await assert.rejects(
    requestPracticeReport({ ...other, role: "student" }, token, key),
    { status: 404 },
  );
  await assert.rejects(requestPracticeReport(admin, token, key), {
    status: 403,
  });
  await db
    .delete(s.personalEmails)
    .where(eq(s.personalEmails.userId, learner.id));
  await assert.rejects(requestPracticeReport(who, token, key), { status: 403 });
  await db
    .insert(s.personalEmails)
    .values({
      userId: learner.id,
      email: "replacement@example.test",
      verifiedAt: Date.now(),
    });
  await requestPracticeReport(who, token, key);
  await requestPracticeReport(who, token, key);
  fail = true;
  await dispatchReports();
  assert.equal(sent.length, 2);
  fail = false;
  await dispatchReports();
  assert.equal(sent.length, 2);
  now += 120000;
  await dispatchReports();
  assert.equal(sent.length, 3);
  assert.equal(sent[2].to, "replacement@example.test");
  assert.match(sent[2].text, /1000\/1000/);
  await requestPracticeReport(who, token, key);
  await dispatchReports();
  assert.equal(sent.length, 3);
  const again = await api.startAttempt(learner, p);
  now += 180000;
  await api.submitAttempt(learner, again.attemptId);
  await requestPracticeReport(who, token, resultKey(token, again.attemptId));
  await db
    .update(s.user)
    .set({ banned: true })
    .where(eq(s.user.id, learner.id));
  await dispatchReports();
  assert.equal(sent.length, 3);
  process.env.LMS_REPORT_EMAIL = "off";
  await assert.rejects(requestPracticeReport(who, token, key), { status: 503 });
});
