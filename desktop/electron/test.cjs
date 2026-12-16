const test = require("node:test");
const assert = require("node:assert/strict");
const { assessmentUrl, allowSender, launch } = require("./policy.cjs");
const token = "B".repeat(43);
test("Only launch the pinned Windows assessment URL with mandatory lockdown", async () => {
  assert.equal(
    assessmentUrl(token),
    `ms-edu-secureassessment:https://learn.skilltimate.com/assessment?launch=${token}#enforceLockdown`,
  );
  for (const bad of [
    null,
    "https://example.org",
    token + "#x",
    token + "?foo",
    token + "&enableScreenCapture",
    token.slice(1),
    token + "\n",
  ])
    assert.throws(() => assessmentUrl(bad));
  assert.equal(allowSender("examapp://local/index.html"), true);
  for (const url of [
    "https://learn.skilltimate.com",
    "examapp://local/index.html#bad",
    "examapp://local.evil/index.html",
  ])
    assert.equal(allowSender(url), false);
  const calls = [];
  const open = async (uri) => calls.push(uri);
  await assert.rejects(launch(async () => ({ ok: false }), open));
  await assert.rejects(
    launch(
      async () => ({ ok: true, json: async () => ({ ticket: "broken" }) }),
      open,
    ),
  );
  assert.deepEqual(calls, []);
  await launch(async (url, options) => {
    assert.equal(url, "https://learn.skilltimate.com/api/assessment/launch");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers["X-Skilltimate-Launcher"], "portable-4");
    return { ok: true, json: async () => ({ ticket: token }) };
  }, open);
  assert.deepEqual(calls, [assessmentUrl(token)]);
});
test("No full-screen web fallback or local exam after handoff", () => {
  const source = require("node:fs").readFileSync("main.cjs", "utf8");
  assert.ok(source.includes("shell.openExternal(uri)"));
  assert.doesNotMatch(
    source,
    /win\.setFullScreen|win\.loadURL\(entry|setKiosk|globalShortcut/,
  );
});
