const {
  app,
  BrowserWindow,
  session,
  protocol,
  ipcMain,
  Menu,
  dialog,
  clipboard,
  screen,
} = require("electron");
const path = require("node:path");
const net = require("node:net");
const { readFile } = require("node:fs/promises");
const { spawn } = require("node:child_process");
const policy = require("./policy.cjs");

// The installed app always runs behind the guard, on its own Windows desktop. Opening the
// app normally only starts the guard, which starts this app again on the exam desktop.
const guardPipe = process.env.SKILLTIMATE_GUARD || "";
const handoff = !guardPipe && app.isPackaged;
if (handoff) {
  const guard = spawn(
    path.join(process.resourcesPath, "guard", "SkilltimateGuard.exe"),
    ["run", "--", process.execPath],
    { detached: true, stdio: "ignore" },
  );
  guard.once("error", () => {
    dialog.showErrorBox(
      "Skilltimate Exams",
      "The exam guard is missing. Reinstall Skilltimate Exams.",
    );
    app.exit(1);
  });
  guard.once("spawn", () => {
    guard.unref();
    app.exit(0);
  });
}

const origin = policy.pick(app.isPackaged, process.env.SKILLTIMATE_ORIGIN);
app.enableSandbox();
protocol.registerSchemesAsPrivileged([
  { scheme: "examapp", privileges: { standard: true, secure: true } },
]);
let win,
  shield,
  shieldSince = 0,
  ses,
  guard = null,
  locked = false,
  opening = false,
  reported = false,
  view = "connecting";
// Why the paper is covered right now: "away" (Windows' own screen) or "intruder" (another app).
const reasons = new Set();
const alive = () => win && !win.isDestroyed();

// Kiosk flags alone are not proof: measure that the window really covers its screen.
function fills() {
  // Two pixels of slack: at 125% or 150% scaling Windows rounds window and screen sizes differently.
  const b = win.getBounds(),
    d = screen.getDisplayMatching(b).bounds,
    slack = 2;
  return (
    b.x <= d.x + slack &&
    b.y <= d.y + slack &&
    b.x + b.width >= d.x + d.width - slack &&
    b.y + b.height >= d.y + d.height - slack
  );
}
function fill() {
  if (!alive() || fills()) return;
  win.setKiosk(false);
  win.setBounds(screen.getPrimaryDisplay().bounds);
  win.setKiosk(true);
}
// What the LMS is told when it asks whether this PC is locked down.
const secure = () => !!guard && locked && alive() && fills();

function quit() {
  if (shield && !shield.isDestroyed()) shield.destroy();
  if (alive()) win.close();
  else app.quit();
}

// The LMS hides the paper and records "left the exam" whenever its window loses focus.
// Covering it with our own window gives it that real focus loss; removing the cover
// gives the focus back, and the LMS re-checks and continues by itself.
function cover(reason) {
  reasons.add(reason);
  if (shield || !alive()) return;
  shieldSince = Date.now();
  shield = new BrowserWindow({
    ...screen.getDisplayMatching(win.getBounds()).bounds,
    frame: false,
    show: false,
    skipTaskbar: true,
    backgroundColor: "#f7f7fa",
    webPreferences: {
      session: ses,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: false,
    },
  });
  shield.setAlwaysOnTop(true, "screen-saver");
  shield.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  shield.webContents.on("will-navigate", (event) => event.preventDefault());
  shield.once("ready-to-show", () => {
    shield.show();
    shield.focus();
  });
  shield.loadURL(policy.paused);
}
function uncover(reason) {
  reasons.delete(reason);
  if (reasons.size || !shield) return;
  // Long enough to read, so a student knows why the paper blinked.
  setTimeout(
    () => {
      if (reasons.size || !shield) return;
      shield.destroy();
      shield = null;
      if (alive()) {
        win.show();
        fill();
        win.focus();
      }
    },
    Math.max(0, 1500 - (Date.now() - shieldSince)),
  );
}

