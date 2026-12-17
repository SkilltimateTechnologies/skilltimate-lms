import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { lease, acceptsLease, examAccess } from "../src/lib/exam-client";
import { checkWindows, checkStartup } from "../src/lib/windows-assessment";

const token = randomBytes(32).toString("hex"),
  secret = randomBytes(32).toString("hex");
test("Only fresh assessment leases bound to the current login can open papers", () => {
  const now = Date.now();
  const ready = lease(null, secret, now);
  const live = lease(token, secret, now);
  assert.equal(acceptsLease(ready, null, secret, now), true);
  assert.equal(acceptsLease(live, token, secret, now), true);
  // A few minutes without contact (lost Wi-Fi) must not end the session.
  assert.equal(acceptsLease(lease(token, secret, now - 299000), token, secret, now), true);
  for (const cookie of [
    ready,
    undefined,
    live + "1",
    "old-v1",
    lease(token, secret, now - 301000),
    lease(token, secret, now + 61000),
  ])
    assert.equal(acceptsLease(cookie, token, secret, now), false);
  assert.equal(acceptsLease(live, null, secret, now), false);
  assert.equal(acceptsLease(live, token + "x", secret, now), false);
  assert.equal(acceptsLease(live, token, undefined, now), false);
  assert.equal(examAccess("admin", false, false), "preview");
  assert.equal(examAccess("student", true, false), "desktop");
  for (const role of ["student", "instructor", null, undefined])
    assert.equal(examAccess(role, false, false), "download");
  // With browser exams switched on, only students without the app change: they get the paper unlocked.
  assert.equal(examAccess("student", false, true), "web");
  assert.equal(examAccess("student", true, true), "desktop");
  assert.equal(examAccess("admin", false, true), "preview");
  assert.equal(examAccess("student", false), "download", "off unless LMS_EXAM_WEB=on");
});
test("Missing, indeterminate or negative Windows assessment status blocks entry", async () => {
  for (const state of [
    '{"secure":false}',
    '{"secure":"false"}',
    "{}",
    "true",
    "broken",
    null,
  ])
    assert.equal(
      await checkWindows({ isEnvironmentSecure: (cb) => cb(state) }),
      false,
    );
  assert.equal(await checkWindows(undefined), false);
  assert.equal(
    await checkWindows({
      isEnvironmentSecure: () => {
        throw Error();
      },
    }),
    false,
  );
  for (const secure of [true, "true"])
    assert.equal(
      await checkWindows({
        isEnvironmentSecure: (cb) => cb(JSON.stringify({ secure })),
      }),
      true,
    );
});
test("Launch ticket is single use, including concurrent claims, and expires", async () => {
  process.env.DATABASE_URL = "file::memory:?cache=shared";
  process.env.TURSO_AUTH_TOKEN = "";
  const { db } = await import("../src/db");
  const { readFileSync } = await import("node:fs");
  await db.$client.executeMultiple(
    readFileSync("drizzle/0000_peaceful_scarecrow.sql", "utf8"),
  );
  const { issueTicket, consumeTicket } =
    await import("../src/services/assessment-ticket");
  try {
    const ticket = await issueTicket();
    assert.match(ticket, /^[a-zA-Z0-9_-]{43}$/);
    assert.equal(await consumeTicket("wrong"), false);
    const pair = await Promise.all([
      consumeTicket(ticket),
      consumeTicket(ticket),
    ]);
    assert.equal(pair.filter(Boolean).length, 1);
    const expired = await issueTicket();
    await db.$client.execute("update verification set expires_at=0");
    assert.equal(await consumeTicket(expired), false);
  } finally {
    db.$client.close();
  }
});
test("Start-up waits for Windows readiness but never permits normal mode", async () => {
  let n = 0;
  const late = {
    isEnvironmentSecure(cb: (value: unknown) => void) {
      cb({ secure: ++n === 2 });
    },
  };
  assert.equal(await checkStartup(() => late), true);
  assert.equal(n, 2);
  assert.equal(
    await checkStartup(() => ({
      isEnvironmentSecure: (cb) => cb({ secure: false }),
    })),
    false,
  );
  assert.equal(await checkStartup(() => undefined), false);
});
test("An app-only request cannot renew or claim a Windows assessment", async () => {
  const { secureRequest } = await import("../src/lib/windows-assessment");
  assert.equal(secureRequest({ client: "portable-3" }), false);
  assert.equal(secureRequest({ client: "portable-4", secure: "true" }), false);
  assert.equal(secureRequest({ client: "portable-4", secure: false }), false);
  assert.equal(secureRequest({ secure: true }), false);
  assert.equal(secureRequest({ client: "portable-4", secure: true }), true);
});
test("Permissive mode cannot qualify as Windows lockdown", async () => {
  for (const enabled of [true, false, undefined, null]) {
    const ok = await checkWindows({
      isEnvironmentSecure: (cb) => cb({ secure: true }),
      getPermissiveMode: (cb) => cb(enabled),
    });
    assert.equal(ok, enabled === false);
  }
});
