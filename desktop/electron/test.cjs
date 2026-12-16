const test = require("node:test");
const assert = require("node:assert/strict");
const {
  allowSender,
  allowPage,
  requestTicket,
  entry,
} = require("./policy.cjs");
const { readFileSync } = require("node:fs");
const origin = "https://learn.skilltimate.com";
test("Only the pinned app and assessment pages control this window", () => {
  assert.equal(entry, origin + "/assessment");
  assert.equal(allowSender("examapp://local/index.html"), true);
  assert.equal(allowSender(entry), false);
  for (const path of [
    "/",
    "/assessment",
    "/first-password",
    "/learn/exams",
    "/learn/results",
    "/exam/ab-12",
    "/learn/results/x",
  ])
    assert.equal(allowPage(origin + path), true);
  for (const url of [
    origin + ".example.org/",
    origin + "@example.org/",
    origin + "/studio",
    origin + "/api/auth",
    "file:///index.html",
    "https://other.invalid/",
    "ms-edu-secureassessment:",
    "javascript:void(0)",
    "bad",
    "blob:" + origin + "/",
  ])
    assert.equal(allowPage(url), false);
});
test("App-only release never hands the user to a system assessment host", () => {
  const source = [
    "main.cjs",
    "preload.cjs",
    "policy.cjs",
    "ui/index.html",
    "ui/launch.js",
  ]
    .map((p) => readFileSync(p, "utf8"))
    .join(" ");
  assert.doesNotMatch(
    source,
    /ms-edu-secureassessment|openExternal|Take a Test|shutdown\.exe|logoff|LockWorkStation|enforceLockdown|setKiosk/i,
  );
});
test("A launch requires a valid short-lived ticket from Learn", async () => {
  const token = "B".repeat(43);
  for (const ticket of [
    null,
    "",
    token + "\n",
    token + "#x",
    "https://other.invalid",
  ])
    await assert.rejects(
      requestTicket(async () => ({ ok: true, json: async () => ({ ticket }) })),
    );
  await assert.rejects(requestTicket(async () => ({ ok: false })));
  assert.equal(
    await requestTicket(async (url, opts) => {
      assert.equal(url, origin + "/api/assessment/launch");
      assert.equal(opts.headers["X-Skilltimate-Launcher"], "portable-3");
      assert.equal(opts.redirect, "error");
      return { ok: true, json: async () => ({ ticket: token }) };
    }),
    token,
  );
});
