import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
process.env.DATABASE_URL = "file::memory:?cache=shared";
delete process.env.TURSO_AUTH_TOKEN;
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
after(async () => {
  const { db } = await import("@/db");
  db.$client.close();
});
test("An admin turns the LMS off and on for one student or a batch; a disabled student is signed out and told so at sign-in", async (t) => {
  const { db, schema: s } = await import("@/db");
  const { auth } = await import("@/lib/auth");
  const { setStudentAccess, NOT_ELIGIBLE } = await import("@/services/student-access");
  const { listPeople } = await import("@/services/studio");
  for (const file of [
    "0000_peaceful_scarecrow",
    "0001_account_phone",
    "0002_exam_audience",
    "0003_course_projects",
    "0004_student_password_setup",
  ])
    await db.$client.executeMultiple(readFileSync(`drizzle/${file}.sql`, "utf8"));
  const password = randomBytes(18).toString("base64url");
  async function make(role: "admin" | "student" | "instructor", name: string) {
    return (
      await auth.api.createUser({
        body: {
          role: role === "student" ? undefined : (role as "admin"),
          name,
          email: `${name}@example.test`,
          password,
        },
      })
    ).user;
  }
  const admin = await make("admin", "staff");
  const teacher = await make("instructor", "teacher");
  const [a, b, c, outside] = await Promise.all(
    ["a", "b", "c", "outside"].map((n) => make("student", n)),
  );
  await db.insert(s.batches).values({ id: "batch", name: "CSE - Z" });
  await db.insert(s.batchMembers).values(
    // A staff login placed in a batch by mistake must never be switched off with it.
    [a, b, c, teacher].map((u) => ({ id: "m-" + u.id, batchId: "batch", userId: u.id })),
  );
  const login = (u: { email: string }, pass = password) =>
    auth.api.signInEmail({ body: { email: u.email, password: pass } });
  const sessions = async () =>
    (await db.query.session.findMany()).map((x) => x.userId).sort();
  const off = async () =>
    (await db.query.user.findMany()).filter((u) => u.banned).map((u) => u.name).sort();
  const logs = async (action: string) =>
    (await db.query.activityLog.findMany()).filter((x) => x.action === action);
  await Promise.all([admin, teacher, a, b, c, outside].map((u) => login(u)));
  await login(a); // a second device

  // Only an admin, only a real target, only a student.
  const one = { userId: a.id, enabled: false };
  await assert.rejects(setStudentAccess(a, one), { status: 403 });
  await assert.rejects(setStudentAccess(teacher, one), { status: 403 });
  await assert.rejects(setStudentAccess(admin, { userId: a.id }), { status: 422 });
  await assert.rejects(setStudentAccess(admin, { enabled: false }), { status: 422 });
  await assert.rejects(
    setStudentAccess(admin, { userId: a.id, batchId: "batch", enabled: false }),
    { status: 422 },
  );
  await assert.rejects(setStudentAccess(admin, { userId: admin.id, enabled: false }), { status: 404 });
  await assert.rejects(setStudentAccess(admin, { userId: teacher.id, enabled: false }), { status: 404 });
  await assert.rejects(setStudentAccess(admin, { batchId: "missing", enabled: false }), { status: 404 });
  assert.deepEqual(await off(), []);
  assert.equal((await sessions()).length, 7);

  // One student: a double click applies once, in one round trip, and holds no transaction open.
  const transaction = t.mock.method(db.$client, "transaction");
  const twice = await Promise.all([setStudentAccess(admin, one), setStudentAccess(admin, one)]);
  assert.equal(transaction.mock.callCount(), 0);
  transaction.mock.restore();
  assert.deepEqual(twice.map((r) => r.changed).sort(), [0, 1]);
  assert.deepEqual(await off(), ["a"]);
  assert.ok(!(await sessions()).includes(a.id));
  assert.equal((await sessions()).length, 5);
  const disabled = await logs("lms_disabled");
  assert.equal(disabled.length, 1);
  assert.deepEqual(
    [disabled[0].userId, disabled[0].entity, disabled[0].entityId],
    [admin.id, "student", a.id],
  );

  // The right password gets the message; a wrong one learns nothing about the account.
  await assert.rejects(login(a), (e: { message?: string; body?: { code?: string }; statusCode?: number }) => {
    assert.equal(e.message, NOT_ELIGIBLE);
    assert.equal(e.body?.code, "BANNED_USER");
    assert.equal(e.statusCode, 403);
    return true;
  });
  await assert.rejects(login(a, password + "x"), (e: { message?: string; statusCode?: number }) => {
    assert.notEqual(e.message, NOT_ELIGIBLE);
    assert.equal(e.statusCode, 401);
    return true;
  });
  assert.ok(!(await sessions()).includes(a.id));
  await login(b);

  // Studio shows who is off.
  const people = await listPeople(admin);
  assert.deepEqual(people.users.filter((u) => u.banned).map((u) => u.name), ["a"]);

  // A batch: only its students who are still on change; staff and other students are untouched.
  assert.deepEqual(await setStudentAccess(admin, { batchId: "batch", enabled: false }), { changed: 2 });
  assert.deepEqual(await off(), ["a", "b", "c"]);
  assert.deepEqual(await sessions(), [admin.id, outside.id, teacher.id].sort());
  assert.equal((await logs("lms_disabled")).length, 3);
  assert.ok((await logs("lms_disabled")).slice(1).every((x) => x.detail === "batch"));
  await assert.rejects(login(c), { message: NOT_ELIGIBLE });

  // Back on: same password works, nothing else changes.
  assert.deepEqual(await setStudentAccess(admin, { userId: a.id, enabled: true }), { changed: 1 });
  assert.deepEqual(await setStudentAccess(admin, { userId: a.id, enabled: true }), { changed: 0 });
  await login(a);
  assert.deepEqual(await setStudentAccess(admin, { batchId: "batch", enabled: true }), { changed: 2 });
  assert.deepEqual(await off(), []);
  await login(b);
  await login(c);
  assert.equal((await logs("lms_enabled")).length, 3);
  const row = await db.query.user.findFirst({ where: (u, { eq }) => eq(u.id, a.id) });
  assert.deepEqual([row?.banned, row?.banReason, row?.banExpires], [false, null, null]);
});
