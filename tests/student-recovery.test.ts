import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
process.env.DATABASE_URL = "file::memory:?cache=shared";
delete process.env.TURSO_AUTH_TOKEN;
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
test("Student activation and recovery require separate email proof; no staff reset or shared session", async () => {
  const { db, schema: s } = await import("@/db");
  const { auth } = await import("@/lib/auth");
  const recovery = await import("@/services/student-passwords");
  const { eq } = await import("drizzle-orm");
  const original = global.fetch;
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
    const initial = secret();
    const email = "student@example.test";
    const student = (
      await auth.api.createUser({
        body: { name: "A&B<em> Student", email, password: initial },
      })
    ).user;
    const admin = (
      await auth.api.createUser({
        body: {
          role: "admin",
          name: "Admin",
          email: "staff@example.test",
          password: secret(),
        },
      })
    ).user;
    process.env.ZAVUDEV_API_KEY = secret();
    process.env.ZAVU_EMAIL_FROM = "test@example.test";
    const sentMessages: { subject: string; text: string; htmlBody: string }[] =
      [];
    let code = "",
      sent = 0;
    global.fetch = async (url, opts) => {
      assert.equal(url, "https://api.zavu.dev/v2/messages");
      const data = JSON.parse(String(opts?.body));
      assert.equal(data.to, email);
      assert.ok(!data.text.includes(initial));
      code = data.text.match(/\b\d{6}\b/)[0];
      sentMessages.push(data);
      sent++;
      return Response.json(
        { message: { id: "test", channel: "email", status: "queued" } },
        { status: 202 },
      );
    };
    const request = recovery.requestStudentCode,
      finish = recovery.finishStudentRecovery;
    assert.equal(typeof request, "function");
    for (const target of [admin.email, "not-on-list@example.test"])
      await request(target, "recovery");
    assert.equal(sent, 0);
    await request(email, "first");
    assert.equal(sent, 1);
    assert.equal((await db.query.session.findMany()).length, 0);
    const personal = secret(),
      replacement = secret();
    const activate = {
      email,
      code,
      newPassword: personal,
      purpose: "first" as const,
    };
    await assert.rejects(finish({ ...activate, purpose: "recovery" }), {
      status: 403,
    });
    await assert.rejects(finish({ ...activate, email: admin.email }), {
      status: 403,
    });
    await assert.rejects(finish({ ...activate, newPassword: "short" }), {
      status: 422,
    });
    await finish(activate);
    assert.equal((await db.query.studentPasswordSetup.findMany()).length, 1);
    await assert.rejects(finish(activate), { status: 403 });
    const login = (password: string) =>
      auth.api.signInEmail({ body: { email, password } });
    await login(personal);
    assert.equal((await db.query.session.findMany()).length, 1);
    await db
      .update(s.activityLog)
      .set({ createdAt: Date.now() - 70000 })
      .where(eq(s.activityLog.userId, student.id));
    await request(email, "first");
    assert.equal(sent, 1);
    await request(email.toUpperCase(), "recovery");
    assert.equal(sent, 2);
    await request(email, "recovery");
    assert.equal(sent, 2);
    for (const [i, title] of [
      "Verify your email",
      "Reset your password",
    ].entries()) {
      const message = sentMessages[i];
      assert.ok(
        message.htmlBody?.includes(title),
        "missing branded verification message",
      );
      assert.ok(message.htmlBody.includes(message.text.match(/\b\d{6}\b/)![0]));
      assert.ok(message.htmlBody.includes("10 minutes"));
      assert.ok(message.htmlBody.includes("Hi A&amp;B&lt;em&gt;,"));
      assert.ok(!message.htmlBody.includes(initial));
      assert.doesNotMatch(message.subject, /\d{6}/);
    }
    const reset = {
      email,
      code,
      purpose: "recovery" as const,
      newPassword: replacement,
    };
    await assert.rejects(
      finish({ ...reset, code: code === "999999" ? "000000" : "999999" }),
      { status: 403 },
    );
    assert.equal((await db.query.session.findMany()).length, 1);
    await finish(reset);
    assert.equal((await db.query.session.findMany()).length, 0);
    await assert.rejects(finish(reset), { status: 403 });
    await login(replacement);
    assert.equal((await db.query.studentPasswordSetup.findMany()).length, 1);
    assert.equal((await db.query.verification.findMany()).length, 0);
  } finally {
    global.fetch = original;
    db.$client.close();
  }
});
