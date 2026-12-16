const { contextBridge, ipcRenderer } = require("electron");
if (process.isMainFrame) {
  if (location.href === "examapp://local/index.html")
    contextBridge.exposeInMainWorld("exams", {
      start: () => ipcRenderer.invoke("assessment:start"),
    });
  else if (location.origin === "https://learn.skilltimate.com")
    contextBridge.exposeInMainWorld("examApp", {
      isFullScreen: () => ipcRenderer.invoke("assessment:fullscreen"),
      ticket: () => ipcRenderer.invoke("assessment:ticket"),
      close: () => ipcRenderer.send("assessment:close"),
    });
}
