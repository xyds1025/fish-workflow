const { createApp, reactive, ref, onMounted, onUnmounted } = Vue;

export function createWorkflowEngine(containerId, onDataChange) {
  const nodes = reactive([]);
  const connections = reactive([]);
  const selectedNodeId = ref(null);
  // 这里包一层，保证永远不会 undefined
  const tempConnection = reactive({
    active: false,
    from: null,
    fromPort: -1,
    startX: 0,
    startY: 0,
    endX: 0,
    endY: 0
  });

  let nodeIdCounter = 1;
  let panState = { active: false, startX: 0, startY: 0 };
  let dragState = { active: false, node: null, startX: 0, startY: 0 };

  let linkMoveHandler = null;
  let linkUpHandler = null;

  const triggerChange = () => {
    if (onDataChange) onDataChange({
      nodes: JSON.parse(JSON.stringify(nodes)),
      connections: JSON.parse(JSON.stringify(connections))
    });
  };

  const app = createApp({
    template: '#workflow-canvas-template',
    setup() {
      // 拿到画布容器，不用canvas-root硬编码
      let canvasEl = null;
      onMounted(() => {
        canvasEl = document.querySelector('.workflow-root');
      })

      const getCanvasRect = () => {
        if (!canvasEl) return { left: 0, top: 0 };
        return canvasEl.getBoundingClientRect();
      }

      const startPan = (e) => {
        selectedNodeId.value = null;
        panState = { active: true, startX: e.clientX, startY: e.clientY };
      };
      
      const startDrag = (e, node) => {
        if (e.target.tagName === "INPUT" || e.target.classList.contains("port")) return;
        selectedNodeId.value = node.id;
        dragState = { active: true, node, startX: e.clientX - node.x, startY: e.clientY - node.y };
      };

      const startLine = (e, node, portIndex) => {
        e.preventDefault();
        const rect = e.target.getBoundingClientRect();
        const canvasRect = getCanvasRect();
        tempConnection.active = true;
        tempConnection.from = node.id;
        tempConnection.fromPort = portIndex;
        tempConnection.startX = rect.left - canvasRect.left + 7;
        tempConnection.startY = rect.top - canvasRect.top + 7;
        tempConnection.endX = e.clientX - canvasRect.left;
        tempConnection.endY = e.clientY - canvasRect.top;

        linkMoveHandler = (evt) => {
          const canvasRect = getCanvasRect();
          tempConnection.endX = evt.clientX - canvasRect.left;
          tempConnection.endY = evt.clientY - canvasRect.top;
        }
        linkUpHandler = (evt) => {
          document.removeEventListener('mousemove', linkMoveHandler);
          document.removeEventListener('mouseup', linkUpHandler);
          linkMoveHandler = null;
          linkUpHandler = null;

          if (!tempConnection.active) return;

          const inputPort = evt.target.closest('.port.input');
          let success = false;
          if(inputPort) {
            const toNode = inputPort.closest('.wf-node');
            if(!toNode) {
              tempConnection.active = false;
              return;
            }
            const toNodeId = toNode.id;
            const portList = Array.from(toNode.querySelectorAll('.port.input'));
            const toPortIndex = portList.indexOf(inputPort);
            const exist = connections.some(c =>
              c.from === tempConnection.from &&
              c.fromPort === tempConnection.fromPort &&
              c.to === toNodeId &&
              c.toPort === toPortIndex
            );
            if(tempConnection.from !== toNodeId && !exist) {
              connections.push({
                from: tempConnection.from,
                fromPort: tempConnection.fromPort,
                to: toNodeId,
                toPort: toPortIndex
              });
              triggerChange();
              success = true;
            }
          }
          tempConnection.active = false;
        }

        document.addEventListener('mousemove', linkMoveHandler);
        document.addEventListener('mouseup', linkUpHandler);
      };

      const globalMove = (e) => {
        if (dragState.active) {
          dragState.node.x = e.clientX - dragState.startX;
          dragState.node.y = e.clientY - dragState.startY;
        } else if (panState.active) {
          const dx = e.clientX - panState.startX;
          const dy = e.clientY - panState.startY;
          panState.startX = e.clientX;
          panState.startY = e.clientY;
          nodes.forEach(n => { n.x += dx; n.y += dy; });
        }
      };
      const globalUp = () => {
        if (dragState.active) { dragState.active = false; triggerChange(); }
        if (panState.active) { panState.active = false; triggerChange(); }
      };

      onMounted(() => {
        document.addEventListener('mousemove', globalMove);
        document.addEventListener('mouseup', globalUp);
        const blurHandler = () => {
          if(linkMoveHandler) {
            document.removeEventListener('mousemove', linkMoveHandler);
            document.removeEventListener('mouseup', linkUpHandler);
            linkMoveHandler = null;
            linkUpHandler = null;
          }
          tempConnection.active = false;
        }
        window.addEventListener('blur', blurHandler);

        onUnmounted(()=>{
          window.removeEventListener('blur', blurHandler);
          document.removeEventListener('mousemove', globalMove);
          document.removeEventListener('mouseup', globalUp);
          if(linkMoveHandler) document.removeEventListener('mousemove', linkMoveHandler);
          if(linkUpHandler) document.removeEventListener('mouseup', linkUpHandler);
        })
      });

      const getPath = (conn) => {
        const startEl = document.querySelector(`[id="${conn.from}"]`);
        const endEl = document.querySelector(`[id="${conn.to}"]`);
        if (!startEl || !endEl) return "";
        const startPort = startEl.querySelectorAll('.port.output')[conn.fromPort];
        const endPort = endEl.querySelectorAll('.port.input')[conn.toPort];
        if (!startPort || !endPort) return "";
        const sRect = startPort.getBoundingClientRect();
        const eRect = endPort.getBoundingClientRect();
        const cRect = getCanvasRect();
        const x1 = sRect.left - cRect.left + 7;
        const y1 = sRect.top - cRect.top + 7;
        const x2 = eRect.left - cRect.left + 7;
        const y2 = eRect.top - cRect.top + 7;
        const offset = Math.max(60, Math.abs(x2 - x1) / 2);
        return `M ${x1} ${y1} C ${x1 + offset} ${y1}, ${x2 - offset} ${y2}, ${x2} ${y2}`;
      };

      const getTempPath = () => {
        const { startX, startY, endX, endY } = tempConnection;
        const offset = Math.max(60, Math.abs(endX - startX) / 2);
        return `M ${startX} ${startY} C ${startX + offset} ${startY}, ${endX - offset} ${endY}, ${endX} ${endY}`;
      };

      // ✅ 全部返回，模板才能读到
      return {
        nodes,
        connections,
        selectedNodeId,
        tempConnection,
        startPan,
        startDrag,
        startLine,
        getPath,
        getTempPath,
        triggerChange
      };
    }
  });

  app.mount(`#${containerId}`);

  return {
    addNode: (config) => {
      nodes.push({
        id: `node-${nodeIdCounter++}`,
        type: config.type,
        label: config.label || "节点",
        color: config.color || "#45475a",
        x: config.x || 100,
        y: config.y || 100,
        inputs: (config.inputs || []).map(i => ({ ...i, value: i.value || "" })),
        outputs: config.outputs || []
      });
      triggerChange();
    },
    exportData: () => ({
      nodes: JSON.parse(JSON.stringify(nodes)),
      connections: JSON.parse(JSON.stringify(connections))
    }),
    destroy: () => app.unmount()
  };
}