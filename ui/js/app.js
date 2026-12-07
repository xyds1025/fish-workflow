// ================= 原生工作流逻辑 =================
const canvas = document.getElementById("canvas");
const svgLayer = document.getElementById("svg-layer");
let nodeIdCounter = 1;
let nodes = {};
const connections = [];
let selectedNodeId = null; 

// 画布平移状态
let isPanning = false;
let panStartX = 0, panStartY = 0;

// 修改标题弹窗
function showCustomPrompt(title, defaultValue, callback) {
  const overlay = document.createElement("div");
  overlay.style.cssText = "position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.5); z-index: 1000; display: flex; justify-content: center; align-items: center;";
  const dialog = document.createElement("div");
  dialog.style.cssText = "background: #313244; border: 1px solid #45475a; padding: 20px; border-radius: 8px; min-width: 300px; box-shadow: 0 10px 30px rgba(0,0,0,0.5); color: #cdd6f4; display: flex; flex-direction: column; gap: 12px;";
  
  dialog.innerHTML = `
    <div style="font-weight: bold; font-size: 14px;">${title}</div>
    <input type="text" id="dialog-input" value="${defaultValue}" style="width: 100%; box-sizing: border-box; background: #11111b; border: 1px solid #585b70; color: #89b4fa; border-radius: 4px; padding: 8px; outline: none;">
    <div style="display: flex; justify-content: flex-end; gap: 10px; margin-top: 8px;">
      <button id="dialog-cancel" style="padding: 6px 12px; background: #45475a; color: #cdd6f4; border: none; border-radius: 4px; cursor: pointer;">取消</button>
      <button id="dialog-confirm" style="padding: 6px 12px; background: #89b4fa; color: #111; border: none; border-radius: 4px; cursor: pointer;">确定</button>
    </div>
  `;
  
  overlay.appendChild(dialog);
  document.body.appendChild(overlay);
  
  const inputEl = dialog.querySelector("#dialog-input");
  const close = () => document.body.removeChild(overlay);
  
  dialog.querySelector("#dialog-cancel").onclick = close;
  dialog.querySelector("#dialog-confirm").onclick = () => { callback(inputEl.value); close(); };
  inputEl.onkeydown = (e) => { if (e.key === "Enter") { callback(inputEl.value); close(); } };
  
  inputEl.focus();
  inputEl.select();
}

