let localNodes = [];

function initNodeManagerPanel() {
  document.getElementById("menu-node-library").onclick = () => {
    const p = document.getElementById("node-manager-panel");
    document.getElementById("param-type-panel").style.display = "none";
    p.style.display = p.style.display === "none" || p.style.display === "" ? "flex" : "none";
  };

  document.getElementById("btn-new-node").onclick = () => openNodeEditDialog();
}

function openNodeEditDialog(nodeData = null, fileName = null) {
  const conf = nodeData || {
    type: "CustomNode_" + Date.now(),
    label: "",
    color: "#89b4fa",
    inputs: [],
    outputs: []
  };

  const dialog = window.showDialog(nodeData ? "编辑节点" : "新建节点", `
    <div style="display: flex; gap: 16px;">
      <div style="flex: 1; display: flex; flex-direction: column; gap: 4px;">
        <label style="font-size: 12px; color: #a6adc8;">节点名称</label>
        <input type="text" id="dlg-label" value="${conf.label}" placeholder="请输入节点名称" style="padding: 8px; background: #11111b; border: 1px solid #585b70; color: #fff; border-radius: 4px; -webkit-app-region: no-drag;">
      </div>
      <div style="width: 100px; display: flex; flex-direction: column; gap: 4px;">
        <label style="font-size: 12px; color: #a6adc8;">标题颜色</label>
        <input type="color" id="dlg-color" value="${conf.color}" style="width: 100%; height: 35px; border: none; border-radius: 4px; cursor: pointer; -webkit-app-region: no-drag;">
      </div>
    </div>
    <div>
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <label style="font-size: 12px; color: #a6adc8; font-weight: bold;">输入参数</label>
        <button type="button" id="btn-add-input" style="background: #45475a; color: #fff; border: none; padding: 4px 8px; border-radius: 4px; cursor: pointer; -webkit-app-region: no-drag;">+ 添加输入</button>
      </div>
      <div id="dlg-inputs-container" style="display: flex; flex-direction: column; gap: 8px;"></div>
    </div>
    <div>
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
        <label style="font-size: 12px; color: #a6adc8; font-weight: bold;">输出参数</label>
        <button type="button" id="btn-add-output" style="background: #45475a; color: #fff; border: none; padding: 4px 8px; border-radius: 4px; cursor: pointer; -webkit-app-region: no-drag;">+ 添加输出</button>
      </div>
      <div id="dlg-outputs-container" style="display: flex; flex-direction: column; gap: 8px;"></div>
    </div>
  `, async (d) => {
    const label = d.querySelector("#dlg-label").value.trim();
    if (!label) { window.showToast("节点名称不能为空！", true); return false; }

    if (!nodeData) {
      const isDuplicate = localNodes.some(item => item.content.label === label);
      if (isDuplicate) {
        window.showToast(`节点名称 "${label}" 已存在，请换一个！`, true);
        return false;
      }
    }

    const parseContainer = (container) => {
      return Array.from(container.children).map(row => {
        const inputs = row.querySelectorAll("input, select");
        return { label: inputs[0].value, widget: inputs[1].value, type: inputs[2] ? inputs[2].value : "any" };
      });
    };

    try {
      const newConf = {
        type: conf.type,
        label: label,
        color: d.querySelector("#dlg-color").value,
        inputs: parseContainer(d.querySelector("#dlg-inputs-container")),
        outputs: parseContainer(d.querySelector("#dlg-outputs-container"))
      };

      const fileNameToSave = fileName || `${newConf.type}.json`;
      const res = await window.AppAPI.fsWriteFile(`nodes/${fileNameToSave}`, JSON.stringify(newConf, null, 2));
      
      if (res && res.success) { loadNodes(); return true; }
      window.showToast("保存失败", true); return false;
    } catch (e) {
      window.showToast("保存异常", true); return false;
    }
  });

  const inputsContainer = dialog.querySelector("#dlg-inputs-container");
  const outputsContainer = dialog.querySelector("#dlg-outputs-container");

  const addParamRow = (container, data = { label: "", widget: "none", type: "number" }) => {
    const row = document.createElement("div");
    row.style.cssText = "display: flex; gap: 8px;";
    
    const nameInput = document.createElement("input");
    nameInput.type = "text"; nameInput.placeholder = "参数名"; nameInput.value = data.label;
    nameInput.style.cssText = "flex: 1; padding: 6px; background: #11111b; border: 1px solid #585b70; color: #fff; border-radius: 4px; -webkit-app-region: no-drag;";
    
    const widgetSelect = document.createElement("select");
    widgetSelect.style.cssText = "width: 90px; padding: 6px; background: #11111b; border: 1px solid #585b70; color: #fff; border-radius: 4px; -webkit-app-region: no-drag;";
    [{label: "无", value: "none"}, {label: "文本", value: "text"}, {label: "图片", value: "image"}, {label: "音频", value: "audio"}, {label: "视频", value: "video"}].forEach(w => {
      const opt = document.createElement("option"); opt.value = w.value; opt.textContent = w.label; opt.selected = (w.value === data.widget);
      widgetSelect.appendChild(opt);
    });

    const typeSelect = document.createElement("select");
    typeSelect.style.cssText = "width: 100px; padding: 6px; background: #11111b; border: 1px solid #585b70; color: #fff; border-radius: 4px; -webkit-app-region: no-drag;";
    const allTypes = [{label: "数字", value: "number"}, {label: "字符串", value: "string"}];
    if (window.customParamTypes) window.customParamTypes.forEach(t => allTypes.push({label: t.content.label, value: t.content.value}));
    allTypes.forEach(t => {
      const opt = document.createElement("option"); opt.value = t.value; opt.textContent = t.label; opt.selected = (t.value === data.type);
      typeSelect.appendChild(opt);
    });

    const delBtn = document.createElement("button");
    delBtn.textContent = "✕"; delBtn.style.cssText = "background: #f38ba8; color: #111; border: none; border-radius: 4px; cursor: pointer; padding: 0 10px; -webkit-app-region: no-drag;";
    delBtn.onclick = () => row.remove();

    row.appendChild(nameInput); row.appendChild(widgetSelect); row.appendChild(typeSelect); row.appendChild(delBtn);
    container.appendChild(row);
  };

  (conf.inputs || []).forEach(i => addParamRow(inputsContainer, i));
  (conf.outputs || []).forEach(o => addParamRow(outputsContainer, o));

  dialog.querySelector("#btn-add-input").onclick = () => addParamRow(inputsContainer);
  dialog.querySelector("#btn-add-output").onclick = () => addParamRow(outputsContainer);
}

