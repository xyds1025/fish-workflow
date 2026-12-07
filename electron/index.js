const { app, BrowserWindow, ipcMain, dialog, shell, screen } = require("electron");
const fs = require("fs").promises;
const fsSync = require("fs");
const path = require("path");
const { exec, spawn } = require("child_process");
const iconv = require('iconv-lite');

let mainWindow = null;
const allWindows = new Map();
const runningProcesses = new Map();
let appConfig = { allowDevTools: true, devToolsMode: "detach" };

// ===================== 新增：安全发送IPC（只做校验捕获，不改业务） =====================
function safeWebContentsSend(webContents, channel, ...args) {
  if (!webContents) return;
  if (webContents.isDestroyed()) return;
  const mainFrame = webContents.mainFrame;
  if (!mainFrame || mainFrame.isDestroyed() || mainFrame.detached) return;
  try {
    webContents.send(channel, ...args);
  } catch (e) {
    console.log('[safeSend] 渲染帧已销毁，丢弃消息：', channel);
  }
}

async function loadAppConfig() {
  try {
    const content = await fs.readFile(path.join(process.cwd(), "app_config.json"), "utf-8");
    appConfig = { ...appConfig, ...JSON.parse(content) };
  } catch (e) {}
}

function createBaseWindow(fileName, title, width, height, isMain = false) {
  const win = new BrowserWindow({
    width: width || 1200,
    height: height || 800,
    frame: false,
    autoHideMenuBar: true,
    title: title || "Window",
    icon: path.join(__dirname, "../assets/icon.ico"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true,
      webSecurity: false
    },
  });

  win.setMenu(null);

  if (!app.isPackaged && process.env.NODE_ENV === "development") {
    win.loadURL(`http://localhost:5173/ui/window/${fileName}`);
  } else {
    const filePath = path.join(__dirname, `../ui/window/${fileName}`);
    win.loadFile(filePath);
  }

  win.on("maximize", () => safeWebContentsSend(win.webContents, "window-state", { isMaximized: true }));
  win.on("unmaximize", () => safeWebContentsSend(win.webContents, "window-state", { isMaximized: false }));

  win.webContents.on("before-input-event", (event, input) => {
    if (input.key === "F12" && input.type === "keyDown") {
      if (appConfig.allowDevTools) {
        win.webContents.isDevToolsOpened() ? win.webContents.closeDevTools() : win.webContents.openDevTools({ mode: appConfig.devToolsMode });
      }
      event.preventDefault();
    }
  });

  allWindows.set(win.id, win);
  win.on("closed", () => allWindows.delete(win.id));

  // ========= 页面销毁 / 刷新时，杀掉属于这个页面senderId的进程，从源头避免回调send报错 =========
  win.webContents.on("will-navigate", () => {
    const senderIdList = [];
    for (const [sid, entry] of runningProcesses) {
      senderIdList.push(sid);
    }
    senderIdList.forEach(sid => {
      killProcessTree(sid);
      runningProcesses.delete(sid);
    });
  });
  win.webContents.on("destroyed", () => {
    const senderIdList = [];
    for (const [sid, entry] of runningProcesses) {
      senderIdList.push(sid);
    }
    senderIdList.forEach(sid => {
      killProcessTree(sid);
      runningProcesses.delete(sid);
    });
  });

  if (isMain) mainWindow = win;
  return win;
}