// 自定义取色器
let activeColorPicker = null;
function showCustomColorPicker(initialColor, x, y, callback) {
  if (activeColorPicker) activeColorPicker.remove();

  const presetColors = ["#313244", "#45475a", "#89b4fa", "#a6e3a1", "#f38ba8", "#cba6f7", "#f9e2af"];
  
  activeColorPicker = document.createElement("div");
  activeColorPicker.style.cssText = `position: absolute; background: #1e1e2e; border: 1px solid #45475a; border-radius: 8px; padding: 12px; box-shadow: 0 10px 30px rgba(0,0,0,0.7); z-index: 9999; display: flex; flex-direction: column; gap: 8px; width: 200px;`;

  const titleEl = document.createElement("div");
  titleEl.textContent = "选择标题颜色";
  titleEl.style.cssText = "color: #cdd6f4; font-size: 12px; font-weight: bold; margin-bottom: 4px;";
  activeColorPicker.appendChild(titleEl);

  const grid = document.createElement("div");
  grid.style.cssText = "display: flex; flex-wrap: wrap; gap: 8px;";

  presetColors.forEach((color) => {
    const btn = document.createElement("div");
    btn.style.cssText = `width: 28px; height: 28px; border-radius: 50%; background: ${color}; cursor: pointer; border: 2px solid ${color === initialColor ? '#fff' : 'transparent'}; transition: transform 0.1s;`;
    btn.onmouseenter = () => btn.style.transform = "scale(1.1)";
    btn.onmouseleave = () => btn.style.transform = "scale(1)";
    btn.onclick = () => {
      callback(color);
      activeColorPicker.remove();
      activeColorPicker = null;
    };
    grid.appendChild(btn);
  });
  activeColorPicker.appendChild(grid);

  const customRow = document.createElement("div");
  customRow.style.cssText = "display: flex; gap: 8px; margin-top: 4px; border-top: 1px solid #313244; padding-top: 8px;";
  const customInput = document.createElement("input");
  customInput.type = "text";
  customInput.value = initialColor;
  customInput.style.cssText = "flex: 1; background: #11111b; border: 1px solid #45475a; color: #cdd6f4; border-radius: 4px; padding: 4px 8px; font-size: 12px; outline: none;";
  const applyBtn = document.createElement("button");
  applyBtn.textContent = "应用";
  applyBtn.style.cssText = "background: #89b4fa; color: #111; border: none; border-radius: 4px; padding: 0 12px; cursor: pointer; font-size: 12px; font-weight: bold;";
  applyBtn.onclick = () => {
    if (customInput.value.trim()) {
      callback(customInput.value.trim());
      activeColorPicker.remove();
      activeColorPicker = null;
    }
  };
  customRow.appendChild(customInput);
  customRow.appendChild(applyBtn);
  activeColorPicker.appendChild(customRow);

  document.body.appendChild(activeColorPicker);

  const rect = activeColorPicker.getBoundingClientRect();
  let finalX = x;
  let finalY = y;
  if (finalX + rect.width > window.innerWidth) finalX -= rect.width;
  if (finalY + rect.height > window.innerHeight) finalY -= rect.height;
  activeColorPicker.style.left = `${finalX}px`;
  activeColorPicker.style.top = `${finalY}px`;

  setTimeout(() => {
    const closePicker = (e) => {
      if (activeColorPicker && !activeColorPicker.contains(e.target)) {
        activeColorPicker.remove();
        activeColorPicker = null;
        document.removeEventListener("mousedown", closePicker);
      }
    };
    document.addEventListener("mousedown", closePicker);
  }, 10);
}

// 右键菜单
const contextMenu = document.createElement("div");
contextMenu.id = "node-context-menu";
contextMenu.style.cssText = `position: absolute; display: none; background: #313244; border: 1px solid #45475a; border-radius: 4px; padding: 4px 0; z-index: 999; box-shadow: 0 4px 12px rgba(0,0,0,0.5); min-width: 120px; flex-direction: column; font-size: 13px; color: #cdd6f4;`;
contextMenu.innerHTML = `
  <div class="menu-item" id="ctx-title" style="padding: 8px 16px; cursor: pointer;">📝 修改标题</div>
  <div class="menu-item" id="ctx-color" style="padding: 8px 16px; cursor: pointer;">🎨 修改颜色</div>
  <div class="menu-item" id="ctx-delete" style="padding: 8px 16px; cursor: pointer; color: #f38ba8; border-top: 1px solid #45475a; margin-top: 4px;">🗑️ 删除节点</div>
`;
document.body.appendChild(contextMenu);

contextMenu.addEventListener("mousedown", (e) => e.stopPropagation());
contextMenu.addEventListener("contextmenu", (e) => e.preventDefault());

// ================= 【新增】：画布平移逻辑 =================
canvas.addEventListener("mousedown", (e) => {
  // 如果点在节点上、右键菜单上、或取色器上，则不执行画布平移
  if (e.target.closest('.wf-node') || e.target.closest('#node-context-menu') || e.target.closest('#custom-color-picker')) return;
  if (e.button !== 0) return; // 仅左键

  isPanning = true;
  panStartX = e.clientX;
  panStartY = e.clientY;
  canvas.style.cursor = "grabbing";
});

window.addEventListener("mousemove", (e) => {
  if (!isPanning) return;
  
  const dx = e.clientX - panStartX;
  const dy = e.clientY - panStartY;
  panStartX = e.clientX;
  panStartY = e.clientY;

  // 移动所有节点
  Object.values(nodes).forEach(node => {
    const left = parseInt(node.el.style.left) || 0;
    const top = parseInt(node.el.style.top) || 0;
    node.el.style.left = `${left + dx}px`;
    node.el.style.top = `${top + dy}px`;
  });

  // 重绘连线
  drawLines();
});