async function loadNodes() {
  const container = document.getElementById("node-list-container");
  container.innerHTML = "";
  
  try {
    const res = await window.AppAPI.fsReadDirJson("nodes");
    if (res && res.success && res.data.length > 0) {
      localNodes = res.data;
      
      res.data.forEach(item => {
        const conf = item.content;
        const el = document.createElement("div");
        
        el.style.cssText = `
          background: ${conf.color || '#313244'}; 
          border: 1px solid #45475a; 
          border-radius: 6px; 
          padding: 10px; 
          cursor: pointer; 
          display: flex; 
          flex-direction: column; 
          gap: 4px;
          color: #cdd6f4;
        `;
        
        el.innerHTML = `
          <div style="font-weight: bold; font-size: 13px;">${conf.label}</div>
          <div style="font-size: 11px; opacity: 0.8; display: flex; justify-content: space-between;">
            <span>输入: ${(conf.inputs || []).length}</span>
            <span>输出: ${(conf.outputs || []).length}</span>
          </div>
        `;
        
        el.onclick = () => {
          const engine = window.getActiveEngine();
          if (!engine) return window.showToast("请先打开一个工作流", true);
          engine.addNode({
            type: conf.type, label: conf.label,
            x: Math.random() * 200 + 100, y: Math.random() * 200 + 100,
            color: conf.color || "#45475a",
            inputs: conf.inputs || [], outputs: conf.outputs || []
          });
        };

        el.oncontextmenu = (e) => {
          e.preventDefault();
          const menu = document.createElement("div");
          menu.style.cssText = `position: absolute; background: #313244; border: 1px solid #45475a; border-radius: 4px; z-index: 999; display: flex; flex-direction: column; left: ${e.pageX}px; top: ${e.pageY}px; padding: 4px 0; box-shadow: 0 4px 12px rgba(0,0,0,0.5);`;
          menu.innerHTML = `
            <div style="padding: 8px 16px; cursor: pointer; color: #cdd6f4;" id="ctx-edit-node">✏️ 编辑节点</div>
            <div style="padding: 8px 16px; cursor: pointer; color: #f38ba8;" id="ctx-del-node">🗑️ 删除节点</div>
          `;
          document.body.appendChild(menu);
          
          menu.querySelector("#ctx-edit-node").onclick = () => { openNodeEditDialog(conf, item.fileName); document.body.removeChild(menu); };
          menu.querySelector("#ctx-del-node").onclick = async () => {
            if (confirm(`确定删除 ${conf.label} 吗？`)) {
              await window.AppAPI.fsDeleteFile(`nodes/${item.fileName}`);
              loadNodes();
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
      localNodes = [];
      container.innerHTML = `<div style="text-align: center; color: #585b70; font-size: 12px; margin-top: 20px;">暂无节点</div>`;
    }
  } catch (e) {}
}