function initParamTypePanel() {
  document.getElementById("menu-param-types").onclick = () => {
    const p = document.getElementById("param-type-panel");
    document.getElementById("node-manager-panel").style.display = "none";
    p.style.display = p.style.display === "none" || p.style.display === "" ? "flex" : "none";
  };

  document.getElementById("btn-new-type").onclick = () => {
    window.showDialog("新建参数类型", `
      <div style="display: flex; flex-direction: column; gap: 4px;">
        <label style="font-size: 12px; color: #a6adc8;">中文名称 (如: 图像)</label>
        <input type="text" id="type-label" style="padding: 8px; background: #11111b; border: 1px solid #585b70; color: #fff; border-radius: 4px;">
      </div>
      <div style="display: flex; flex-direction: column; gap: 4px;">
        <label style="font-size: 12px; color: #a6adc8;">代码值 (如: image)</label>
        <input type="text" id="type-value" style="padding: 8px; background: #11111b; border: 1px solid #585b70; color: #fff; border-radius: 4px;">
      </div>
    `, async (dialog) => {
      const label = dialog.querySelector("#type-label").value.trim();
      const value = dialog.querySelector("#type-value").value.trim();
      
      if (!label || !value) { 
        alert("名称和代码值不能为空！"); 
        return false; 
      }

      const res = await window.AppAPI.fsWriteFile(`param_types/${value}.json`, JSON.stringify({ label, value }, null, 2));
      
      if (res && res.success) {
        loadParamTypes();
        return true; 
      } else {
        alert("保存失败，请检查文件权限。");
        return false;
      }
    });
  };
}

async function loadParamTypes() {
  const container = document.getElementById("param-type-list-container");
  container.innerHTML = "";
  
  try {
    const res = await window.AppAPI.fsReadDirJson("param_types");
    if (res && res.success && res.data.length > 0) {
      window.customParamTypes = res.data;
      res.data.forEach(typeData => {
        const conf = typeData.content;
        const el = document.createElement("div");
        el.style.cssText = "background: #313244; border: 1px solid #45475a; border-radius: 6px; padding: 10px; display: flex; flex-direction: column; gap: 4px;";
        el.innerHTML = `<div style="font-weight: bold; font-size: 13px;">${conf.label} <span style="color: #585b70; font-size: 11px;">(${conf.value})</span></div>`;
        
        el.oncontextmenu = (e) => {
          e.preventDefault();
          const menu = document.createElement("div");
          menu.style.cssText = `position: absolute; background: #313244; border: 1px solid #45475a; border-radius: 4px; z-index: 999; display: flex; flex-direction: column; left: ${e.pageX}px; top: ${e.pageY}px; padding: 4px 0;`;
          menu.innerHTML = `<div style="padding: 8px 16px; cursor: pointer; color: #f38ba8;" id="ctx-del-type">🗑️ 删除类型</div>`;
          document.body.appendChild(menu);
          menu.querySelector("#ctx-del-type").onclick = async () => {
            if (confirm(`确定删除类型 ${conf.label} 吗？`)) {
              await window.AppAPI.fsDeleteFile(`param_types/${typeData.fileName}`);
              loadParamTypes();
            }
            document.body.removeChild(menu);
          };
          document.addEventListener("mousedown", function close(ev) {
            if (!menu.contains(ev.target)) { document.body.removeChild(menu); document.removeEventListener("mousedown", close); }
          });
        };
        container.appendChild(el);
      });
    } else {
      window.customParamTypes = [];
      container.innerHTML = `<div style="text-align: center; color: #585b70; font-size: 12px;">暂无自定义类型</div>`;
    }
  } catch (e) {}
}