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
test("Course totals separate completed, started and untouched courses", async () => {
  const { courseSummary } = await import("@/lib/course-summary");
  assert.deepEqual(
    courseSummary([
      { totalLessons: 3, completed: 3, recent: 100 },
      { totalLessons: 3, completed: 0, recent: 45 },
      { totalLessons: 3, completed: 1, recent: 0 },
      { totalLessons: 0, completed: 0, recent: 0 },
      { totalLessons: 2, completed: 0, recent: 0 },
    ]),
    { finished: 1, active: 2, notStarted: 2 },
  );
});
test("Discovery exposes only published locked summaries. Requests are private, deduplicated, and never unlock access", async () => {
  const { db, schema: s } = await import("@/db");
  await db.$client.executeMultiple(
    readFileSync("drizzle/0000_peaceful_scarecrow.sql", "utf8"),
  );
  const { discovery, requestInfo, openRequests, markContacted } =
    await import("@/services/course-interest");
  const { hasAccess } = await import("@/services/courses");
  const user = { id: "student", role: "student" },
    staff = { id: "staff", role: "admin" };
  await db
    .insert(s.user)
    .values({
      id: user.id,
      role: user.role,
      name: "Student",
      email: "student@example.test",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  await db
    .insert(s.courses)
    .values(
      ["open", "assigned", "draft", "locked", "expired"].map((id) => ({
        id,
        slug: id,
        title: id,
        certCode: id,
        descriptionMd: "private",
        accessMode: id === "open" ? "open" : "invite",
        status: id === "draft" ? "draft" : "published",
      })),
    );
  await db
    .insert(s.accessGrants)
    .values(
      ["assigned", "expired"].map((id) => ({
        id,
        userId: user.id,
        courseId: id,
        source: "admin",
        expiresAt: id === "expired" ? 1 : null,
      })),
    );
  const first = await discovery(user);
  assert.deepEqual(first.courses.map((c) => c.id).sort(), [
    "expired",
    "locked",
  ]);
  assert.doesNotMatch(
    JSON.stringify(first),
    /slug|private|descriptionMd|email/,
  );
  for (const id of ["open", "assigned", "draft", "missing", ""])
    await assert.rejects(requestInfo(user, id));
  await assert.rejects(requestInfo(staff, "locked"), { status: 403 });
  await assert.rejects(openRequests(user), { status: 403 });
  await requestInfo(user, "locked");
  await requestInfo(user, "locked");
  assert.equal(await hasAccess(user.id, "locked"), false);
  assert.equal(
    (await discovery(user)).courses.find((c) => c.id === "locked")?.requested,
    true,
  );
  assert.equal(
    (await discovery({ ...user, id: "another" })).courses.some(
      (c) => c.requested,
    ),
    false,
  );
  const requests = await openRequests(staff);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].userId, user.id);
  assert.equal(requests[0].title, "locked");
  await assert.rejects(markContacted(user, requests[0].id), { status: 403 });
  await markContacted(staff, requests[0].id);
  assert.equal((await openRequests(staff)).length, 0);
  assert.equal(await hasAccess(user.id, "locked"), false);
  await requestInfo(user, null);
  assert.equal((await discovery(user)).generalRequested, true);
  assert.equal((await openRequests(staff))[0].courseId, null);
  await db
    .insert(s.accessGrants)
    .values({
      id: "enrolled",
      courseId: "locked",
      userId: user.id,
      source: "admin",
    });
  assert.equal(
    (await discovery(user)).courses.some((c) => c.id === "locked"),
    false,
  );
});
