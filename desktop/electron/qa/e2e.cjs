// Runs inside the unpackaged app (as its entry script) and drives the real LMS pages.
// Started by qa/e2e.py behind the guard. Synthetic accounts on a disposable loopback server only,
// except SKILLTIMATE_QA_MODE=signin, which stops at the sign-in page and never logs in.
const { app, BrowserWindow, screen, desktopCapturer } = require("electron");
const fs = require("node:fs"), path = require("node:path"), assert = require("node:assert/strict");
const dir = process.env.SKILLTIMATE_QA_DIR, mode = process.env.SKILLTIMATE_QA_MODE || "full";
const live = process.env.SKILLTIMATE_QA_LIVE === "1", intruder = process.env.SKILLTIMATE_QA_INTRUDER === "1";
const say = (...x) => fs.appendFileSync(path.join(dir, "e2e.log"), x.join(" ") + "\n");
app.setPath("userData", path.join(dir, "profile"));
require(path.join(process.cwd(), "main.cjs"));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => {
  let w;
  try {
    for (let i = 0; i < 80 && !w; i++) { w = BrowserWindow.getAllWindows()[0]; await sleep(100); }
    const wc = w.webContents;
    let step = "start";
    wc.on("console-message", (e) => { if (e.level === "error") say("PAGE ERROR at", step, new URL(wc.getURL()).pathname.slice(0, 12), String(e.message).slice(0, 110)); });
    const js = (code) => wc.executeJavaScript(code, true);
    const text = () => js('document.body ? document.body.innerText : ""').catch(() => "");
    const until = async (check, ms = 15000, what = "") => {
      for (let i = 0; i < ms / 150; i++) { if (await Promise.resolve(check()).catch(() => false)) return; await sleep(150); }
      throw Error("Timed out: " + (what || check.toString().slice(0, 90)));
    };
    const see = (s, ms) => until(async () => (await text()).includes(s), ms, "text " + s);
    const fills = () => { const b = w.getBounds(), d = screen.getPrimaryDisplay().bounds; return b.width >= d.width - 2 && b.height >= d.height - 2; };
    const find = (name) => `[...document.querySelectorAll('button,a')].find(b=>b.offsetParent!==null&&!b.disabled&&b.innerText.trim()===${JSON.stringify(name)})`;
    const real = async (expr) => {
      const p = await js(`(()=>{const b=(${expr}).getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`), f = screen.getPrimaryDisplay().scaleFactor, o = w.getContentBounds();
      process.emit("skilltimate:qa", `click ${Math.round((o.x + p[0]) * f)} ${Math.round((o.y + p[1]) * f)}`);
      await sleep(700);
    };
    // Real mouse on the real screen in live runs; scripted clicks on the hidden desktop.
    const press = async (expr) => { await until(() => js(`!!(${expr})`), 15000, expr.slice(0, 80)); if (live) await real(expr); else await js(`(${expr}).click()`); await sleep(250); };
    const click = (name) => press(find(name));
    const paperShown = () => js(`(()=>{const p=document.querySelector('.paper-shell');return !!p&&p.offsetParent!==null})()`);

    if (mode === "emergency") {
      await see("Can’t reach Skilltimate", 25000); await sleep(1200);
      say("PRESSING Ctrl+Alt+Shift+Q");
      process.emit("skilltimate:qa", "chord 17 18 16 81");
      await sleep(8000); say("FAIL still running after the emergency keys"); app.exit(1); return;
    }
    if (mode === "offline") {
      await see("Can’t reach Skilltimate", 25000);
      assert(fills(), "status page must cover the screen");
      await js(`document.querySelector('#retry').click()`); await sleep(600);
      await see("Can’t reach Skilltimate", 25000);
      await until(() => js(`!document.querySelector('#retry').disabled`));
      say("PASS no connection: status page with Try again and Exit, still locked");
      await js(`document.querySelector('#exit').click()`);
      await sleep(2500); say("FAIL app still open after Exit"); app.exit(1); return;
    }

    await until(() => js(`!!document.querySelector('#username')&&!!document.querySelector('#password')`), 40000, "LMS sign-in page");
    const origin = new URL(wc.getURL()).origin;
    assert(fills(), "window must cover the screen: " + JSON.stringify(w.getBounds()));
    assert.equal(await js("typeof require"), "undefined");
    assert.equal(await js("new Promise(r=>window.SecureBrowser.security.isEnvironmentSecure(r))"), '{"secure":true}');
    assert.equal(await js("new URL(location.href).search"), "", "launch ticket must not stay in the address");
    await see("Exit secure mode", 8000);
    say("PASS locked window shows the LMS sign-in page in secure mode", new URL(wc.getURL()).pathname, "agent has client tag:", / SkilltimateExams\/\d/.test(wc.getUserAgent()));
    assert.equal(await js(`window.open('https://example.com/')===null`), true, "pop-ups must be refused");
    await js(`location.href='https://example.com/'`); await sleep(700);
    assert.equal(new URL(wc.getURL()).origin, origin, "must not leave the LMS");
    assert.equal(await js(`fetch('https://example.com/',{mode:'no-cors'}).then(()=>'reached',()=>'blocked')`), "blocked");
    say("PASS other sites cannot be opened or contacted from the exam window");
    if (mode === "signin") {
      await click("Exit secure mode");
      await sleep(6000); say("FAIL app still open after Exit secure mode"); app.exit(1); return;
    }

    const type = (sel, value) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
    const signIn = async (password) => {
      await until(() => js(`!!document.querySelector('#username')&&!!document.querySelector('#password')&&new URL(location.href).search===''`), 40000, "sign-in form");
      await type("#username", "student@example.invalid"); await type("#password", password);
      if (process.env.SKILLTIMATE_QA_RACE === "1") {
        // Start a secure-mode renewal whose answer the test proxy holds back, then sign in at once.
        await js(`fetch('/__qa/arm').then(r=>r.text())`);
        await js(`window.dispatchEvent(new Event('online'))`); await sleep(250);
      }
      await press(`[...document.querySelectorAll('form button[type=submit],form button.btn')].pop()`);
    };
    const chosen = () => js(`[...document.querySelectorAll('.paper-option input')].findIndex(i=>i.checked)`);
    await signIn(process.env.SKILLTIMATE_QA_PW);
    if (process.env.SKILLTIMATE_QA_PW2) {
      // First login with a temporary password, inside the locked client.
      await until(() => js(`!!document.querySelector('input[name=current]')`), 25000, "first-password form");
      await js(`(()=>{const f=n=>document.querySelector('input[name='+n+']');f('current').value=${JSON.stringify(process.env.SKILLTIMATE_QA_PW)};f('password').value=${JSON.stringify(process.env.SKILLTIMATE_QA_PW2)};f('confirm').value=${JSON.stringify(process.env.SKILLTIMATE_QA_PW2)}})()`);
      await click("Save password");
      await until(() => js(`!!document.querySelector('#username')&&new URL(location.href).search===''`), 40000, "sign-in again after the password change");
      assert.equal(await js("new Promise(r=>window.SecureBrowser.security.isEnvironmentSecure(r))"), '{"secure":true}');
      say("PASS first password set inside the client; asked to sign in again");
      await signIn(process.env.SKILLTIMATE_QA_PW2);
    }
    const prior = process.env.SKILLTIMATE_QA_ATTEMPT;
    await until(async () => (wc.getURL().includes("/exam/") && (await paperShown())) || (await js(`!!(${find(prior ? "Resume attempt" : "Start exam")})`)), 25000, "exam lobby");
    assert(!(await text()).includes("Download Exam Client"), "the locked client must show exams, not the download page");
    say("PASS signed in;", prior ? "the open exam is offered again" : "lobby lists the scheduled exam");
    if (!wc.getURL().includes("/exam/")) await click(prior ? "Resume attempt" : "Start exam");
    await until(() => wc.getURL().includes("/exam/") && paperShown(), 25000, "exam paper");
    const attempt = wc.getURL().split("/").pop();
    // React leaves the streamed copy of the paper in a hidden holder for a moment after a full
    // page load; a scripted click in that instant trips React's radio check. People are slower.
    step = "first answer"; await until(() => js(`!document.querySelector('div[hidden][id^="S:"] .paper-shell')`), 10000, "streamed copy removed");
    if (prior) {
      assert.equal(attempt, prior, "must reopen the same attempt");
      // The LMS reopens at the first unanswered question; the saved one is a step back.
      if ((await text()).includes("Question 2 of 2")) await click("Back");
      await see("Question 1 of 2");
      assert.equal(await chosen(), 1, "saved answer must still be selected");
      say("PASS reopened the same attempt with the saved answer");
    }
    await press(`document.querySelectorAll('.paper-option')[1]`);
    assert.equal(await chosen(), 1);
    if (mode === "leave") {
      await until(async () => /(^|\n)Saved(\n|$)/.test(await text()), 8000, "answer saved"); await sleep(800);
      fs.writeFileSync(path.join(dir, "attempt.txt"), attempt);
      say("LEFT the app closed in the middle of the exam");
      app.exit(0); return;
    }
    if (live) {
      process.emit("skilltimate:qa", "press 40"); await sleep(600);
      assert.equal(await chosen(), 2, "real Down arrow must move the answer");
      process.emit("skilltimate:qa", "press 38"); await sleep(600);
      w.setContentProtection(false); await sleep(800);
      const shot = (await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 1720, height: 720 } }))[0].thumbnail;
      w.setContentProtection(true);
      fs.writeFileSync(path.join(dir, "screen-exam.png"), shot.toPNG());
      const size = shot.getSize(), raw = shot.toBitmap();
      for (const [fx, fy] of [[0.985, 0.5], [0.5, 0.985], [0.015, 0.5]]) {
        const i = (Math.floor(size.height * fy) * size.width + Math.floor(size.width * fx)) * 4;
        assert(raw[i] > 200 && raw[i + 1] > 200 && raw[i + 2] > 200, "screen edge is not the exam page");
      }
      process.emit("skilltimate:qa", "selftest"); await sleep(1500);
      say("PASS real mouse and keyboard answered a question; photographed screen is covered edge to edge");
    }
    const outage = Number(process.env.SKILLTIMATE_QA_OUTAGE || 0);
    if (outage) {
      // The laptop loses its connection for longer than a minute, then gets it back.
      // Every request fails, as with no network. (The app allows one filter per session; put its own back afterwards.)
      const policy = require(path.join(process.cwd(), "policy.cjs"));
      wc.session.webRequest.onBeforeRequest((_info, answer) => answer({ cancel: true }));
      await see("Connection interrupted", 30000);
      assert(!(await paperShown()), "paper must be hidden while disconnected");
      await sleep(outage * 1000);
      assert((await text()).includes("Connection interrupted") && !(await text()).includes("Secure mode unavailable"), "must still be waiting, not ended");
      wc.session.webRequest.onBeforeRequest((info, answer) => answer({ cancel: !policy.allowed(origin, info.url) }));
      await until(paperShown, 20000, "paper back after reconnecting");
      assert.equal(await chosen(), 1, "answer must survive the outage");
      say("PASS connection lost for", outage, "seconds: paper hidden, then continued by itself with the answer kept");
    }
    const soak = Number(process.env.SKILLTIMATE_QA_SOAK || 0);
    if (soak) {
      // Several renewal cycles: the client must keep its secure-mode pass alive by itself.
      await sleep(soak * 1000);
      assert(await paperShown(), "paper must still be open after " + soak + " s");
      assert(!(await text()).includes("Secure mode unavailable"), "secure session must not have ended");
      say("PASS paper still open after", soak, "seconds");
    }
    step = "next"; await click("Next");
    step = "second answer"; await press(`document.querySelectorAll('.paper-option')[2]`);
    step = "after answers";
    if (intruder) {
      say("WAITING intruder");
      await until(async () => BrowserWindow.getAllWindows().length === 2 && !(await paperShown()), 30000, "paper covered");
      const hidden = Date.now();
      await until(async () => BrowserWindow.getAllWindows().length === 1 && (await paperShown()), 30000, "paper back");
      assert.equal(await js(`[...document.querySelectorAll('.paper-option input')].findIndex(i=>i.checked)`), 2, "answer must survive the interruption");
      say("PASS other app on the exam desktop: paper covered, then back by itself after ms", Date.now() - hidden);
    }
    await click("Finish"); await click("Submit exam");
    await until(() => wc.getURL().includes("/learn/results/"), 25000, "result page");
    await see("Finish & exit");
    const page = await text();
    assert(!/download|\.pdf/i.test(page.replace(/Leave secure mode[^.]*\./, "")) && !(await js(`!!document.querySelector('a[download],[data-pdf]')`)), "no PDF download in the client");
    // The exam window is still open: no score, pass mark or topic result may show yet.
    assert(/You can check your results at .* IST, or any time after that under Results in your Skilltimate Learn account/.test(page.replace(/\s+/g, " ")), "result notice missing: " + page.slice(0, 300));
    assert(!/\/1000|Passed|Below pass mark|Results by topic|correct,/.test(page), "a score is visible before the exam window ends");
    fs.writeFileSync(path.join(dir, "result.png"), (await wc.capturePage()).toPNG());
    say("PASS submitted", attempt.slice(0, 8), "result page shows when results open, no score and no PDF download");
    // Going back through history must never leave the LMS for the client's own status page.
    for (let i = 0; i < 8; i++) { await js(`history.back()`).catch(() => {}); await sleep(350); }
    assert.equal(new URL(wc.getURL()).origin, origin, "history must stay inside the LMS, got " + wc.getURL().slice(0, 40));
    say("PASS going back through history stays inside the LMS");
    await js(`location.assign('/learn/results')`); await until(() => new URL(wc.getURL()).pathname === "/learn/results", 15000, "results list");
    await see("Results");
    assert(!(await js(`[...document.querySelectorAll('button,a')].some(b=>/pdf|download/i.test(b.innerText))`)), "results list must not offer a PDF in the client");
    const list = (await text()).replace(/\s+/g, " ");
    assert(/Submitted Results at .* IST/.test(list) && !/\/1000|Passed|Below pass mark/.test(list), "results list shows a score before the window ends: " + list.slice(0, 300));
    say("PASS results list in the client offers View report only");
    await click("View report"); await see("Finish & exit");
    await click("Finish & exit");
    await sleep(9000); say("FAIL app still open after Finish & exit"); app.exit(1);
  } catch (error) {
    say("FAIL", String(error.stack).slice(0, 500));
    if (w && !w.isDestroyed()) { say("URL", new URL(w.webContents.getURL()).pathname, "TEXT", (await w.webContents.executeJavaScript("document.body.innerText").catch(() => "")).slice(0, 400).replace(/\n+/g, " | ")); fs.writeFileSync(path.join(dir, "fail.png"), (await w.webContents.capturePage()).toPNG()); }
    app.exit(1);
  }
});