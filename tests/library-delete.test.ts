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
test("Staff may delete only empty, unreferenced courses and question banks", async () => {
  const { db, schema: s } = await import("@/db");
  await db.$client.executeMultiple(
    readFileSync("drizzle/0000_peaceful_scarecrow.sql", "utf8"),
  );
  await db.$client.executeMultiple(
    readFileSync("drizzle/0002_exam_audience.sql", "utf8"),
  );
  await db.$client.executeMultiple(readFileSync("drizzle/0003_course_projects.sql", "utf8"));
  await db.$client.executeMultiple(readFileSync("drizzle/0005_exam_schedule.sql", "utf8"));
  const { deleteEmpty, libraryDetails } = await import("@/services/library");
  const staff = { id: "admin", role: "admin" },
    student = { id: "other", role: "student" };
  for (const kind of ["bank", "course"] as const) {
    await assert.rejects(deleteEmpty(student, kind, "empty"), { status: 403 });
    await assert.rejects(libraryDetails(student, kind, "empty"), {
      status: 403,
    });
    await assert.rejects(deleteEmpty(staff, kind, "missing"), { status: 404 });
  }
  await db.insert(s.questionPools).values(
    ["empty", "draft", "retired", "live", "review", "used"].map((id) => ({
      id,
      certCode: "banks",
      domainCode: id,
      title: id,
    })),
  );
  await db.insert(s.courses).values(
    ["empty", "module", "enrolled", "exam", "invite", "banks"].map((id) => ({
      id,
      title: id,
      slug: id,
      certCode: id,
    })),
  );
  assert.equal((await libraryDetails(staff, "course", "module")).blocked, null);
  await db
    .insert(s.modules)
    .values({ id: "m", courseId: "module", title: "Empty module" });
  await db.insert(s.user).values({
    id: "u",
    name: "Learner",
    email: "u@example.test",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db
    .insert(s.accessGrants)
    .values({ id: "a", courseId: "enrolled", userId: "u", source: "admin" });
  await db
    .insert(s.inviteCodes)
    .values({ id: "i", courseIds: ["invite"], code: "I" });
  await db.insert(s.exams).values({
    id: "e",
    courseId: "exam",
    title: "test",
    mode: "practice",
    certCode: "exam",
    blueprint: [{ poolId: "used", count: 1 }],
  });
  for (const status of ["draft", "retired", "live", "review"])
    await db.insert(s.questions).values({
      id: status,
      poolId: status,
      stemMd: "test",
      type: "true_false",
      answer: { value: true },
      options: {},
      status,
    });
  for (const id of ["draft", "retired", "live", "review", "used"])
    await assert.rejects(deleteEmpty(staff, "bank", id), { status: 409 });
  for (const id of ["module", "enrolled", "exam", "invite", "banks"])
    await assert.rejects(deleteEmpty(staff, "course", id), { status: 409 });
  for (const kind of ["course", "bank"] as const) {
    assert.equal((await libraryDetails(staff, kind, "empty")).blocked, null);
    await deleteEmpty(staff, kind, "empty");
    await assert.rejects(libraryDetails(staff, kind, "empty"), { status: 404 });
  }
  assert.equal((await db.select().from(s.questions)).length, 4);
  assert.equal((await db.select().from(s.modules)).length, 1);
});
