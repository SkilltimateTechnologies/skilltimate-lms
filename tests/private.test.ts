import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
process.env.DATABASE_URL = "file::memory:?cache=shared";
delete process.env.TURSO_AUTH_TOKEN;
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
test("staff can issue a student login but anonymous signup cannot create an account", async () => {
  const { db, schema } = await import("../src/db");
  await db.$client.executeMultiple(
    readFileSync("drizzle/0000_peaceful_scarecrow.sql", "utf8"),
  );
  const { auth } = await import("../src/lib/auth");
  const body = {
    name: "Test learner",
    email: "student@example.test",
    password: randomBytes(20).toString("hex"),
  };
  try {
    const res = await auth.handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify(body),
      }),
    );
    assert(
      [400, 403, 404].includes(res.status),
      `signup responded ${res.status}`,
    );
    assert.equal((await db.select().from(schema.user)).length, 0);
    await auth.api.createUser({ body });
    const session = await auth.api.signInEmail({
      body: { email: body.email, password: body.password },
    });
    assert.equal(session.user.role, "student");
  } finally {
    db.$client.close();
  }
});