window.addEventListener("mouseup", () => {
  if (isPanning) {
    isPanning = false;
    canvas.style.cursor = "default";
  }
});
// =========================================================

document.addEventListener("mousedown", (e) => {
  if (!e.target.closest('.wf-node') && !e.target.closest('#node-context-menu') && !e.target.closest('#custom-color-picker')) {
    if (selectedNodeId && nodes[selectedNodeId]) {
      nodes[selectedNodeId].el.style.border = "1px solid #45475a";
      nodes[selectedNodeId].el.style.boxShadow = "0 4px 6px rgba(0,0,0,0.3)";
    }
    selectedNodeId = null;
    contextMenu.style.display = "none";
  }
});

// 创建节点
function createNode(type, label, x, y, inputs = [], outputs = [], defaultParams = {}) {
  const id = `node-${nodeIdCounter++}`;
  
  const nodeEl = document.createElement("div");
  nodeEl.id = id;
  nodeEl.className = "wf-node";
  nodeEl.style.cssText = `position: absolute; left: ${x}px; top: ${y}px; width: 200px; background: #313244; border: 1px solid #45475a; border-radius: 6px; box-shadow: 0 4px 6px rgba(0,0,0,0.3); z-index: 2; cursor: move; transition: border 0.1s, box-shadow 0.1s;`;

  let html = `<div class="node-title" style="background: #45475a; padding: 8px 12px; border-radius: 6px 6px 0 0; color: #cdd6f4; font-weight: bold; font-size: 13px;">${label}</div>`;
  html += `<div class="node-body" style="padding: 12px; display: flex; flex-direction: column; gap: 8px; min-height: 40px;">`;
  
  inputs.forEach((inp, index) => {
    html += `<div class="port-row input-row" data-port-index="${index}" style="display: flex; align-items: center; position: relative; height: 20px;">
      <div class="port input" style="width: 14px; height: 14px; background: #89b4fa; border: 2px solid #1e1e2e; border-radius: 50%; position: absolute; left: -19px; cursor: crosshair; z-index: 10;"></div>
      <span style="font-size: 12px; color: #a6adc8; margin-left: 8px;">Input ${index + 1}</span>
    </div>`;
  });

  if (defaultParams) {
    Object.keys(defaultParams).forEach(key => {
      html += `<div style="display: flex; flex-direction: column; gap: 4px;">
        <label style="font-size: 12px; color: #a6adc8;">${key}:</label>
        <input type="number" class="node-input" data-key="${key}" value="${defaultParams[key]}" style="width: 100%; box-sizing: border-box; background: #11111b; border: 1px solid #585b70; color: #89b4fa; border-radius: 4px; padding: 6px;">
      </div>`;
    });
  }

  outputs.forEach((out, index) => {
    html += `<div class="port-row output-row" data-port-index="${index}" style="display: flex; align-items: center; position: relative; height: 20px; justify-content: flex-end;">
      <span style="font-size: 12px; color: #a6adc8; margin-right: 8px;">Output</span>
      <div class="port output" style="width: 14px; height: 14px; background: #f38ba8; border: 2px solid #1e1e2e; border-radius: 50%; position: absolute; right: -19px; cursor: crosshair; z-index: 10;"></div>
    </div>`;
  });

  html += `</div>`;
  nodeEl.innerHTML = html;
  canvas.appendChild(nodeEl);

  let isDraggingNode = false;
  let startX, startY;
  nodeEl.onmousedown = (e) => {
    if (e.target.tagName === "INPUT" || e.target.classList.contains("port")) return;
    
    if (selectedNodeId && nodes[selectedNodeId] && selectedNodeId !== id) {
      nodes[selectedNodeId].el.style.border = "1px solid #45475a";
      nodes[selectedNodeId].el.style.boxShadow = "0 4px 6px rgba(0,0,0,0.3)";
    }
    selectedNodeId = id;
    nodeEl.style.border = "2px solid #89b4fa";
    nodeEl.style.boxShadow = "0 0 15px rgba(137, 180, 250, 0.4)";

    isDraggingNode = true;
    startX = e.clientX - nodeEl.offsetLeft;
    startY = e.clientY - nodeEl.offsetTop;
    nodeEl.style.zIndex = 100;
    contextMenu.style.display = "none"; 
  };
  
  window.addEventListener("mousemove", (e) => {
    if (!isDraggingNode) return;
    nodeEl.style.left = `${e.clientX - startX}px`;
    nodeEl.style.top = `${e.clientY - startY}px`;
    drawLines();
  });
  
  window.addEventListener("mouseup", () => {
    if (isDraggingNode) { isDraggingNode = false; nodeEl.style.zIndex = 2; }
  });

  nodeEl.oncontextmenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (selectedNodeId && nodes[selectedNodeId] && selectedNodeId !== id) {
      nodes[selectedNodeId].el.style.border = "1px solid #45475a";
      nodes[selectedNodeId].el.style.boxShadow = "0 4px 6px rgba(0,0,0,0.3)";
    }
    selectedNodeId = id;
    nodeEl.style.border = "2px solid #89b4fa";

    contextMenu.style.left = `${e.pageX}px`;
    contextMenu.style.top = `${e.pageY}px`;
    contextMenu.style.display = "flex";
    
    contextMenu.dataset.mouseX = e.pageX;
    contextMenu.dataset.mouseY = e.pageY;
  };

  nodes[id] = { type, label, el: nodeEl, inputs, outputs, defaultParams };
}

