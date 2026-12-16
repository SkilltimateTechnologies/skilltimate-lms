const {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  protocol,
  session,
} = require("electron");
const path = require("node:path");
const { readFile } = require("node:fs/promises");
const {
  allowPage,
  allowSender,
  requestTicket,
  entry,
} = require("./policy.cjs");
app.enableSandbox();
protocol.registerSchemesAsPrivileged([
  { scheme: "examapp", privileges: { standard: true, secure: true } },
]);
const mime = {
  "index.html": "text/html; charset=utf-8",
  "style.css": "text/css",
  "launch.js": "text/javascript",
  "logo.png": "image/png",
  "tempo.webp": "image/webp",
  "DM.ttf": "font/ttf",
  "Jakarta.woff2": "font/woff2",
};
let win,
  busy = false;
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (win && !win.isDestroyed()) {
      if (win.isMinimized()) win.restore();
      win.show();
    }
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    // No persist: prefix: the exam runs in a separate in-memory browser session.
    const examSession = session.fromPartition("exam", { cache: false });
    examSession.setPermissionRequestHandler((_wc, _permission, answer) =>
      answer(false),
    );
    examSession.setPermissionCheckHandler(() => false);
    examSession.on("will-download", (event) => event.preventDefault());
    examSession.protocol.handle("examapp", async (req) => {
      const url = new URL(req.url),
        file = url.pathname.slice(1);
      if (url.host !== "local" || !Object.hasOwn(mime, file))
        return new Response(null, { status: 404 });
      return new Response(await readFile(path.join(__dirname, "ui", file)), {
        headers: {
          "Content-Type": mime[file],
          "Content-Security-Policy":
            "default-src 'none'; style-src 'self'; script-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        },
      });
    });
    win = new BrowserWindow({
      title: "Skilltimate Exams",
      width: 900,
      height: 610,
      minWidth: 610,
      minHeight: 540,
      show: false,
      backgroundColor: "#f7f7fa",
      icon: path.join(__dirname, "ui", "icon.ico"),
      webPreferences: {
        session: examSession,
        preload: path.join(__dirname, "preload.cjs"),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        webSecurity: true,
        devTools: false,
        webviewTag: false,
        spellcheck: false,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    for (const name of ["will-navigate", "will-redirect"])
      win.webContents.on(name, (event) => {
        if (!allowPage(event.url)) event.preventDefault();
      });
    win.webContents.on("will-attach-webview", (event) =>
      event.preventDefault(),
    );
    function trusted(event, accept = allowPage) {
      return (
        !win.isDestroyed() &&
        event.sender === win.webContents &&
        event.senderFrame === win.webContents.mainFrame &&
        accept(event.senderFrame.url)
      );
    }
    let pending = null;
    ipcMain.handle("assessment:start", async (event) => {
      if (busy || !trusted(event, allowSender)) return "blocked";
      busy = true;
      try {
        pending = await requestTicket(fetch);
        if (!trusted(event, allowSender)) return "blocked";
        win.setFullScreen(true);
        win.loadURL(entry).catch(() => {
          if (win.isDestroyed()) return;
          pending = null;
          win.setFullScreen(false);
          void win.loadURL("examapp://local/index.html");
        });
        return "started";
      } catch {
        return "unavailable";
      } finally {
        busy = false;
      }
    });
    ipcMain.handle(
      "assessment:fullscreen",
      (event) => trusted(event) && win.isFullScreen(),
    );
    ipcMain.handle("assessment:ticket", async (event) => {
      if (!trusted(event, (url) => url === entry) || !win.isFullScreen())
        return null;
      const ticket = pending;
      pending = null;
      return ticket ?? (await requestTicket(fetch));
    });
    ipcMain.on("assessment:close", (event) => {
      if (trusted(event)) win.close();
    });
    win.once("ready-to-show", () => win.show());
    win.loadURL("examapp://local/index.html");
  });
  app.on("window-all-closed", () => app.quit());
}
