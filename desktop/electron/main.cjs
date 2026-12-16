const {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  protocol,
  shell,
  session,
} = require("electron");
const path = require("node:path");
const { readFile } = require("node:fs/promises");
const { launch, allowSender } = require("./policy.cjs");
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
    session.defaultSession.setPermissionRequestHandler(
      (_wc, _permission, answer) => answer(false),
    );
    session.defaultSession.setPermissionCheckHandler(() => false);
    session.defaultSession.on("will-download", (event) =>
      event.preventDefault(),
    );
    protocol.handle("examapp", async (req) => {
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
    win.webContents.on("will-navigate", (event) => event.preventDefault());
    win.webContents.on("will-attach-webview", (event) =>
      event.preventDefault(),
    );
    ipcMain.handle("assessment:start", async (event) => {
      if (
        busy ||
        event.sender !== win.webContents ||
        event.senderFrame !== win.webContents.mainFrame ||
        !allowSender(event.senderFrame.url)
      )
        return "blocked";
      busy = true;
      try {
        if (
          process.platform !== "win32" ||
          !app.getApplicationNameForProtocol("ms-edu-secureassessment:")
        )
          return "unsupported";
        await launch(fetch, (uri) => shell.openExternal(uri));
        // The Windows assessment owns the session now, not this launcher.
        setTimeout(() => {
          if (!win.isDestroyed()) win.close();
        }, 750);
        return "started";
      } catch {
        return "unavailable";
      } finally {
        busy = false;
      }
    });
    win.once("ready-to-show", () => win.show());
    win.loadURL("examapp://local/index.html");
  });
  app.on("window-all-closed", () => app.quit());
}
