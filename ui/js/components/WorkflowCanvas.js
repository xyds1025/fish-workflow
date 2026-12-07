export const WorkflowCanvas = {
  props: ['initialData'],
  emits: ['change'],
  template: '#workflow-canvas-template',
  setup(props, { emit }) {
    const nodes = Vue.ref([]);
    const connections = Vue.ref([]);
    const selectedNodeId = Vue.ref(null);
    const selectedConnectionKey = Vue.ref(null);
    const layoutVersion = Vue.ref(0);

    const scale = Vue.ref(1);
    const offsetX = Vue.ref(0);
    const offsetY = Vue.ref(0);

    let dragState = { active: false, node: null, startX: 0, startY: 0 };
    let panState = { active: false, startX: 0, startY: 0 };
    let resizeState = { active: false, node: null, startW: 0, startH: 0, startX: 0, startY: 0 };
    let rerouteDragState = { active: false, conn: null, pointIndex: -1 };
    const tempLine = Vue.ref(null);

    const titleMenu = Vue.ref({ visible: false, x: 0, y: 0, nodeId: null });
    const titleForm = Vue.ref({ label: '', color: '#89b4fa' });
    const nodeMenu = Vue.ref({ visible: false, x: 0, y: 0, nodeId: null });

    let bindedMouseMove = null;
    let bindedMouseUp = null;

    const connKey = (c) => `${c.from}|${c.fromPort}|${c.to}|${c.toPort}`;

    const cleanInvalidConnections = () => {
      const validNodeIds = new Set(nodes.value.map(n => n.id));
      connections.value = connections.value.filter(c => 
        validNodeIds.has(c.from) && validNodeIds.has(c.to)
      );
    };

    Vue.watch(() => props.initialData, (newData) => {
      if (newData) {
        nodes.value = JSON.parse(JSON.stringify(newData.nodes || []));
        
        const rawConnections = newData.connections || [];
        const uniqueConnections = [];
        const seenKeys = new Set();
        const validNodeIds = new Set(nodes.value.map(n => n.id));

        rawConnections.forEach(c => { 
          if (!Array.isArray(c.points)) c.points = [];
          const k = `${c.from}|${c.fromPort}|${c.to}|${c.toPort}`;
          if (!seenKeys.has(k) && validNodeIds.has(c.from) && validNodeIds.has(c.to)) {
            seenKeys.add(k);
            uniqueConnections.push(c);
          }
        });
        connections.value = JSON.parse(JSON.stringify(uniqueConnections));

        nodes.value.forEach(n => {
          if (n.w == null) n.w = 200;
          if (n.h == null) n.h = 0;
        });
        layoutVersion.value++;
      }
    }, { immediate: true, deep: true });

    // 👉 核心修复：需要 return 暴露给模板使用
    const triggerChange = () => {
      emit('change', {
        nodes: JSON.parse(JSON.stringify(nodes.value)),
        connections: connections.value.map(c => {
          const { isFlowing, ...rest } = c;
          return rest;
        })
      });
    };

    const bumpLayout = () => {
      Vue.nextTick(() => { layoutVersion.value++; });
    };

    const getCanvasRect = () => {
      const canvasRoot = document.getElementById('canvas-root');
      return canvasRoot ? canvasRoot.getBoundingClientRect() : null;
    };

    const toCanvas = (clientX, clientY) => {
      const rect = getCanvasRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - offsetX.value) / scale.value,
        y: (clientY - rect.top - offsetY.value) / scale.value
      };
    };

    const updateAppearance = (targetId, changes) => {
      const node = nodes.value.find(n => n.id === targetId);
      if (node) {
        Object.keys(changes).forEach(key => {
          if (key.includes('.')) {
            const parts = key.split('.');
            let current = node;
            for (let i = 0; i < parts.length - 1; i++) {
              if (current[parts[i]] !== undefined) current = current[parts[i]];
            }
            if (current) current[parts[parts.length - 1]] = changes[key];
          } else {
            node[key] = changes[key];
          }
        });
        
        bumpLayout();
        if (!changes.hasOwnProperty('borderColor') && !changes.hasOwnProperty('isFlowing')) {
          triggerChange();
        }
        return true;
      }
      
      const conn = connections.value.find(c => connKey(c) === targetId);
      if (conn) {
        Object.assign(conn, changes);
        bumpLayout();
        if (!changes.hasOwnProperty('isFlowing')) {
          triggerChange();
        }
        return true;
      }
      return false;
    };

    const handleGlobalAppearanceChange = (e) => {
      if (e.detail) {
        updateAppearance(e.detail.nodeId, e.detail.changes);
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      const rect = getCanvasRect();
      if (!rect) return;
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const delta = e.deltaY > 0 ? 0.9 : 1.1;
      const newScale = Math.min(2.5, Math.max(0.3, scale.value * delta));

      const ratio = newScale / scale.value;
      offsetX.value = mouseX - (mouseX - offsetX.value) * ratio;
      offsetY.value = mouseY - (mouseY - offsetY.value) * ratio;
      scale.value = newScale;
      bumpLayout();
    };

    const startPan = (e) => {
      if (e.button !== 0) return;
      selectedNodeId.value = null;
      selectedConnectionKey.value = null;
      titleMenu.value.visible = false;
      nodeMenu.value.visible = false;
      panState = { active: true, startX: e.clientX, startY: e.clientY };
    };

    const startDrag = (e, node) => {
      if (e.target.tagName === "INPUT" || e.target.classList.contains("port") || e.target.classList.contains("node-resize-handle")) return;
      selectedNodeId.value = node.id;
      selectedConnectionKey.value = null;
      titleMenu.value.visible = false;
      nodeMenu.value.visible = false;
      dragState = {
        active: true,
        node,
        startX: e.clientX / scale.value - node.x,
        startY: e.clientY / scale.value - node.y
      };
    };

    const startResize = (e, node) => {
      e.stopPropagation();
      e.preventDefault();
      resizeState = {
        active: true,
        node,
        startW: node.w || 200,
        startH: node.h || 0,
        startX: e.clientX,
        startY: e.clientY
      };
    };

    const getPortPos = (nodeId, portIndex, dir) => {
      const nodeEl = document.getElementById(nodeId);
      if (!nodeEl) return null;
      const ports = nodeEl.querySelectorAll(dir === 'output' ? '.port.output' : '.port.input');
      const port = ports[portIndex];
      if (!port) return null;
      const pr = port.getBoundingClientRect();
      const cRect = getCanvasRect();
      if (!cRect) return null;
      return {
        x: (pr.left + pr.width / 2 - cRect.left - offsetX.value) / scale.value,
        y: (pr.top + pr.height / 2 - cRect.top - offsetY.value) / scale.value
      };
    };

    const startLine = (e, node, portIndex) => {
      e.preventDefault();
      e.stopPropagation();
      const canvasRect = getCanvasRect();
      if (!canvasRect) return;

      const outType = node.outputs[portIndex].type || 'any';
      const portRect = e.target.getBoundingClientRect();
      const start = {
        x: (portRect.left + portRect.width / 2 - canvasRect.left - offsetX.value) / scale.value,
        y: (portRect.top + portRect.height / 2 - canvasRect.top - offsetY.value) / scale.value
      };
      const cur = toCanvas(e.clientX, e.clientY);

      tempLine.value = {
        fromNodeId: node.id,
        fromPortIndex: portIndex,
        fromType: outType,
        startX: start.x,
        startY: start.y,
        endX: cur.x,
        endY: cur.y
      };

      bindedMouseMove = (evt) => handleLineMouseMove(evt);
      bindedMouseUp = (evt) => handleLineMouseUp(evt);
      document.addEventListener('mousemove', bindedMouseMove);
      document.addEventListener('mouseup', bindedMouseUp);
    };

    const handleLineMouseMove = (e) => {
      if (!tempLine.value) return;
      const cur = toCanvas(e.clientX, e.clientY);
      tempLine.value.endX = cur.x;
      tempLine.value.endY = cur.y;
    };

    const handleLineMouseUp = (e) => {
      document.removeEventListener('mousemove', bindedMouseMove);
      document.removeEventListener('mouseup', bindedMouseUp);
      bindedMouseMove = null;
      bindedMouseUp = null;

      if (!tempLine.value) return;

      const cur = toCanvas(e.clientX, e.clientY);
      const hitRadius = 14 / scale.value;

      let hitTarget = null;
      for (const node of nodes.value) {
        if (node.id === tempLine.value.fromNodeId) continue;
        const nodeEl = document.getElementById(node.id);
        if (!nodeEl) continue;
        const inputPorts = nodeEl.querySelectorAll('.port.input');
        inputPorts.forEach((portEl, portIdx) => {
          const pr = portEl.getBoundingClientRect();
          const cRect = getCanvasRect();
          const px = (pr.left + pr.width / 2 - cRect.left - offsetX.value) / scale.value;
          const py = (pr.top + pr.height / 2 - cRect.top - offsetY.value) / scale.value;
          const dist = Math.hypot(cur.x - px, cur.y - py);
          if (dist < hitRadius) {
            hitTarget = { toNodeId: node.id, toPortIndex: portIdx, inType: node.inputs[portIdx]?.type || 'any' };
          }
        });
      }

      if (hitTarget) {
        const { toNodeId, toPortIndex, inType } = hitTarget;
        if (tempLine.value.fromType === inType || tempLine.value.fromType === 'any' || inType === 'any') {
          const newKey = `${tempLine.value.fromNodeId}|${tempLine.value.fromPortIndex}|${toNodeId}|${toPortIndex}`;
          const exists = connections.value.find(c => connKey(c) === newKey);
          
          if (!exists) {
            connections.value.push({
              from: tempLine.value.fromNodeId,
              fromPort: tempLine.value.fromPortIndex,
              to: toNodeId,
              toPort: toPortIndex,
              points: [],
              isFlowing: false
            });
            bumpLayout();
            triggerChange();
          }
        }
      }
      tempLine.value = null;
    };

    const handleGlobalMouseMove = (e) => {
      if (dragState.active) {
        dragState.node.x = e.clientX / scale.value - dragState.startX;
        dragState.node.y = e.clientY / scale.value - dragState.startY;
        bumpLayout();
      } else if (panState.active) {
        offsetX.value += e.clientX - panState.startX;
        offsetY.value += e.clientY - panState.startY;
        panState.startX = e.clientX;
        panState.startY = e.clientY;
        bumpLayout();
      } else if (resizeState.active) {
        const dx = (e.clientX - resizeState.startX) / scale.value;
        const dy = (e.clientY - resizeState.startY) / scale.value;
        resizeState.node.w = Math.max(120, resizeState.startW + dx);
        resizeState.node.h = Math.max(0, resizeState.startH + dy);
        bumpLayout();
      } else if (rerouteDragState.active) {
        const cRect = getCanvasRect();
        if (!cRect) return;
        const conn = rerouteDragState.conn;
        const idx = rerouteDragState.pointIndex;
        if (conn && conn.points && conn.points[idx]) {
          const p = toCanvas(e.clientX, e.clientY);
          conn.points[idx].x = p.x;
          conn.points[idx].y = p.y;
          bumpLayout();
        }
      }
    };

    const handleGlobalMouseUp = () => {
      if (dragState.active) { dragState.active = false; triggerChange(); }
      if (panState.active) { panState.active = false; }
      if (resizeState.active) { resizeState.active = false; triggerChange(); }
      if (rerouteDragState.active) {
        rerouteDragState.active = false;
        rerouteDragState.conn = null;
        rerouteDragState.pointIndex = -1;
        triggerChange();
      }
    };

    const getPath = (conn) => {
      layoutVersion.value;
      const start = getPortPos(conn.from, conn.fromPort, 'output');
      const end = getPortPos(conn.to, conn.toPort, 'input');
      if (!start || !end) return "";

      const pts = Array.isArray(conn.points) ? conn.points : [];
      const all = [start, ...pts, end];
      let d = `M ${all[0].x} ${all[0].y}`;
      for (let i = 1; i < all.length; i++) {
        const p0 = all[i - 1], p1 = all[i];
        const offset = Math.max(40, Math.abs(p1.x - p0.x) / 2);
        d += ` C ${p0.x + offset} ${p0.y}, ${p1.x - offset} ${p1.y}, ${p1.x} ${p1.y}`;
      }
      return d;
    };

    const tempPathD = Vue.computed(() => {
      if (!tempLine.value) return "";
      const { startX, startY, endX, endY } = tempLine.value;
      const offset = Math.max(40, Math.abs(endX - startX) / 2);
      return `M ${startX} ${startY} C ${startX + offset} ${startY}, ${endX - offset} ${endY}, ${endX} ${endY}`;
    });

    const onConnectionDblClick = (e, conn) => {
      e.stopPropagation();
      e.preventDefault();
      const p = toCanvas(e.clientX, e.clientY);
      if (!Array.isArray(conn.points)) conn.points = [];
      const start = getPortPos(conn.from, conn.fromPort, 'output');
      const end = getPortPos(conn.to, conn.toPort, 'input');
      if (!start || !end) return;
      const all = [start, ...conn.points, end];
      let insertAt = conn.points.length;
      for (let i = 0; i < all.length - 1; i++) {
        if (p.x < all[i + 1].x) { insertAt = i; break; }
      }
      const pointIdx = Math.max(0, Math.min(conn.points.length, insertAt));
      conn.points.splice(pointIdx, 0, { x: p.x, y: p.y });
      bumpLayout();
      triggerChange();
    };

    const onRerouteDblClick = (e, conn, index) => {
      e.stopPropagation();
      e.preventDefault();
      if (!Array.isArray(conn.points)) return;
      conn.points.splice(index, 1);
      bumpLayout();
      triggerChange();
    };

    const onRerouteMouseDown = (e, conn, index) => {
      e.stopPropagation();
      e.preventDefault();
      rerouteDragState = { active: true, conn, pointIndex: index };
    };

    const onConnectionClick = (e, conn) => {
      e.stopPropagation();
      selectedConnectionKey.value = connKey(conn);
      selectedNodeId.value = null;
      titleMenu.value.visible = false;
      nodeMenu.value.visible = false;
    };

    const onConnectionContextMenu = (e, conn) => {
      e.preventDefault();
      e.stopPropagation();
      const idx = connections.value.findIndex(c => connKey(c) === connKey(conn));
      if (idx >= 0) {
        connections.value.splice(idx, 1);
        if (selectedConnectionKey.value === connKey(conn)) selectedConnectionKey.value = null;
        bumpLayout();
        triggerChange();
      }
    };

    const deleteConnectionByKey = (key) => {
      const idx = connections.value.findIndex(c => connKey(c) === key);
      if (idx >= 0) {
        connections.value.splice(idx, 1);
        selectedConnectionKey.value = null;
        bumpLayout();
        triggerChange();
      }
    };

    const onCanvasKeyDown = (e) => {
      if (e.key === 'Delete') {
        if (selectedConnectionKey.value) {
          deleteConnectionByKey(selectedConnectionKey.value);
        } else if (selectedNodeId.value) {
          const id = selectedNodeId.value;
          const idx = nodes.value.findIndex(n => n.id === id);
          if (idx >= 0) {
            nodes.value.splice(idx, 1);
            selectedNodeId.value = null;
            connections.value = connections.value.filter(c => c.from !== id && c.to !== id);
            cleanInvalidConnections();
            bumpLayout();
            triggerChange();
          }
        }
      }
    };

    const openTitleMenu = (e, node) => {
      titleForm.value = { label: node.label, color: node.color || '#89b4fa' };
      titleMenu.value = { visible: true, x: e.clientX, y: e.clientY, nodeId: node.id };
      nodeMenu.value.visible = false;
    };

    const closeTitleMenu = () => { titleMenu.value.visible = false; };
    
    const saveTitleMenu = () => {
      const node = nodes.value.find(n => n.id === titleMenu.value.nodeId);
      if (node) {
        node.label = titleForm.value.label;
        node.color = titleForm.value.color;
        bumpLayout();
        triggerChange();
      }
      closeTitleMenu();
    };

    const openNodeMenu = (e, node) => {
      e.preventDefault();
      e.stopPropagation();
      nodeMenu.value = { visible: true, x: e.clientX, y: e.clientY, nodeId: node.id };
      titleMenu.value.visible = false;
    };

    const runNodeFromHere = () => {
      const id = nodeMenu.value.nodeId;
      if (!id) return;
      window.dispatchEvent(new CustomEvent('run-specific-node', { detail: { nodeId: id } }));
      nodeMenu.value.visible = false;
    };

    const runNodeById = (nodeId) => {
      if (!nodeId) return;
      window.dispatchEvent(new CustomEvent('run-specific-node', { detail: { nodeId } }));
    };

    const deleteNodeById = () => {
      const id = nodeMenu.value.nodeId;
      if (!id) return;
      const idx = nodes.value.findIndex(n => n.id === id);
      if (idx >= 0) {
        nodes.value.splice(idx, 1);
        connections.value = connections.value.filter(c => c.from !== id && c.to !== id);
        cleanInvalidConnections();
        bumpLayout();
        triggerChange();
      }
      nodeMenu.value.visible = false;
    };

    const resetZoom = () => {
      scale.value = 1;
      offsetX.value = 0;
      offsetY.value = 0;
      bumpLayout();
    };

    Vue.onMounted(() => {
      const viewport = document.querySelector('.canvas-viewport');
      if (viewport) viewport.addEventListener('wheel', onWheel, { passive: false });
      
      document.addEventListener('mousemove', handleGlobalMouseMove);
      document.addEventListener('mouseup', handleGlobalMouseUp);
      window.addEventListener('keydown', onCanvasKeyDown);
      window.addEventListener('update-appearance', handleGlobalAppearanceChange);
      
      bumpLayout();
    });

    Vue.onUnmounted(() => {
      const viewport = document.querySelector('.canvas-viewport');
      if (viewport) viewport.removeEventListener('wheel', onWheel);
      
      document.removeEventListener('mousemove', handleGlobalMouseMove);
      document.removeEventListener('mouseup', handleGlobalMouseUp);
      window.removeEventListener('keydown', onCanvasKeyDown);
      window.removeEventListener('update-appearance', handleGlobalAppearanceChange);
      
      if (bindedMouseMove) document.removeEventListener('mousemove', bindedMouseMove);
      if (bindedMouseUp) document.removeEventListener('mouseup', bindedMouseUp);
    });

    return {
      nodes, connections, selectedNodeId, selectedConnectionKey, tempLine, tempPathD,
      scale, offsetX, offsetY, titleMenu, titleForm, nodeMenu,
      startPan, startDrag, startLine, startResize, getPath, connKey,
      onConnectionDblClick, onRerouteDblClick, onRerouteMouseDown,
      onConnectionClick, onConnectionContextMenu,
      openTitleMenu, closeTitleMenu, saveTitleMenu, openNodeMenu, deleteNodeById, 
      runNodeFromHere, runNodeById, resetZoom,
      triggerChange // 👈 修复点：补上 triggerChange，让模板可以正常绑定输入事件
    };
  }
};