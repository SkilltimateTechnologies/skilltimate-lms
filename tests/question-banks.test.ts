import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
process.env.DATABASE_URL = "file::memory:?cache=shared";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
process.env.BETTER_AUTH_URL = "http://localhost:3000";
delete process.env.TURSO_AUTH_TOKEN;

test("Bank library shows names and counts, not question content; each detail contains only its own questions", async (t) => {
  const { db, schema: s } = await import("@/db");
  t.after(() => db.$client.close());
  await db.$client.executeMultiple(
    readFileSync("drizzle/0000_peaceful_scarecrow.sql", "utf8"),
  );
  const { listBanks, readBank } = await import("@/services/studio");
  const staff = { id: "editor", role: "instructor" },
    student = { id: "student", role: "student" };
  await db
    .insert(s.questionPools)
    .values(
      ["one", "two", "empty"].map((id) => ({
        id,
        title: `Bank ${id}`,
        certCode: "C",
        domainCode: id,
      })),
    );
  await db
    .insert(s.questions)
    .values(
      ["live", "draft", "review", "retired", "live"].map((status, i) => ({
        id: `q${i}`,
        poolId: i === 4 ? "two" : "one",
        status,
        type: "true_false",
        stemMd: "Private stem " + i,
        options: {},
        answer: { value: true },
      })),
    );
  const banks = await listBanks(staff);
  assert.deepEqual(banks.map((b) => [b.title, b.total, b.live]).sort(), [
    ["Bank empty", 0, 0],
    ["Bank one", 4, 1],
    ["Bank two", 1, 1],
  ]);
  assert.doesNotMatch(JSON.stringify(banks), /Private stem|answer/);
  const bank = await readBank(staff, "one");
  assert.equal(bank?.pool.title, "Bank one");
  assert.deepEqual(bank?.questions.map((q) => q.id).sort(), [
    "q0",
    "q1",
    "q2",
    "q3",
  ]);
  assert.deepEqual((await readBank(staff, "empty"))?.questions, []);
  assert.equal(await readBank(staff, "unknown"), null);
  await assert.rejects(listBanks(student), { status: 403 });
  await assert.rejects(readBank(student, "one"), { status: 403 });
});
