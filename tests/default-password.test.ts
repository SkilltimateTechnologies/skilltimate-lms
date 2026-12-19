import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
process.env.DATABASE_URL = "file::memory:?cache=shared";
delete process.env.TURSO_AUTH_TOKEN;
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
test("Every student who has not chosen a password is put on the default one; everyone else is left alone", async (t) => {
  const { db, schema: s } = await import("@/db");
  const { auth } = await import("@/lib/auth");
  const { eq } = await import("drizzle-orm");
  const { needsSetup } = await import("@/lib/student-setup");
  const { DEFAULT_STUDENT_PASSWORD: fallback } =
    await import("@/lib/student-starter");
  const { applyDefaultPassword, finishSetup, resetStudentPassword } =
    await import("@/services/student-passwords");
  try {
    for (const file of readdirSync("drizzle")
      .filter((f) => f.endsWith(".sql"))
      .sort())
      await db.$client.executeMultiple(readFileSync(`drizzle/${file}`, "utf8"));
    assert.equal(fallback, "Welcome@123");
    const secret = () => randomBytes(18).toString("base64url");
    const old = secret(),
      personal = secret();
    const make = async (
      name: string,
      password: string,
      role?: "admin" | "instructor",
    ) =>
      (
        await auth.api.createUser({
          // Better Auth types know only its built-in roles; "instructor" is ours.
          body: { role: role as "admin", name, email: `${name}@example.test`, password },
        })
      ).user;
    const signIn = (who: { email: string }, password: string) =>
      auth.api.signInEmail({ body: { email: who.email, password } });
    const hashOf = async (who: { id: string }) =>
      (await db.query.account.findFirst({ where: eq(s.account.userId, who.id) }))!
        .password;
    const admin = await make("staff", old, "admin");
    const teacher = await make("teacher", old, "instructor");
    const fresh = await make("fresh", old); // never signed in
    const waiting = await make("waiting", old); // signed in, has not chosen a password yet
    const settled = await make("settled", old); // chose their own password
    const onDefault = await make("ondefault", fallback); // already on the default
    const disabled = await make("disabled", old); // LMS switched off
    const racing = await make("racing", old); // chooses a password while the run is under way
    await signIn(waiting, old);
    await finishSetup(settled, { currentPassword: old, newPassword: personal });
    await signIn(settled, personal);
    await db.update(s.user).set({ banned: true }).where(eq(s.user.id, disabled.id));
    const before = {
      admin: await hashOf(admin),
      teacher: await hashOf(teacher),
      settled: await hashOf(settled),
      onDefault: await hashOf(onDefault),
    };

    await assert.rejects(applyDefaultPassword(teacher), { status: 403 });
    await assert.rejects(applyDefaultPassword(fresh), { status: 403 });

    // A class may be signing in while this runs: no open transaction.
    const transaction = t.mock.method(db.$client, "transaction");
    // One student finishes choosing a password after the run has read the list and before it writes.
    const batch = db.batch.bind(db);
    let raced = false;
    const writes = t.mock.method(
      db,
      "batch",
      async (statements: Parameters<typeof batch>[0]) => {
        if (!raced) {
          raced = true;
          writes.mock.restore();
          await finishSetup(racing, { currentPassword: old, newPassword: personal });
        }
        return batch(statements);
      },
    );
    const run = await applyDefaultPassword(admin);
    assert.equal(raced, true);
    assert.equal(transaction.mock.callCount(), 0);
    transaction.mock.restore();
    assert.deepEqual(run, { pending: 5, changed: 3, alreadyDefault: 1 });
    // The half-finished sign-in was ended; the settled student stays signed in.
    const sessions = (await db.query.session.findMany()).map((x) => x.userId);
    assert.ok(!sessions.includes(waiting.id));
    assert.ok(sessions.includes(settled.id));

    // Changed: the default works, the old password does not, and they still have to choose their own.
    for (const who of [fresh, waiting]) {
      await assert.rejects(signIn(who, old));
      await signIn(who, fallback);
      assert.equal(await needsSetup(who), true);
    }
    assert.notEqual(await hashOf(fresh), await hashOf(waiting)); // each has its own salt
    // Untouched: own passwords, staff, and the student already on the default.
    assert.equal(await hashOf(admin), before.admin);
    assert.equal(await hashOf(teacher), before.teacher);
    assert.equal(await hashOf(settled), before.settled);
    assert.equal(await hashOf(onDefault), before.onDefault);
    await signIn(racing, personal);
    await assert.rejects(signIn(racing, fallback));
    await assert.rejects(signIn(settled, fallback));
    assert.equal(await needsSetup(settled), false);
    assert.equal(await needsSetup(racing), false);
    // Each change is in the history under the admin, without the password.
    const logs = (await db.query.activityLog.findMany()).filter(
      (x) => x.action === "reset_password",
    );
    assert.deepEqual(
      logs.map((x) => x.entityId).sort(),
      [fresh.id, waiting.id, disabled.id].sort(),
    );
    assert.ok(logs.every((x) => x.userId === admin.id));
    assert.ok(!JSON.stringify(logs).includes(fallback));

    // Running it again changes nobody.
    assert.deepEqual(await applyDefaultPassword(admin), {
      pending: 4,
      changed: 0,
      alreadyDefault: 4,
    });

    // The default can never be chosen as a personal password, and an admin reset puts it back.
    await assert.rejects(
      finishSetup(fresh, { currentPassword: fallback, newPassword: fallback }),
      { status: 422 },
    );
    const late = await make("late", old); // added by hand later with some other temporary password
    await assert.rejects(
      finishSetup(late, { currentPassword: old, newPassword: fallback }),
      { status: 422 },
    );
    await finishSetup(fresh, { currentPassword: fallback, newPassword: personal });
    await signIn(fresh, personal);
    const reset = await resetStudentPassword(admin, { userId: fresh.id });
    assert.equal(reset.temporaryPassword, fallback);
    await assert.rejects(signIn(fresh, personal));
    await signIn(fresh, fallback);
    assert.equal(await needsSetup(fresh), true);
    assert.equal(
      (await db.query.session.findMany()).filter((x) => x.userId === fresh.id).length,
      1,
    );
  } finally {
    db.$client.close();
  }
});
