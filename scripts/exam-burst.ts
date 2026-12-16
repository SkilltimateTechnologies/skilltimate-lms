import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";

import { randomBytes } from "node:crypto";
import { createClient } from "@libsql/client";
import { sql } from "drizzle-orm";
async function main() {
  process.env.DATABASE_URL = "file::memory:?cache=shared";
  delete process.env.TURSO_AUTH_TOKEN;
  process.env.BETTER_AUTH_URL = "http://127.0.0.1:51001";
  process.env.BETTER_AUTH_SECRET = randomBytes(40).toString("hex");
  // The local Windows libSQL driver detaches a native connection per transaction.
  // Pin the shared memory database and release handle batches before process teardown.
  if (process.platform === "win32" && !global.gc)
    throw Error("Use node --expose-gc --import tsx scripts/exam-burst.ts");
  const keeper = createClient({ url: process.env.DATABASE_URL });
  await keeper.execute("select 1");
  const { db, schema: s } = await import("../src/db");
  const api = await import("../src/services/exams");
  try {
    assert.equal(db.$client.protocol, "file");
    for (const name of [
      "0000_peaceful_scarecrow",
      "0002_exam_audience",
      "0005_exam_schedule",
    ])
      await db.$client.executeMultiple(
        readFileSync(`drizzle/${name}.sql`, "utf8"),
      );
    const n = 509,
      size = 45;
    const users = Array.from({ length: n }, (_, i) => ({ id: "student-" + i }));
    await db.insert(s.user).values(
      users.map(({ id }) => ({
        id,
        name: id,
        email: id + "@example.invalid",
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    );
    await db.insert(s.courses).values({
      id: "c",
      slug: "c",
      certCode: "C",
      title: "Course",
      status: "published",
    });
    await db
      .insert(s.questionPools)
      .values({ id: "p", title: "Topic", domainCode: "D", certCode: "C" });
    const ids = Array.from({ length: size }, (_, i) => "q" + i);
    await db.insert(s.questions).values(
      ids.map((id) => ({
        id,
        poolId: "p",
        type: "true_false",
        stemMd: "Example?",
        options: {},
        answer: { value: true },
      })),
    );
    await db.insert(s.exams).values({
      id: "e",
      title: "Mock",
      mode: "simulation",
      certCode: "C",
      courseId: "c",
      audience: "everyone",
      startsAt: Date.now() - 1000,
      endsAt: Date.now() + 3599000,
      durationMinutes: 60,
      blueprint: [{ poolId: "p", count: size, questionIds: ids }],
    });
    async function burst<T>(label: string, fn: (i: number) => Promise<T>) {
      const t = performance.now();
      const times: number[] = [];
      const results = await Promise.allSettled(
        users.map(async (_, i) => {
          const r = await fn(i);
          times.push(performance.now() - t);
          if (
            process.platform === "win32" &&
            times.length % 64 === 0 &&
            (label === "Start" || label === "Submit")
          )
            global.gc?.();
          return r;
        }),
      );
      const failures = results.filter((r) => r.status === "rejected");
      console.log(label, {
        requests: results.length,
        failed: failures.length,
        ms: Math.round(performance.now() - t),
        p95ms: Math.round(times[Math.floor(0.95 * times.length)]),
      });
      if (failures.length) {
        console.log(failures[0].reason?.code, failures[0].reason?.cause?.code);
        throw Error(label + " failed");
      }
      return results.map((r) => (r as PromiseFulfilledResult<T>).value);
    }
    const batchIds = Array.from({ length: 6 }, (_, i) => `section-${i}`);
    await db.insert(s.batches).values(batchIds.map((id) => ({ id, name: id })));
    await db
      .insert(s.batchMembers)
      .values(
        users.map(({ id }, i) => ({
          id,
          userId: id,
          batchId: batchIds[i % batchIds.length],
        })),
      );
    await db.update(s.exams).set({ audience: JSON.stringify(batchIds) });
    await db
      .insert(s.session)
      .values(
        users.map(({ id }) => ({
          id,
          token: id,
          userId: id,
          expiresAt: new Date(Date.now() + 3600000),
          createdAt: new Date(),
          updatedAt: new Date(),
        })),
      );
    const attempts = await burst("Start", (i) =>
      api.startAttempt(users[i], "e", true),
    );
    const id = (i: number) => attempts[i].attemptId;
    await burst("Resume", async (i) =>
      assert.equal(
        (await api.startAttempt(users[i], "e", true)).attemptId,
        id(i),
      ),
    );
    for (let j = 0; j < 3; j++)
      await burst("Autosave " + (j + 1), (i) =>
        api.saveResponse(users[i], id(i), ids[j], { value: i % 2 === 0 }),
      );
    const { monitor, markExamPresence } =
      await import("../src/services/monitor");
    await burst("Check in", (i) =>
      markExamPresence(
        users[i].id,
        { ...users[i], role: "student" },
        { id: id(i), opened: true },
      ),
    );
    const admin = { role: "admin" };
    const papers = await db
      .select({ paper: s.examAttempts.questionSet })
      .from(s.examAttempts);
    const countsByPosition = Array.from(
      { length: size },
      () => new Map<string, number>(),
    );
    for (const { paper } of papers) {
      assert.equal(new Set(paper.map((item) => item.qid)).size, size);
      paper.forEach(({ qid }, i) =>
        countsByPosition[i].set(qid, (countsByPosition[i].get(qid) ?? 0) + 1),
      );
    }
    const freq = countsByPosition.flatMap((pos) =>
      ids.map((q) => pos.get(q) ?? 0),
    );
    console.log(
      "Per position, min/max students per question",
      Math.min(...freq),
      Math.max(...freq),
    );

    const poll = performance.now();
    const live = await monitor(admin, "e");
    console.log("Live monitor ms", Math.round(performance.now() - poll));
    assert.equal(live.rows.length, n);
    assert.ok(
      live.rows.every(
        (row) =>
          row.answered === 3 &&
          row.total === size &&
          row.startedAt &&
          row.batch &&
          row.connection === "Exam client" &&
          !row.alert,
      ),
    );
    await db.update(s.examAttempts).set({
      startedAt: Date.now() - 2000000,
      deadlineAt: Date.now() + 1600000,
    });
    await burst("Submit", (i) => api.submitAttempt(users[i], id(i)));
    const final = await monitor(admin, "e");
    assert.equal(
      final.rows.filter((row) => row.state === "Submitted").length,
      n,
    );
    console.log(
      "Monitor: checked progress and final status for",
      n,
      "students",
    );
    await burst("Retry", async (i) =>
      assert.equal(
        (await api.submitAttempt(users[i], id(i))).alreadyScored,
        true,
      ),
    );
    const scores = await db
      .select({
        user: s.examAttempts.userId,
        score: s.examAttempts.scaledScore,
        status: s.examAttempts.status,
      })
      .from(s.examAttempts);
    assert.equal(scores.length, n);
    assert.equal(new Set(scores.map((r) => r.user)).size, n);
    for (const row of scores) {
      assert.equal(row.status, "submitted");
      assert.equal(
        row.score,
        Number(row.user.split("-")[1]) % 2 === 0 ? Math.round(3000 / size) : 0,
      );
    }
    const counts = await db
      .select({ count: sql<number>`count(*)` })
      .from(s.attemptResponses)
      .where(sql`response is not null`);
    assert.equal(counts[0].count, n * 3);
    for (const row of await db.query.questions.findMany())
      assert.deepEqual(row.stats, {
        attempts: n,
        correct: ids.slice(0, 3).includes(row.id) ? Math.ceil(n / 2) : 0,
      });
    console.log(
      "Verified scores",
      scores.length,
      "saved answers",
      counts[0].count,
      "question stats",
      size,
      "no duplicate attempts or credit",
    );
    assert.ok(
      Math.max(...freq) - Math.min(...freq) <= 1,
      "Spread each question evenly across positions",
    );
  } finally {
    global.gc?.();
    await new Promise<void>((resolve) => setImmediate(resolve));
    db.$client.close();
    keeper.close();
  }
}
main().catch((e) => {
  console.error(e.message.slice(0, 150));
  process.exitCode = 1;
});
