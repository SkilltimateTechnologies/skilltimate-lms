import { test } from "node:test";
import assert from "node:assert/strict";
import { campusSignIn } from "../src/lib/campus-signin";

test("500 distinct students can sign in together with bounded in-flight database work", async () => {
  let active = 0, peak = 0;
  const responses = await Promise.all(Array.from({ length: 500 }, (_, i) =>
    campusSignIn(`person${i}@campus.test`, async () => {
      peak = Math.max(peak, ++active);
      await new Promise<void>((resolve) => setImmediate(resolve));
      active--;
      return new Response(null, { status: 200 });
    }),
  ));
  assert.equal(responses.filter((r) => r.ok).length, 500);
  assert.ok(peak > 1 && peak <= 32);
});

test("Repeated attempts count only against the same normalized username", async () => {
  const ok = async () => new Response(null, { status: 200 });
  for (let n=0; n<3; n++) assert.equal((await campusSignIn("A@test.invalid", ok)).status, 200);
  const limited = await campusSignIn(" a@test.invalid ", ok);
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("Retry-After")) > 0);
  assert.equal((await campusSignIn("b@test.invalid", ok)).status, 200);
});
