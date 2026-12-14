import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
process.env.DATABASE_URL = "file::memory:?cache=shared";
delete process.env.TURSO_AUTH_TOKEN;
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
test("Email-gated setup: fail closed if a student omits email proof", async () => {
  process.env.LMS_EMAIL_SETUP = "required";
  const { db } = await import("@/db");
  const { auth } = await import("@/lib/auth");
  const { finishSetup, resetStudentPassword } =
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
    const temp = secret();
    const student = (
      await auth.api.createUser({
        body: {
          name: "Test Student",
          email: "registered@example.test",
          password: temp,
        },
      })
    ).user;
    const body = { currentPassword: temp, newPassword: secret() };
    await assert.rejects(finishSetup(student, body), { status: 422 });
    const { requestSetupCode, setupId } =
      await import("@/services/setup-email");
    const { eq } = await import("drizzle-orm");
    const { verification: v, activityLog: log } = (await import("@/db")).schema;
    const admin = (
      await auth.api.createUser({
        body: {
          role: "admin",
          name: "Test Admin",
          email: "staff@example.test",
          password: secret(),
        },
      })
    ).user;

    let sent = 0,
      code = "",
      fail = false;
    process.env.ZAVUDEV_API_KEY = secret();
    const { mailReady } = await import("@/services/zavu");
    process.env.ZAVU_EMAIL_FROM = "sender-resource-id";
    assert.equal(mailReady(), false, "a sender ID alone cannot deliver a code");
    process.env.ZAVU_EMAIL_FROM = "learn@example.test";
    assert.equal(mailReady(), true);
    const original = global.fetch;
    global.fetch = async (input, opts) => {
      assert.equal(input, "https://api.zavu.dev/v2/messages");
      assert.equal(opts?.redirect, "error");
      assert.equal(opts?.method, "POST");
      const payload = JSON.parse(String(opts?.body));
      assert.equal(payload.channel, "email");
      assert.equal(payload.from, "learn@example.test");
      assert.equal(payload.to, student.email);
      assert.ok(!payload.text.includes(temp));
      assert.ok(payload.htmlBody?.includes("Choose a new password"));
      assert.ok(!payload.htmlBody.includes(temp));
      sent++;
      code = payload.text.match(/\b\d{6}\b/)[0];
      return fail
        ? new Response(null, { status: 429 })
        : Response.json(
            { message: { id: "fixture", status: "queued", channel: "email" } },
            { status: 202 },
          );
    };
    try {
      const cool = () =>
        db
          .update(log)
          .set({ createdAt: Date.now() - 65000 })
          .where(eq(log.action, "setup_email"));
      await assert.rejects(requestSetupCode(admin), { status: 403 });
      assert.deepEqual(await requestSetupCode(student), { sent: true });
      assert.equal(sent, 1);
      await assert.rejects(requestSetupCode(student), { status: 429 });
      assert.equal(sent, 1);
      const pending = await db.query.verification.findFirst({
        where: eq(v.id, setupId(student.id)),
      });
      assert.ok(pending && !pending.value.split(":").includes(code));
      const wrong = code === "123456" ? "000000" : "123456";
      for (let i = 0; i < 5; i++)
        await assert.rejects(finishSetup(student, { ...body, code: wrong }), {
          status: 403,
        });
      await assert.rejects(finishSetup(student, { ...body, code }), {
        status: 403,
      });
      await cool();
      await requestSetupCode(student);
      await db.update(v).set({ expiresAt: new Date(1) });
      await assert.rejects(finishSetup(student, { ...body, code }), {
        status: 403,
      });
      await cool();
      fail = true;
      await assert.rejects(requestSetupCode(student), { status: 503 });
      await assert.rejects(finishSetup(student, { ...body, code }), {
        status: 403,
      });
      await cool();
      fail = false;
      await requestSetupCode(student);
      const reset = await resetStudentPassword(admin, { userId: student.id });
      const updated = { ...body, currentPassword: reset.temporaryPassword };
      await assert.rejects(finishSetup(student, { ...updated, code }), {
        status: 403,
      });
      await cool();
      await requestSetupCode(student);
      await cool();
      await assert.rejects(requestSetupCode(student), { status: 429 });
      assert.equal(sent, 5);
      await finishSetup(student, { ...updated, code });
      assert.equal((await db.query.verification.findMany()).length, 0);
      await assert.rejects(requestSetupCode(student), { status: 403 });
      assert.equal((await db.query.studentPasswordSetup.findMany()).length, 1);
    } finally {
      global.fetch = original;
    }
  } finally {
    db.$client.close();
  }
});