// 绘制连线
function drawLines() {
  svgLayer.innerHTML = "";
  const canvasRect = canvas.getBoundingClientRect();
  
  connections.forEach(conn => {
    const startNode = document.getElementById(conn.from);
    const endNode = document.getElementById(conn.to);
    if (!startNode || !endNode) return;

    const startPort = startNode.querySelector(`.output-row[data-port-index="${conn.fromPort}"] .port`);
    const endPort = endNode.querySelector(`.input-row[data-port-index="${conn.toPort}"] .port`);

    if (!startPort || !endPort) return;

    const startRect = startPort.getBoundingClientRect();
    const endRect = endPort.getBoundingClientRect();

    const x1 = startRect.left - canvasRect.left + 7;
    const y1 = startRect.top - canvasRect.top + 7;
    const x2 = endRect.left - canvasRect.left + 7;
    const y2 = endRect.top - canvasRect.top + 7;

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", `M ${x1} ${y1} C ${x1 + Math.abs(x2 - x1) * 0.5} ${y1}, ${x2 - Math.abs(x2 - x1) * 0.5} ${y2}, ${x2} ${y2}`);
    path.setAttribute("stroke", "#89b4fa");
    path.setAttribute("stroke-width", "2");
    path.setAttribute("fill", "none");
    svgLayer.appendChild(path);
  });
}

// 连线交互
document.addEventListener("mousedown", (e) => {
  if (!e.target.classList.contains("output")) return;

  const fromNodeId = e.target.closest('.wf-node').id;
  const row = e.target.closest('.output-row');
  const fromPortIndex = parseInt(row.dataset.portIndex);
  
  const tempPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
  tempPath.setAttribute("stroke", "#89b4fa");
  tempPath.setAttribute("stroke-width", "2");
  tempPath.setAttribute("fill", "none");
  svgLayer.appendChild(tempPath);

  const onMouseMove = (ev) => {
    const canvasRect = canvas.getBoundingClientRect();
    const startRect = e.target.getBoundingClientRect();
    const x1 = startRect.left - canvasRect.left + 7;
    const y1 = startRect.top - canvasRect.top + 7;
    const x2 = ev.clientX - canvasRect.left;
    const y2 = ev.clientY - canvasRect.top;
    tempPath.setAttribute("d", `M ${x1} ${y1} C ${x1 + Math.abs(x2 - x1) * 0.5} ${y1}, ${x2 - Math.abs(x2 - x1) * 0.5} ${y2}, ${x2} ${y2}`);
  };

  const onMouseUp = (ev) => {
    document.removeEventListener("mousemove", onMouseMove);
    tempPath.remove();
    
    if (ev.target.classList.contains("input")) {
      const toNodeId = ev.target.closest('.wf-node').id;
      const toRow = ev.target.closest('.input-row');
      const toPortIndex = parseInt(toRow.dataset.portIndex);
      
      const exists = connections.find(c => c.to === toNodeId && c.toPort === toPortIndex);
      if (!exists) {
        connections.push({ from: fromNodeId, fromPort: fromPortIndex, to: toNodeId, toPort: toPortIndex });
        drawLines();
      }
    }
  };

  document.addEventListener("mousemove", onMouseMove);
  document.addEventListener("mouseup", onMouseUp, { once: true });
});