// One line per event from the guard: locked, away, back, intruder, clear, key <name>,
// foreign <app>, emergency.
function fromGuard(line) {
  const kind = line.split(" ")[0];
  if (kind === "locked") {
    locked = true;
    if (!alive()) return;
    win.show();
    fill();
    win.focus();
    // Recorded in guard.log so a support call can tell whether the exam covered the screen.
    const b = win.getBounds(),
      d = screen.getDisplayMatching(b);
    guard.write(
      `note app ${app.getVersion()} window ${b.width}x${b.height} screen ${d.bounds.width}x${d.bounds.height} scale ${d.scaleFactor} fills=${fills()}\n`,
    );
    void open();
  } else if (kind === "emergency") app.exit(0);
  else if (kind === "away") cover("away");
  else if (kind === "back") uncover("away");
  else if (kind === "intruder") cover("intruder");
  else if (kind === "clear") uncover("intruder");
}
function joinGuard() {
  return new Promise((done, fail) => {
    if (!/^skilltimate-guard-[0-9a-f]{32}$/.test(guardPipe))
      return fail(Error("guard"));
    const pipe = net.connect("\\\\.\\pipe\\" + guardPipe);
    let text = "";
    pipe.setEncoding("utf8");
    pipe.once("connect", () => {
      guard = pipe;
      done();
    });
    pipe.once("error", fail);
    pipe.on("data", (part) => {
      text += part;
      for (let i; (i = text.indexOf("\n")) >= 0; text = text.slice(i + 1))
        fromGuard(text.slice(0, i).trim());
    });
    // Without its guard the app must not stay open unprotected.
    pipe.once("close", () => app.exit(0));
  });
}

