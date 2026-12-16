const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("exams", {
  start: () => ipcRenderer.invoke("assessment:start"),
});
