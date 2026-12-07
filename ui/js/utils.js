window.getActiveEngine = () => {
  return window.tabs && window.activeTabId ? window.tabs[window.activeTabId] : null;
};

window.showToast = (message, isError = false) => {
  let container = document.getElementById("toast-container");
  if (!container) {
    container = document.createElement("div");
    container.id = "toast-container";
    container.style.cssText = "position: fixed; top: 20px; right: 20px; z-index: 9999; display: flex; flex-direction: column; gap: 10px; pointer-events: none;";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.style.cssText = `background: ${isError ? '#f38ba8' : '#89b4fa'}; color: #111; padding: 10px 20px; border-radius: 6px; font-weight: bold; font-size: 13px; box-shadow: 0 4px 12px rgba(0,0,0,0.3); opacity: 0; transform: translateX(20px); transition: all 0.3s ease;`;
  toast.innerText = message;
  container.appendChild(toast);

  requestAnimationFrame(() => {
    toast.style.opacity = "1";
    toast.style.transform = "translateX(0)";
  });

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(20px)";
    setTimeout(() => toast.remove(), 300);
  }, 3000);
};

window.showDialog = (title, contentHTML, onSave) => {
  const overlay = document.createElement("div");
  overlay.style.cssText = "position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); z-index: 1000; display: flex; justify-content: center; align-items: center;";
  
  const dialog = document.createElement("div");
  dialog.style.cssText = "background: #313244; padding: 24px; border-radius: 8px; color: #cdd6f4; width: 600px; max-height: 90vh; overflow-y: auto; display: flex; flex-direction: column; gap: 16px; box-shadow: 0 10px 30px rgba(0,0,0,0.5);";
  dialog.innerHTML = `
    <div style="font-weight: bold; font-size: 16px;">${title}</div>
    <div id="dialog-body" style="display: flex; flex-direction: column; gap: 12px;">${contentHTML}</div>
    <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 12px;">
      <button id="dlg-cancel" style="padding: 8px 16px; background: #45475a; border: none; border-radius: 4px; cursor: pointer; color: #fff;">取消</button>
      <button id="dlg-save" style="padding: 8px 16px; background: #89b4fa; border: none; border-radius: 4px; cursor: pointer; color: #111; font-weight: bold;">保存</button>
    </div>
  `;
  
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);

  // 阻止冒泡，但不要阻止事件本身
  overlay.addEventListener("mousedown", (e) => e.stopPropagation());

  // 【核心修复】：强制聚焦第一个输入框
  setTimeout(() => {
    const firstInput = dialog.querySelector("input");
    if (firstInput) firstInput.focus();
  }, 50);

  dialog.querySelector("#dlg-cancel").onclick = () => document.body.removeChild(overlay);
  
  dialog.querySelector("#dlg-save").onclick = async () => {
    const saveBtn = dialog.querySelector("#dlg-save");
    saveBtn.textContent = "保存中...";
    saveBtn.disabled = true;

    try {
      const isSuccess = await onSave(dialog);
      if (isSuccess === true) {
        document.body.removeChild(overlay);
      }
    } catch (error) {
      console.error("保存异常:", error);
      window.showToast("保存发生异常，请查看控制台", true);
    } finally {
      saveBtn.textContent = "保存";
      saveBtn.disabled = false;
    }
  };

  return dialog;
};