function showLocal(next) {
  view = next;
  if (!alive()) return;
  if (win.webContents.getURL() === policy.local)
    win.webContents.send("shell:view", { view, version: app.getVersion() });
  else win.loadURL(policy.local).catch(() => {});
}
// A fresh, signed-out start every time: new single-use ticket, then the LMS sign-in page.
async function open() {
  if (opening || !alive()) return;
  opening = true;
  reported = false;
  showLocal("connecting");
  try {
    await ses.clearStorageData();
    const response = await fetch(origin + "/api/assessment/launch", {
      method: "POST",
      redirect: "error",
      headers: { "X-Skilltimate-Launcher": "portable-4" },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw Error("launch");
    const { ticket } = await response.json();
    await win.loadURL(policy.entry(origin, ticket));
  } catch (error) {
    // The LMS page may move on before the first load settles; that is not a failure.
    if (error.code !== "ERR_ABORTED") showLocal("offline");
  } finally {
    opening = false;
  }
}

async function boot() {
  Menu.setApplicationMenu(null);
  app.setAppUserModelId("com.skilltimate.exams");
  if (guardPipe) await joinGuard();
  ses = session.fromPartition("exam", { cache: false });
  ses.setPermissionRequestHandler((_w, _p, answer) => answer(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on("will-download", (event) => event.preventDefault());
  ses.webRequest.onBeforeRequest((info, answer) =>
    answer({ cancel: !policy.allowed(origin, info.url) }),
  );
  ses.protocol.handle("examapp", async (request) => {
    const name = request.method === "GET" ? policy.file(request.url) : null;
    if (!name) return new Response(null, { status: 404 });
    return new Response(await readFile(path.join(__dirname, "ui", name)), {
      headers: {
        "Content-Type": policy.files[name],
        "Content-Security-Policy":
          "default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff",
      },
    });
  });
  // Never make this window non-resizable: on Windows that stops kiosk mode from sizing it.
  win = new BrowserWindow({
    title: "Skilltimate Exams",
    kiosk: true,
    frame: false,
    alwaysOnTop: !!guard,
    minimizable: false,
    maximizable: false,
    width: 1152,
    height: 768,
    show: false,
    backgroundColor: "#f7f7fa",
    icon: path.join(__dirname, "ui", "icon.ico"),
    webPreferences: {
      session: ses,
      preload: path.join(__dirname, "preload.cjs"),
      additionalArguments: ["--exam-origin=" + origin],
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      devTools: false,
      webviewTag: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  const wc = win.webContents;
  wc.setUserAgent(wc.getUserAgent() + " SkilltimateExams/" + app.getVersion());
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  // The window may only ever show the LMS or the local status page.
  for (const event of ["will-navigate", "will-redirect"])
    wc.on(event, (e) => {
      if (!policy.inside(origin, e.url) && e.url !== policy.local)
        e.preventDefault();
    });
  wc.on("will-frame-navigate", (e) => {
    if (!e.isMainFrame && !policy.inside(origin, e.url)) e.preventDefault();
  });
  wc.on("will-attach-webview", (e) => e.preventDefault());
  wc.on("before-input-event", (e, key) => {
    if (
      key.key === "F11" ||
      key.key === "F12" ||
      (key.control &&
        ["p", "s", "o", "n", "t", "w", "j", "h", "u"].includes(
          key.key.toLowerCase(),
        ))
    )
      e.preventDefault();
  });
  // Once the LMS is showing, "back" must not return to the local status page.
  wc.on("did-finish-load", () => {
    const url = wc.getURL(),
      history = wc.navigationHistory;
    if (policy.inside(origin, url)) {
      if (history.getAllEntries().some((entry) => entry.url === policy.local))
        history.clear();
      // Once per start, for support: proof in guard.log that the LMS was reached.
      if (guard && !reported) {
        reported = true;
        guard.write(`note page ${new URL(url).pathname.slice(0, 24)}\n`);
      }
    }
    // Reached the status page with nothing in progress: offer Try again and Exit.
    else if (url === policy.local && !opening && view === "connecting" && locked)
      showLocal("offline");
  });
  wc.on("did-fail-load", (_e, code, _text, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && url !== policy.local) showLocal("offline");
  });
  wc.on("render-process-gone", () => showLocal("stopped"));
  win.on("closed", () => {
    win = null;
    if (shield && !shield.isDestroyed()) shield.destroy();
  });
  // A changed resolution, scale or monitor must not leave part of the screen uncovered.
  for (const change of [
    "display-metrics-changed",
    "display-added",
    "display-removed",
  ])
    screen.on(change, () => setTimeout(fill, 400));

  const localPage = (e) =>
    alive() &&
    e.sender === wc &&
    e.senderFrame === wc.mainFrame &&
    e.senderFrame.url === policy.local;
  const lmsPage = (e) =>
    alive() &&
    e.sender === wc &&
    e.senderFrame === wc.mainFrame &&
    policy.inside(origin, e.senderFrame.url);
  ipcMain.handle("shell:view", (e) =>
    localPage(e) ? { view, version: app.getVersion() } : null,
  );
  ipcMain.on("shell:retry", (e) => {
    if (localPage(e)) void open();
  });
  ipcMain.on("shell:exit", (e) => {
    if (localPage(e)) quit();
  });
  ipcMain.handle("secure:state", (e) => lmsPage(e) && secure());
  ipcMain.on("secure:close", (e) => {
    if (lmsPage(e)) quit();
  });

  if (guard) {
    win.setContentProtection(true);
    clipboard.clear();
    app.on("will-quit", () => clipboard.clear());
    setInterval(() => guard.write("ping\n"), 2000);
    if (!app.isPackaged)
      process.on("skilltimate:qa", (line) => guard.write(line + "\n"));
  }
  win.once("ready-to-show", () => {
    win.show();
    fill();
    // With a guard, wait for "locked" before contacting the LMS.
    if (guard) guard.write("ready\n");
    else void open();
  });
  await win.loadURL(policy.local);
}
if (handoff);
else if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("window-all-closed", () => app.quit());
  app
    .whenReady()
    .then(boot)
    .catch(() => {
      dialog.showErrorBox(
        "Skilltimate Exams",
        "Cannot open the exam room. Reinstall Skilltimate Exams.",
      );
      app.exit(1);
    });
}