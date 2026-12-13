import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { after } from "node:test";
process.env.DATABASE_URL = "file::memory:?cache=shared";
delete process.env.TURSO_AUTH_TOKEN;
process.env.BETTER_AUTH_URL = "http://localhost:3000";
after(async () => {
  const { db } = await import("../src/db");
  db.$client.close();
});
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
test("Editing a batch preserves members and exam links; only unassigned students can be placed from Batches", async () => {
  const { db, schema: s } = await import("../src/db");
  for (const name of [
    "0000_peaceful_scarecrow",
    "0001_account_phone",
    "0002_exam_audience",
  ])
    await db.$client.executeMultiple(
      readFileSync(`drizzle/${name}.sql`, "utf8"),
    );
  const { createBatch, updateBatch, assignUnbatchedStudent } =
    await import("../src/services/studio");
  const admin = { id: "a", role: "admin" },
    student = { id: "s", role: "student" };
  await db.insert(s.user).values(
    [admin, student, { id: "new", role: "student" }].map((u) => ({
      ...u,
      email: `${u.id}@example.invalid`,
      name: u.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    })),
  );
  const { id } = await createBatch(admin, { name: "Before" });
  const other = await createBatch(admin, { name: "West" });
  await db
    .insert(s.batchMembers)
    .values({ id: "original", batchId: id, userId: "s" });
  await db.insert(s.exams).values({
    id: "paper",
    batchId: id,
    audience: "batch",
    title: "Test",
    mode: "practice",
    certCode: "LAB",
    blueprint: [],
  });
  await updateBatch(admin, {
    id,
    name: " CSE - D (III-II) ",
    orgName: " College ",
  });
  const actual = await db.query.batches.findFirst({
    where: (b, { eq }) => eq(b.id, id),
  });
  assert.equal(actual?.name, "CSE - D (III-II)");
  assert.equal(actual?.orgName, "College");
  assert.equal((await db.query.exams.findFirst())?.batchId, id);
  assert.equal((await db.query.batchMembers.findFirst())?.id, "original");
  await assert.rejects(updateBatch(student, { id, name: "No" }), {
    status: 403,
  });
  await assert.rejects(updateBatch(admin, { id, name: "  " }), { status: 422 });
  await assert.rejects(updateBatch(admin, { id: "missing", name: "New" }), {
    status: 404,
  });
  await assert.rejects(updateBatch(admin, { id, name: "west", orgName: " " }), {
    status: 409,
  });
  await assert.rejects(createBatch(admin, { name: " WEST " }), { status: 409 });
  await assert.rejects(assignUnbatchedStudent(student, { id, userId: "new" }), {
    status: 403,
  });
  await assert.rejects(assignUnbatchedStudent(admin, { id, userId: "a" }), {
    status: 404,
  });
  await assert.rejects(
    assignUnbatchedStudent(admin, { id: "missing", userId: "new" }),
    { status: 404 },
  );
  await assignUnbatchedStudent(admin, { id, userId: "new" });
  await assert.rejects(
    assignUnbatchedStudent(admin, { id: other.id, userId: "new" }),
    { status: 409 },
  );
  assert.equal((await db.query.batchMembers.findMany()).length, 2);
  assert.equal((await db.query.accessGrants.findMany()).length, 0);
});
