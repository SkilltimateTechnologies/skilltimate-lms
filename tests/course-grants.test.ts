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
test("Course grants: one, a batch, or all current students, without touching other courses or roles", async () => {
  const { db, schema: s } = await import("../src/db");
  for (const file of [
    "0000_peaceful_scarecrow",
    "0001_account_phone",
    "0002_exam_audience",
    "0005_exam_schedule",
  ])
    await db.$client.executeMultiple(
      readFileSync(`drizzle/${file}.sql`, "utf8"),
    );
  const { grantOptions, grantAccess } =
    await import("../src/services/course-grants");
  const { hasAccess } = await import("../src/services/courses");
  const staff = { id: "staff", role: "instructor" },
    admin = { id: "admin", role: "admin" },
    student = { id: "s0", role: "student" };
  const ids = Array.from({ length: 509 }, (_, i) => `s${i}`);
  const users = [admin, staff, ...ids.map((id) => ({ id, role: "student" }))];
  for (let i = 0; i < users.length; i += 40)
    await db.insert(s.user).values(
      users.slice(i, i + 40).map((u) => ({
        ...u,
        email: `${u.id}@example.invalid`,
        name: u.id,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
    );
  await db.insert(s.courses).values(
    ["one", "two", "draft"].map((id) => ({
      id,
      slug: id,
      title: id,
      certCode: id,
      accessMode: "invite",
      status: id === "draft" ? "draft" : "published",
    })),
  );
  await db.insert(s.batches).values([
    { id: "b", name: "Batch B" },
    { id: "empty", name: "Empty" },
  ]);
  await db.insert(s.batchMembers).values(
    ["s0", "s1", "s2", "staff"].map((userId) => ({
      id: userId,
      batchId: "b",
      userId,
    })),
  );
  const opts = await grantOptions(admin);
  assert.equal(opts.students.length, 509);
  assert.equal(opts.courses.length, 3);
  assert.deepEqual(opts.batches.find((b) => b.id === "b")?.studentIds.sort(), [
    "s0",
    "s1",
    "s2",
  ]);
  const single = { courseId: "one", userId: "s0" };
  const batch = {
    courseId: "one",
    audience: "batch",
    batchId: "b",
    confirmedIds: ["s0", "s1", "s2"],
  };
  const all = { courseId: "one", audience: "all", confirmedIds: ids };
  await assert.rejects(grantOptions(student), { status: 403 });
  await assert.rejects(grantAccess(student, all), { status: 403 });
  for (const bad of [
    null,
    {},
    { ...single, userId: "admin" },
    { ...batch, userId: "s0" },
    { ...all, batchId: "b" },
    { ...all, confirmedIds: undefined },
    { ...batch, batchId: "missing" },
    { ...batch, batchId: "empty", confirmedIds: [] },
    { ...single, courseId: "gone" },
    { ...all, audience: "ALL" },
  ])
    await assert.rejects(grantAccess(admin, bad as never), { status: 422 });
  await assert.rejects(
    grantAccess(staff, { ...batch, confirmedIds: ["s0", "s1", "s4"] }),
    { status: 409 },
  );
  assert.equal((await db.query.accessGrants.findMany()).length, 0);
  const first = await grantAccess(staff, single);
  assert.equal(first.granted, 1);
  assert.ok(first.id);
  assert.ok(await hasAccess("s0", "one"));
  assert.equal(await hasAccess("s1", "one"), false);
  const until = Date.now() + 86400000;
  await db.insert(s.accessGrants).values([
    {
      id: "expired",
      userId: "s2",
      source: "invite_code",
      expiresAt: 1,
      courseId: "one",
    },
    {
      id: "active",
      userId: "s1",
      source: "invite_code",
      expiresAt: until,
      courseId: "one",
    },
  ]);
  const second = await grantAccess(admin, batch);
  assert.equal(second.granted, 1);
  assert.equal(second.existing, 2);
  assert.equal(await hasAccess("s3", "one"), false);
  assert.ok(await hasAccess("s2", "one"));
  const got = await db.query.accessGrants.findMany();
  assert.equal(got.find((g) => g.id === "active")?.expiresAt, until);
  assert.equal(got.find((g) => g.id === "expired")?.batchId, "b");
  assert.equal(got.find((g) => g.id === first.id)?.grantedBy, "staff");
  const third = await grantAccess(staff, all);
  assert.equal(third.granted, 506);
  assert.equal((await grantAccess(staff, all)).granted, 0);
  assert.equal((await db.query.accessGrants.findMany()).length, 509);
  assert.equal(await hasAccess("staff", "one"), false);
  assert.equal(await hasAccess("s1", "two"), false);
  await grantAccess(admin, { ...single, courseId: "draft" });
  assert.equal(await hasAccess("s0", "draft"), false);
  await db.$client.executeMultiple(
    `CREATE TRIGGER reject_audit BEFORE INSERT ON activity_log BEGIN SELECT RAISE(ABORT,'audit error'); END;`,
  );
  await assert.rejects(grantAccess(admin, { ...all, courseId: "two" }));
  assert.equal(await hasAccess("s0", "two"), false);
});
