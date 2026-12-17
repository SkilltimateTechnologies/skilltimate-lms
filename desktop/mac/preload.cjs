const { contextBridge, ipcRenderer } = require("electron");
const origin = (
  process.argv.find((a) => a.startsWith("--exam-origin=")) || ""
).slice(14);
if (process.isMainFrame) {
  if (location.href === "examapp://local/index.html") {
    contextBridge.exposeInMainWorld("shell", {
      view: () => ipcRenderer.invoke("shell:view"),
      retry: () => ipcRenderer.send("shell:retry"),
      exit: () => ipcRenderer.send("shell:exit"),
      onView: (fn) => ipcRenderer.on("shell:view", (_e, view) => fn(view)),
    });
  } else if (origin && location.origin === origin) {
    // The same three calls as Windows Take a Test, which the LMS pages already use.
    // The answer comes from the app's own check of the screen lock, never from the page.
    contextBridge.exposeInMainWorld("SecureBrowser", {
      security: {
        isEnvironmentSecure: (done) => {
          ipcRenderer.invoke("secure:state").then(
            (secure) => done(JSON.stringify({ secure: secure === true })),
            () => done(JSON.stringify({ secure: false })),
          );
        },
        getPermissiveMode: (done) => done(false),
        close: () => ipcRenderer.send("secure:close"),
      },
    });
  }
}
