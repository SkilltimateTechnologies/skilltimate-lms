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
test("publishing gates access, updates preserve completion and invite use is atomic", async () => {
  const { db, schema: s } = await import("../src/db");
  const { requireAccess, markProgress, redeemInvite, myCourses } =
    await import("../src/services/courses");
  for (const statement of readFileSync(
    "drizzle/0000_peaceful_scarecrow.sql",
    "utf8",
  ).split("--> statement-breakpoint"))
    if (statement.trim()) await db.run(statement);
  const user = { id: "a", role: "student" };
  await db.insert(s.user).values({
    id: "a",
    name: "One",
    email: "one@example.test",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.insert(s.courses).values({
    id: "c",
    title: "Test",
    slug: "test",
    certCode: "EX",
    status: "draft",
  });
  await db.insert(s.modules).values({ id: "m", title: "Intro", courseId: "c" });
  await db.insert(s.lessons).values({
    id: "l",
    title: "Intro",
    kind: "article",
    content: { bodyMd: "hi" },
    moduleId: "m",
  });
  await db
    .insert(s.inviteCodes)
    .values({ id: "i", code: "CODE", courseIds: ["c"], maxUses: 1 });
  assert.equal((await redeemInvite(user, "code")).granted, 1);
  await assert.rejects(() => requireAccess(user, "c"));
  await db.update(s.courses).set({ status: "published" });
  await requireAccess(user, "c");
  await assert.rejects(() => redeemInvite({ id: "b" }, "CODE"));
  await markProgress(user, "l", "completed", 20);
  await markProgress(user, "l", "started", 10);
  const [p] = await db.select().from(s.lessonProgress);
  assert.equal(p.status, "completed");
  assert.equal(p.position, 20);
  const [my] = await myCourses(user);
  assert.equal(my.completed, 1);
  assert.equal(my.totalLessons, 1);
  await assert.rejects(() => markProgress(user, "l", "started", -2));
  const staff = { id: "a", role: "admin" };
  const { upsertExam, grantCourse, createInvite } =
    await import("../src/services/studio");
  await assert.rejects(() =>
    upsertExam(staff, {
      title: "Test",
      certCode: "EX",
      mode: "simulation",
      durationMinutes: 10,
      blueprint: [],
    }),
  );
  await assert.rejects(() => grantCourse(staff, "a", "missing-course"));
  await assert.rejects(() =>
    createInvite(staff, { code: "bad", maxUses: -5, courseIds: ["c"] }),
  );
  const { roster } = await import("../src/services/roster");
  const report = await roster(staff);
  assert.equal(report[0].completed, 1);
  assert.equal(report[0].total, 1);
  await assert.rejects(() => roster(user));
  const { importLessons } = await import("../src/services/import-lessons");
  const { courseBySlug } = await import("../src/services/courses");
  const rows = Array.from(
    { length: 500 },
    (_, i) =>
      `Unit ${Math.floor(i / 25)},Topic ${i},https://vimeo.com/${100000 + i},120,Details,Transcript`,
  );
  const csv = [
    "module,title,url,duration,description,transcript",
    ...rows,
  ].join("\n");
  await assert.rejects(() => importLessons(user, { courseId: "c", csv }));
  await assert.rejects(() =>
    importLessons(staff, {
      courseId: "c",
      csv: csv + "\nBad,Row,https://example.com/bad",
    }),
  );
  assert.equal((await myCourses(user))[0].totalLessons, 1);
  assert.deepEqual(await importLessons(staff, { courseId: "c", csv }), {
    imported: 500,
    createdModules: 20,
  });
  await assert.rejects(() => importLessons(staff, { courseId: "c", csv }));
  assert.equal((await myCourses(user))[0].totalLessons, 501);
  const catalog = await courseBySlug("test");
  assert(
    catalog && !("content" in catalog.modules[1].lessons[0]),
    "public outline should not fetch private video data",
  );
});
