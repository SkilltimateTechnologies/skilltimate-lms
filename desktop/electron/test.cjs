const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const policy = require("./policy.cjs");
const ticket = "B".repeat(43);
const live = "https://learn.skilltimate.com";

test("The installed app is pinned to the production LMS; only unpackaged QA may use loopback", () => {
  assert.equal(policy.pick(true, "http://127.0.0.1:4000"), live);
  assert.equal(policy.pick(true, undefined), live);
  assert.equal(policy.pick(false, undefined), live);
  assert.equal(policy.pick(false, "http://127.0.0.1:4000"), "http://127.0.0.1:4000");
  for (const bad of [
    "https://evil.example",
    "http://127.0.0.1:4000/x",
    "http://127.0.0.1.evil.example:4000",
    "http://localhost:4000",
    "http://127.0.0.1:4000@evil.example",
  ])
    assert.equal(policy.pick(false, bad), live);
});

test("Only a well-formed single-use ticket becomes an entry URL", () => {
  assert.equal(policy.entry(live, ticket), `${live}/assessment?launch=${ticket}`);
  for (const bad of [null, "x", ticket + "#x", ticket + "&a=1", ticket.slice(1), ticket + "\n"])
    assert.throws(() => policy.entry(live, bad));
});

test("The window can reach the LMS and the fixed local files, nothing else", () => {
  for (const url of [live + "/", live + "/exam/abc?x=1", "examapp://local/index.html", "examapp://local/paused.html", "examapp://local/style.css", "data:image/png;base64,AA==", "blob:" + live + "/1"])
    assert.equal(policy.allowed(live, url), true, url);
  for (const url of [
    "https://learn.skilltimate.com.evil.example/",
    "https://evil.example/",
    "http://learn.skilltimate.com/",
    "https://user:pw@learn.skilltimate.com/",
    "https://www.google.com/search?q=answer",
    "file:///C:/Windows/win.ini",
    "examapp://local/../main.cjs",
    "examapp://local/%2e%2e/main.cjs",
    "examapp://evil/index.html",
    "examapp://local/index.html?x",
    "ms-edu-secureassessment:" + live,
    "javascript:alert(1)",
  ])
    assert.equal(policy.allowed(live, url), false, url);
  assert.equal(policy.inside(live, "examapp://local/index.html"), false);
});

test("The exam runs inside the guarded window: no external handoff, no unlocked fallback", () => {
  const main = fs.readFileSync("main.cjs", "utf8");
  assert.doesNotMatch(main, /openExternal|ms-edu-secureassessment|resizable:\s*false|globalShortcut/);
  assert.match(main, /const handoff = !guardPipe && app\.isPackaged/);
  assert.match(main, /const secure = \(\) => !!guard && locked && alive\(\) && fills\(\)/);
  assert.match(main, /pipe\.once\("close", \(\) => app\.exit\(0\)\)/);
  const preload = fs.readFileSync("preload.cjs", "utf8");
  assert.equal((preload.match(/exposeInMainWorld/g) || []).length, 2);
  assert.doesNotMatch(preload, /secure:\s*true/);
});

test("Setup installs per user over the old launcher and ships the guard", () => {
  const { build, version } = require("./package.json");
  assert.match(version, /^5\./);
  assert.equal(build.appId, "com.skilltimate.exams");
  assert.ok(build.win.target.includes("nsis"));
  assert.equal(build.win.requestedExecutionLevel, "asInvoker");
  assert.equal(build.nsis.perMachine, false);
  assert.equal(build.nsis.oneClick, true);
  assert.equal(build.nsis.createDesktopShortcut, true);
  assert.equal(build.nsis.createStartMenuShortcut, true);
  assert.equal(build.nsis.artifactName, "Skilltimate-Exams-Setup.exe");
  assert.deepEqual(build.extraResources, [
    { from: "guard/SkilltimateGuard.exe", to: "guard/SkilltimateGuard.exe" },
  ]);
  for (const name of Object.keys(policy.files))
    assert.ok(fs.existsSync("ui/" + name), name);
});
