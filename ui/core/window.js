window.initWindow = function(config = {}) {
  const {
    title = "My App",
    controls = { minimize: true, maximize: true, close: true },
    container = "#title-bar"
  } = config;

  const bar = document.querySelector(container);
  if (!bar) return console.error("窗口标题栏容器未找到");

  bar.innerHTML = `<div style="padding-left: 12px; font-size: 13px; font-weight: bold; color: #cdd6f4;">${title}</div>`;

  const btnGroup = document.createElement("div");
  btnGroup.style.cssText = "display: flex; height: 100%; -webkit-app-region: no-drag;";

  if (controls.minimize) {
    const btn = document.createElement("button");
    btn.textContent = "—"; btn.className = "win-btn";
    btn.onclick = () => window.electronAPI?.minimize();
    btnGroup.appendChild(btn);
  }
  if (controls.maximize) {
    const btn = document.createElement("button");
    btn.textContent = "☐"; btn.className = "win-btn";
    btn.onclick = () => window.electronAPI?.maximize();
    btnGroup.appendChild(btn);
  }
  if (controls.close) {
    const btn = document.createElement("button");
    btn.textContent = "✕"; btn.className = "win-btn close";
    btn.onclick = () => window.electronAPI?.close();
    btnGroup.appendChild(btn);
  }

  bar.appendChild(btnGroup);
};