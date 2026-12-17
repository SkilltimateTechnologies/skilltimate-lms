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
const { readFile } = require("node:fs/promises");
const policy = require("./policy.cjs");

// The Mac app has no separate guard program. Its lock is macOS's own kiosk mode: full screen,
// with the Dock, the menu bar, app switching and Force Quit turned off. That needs no
// administrator rights and ends when the app quits. Whatever still pulls a student away
// (Spotlight, a system alert) takes the keyboard from this window, and the LMS page hides the
// paper and records that by itself.
const origin = policy.pick(app.isPackaged, process.env.SKILLTIMATE_ORIGIN);
const agent = "SkilltimateExamsMac/" + app.getVersion();
// Nothing is kept between runs, so the login keychain is never needed and must never prompt.
app.commandLine.appendSwitch("use-mock-keychain");
app.enableSandbox();
protocol.registerSchemesAsPrivileged([
  { scheme: "examapp", privileges: { standard: true, secure: true } },
]);
let win,
  ses,
  opening = false,
  started = false,
  refocus = null,
  view = "connecting";
const alive = () =>
  win && !win.isDestroyed() && !win.webContents.isDestroyed();
// Unpackaged QA may pretend a second display is attached; the installed app counts real ones.
const screens = () =>
  (!app.isPackaged && Number(process.env.SKILLTIMATE_QA_SCREENS)) ||
  screen.getAllDisplays().length;
const locked = () =>
  alive() && win.isKiosk() && win.isFullScreen() && win.isVisible();
// What the LMS is told when it asks whether this Mac is locked down.
const secure = () => locked() && screens() === 1;

function lock() {
  if (!alive()) return;
  if (!win.isVisible()) win.show();
  if (!win.isKiosk()) win.setKiosk(true);
  else if (!win.isFullScreen()) win.setFullScreen(true);
  app.focus({ steal: true });
  win.focus();
}
// With a second display the lock comes off, so the student can reach the controls that
// disconnect it (AirPlay, Sidecar); the exam stays closed until one screen is left.
function unlock() {
  if (!alive()) return;
  win.setAlwaysOnTop(false);
  if (win.isKiosk()) win.setKiosk(false);
  if (!win.isVisible()) win.show();
}
const relock = () => {
  if (view !== "screens" && screens() === 1) lock();
};
// Entering full screen is animated; give it a moment before deciding it failed.
function whenLocked(ms) {
  return new Promise((done) => {
    const started = Date.now();
    lock();
    const timer = setInterval(() => {
      if (locked() || !alive() || Date.now() - started > ms) {
        clearInterval(timer);
        done(locked());
      }
    }, 100);
  });
}
function quit() {
  if (alive()) win.close();
  else app.quit();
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
  opening = started = true;
  showLocal("connecting");
  try {
    if (screens() !== 1) {
      unlock();
      return showLocal("screens");
    }
    if (!(await whenLocked(8000))) return showLocal("unlocked");
    // Above notification banners and anything else that draws over a full-screen app.
    win.setAlwaysOnTop(true, "screen-saver");
    await ses.clearStorageData();
    const response = await fetch(origin + "/api/assessment/launch", {
      method: "POST",
      redirect: "error",
      headers: { "X-Skilltimate-Launcher": "portable-4", "User-Agent": agent },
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
  win = new BrowserWindow({
    title: "Skilltimate Exams",
    frame: false,
    minimizable: false,
    width: 1152,
    height: 768,
    show: false,
    backgroundColor: "#f7f7fa",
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
  wc.setUserAgent(wc.getUserAgent() + " " + agent);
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
    const name = key.key.toLowerCase();
    // The way out if the Mac misbehaves (Force Quit is off): Control+Option+Shift+Q.
    if (
      key.type === "keyDown" &&
      key.control &&
      key.alt &&
      key.shift &&
      key.code === "KeyQ"
    )
      return app.exit(0);
    if (
      name === "f11" ||
      name === "f12" ||
      ((key.meta || key.control) &&
        ["p", "s", "o", "n", "t", "w", "j", "h", "u", "q", "m", "r", "f", "l", "g"].includes(name))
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
    }
    // Reached the status page with nothing in progress: offer Try again and Exit.
    // (Not on the very first load, before the app has tried to connect at all.)
    else if (started && url === policy.local && !opening && view === "connecting")
      showLocal("offline");
  });
  wc.on("did-fail-load", (_e, code, _text, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && url !== policy.local) showLocal("offline");
  });
  wc.on("render-process-gone", () => showLocal("stopped"));
  win.on("closed", () => {
    win = null;
    clearInterval(refocus);
  });
  // Something else took the keyboard. The LMS page has already hidden the paper and recorded
  // it; bring the exam back to the front until it has the keyboard again.
  win.on("blur", () => {
    if (refocus) return;
    refocus = setInterval(() => {
      if (!alive() || win.isFocused()) {
        clearInterval(refocus);
        refocus = null;
      } else relock();
    }, 1500);
  });
  win.on("leave-full-screen", () => setTimeout(relock, 300));
  // A second display would show whatever is on it, outside the lock.
  for (const change of [
    "display-added",
    "display-removed",
    "display-metrics-changed",
  ])
    screen.on(change, () =>
      setTimeout(() => {
        if (!alive()) return;
        if (screens() !== 1) {
          unlock();
          showLocal("screens");
        } else if (view === "screens" && wc.getURL() === policy.local) void open();
        else lock();
      }, 400),
    );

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

  win.setContentProtection(true);
  clipboard.clear();
  app.on("will-quit", () => clipboard.clear());
  win.once("ready-to-show", () => void open());
  await win.loadURL(policy.local);
}
if (!app.requestSingleInstanceLock()) app.quit();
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
