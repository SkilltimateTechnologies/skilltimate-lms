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

test("The exam runs inside the locked window: no helper program, no external handoff, no unlocked fallback", () => {
  const main = fs.readFileSync("main.cjs", "utf8");
  assert.doesNotMatch(main, /child_process|spawn|openExternal|globalShortcut/);
  assert.match(main, /const secure = \(\) => locked\(\) && screens\(\) === 1/);
  assert.match(main, /win\.isKiosk\(\) && win\.isFullScreen\(\) && win\.isVisible\(\)/);
  // Pretending about the number of displays is for unpackaged QA only.
  assert.match(main, /\(!app\.isPackaged && Number\(process\.env\.SKILLTIMATE_QA_SCREENS\)\)/);
  assert.match(main, /if \(screens\(\) !== 1\) \{\s+unlock\(\);\s+return showLocal\("screens"\);/);
  assert.match(main, /if \(!\(await whenLocked\(8000\)\)\) return showLocal\("unlocked"\)/);
  const preload = fs.readFileSync("preload.cjs", "utf8");
  assert.equal((preload.match(/exposeInMainWorld/g) || []).length, 2);
  assert.doesNotMatch(preload, /secure:\s*true/);
});

test("One universal disk image, signed without an Apple account, with the same hardening as Windows", () => {
  const { build, version } = require("./package.json");
  assert.match(version, /^1\./);
  assert.equal(build.appId, "com.skilltimate.exams");
  assert.deepEqual(build.mac.target, [{ target: "dmg", arch: ["universal"] }]);
  assert.equal(build.mac.identity, "-");
  assert.equal(build.mac.artifactName, "Skilltimate-Exams-Mac.dmg");
  assert.equal(build.electronFuses.runAsNode, false);
  assert.equal(build.electronFuses.onlyLoadAppFromAsar, true);
  assert.equal(build.electronFuses.enableEmbeddedAsarIntegrityValidation, true);
  // No stored cookies, so no keychain prompt in the middle of a locked screen.
  assert.equal(build.electronFuses.enableCookieEncryption, false);
  for (const name of Object.keys(policy.files))
    assert.ok(fs.existsSync("ui/" + name), name);
  const shell = fs.readFileSync("ui/shell.js", "utf8");
  for (const view of ["connecting", "offline", "stopped", "screens", "unlocked"])
    assert.match(shell, new RegExp("\\b" + view + ": \\["), view);
});