app.whenReady().then(async () => {
  await loadAppConfig();
  createBaseWindow("index.html", "Fish Workflow", 1200, 800, true);

  if (app.isPackaged || process.env.NODE_ENV !== "development") {
    const uiDir = path.join(__dirname, "../ui");
    if (fsSync.existsSync(uiDir)) {
      fsSync.watch(uiDir, { recursive: true }, (eventType, filename) => {
        if (filename && (filename.endsWith('.html') || filename.endsWith('.js') || filename.endsWith('.css'))) {
          setTimeout(() => {
            allWindows.forEach(win => {
              if (!win.isDestroyed()) {
                win.webContents.reload();
              }
            });
          }, 100);
        }
      });
    }
  }

  // ======================= 窗口与系统接口 =======================
  ipcMain.on("window-minimize", (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
  ipcMain.on("window-maximize", (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    win?.isMaximized() ? win.unmaximize() : win?.maximize();
  });
  ipcMain.on("window-close", (e) => BrowserWindow.fromWebContents(e.sender)?.close());
  ipcMain.on("window-hide", (e) => BrowserWindow.fromWebContents(e.sender)?.hide());
  ipcMain.on("window-show", (e) => BrowserWindow.fromWebContents(e.sender)?.show());
  ipcMain.on("window-center", (e) => BrowserWindow.fromWebContents(e.sender)?.center());
  ipcMain.on("window-set-always-on-top", (e, flag) => BrowserWindow.fromWebContents(e.sender)?.setAlwaysOnTop(flag));

  ipcMain.handle("window-open", (e, fileName, title, width, height) => {
    const win = createBaseWindow(fileName, title, width, height);
    return { success: true, windowId: win.id };
  });

  ipcMain.on("broadcast-message", (e, channel, payload) => {
    const point = screen.getCursorScreenPoint();
    allWindows.forEach(win => {
      if (win.webContents !== e.sender) {
        safeWebContentsSend(win.webContents, "cross-window-message", { channel, payload, point });
      }
    });
  });

  // ======================= 文件与系统 =======================
  ipcMain.handle("fs-read-dir-json", async (e, dirPath) => {
    try {
      const fullDir = path.join(process.cwd(), dirPath);
      await fs.mkdir(fullDir, { recursive: true });
      const files = await fs.readdir(fullDir);
      const results = [];
      for (const file of files) {
        if (file.endsWith(".json")) {
          const content = await fs.readFile(path.join(fullDir, file), "utf-8");
          results.push({ fileName: file, content: JSON.parse(content) });
        }
      }
      return { success: true, data: results };
    } catch (error) { return { success: false, error: error.message }; }
  });

  ipcMain.handle("fs-read-file", async (e, filePath) => {
    try { return { success: true, content: await fs.readFile(path.join(process.cwd(), filePath), "utf-8") }; }
    catch (error) { return { success: false, error: error.message }; }
  });

  ipcMain.handle("fs-write-file", async (e, filePath, content) => {
    try {
      const fullPath = path.join(process.cwd(), filePath);
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, content, "utf-8");
      return { success: true };
    } catch (error) { return { success: false, error: error.message }; }
  });

  ipcMain.handle("fs-delete-file", async (e, filePath) => {
    try { await fs.unlink(path.join(process.cwd(), filePath)); return { success: true }; }
    catch (error) { return { success: false, error: error.message }; }
  });

  ipcMain.handle("fs-delete-dir", async (e, dirPath) => {
    try { await fs.rm(path.join(process.cwd(), dirPath), { recursive: true, force: true }); return { success: true }; }
    catch (error) { return { success: false, error: error.message }; }
  });

  ipcMain.handle("system-open-external", async (e, target) => {
    try { await shell.openPath(path.join(process.cwd(), target)); return { success: true }; }
    catch (err) { return { success: false, error: err.message }; }
  });

  ipcMain.handle("system-open-url", async (e, url) => {
    try { await shell.openExternal(url); return { success: true }; }
    catch (err) { return { success: false, error: err.message }; }
  });

  ipcMain.handle("system-execute-command", async (e, command) => {
    return new Promise((resolve) => {
      exec(command, (error, stdout, stderr) => {
        if (error) resolve({ success: false, error: stderr || error.message });
        else resolve({ success: true, output: stdout });
      });
    });
  });

  ipcMain.handle("dialog-open-file", async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({ properties: ["openFile", "multiSelections"] });
    if (canceled) return { success: false };
    const files = [];
    for (const p of filePaths) {
      const content = await fs.readFile(p, "utf-8").catch(() => "");
      files.push({ path: p, name: path.basename(p), content });
    }
    return { success: true, files };
  });

  ipcMain.handle("dialog-save-file", async (e, content, defaultName) => {
    const { filePath } = await dialog.showSaveDialog({ defaultPath: defaultName || "export.json" });
    if (filePath) { await fs.writeFile(filePath, content, "utf-8"); return { success: true, path: filePath }; }
    return { success: false };
  });

  ipcMain.handle("dialog-show-message", async (e, options) => {
    return await dialog.showMessageBox(options);
  });

  // ======================= 脚本执行与终端 =======================

  ipcMain.on("run-script", (e, { lang, scriptPath, interpreterPath, envData }) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const senderId = e.sender.id;
    const fullScriptPath = path.join(process.cwd(), scriptPath);

    if (!fsSync.existsSync(fullScriptPath)) {
      safeWebContentsSend(win.webContents, "script-output", `\x1b[31m[错误] 脚本文件不存在: ${fullScriptPath}\x1b[0m\n`);
      safeWebContentsSend(win.webContents, "script-status", "stopped");
      return;
    }

    if (runningProcesses.has(senderId)) {
      try {
        const oldProc = runningProcesses.get(senderId);
        if (process.platform === 'win32') exec(`taskkill /pid ${oldProc.pid} /T /F`);
        else oldProc.kill('SIGKILL');
      } catch (err) {}
      runningProcesses.delete(senderId);
    }

    const args = lang === 'python' ? ['-u', fullScriptPath] : [fullScriptPath];
    const finalEnv = { ...process.env };
    if (envData) {
      for (const [key, value] of Object.entries(envData)) {
        const safeKey = key.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase();
        if (typeof value === 'object' && value !== null) {
          finalEnv[safeKey] = JSON.stringify(value);
        } else {
          finalEnv[safeKey] = String(value);
        }
      }
    }
    const proc = spawn(interpreterPath, args, { cwd: process.cwd(), shell: true, env: finalEnv });

    runningProcesses.set(senderId, proc);

    proc.stdout.on("data", (data) => {
      safeWebContentsSend(win.webContents, "script-output", data.toString());
    });

    proc.stderr.on("data", (data) => {
      safeWebContentsSend(win.webContents, "script-output", `\x1b[31m${data.toString()}\x1b[0m`);
    });

    proc.on("close", (code) => {
      safeWebContentsSend(win.webContents, "script-output", `\n[进程退出，代码: ${code}]\n`);
      runningProcesses.delete(senderId);
      safeWebContentsSend(win.webContents, "script-status", "stopped");
    });

    safeWebContentsSend(win.webContents, "script-status", "running");
  });

  ipcMain.on("run-command", (e, { command, envData }) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const senderId = e.sender.id;

    if (!command || typeof command !== 'string') {
      safeWebContentsSend(win.webContents, "script-output", `\x1b[31m[错误] 命令不能为空\x1b[0m\n`);
      safeWebContentsSend(win.webContents, "script-status", "stopped");
      return;
    }

    killProcessTree(senderId);

    const finalEnv = { ...process.env };
    if (envData) {
      for (const [key, value] of Object.entries(envData)) {
        const safeKey = key.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase();
        if (typeof value === 'object' && value !== null) {
          finalEnv[safeKey] = JSON.stringify(value);
        } else {
          finalEnv[safeKey] = String(value);
        }
      }
    }

    const isWin = process.platform === 'win32';
    const shell = isWin ? 'cmd.exe' : '/bin/sh';
    const finalCommand = isWin ? `chcp 65001 >nul && ${command}` : command;
    const shellArgs = isWin ? ['/c', finalCommand] : ['-c', finalCommand];

    const proc = spawn(shell, shellArgs, {
      cwd: process.cwd(),
      env: finalEnv,
      detached: !isWin,
    });

    runningProcesses.set(senderId, { proc, manuallyStopped: false });

    proc.stdout.on("data", (chunk) => {
      let text = chunk.toString('utf8');
      if (isWin && text.includes('\uFFFD')) {
        text = iconv.decode(chunk, 'gbk');
      }
      safeWebContentsSend(win.webContents, "script-output", text);
    });

    proc.stderr.on("data", (chunk) => {
      let text = chunk.toString('utf8');
      if (isWin && text.includes('\uFFFD')) {
        text = iconv.decode(chunk, 'gbk');
      }
      safeWebContentsSend(win.webContents, "script-output", `\x1b[31m${text}\x1b[0m`);
    });

    proc.on("error", (err) => {
      safeWebContentsSend(win.webContents, "script-output", `\x1b[31m[启动失败] ${err.message}\x1b[0m\n`);
      runningProcesses.delete(senderId);
      safeWebContentsSend(win.webContents, "script-status", "stopped");
    });

    proc.on("close", (code, signal) => {
      const entry = runningProcesses.get(senderId);
      const wasManual = entry?.manuallyStopped;
      if (entry && entry.proc === proc) {
        runningProcesses.delete(senderId);
      }
      if (wasManual) {
        safeWebContentsSend(win.webContents, "script-output", `\n[进程已被中止]\n`);
      } else {
        safeWebContentsSend(win.webContents, "script-output", `\n[进程退出，代码: ${code}${signal ? `, 信号: ${signal}` : ''}]\n`);
      }
      safeWebContentsSend(win.webContents, "script-status", "stopped");
    });

    safeWebContentsSend(win.webContents, "script-status", "running");
  });

  ipcMain.on("stop-command", (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const senderId = e.sender.id;

    const entry = runningProcesses.get(senderId);
    if (!entry) {
      safeWebContentsSend(win.webContents, "script-output", `\x1b[33m[提示] 当前没有正在运行的进程\x1b[0m\n`);
      return;
    }

    entry.manuallyStopped = true;
    killProcessTree(senderId);
  });

  function killProcessTree(senderId) {
    const entry = runningProcesses.get(senderId);
    if (!entry) return;
    const { proc } = entry;

    try {
      if (process.platform === 'win32') {
        exec(`taskkill /pid ${proc.pid} /T /F`, () => {});
      } else {
        try {
          process.kill(-proc.pid, 'SIGKILL');
        } catch (err) {
          try { proc.kill('SIGKILL'); } catch (e) {}
        }
      }
    } catch (err) {}
  }

  ipcMain.on("kill-script", (e) => {
    const senderId = e.sender.id;
    const win = BrowserWindow.fromWebContents(e.sender);

    console.log(`[主进程] 收到中断请求, senderId: ${senderId}`);

    if (runningProcesses.has(senderId)) {
      const entry = runningProcesses.get(senderId);
      const proc = entry.proc;

      if (!proc) {
        runningProcesses.delete(senderId);
        safeWebContentsSend(win.webContents, "script-status", "stopped");
        return;
      }

      console.log(`[主进程] 正在尝试杀死进程 PID: ${proc.pid}`);

      try {
        if (process.platform === 'win32') {
          exec(`taskkill /pid ${proc.pid} /T /F`, (err, stdout, stderr) => {
            if (err) console.error("taskkill 执行失败", err);
            runningProcesses.delete(senderId);
            safeWebContentsSend(win.webContents, "script-output", `\n\x1b[31m[已强制中断运行]\x1b[0m\n`);
            safeWebContentsSend(win.webContents, "script-status", "stopped");
          });
        } else {
          proc.kill('SIGKILL');
          runningProcesses.delete(senderId);
          safeWebContentsSend(win.webContents, "script-output", `\n\x1b[31m[已强制中断运行]\x1b[0m\n`);
          safeWebContentsSend(win.webContents, "script-status", "stopped");
        }
      } catch (err) {
        console.error("中断进程报错:", err);
        safeWebContentsSend(win.webContents, "script-status", "stopped");
      }
    } else {
      console.log(`[主进程] 没有找到运行中的进程记录, 强制重置状态`);
      safeWebContentsSend(win.webContents, "script-status", "stopped");
    }
  });

  ipcMain.on("terminal-exec", (e, { command, cwd }) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    safeWebContentsSend(win.webContents, "script-output", `\n\x1b[36m$ ${command}\x1b[0m\n`);

    const isWin = process.platform === 'win32';
    const execCmd = isWin ? `chcp 65001 > nul && ${command}` : command;

    const proc = spawn(execCmd, { cwd: cwd || process.cwd(), shell: true, windowsHide: true });

    proc.stdout.on("data", (data) => {
      const text = isWin ? iconv.decode(data, 'cp936') : data.toString('utf-8');
      safeWebContentsSend(win.webContents, "script-output", text);
    });
    proc.stderr.on("data", (data) => {
      const text = isWin ? iconv.decode(data, 'cp936') : data.toString('utf-8');
      safeWebContentsSend(win.webContents, "script-output", `\x1b[31m${text}\x1b[0m`);
    });
    proc.on("close", (code) => {
      safeWebContentsSend(win.webContents, "script-output", `\n[命令执行完毕，代码: ${code}]\n`);
    });
  });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });