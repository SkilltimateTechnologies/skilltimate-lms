import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
process.env.DATABASE_URL = "file::memory:?cache=shared";
delete process.env.TURSO_AUTH_TOKEN;
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");
test("Account only changes the signed-in user’s name and optional phone", async () => {
  const { db, schema } = await import("../src/db");
  try {
    await db.$client.executeMultiple(
      readFileSync("drizzle/0000_peaceful_scarecrow.sql", "utf8"),
    );
    await db
      .insert(schema.user)
      .values(
        ["learner", "peer"].map((id) => ({
          id,
          name: id,
          email: `${id}@example.test`,
          createdAt: new Date(),
          updatedAt: new Date(),
        })),
      );
    const { readProfile, saveProfile } =
      await import("../src/services/profile");
    await db.$client.executeMultiple(
      readFileSync("drizzle/0001_account_phone.sql", "utf8"),
    );
    await db.$client.executeMultiple(
      readFileSync("drizzle/0006_personal_email.sql", "utf8"),
    );
    await db.$client.executeMultiple(
      readFileSync("drizzle/0007_account_directory.sql", "utf8"),
    );
    const user = { id: "learner" };
    await db.insert(schema.personalEmails).values({
      userId: user.id, email: "private@example.test", verifiedAt: Date.now(),
    });
    assert.equal((await readProfile(user)).phone, "");
    for (const input of [
      { name: " ", phone: "" },
      { name: "Wrong", phone: "abc123" },
      { name: "Wrong", phone: "123" },
      { name: "Wrong", phone: "1".repeat(16) },
      { phone: 1234 },
      null,
    ])
      await assert.rejects(saveProfile(user, input), { status: 422 });
    assert.equal((await readProfile(user)).name, "learner");
    await saveProfile(user, {
      id: "peer",
      userId: "peer",
      username: "different@example.test",
      email: "other@example.test",
      role: "admin",
      name: "  Test Learner ",
      phone: " +91 98765 43210 ",
    });
    assert.deepEqual(await readProfile(user), {
      name: "Test Learner",
      username: "learner@example.test",
      email: "private@example.test",
      phone: "+91 98765 43210",
    });
    assert.deepEqual(await readProfile({ id: "peer" }), {
      name: "peer",
      username: "peer@example.test",
      email: null,
      phone: "",
    });
    assert.ok(
      (await db.select().from(schema.user)).every((u) => u.role === "student"),
    );
    await saveProfile(user, { name: "Test Learner", phone: "" });
    assert.equal((await readProfile(user)).phone, "");
  } finally {
    db.$client.close();
  }
});