const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("AppAPI", {
  // 窗口控制
  winMinimize: () => ipcRenderer.send("window-minimize"),
  winMaximize: () => ipcRenderer.send("window-maximize"),
  winClose: () => ipcRenderer.send("window-close"),
  winHide: () => ipcRenderer.send("window-hide"),
  winShow: () => ipcRenderer.send("window-show"),
  winCenter: () => ipcRenderer.send("window-center"),
  winSetAlwaysOnTop: (flag) => ipcRenderer.send("window-set-always-on-top", flag),
  winOpen: (fileName, title, width, height) => ipcRenderer.invoke("window-open", fileName, title, width, height),

  // 广播
  busSend: (channel, payload) => ipcRenderer.send("broadcast-message", channel, payload),
  busReceive: (cb) => ipcRenderer.on("cross-window-message", (e, data) => cb(data)),

  // 文件系统
  fsReadDirJson: (dirPath) => ipcRenderer.invoke("fs-read-dir-json", dirPath),
  fsReadFile: (filePath) => ipcRenderer.invoke("fs-read-file", filePath),
  fsWriteFile: (filePath, content) => ipcRenderer.invoke("fs-write-file", filePath, content),
  fsDeleteFile: (filePath) => ipcRenderer.invoke("fs-delete-file", filePath),
  fsDeleteDir: (dirPath) => ipcRenderer.invoke("fs-delete-dir", dirPath),

  // 系统
  openExternal: (target) => ipcRenderer.invoke("system-open-external", target),
  openUrl: (url) => ipcRenderer.invoke("system-open-url", url),
  executeCommand: (command) => ipcRenderer.invoke("system-execute-command", command),

  // 弹窗
  dialogOpenFile: () => ipcRenderer.invoke("dialog-open-file"),
  dialogSaveFile: (content, defaultName) => ipcRenderer.invoke("dialog-save-file", content, defaultName),
  dialogShowMessage: (options) => ipcRenderer.invoke("dialog-show-message", options),

  // 👇 脚本运行与中断
  runScript: (opts) => ipcRenderer.send("run-script", opts),
  runCommand: (opts) => ipcRenderer.send("run-command", opts),
  stopCommand: () => ipcRenderer.send("stop-command"),
  killScript: () => {
    console.log("[preload] 正在发送 kill-script 信号");
    ipcRenderer.send("kill-script");
  },
  onScriptOutput: (cb) => ipcRenderer.on("script-output", (e, d) => cb(d)),
  onScriptStatus: (cb) => ipcRenderer.on("script-status", (e, status) => cb(status)),

  // 终端
  terminalExec: (command, cwd) => ipcRenderer.send("terminal-exec", { command, cwd }),
});