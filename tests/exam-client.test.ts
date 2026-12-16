import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { lease, acceptsLease, examAccess } from "../src/lib/exam-client";
import { checkDesktop, closeExamClient } from "../src/lib/desktop-assessment";

const token = randomBytes(32).toString("hex"),
  secret = randomBytes(32).toString("hex");
test("Only fresh assessment leases bound to the current login can open papers", () => {
  const now = Date.now();
  const ready = lease(null, secret, now);
  const live = lease(token, secret, now);
  assert.equal(acceptsLease(ready, null, secret, now), true);
  assert.equal(acceptsLease(live, token, secret, now), true);
  for (const cookie of [
    ready,
    undefined,
    live + "1",
    "old-v1",
    lease(token, secret, now - 61000),
    lease(token, secret, now + 61000),
  ])
    assert.equal(acceptsLease(cookie, token, secret, now), false);
  assert.equal(acceptsLease(live, null, secret, now), false);
  assert.equal(acceptsLease(live, token + "x", secret, now), false);
  assert.equal(acceptsLease(live, token, undefined, now), false);
  assert.equal(examAccess("admin", false), "preview");
  assert.equal(examAccess("student", true), "desktop");
  for (const role of ["student", "instructor", null, undefined])
    assert.equal(examAccess(role, false), "download");
});
test("Unavailable, windowed and invalid clients are not desktop assessments", async () => {
  assert.equal(await checkDesktop(undefined), false);
  assert.equal(await checkDesktop({ isFullScreen: async () => false }), false);
  assert.equal(
    await checkDesktop({
      isFullScreen: async () => {
        throw Error();
      },
    }),
    false,
  );
  assert.equal(await checkDesktop({ isFullScreen: async () => true }), true);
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
test("Exit sends only a close request to this app", () => {
  let closed = 0;
  assert.equal(closeExamClient(undefined), false);
  assert.equal(
    closeExamClient({
      close: () => {
        closed++;
      },
    }),
    true,
  );
  assert.equal(closed, 1);
  assert.equal(
    closeExamClient({
      close: () => {
        throw Error();
      },
    }),
    false,
  );
});
