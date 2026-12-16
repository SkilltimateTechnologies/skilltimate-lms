import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
process.env.DATABASE_URL = "file::memory:?cache=shared";
delete process.env.TURSO_AUTH_TOKEN;
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
test("Students must personalize each temporary password; resets are admin-only, targeted and revoke sessions", async (t) => {
  const { db, schema: s } = await import("@/db");
  const { auth } = await import("@/lib/auth");
  const { needsSetup } = await import("@/lib/student-setup");
  const { resetStudentPassword, finishSetup } =
    await import("@/services/student-passwords");
  try {
    for (const file of [
      "0000_peaceful_scarecrow",
      "0001_account_phone",
      "0002_exam_audience",
      "0003_course_projects",
      "0004_student_password_setup",
    ])
      await db.$client.executeMultiple(
        readFileSync(`drizzle/${file}.sql`, "utf8"),
      );
    const secret = () => randomBytes(18).toString("base64url");
    const initial = secret(),
      personal = secret().slice(0, 7);
    async function make(role: "admin" | "student", prefix: string) {
      return (
        await auth.api.createUser({
          body: {
            role: role === "admin" ? "admin" : undefined,
            name: prefix,
            email: `${prefix}@example.test`,
            password: initial,
          },
        })
      ).user;
    }
    const admin = await make("admin", "staff");
    const learner = await make("student", "learner");
    const second = await make("student", "other");
    const login = async (password: string) =>
      auth.api.signInEmail({ body: { email: learner.email, password } });
    await login(initial);
    assert.equal(await needsSetup(admin), false);
    assert.equal(await needsSetup(learner), true);
    const body = { currentPassword: initial, newPassword: personal };
    await assert.rejects(
      finishSetup(learner, { ...body, newPassword: initial }),
      { status: 422 },
    );
    await assert.rejects(
      finishSetup(learner, { ...body, currentPassword: secret() }),
      { status: 403 },
    );
    await assert.rejects(
      finishSetup(learner, { ...body, newPassword: personal.slice(0, 6) }),
      { status: 422 },
    );
    process.env.LMS_EMAIL_SETUP = "required"; // legacy setting must not revive college OTP
    // A class setting passwords before an exam must not hold the database's only write lock:
    // no open transaction, and a double submit changes the password once.
    const transaction = t.mock.method(db.$client, "transaction");
    const twice = await Promise.allSettled([
      finishSetup(learner, body),
      finishSetup(learner, body),
    ]);
    assert.equal(transaction.mock.callCount(), 0);
    transaction.mock.restore();
    assert.deepEqual(twice.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
    assert.equal(twice.find((r) => r.status === "rejected")?.reason.status, 409);
    assert.equal(
      (await db.query.activityLog.findMany()).filter((a) => a.action === "password_setup").length,
      1,
    );
    assert.equal((await db.query.studentPasswordSetup.findMany()).length, 1);
    assert.equal(await needsSetup(learner), false);
    assert.equal((await db.query.session.findMany()).length, 0);
    await assert.rejects(
      finishSetup(learner, {
        currentPassword: personal,
        newPassword: secret(),
      }),
      { status: 409 },
    );
    await login(personal);
    await login(personal);
    await auth.api.signInEmail({
      body: { email: admin.email, password: initial },
    });
    const target = { userId: learner.id };
    await assert.rejects(resetStudentPassword(learner, target), {
      status: 403,
    });
    await assert.rejects(
      resetStudentPassword({ ...learner, role: "instructor" }, target),
      { status: 403 },
    );
    await assert.rejects(resetStudentPassword(admin, { userId: admin.id }), {
      status: 404,
    });
    const reset = await resetStudentPassword(admin, target);
    assert.ok(
      reset.temporaryPassword.length >= 20 &&
        reset.temporaryPassword !== initial,
    );
    assert.equal(await needsSetup(learner), true);
    assert.deepEqual(
      (await db.query.session.findMany()).map((v) => v.userId),
      [admin.id],
    );
    assert.equal(await needsSetup(second), true);
    await assert.rejects(login(personal));
    await login(reset.temporaryPassword);
    await finishSetup(learner, {
      currentPassword: reset.temporaryPassword,
      newPassword: secret(),
    });
    assert.equal(await needsSetup(learner), false);
    const logs = await db.query.activityLog.findMany();
    assert.ok(
      logs.some(
        (x) =>
          x.action === "reset_password" &&
          x.userId === admin.id &&
          x.entityId === learner.id,
      ),
    );
    assert.ok(!JSON.stringify(logs).includes(reset.temporaryPassword));
  } finally {
    db.$client.close();
  }
});