// 右键菜单操作
contextMenu.addEventListener("click", (e) => {
  e.stopPropagation();
  const targetNode = document.querySelector('.wf-node[style*="border: 2px solid"]'); 
  if (!targetNode) return;
  
  if (e.target.id === "ctx-title") {
    const titleEl = targetNode.querySelector('.node-title');
    if (titleEl) {
      showCustomPrompt("修改节点名称", titleEl.textContent, (newTitle) => {
        if (newTitle.trim()) titleEl.textContent = newTitle.trim();
      });
    }
  } 
  else if (e.target.id === "ctx-color") {
    const titleEl = targetNode.querySelector('.node-title');
    if (!titleEl) return;

    let currentColor = titleEl.style.backgroundColor;
    if (!currentColor || currentColor === "transparent") currentColor = "#45475a";

    const mouseX = parseFloat(contextMenu.dataset.mouseX) || e.pageX;
    const mouseY = parseFloat(contextMenu.dataset.mouseY) || e.pageY;

    showCustomColorPicker(currentColor, mouseX, mouseY, (newColor) => {
      titleEl.style.backgroundColor = newColor;
    });
  } 
  else if (e.target.id === "ctx-delete") {
    if (confirm("确定要删除该节点吗？")) {
      const id = targetNode.id;
      for (let i = connections.length - 1; i >= 0; i--) {
        if (connections[i].from === id || connections[i].to === id) {
          connections.splice(i, 1);
        }
      }
      targetNode.remove();
      delete nodes[id];
      selectedNodeId = null;
      drawLines();
    }
  }
  
  contextMenu.style.display = "none";
});

// 导出 JSON
document.getElementById("export-btn").onclick = async () => {
  const exportData = { nodes: [], connections: [] };
  Object.keys(nodes).forEach(id => {
    const node = nodes[id];
    const params = {};
    node.el.querySelectorAll('.node-input').forEach(input => {
      params[input.getAttribute('data-key')] = input.value;
    });
    exportData.nodes.push({
      id: id,
      type: node.type,
      label: node.label,
      color: node.el.querySelector('.node-title').style.backgroundColor,
      x: parseInt(node.el.style.left),
      y: parseInt(node.el.style.top),
      params: params
    });
  });
  exportData.connections = connections;
  
  const res = await window.AppAPI.saveFileDialog(JSON.stringify(exportData, null, 2), "workflow.json");
  if (res.success) alert("导出成功！");
};

// ================= 初始化 =================
document.getElementById("add-number").onclick = () => {
  createNode("Number", "🔢 数字常量", Math.random() * 200 + 100, Math.random() * 200 + 100, [], ["out"], { value: 10 });
};
document.getElementById("add-add").onclick = () => {
  createNode("Add", "➕ 加法运算", Math.random() * 200 + 300, Math.random() * 200 + 100, ["a", "b"], ["sum"], {});
};

document.getElementById("btn-min").onclick = () => window.AppAPI?.winMinimize();
document.getElementById("btn-max").onclick = () => window.AppAPI?.winMaximize();
document.getElementById("btn-close").onclick = () => window.AppAPI?.winClose();
const sidebar = document.getElementById("sidebar");
document.getElementById("sidebar-toggle").onclick = () => {
  sidebar.classList.toggle("collapsed");
  document.getElementById("toggle-icon").textContent = sidebar.classList.contains("collapsed") ? "☰" : "◀";
};

createNode("Number", "🔢 数字常量", 100, 100, [], ["out"], { value: 10 });
createNode("Add", "➕ 加法运算", 400, 100, ["a", "b"], ["sum"], {});