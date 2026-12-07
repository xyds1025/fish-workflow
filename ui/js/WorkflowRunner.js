// js/WorkflowRunner.js
const { ref, nextTick } = Vue;

export function useWorkflowRunner() {
  const isRunning = ref(false);
  const isLogOpen = ref(false);
  const logs = ref([]);
  let workflowData;
  const logContentRef = ref(null);

  const addLog = (message, type = 'info') => {
    const lines = message.split('\n');
    lines.forEach(line => {
        if (line.includes('@@SYNC@@')) {
          try {
            const line_spit = line.split('@@SYNC@@');
            const jsonStr = line_spit[1].trim();
            const tar_node_id = line_spit[0].trim().replaceAll("_", "-");
            if (!jsonStr) return;
            
            const payload = JSON.parse(jsonStr);
            const nodes = workflowData.nodes || [];
            const targetNode = nodes.find(n => n.id === tar_node_id);

            if (targetNode) {
                window.drawNode(targetNode, payload);
            } else {
                console.warn(`未找到匹配 originId: ${tar_node_id} 的画布节点`);
            }
          } catch (e) {
            console.error("同步数据解析失败，原始字符串:", line, e);
          }
        } else {
            const time = new Date().toLocaleTimeString();
            logs.value.push({ time, message, type });
            nextTick(() => {
              if (logContentRef.value) {
                logContentRef.value.scrollTop = logContentRef.value.scrollHeight;
              }
            });
        }
      });
  };

  const clearLogs = () => { logs.value = []; };

  const updateAppearance = (targetId, changes) => {
    console.log('--- updateAppearance', targetId, changes);
    window.dispatchEvent(new CustomEvent('update-appearance', {
      detail: { nodeId: targetId, changes }
    }));
  };

  const toggleFlow = (connKey, active) => {
    updateAppearance(connKey, { isFlowing: active });
  };

  const runWorkflow = async (getWorkflowData, startNodeId = null, runLang = 'python') => {
    if (isRunning.value) return;
    
    workflowData = getWorkflowData();
    if (!workflowData) {
      isLogOpen.value = true;
      addLog("无法获取画布数据", "error");
      return;
    }

    isLogOpen.value = true;
    clearLogs();
    isRunning.value = true;
    
    addLog(startNodeId ? "开始解析指定节点及下游集合..." : "开始解析全局工作流集合...");
    
    try {
      const nodes = workflowData.nodes || [];
      const connections = workflowData.connections || [];

      const inDegree = {};
      const adjList = {};
      const inEdges = {};
      
      nodes.forEach(n => {
        inDegree[n.id] = 0;
        adjList[n.id] = [];
        inEdges[n.id] = [];
      });

      connections.forEach(c => {
        if (inDegree[c.from] !== undefined && inDegree[c.to] !== undefined) {
          inDegree[c.to]++;
          adjList[c.from].push({ to: c.to, conn: c });
          inEdges[c.to].push(c);
        }
      });

      // 1. 圈定运行范围
      let allowedNodeIds = new Set();
      if (startNodeId) {
        const findDownstream = (id) => {
          if (allowedNodeIds.has(id)) return;
          allowedNodeIds.add(id);
          adjList[id].forEach(edge => findDownstream(edge.to));
        };
        findDownstream(startNodeId);

        let changed = true;
        while (changed) {
          changed = false;
          const currentIds = Array.from(allowedNodeIds);
          for (const id of currentIds) {
            inEdges[id].forEach(conn => {
              if (!allowedNodeIds.has(conn.from)) {
                allowedNodeIds.add(conn.from);
                changed = true;
              }
            });
          }
        }
      } else {
        nodes.forEach(n => allowedNodeIds.add(n.id));
      }

      addLog(`已锁定运行范围: 包含 ${allowedNodeIds.size} 个节点`, "info");

      // ================== 核心逻辑：梳理连通集合 ==================
      const connectedGraph = {};
      allowedNodeIds.forEach(id => { connectedGraph[id] = new Set(); });
      
      connections.forEach(c => {
        if (allowedNodeIds.has(c.from) && allowedNodeIds.has(c.to)) {
          connectedGraph[c.from].add(c.to);
          connectedGraph[c.to].add(c.from);
        }
      });

      const visited = new Set();
      const components = [];
      
      const findComponent = (startId) => {
        const comp = [];
        const stack = [startId];
        visited.add(startId);
        while (stack.length > 0) {
          const cur = stack.pop();
          comp.push(cur);
          connectedGraph[cur].forEach(next => {
            if (!visited.has(next)) {
              visited.add(next);
              stack.push(next);
            }
          });
        }
        return comp;
      };

      allowedNodeIds.forEach(id => {
        if (!visited.has(id)) {
          components.push(findComponent(id));
        }
      });

      // 集合内部拓扑排序 & 端口分配 & 上下游分析
      const sortedCollections = components.map((compIds, index) => {
        const compSet = new Set(compIds);
        let portCounter = 0;

        // ==========================================
        // 🔥 1. 基于连线的“连通子图”分配 portId
        // ==========================================
        const portIdMap = {}; // key: `${nodeId}::${direction}::${portIndex}` -> real_id
        const visitedPorts = new Set(); // 记录已经分配过 ID 的端口

        // 获取某节点的所有输出端口索引
        const getOutputs = (nodeId) => {
            const n = nodes.find(x => x.id === nodeId);
            return n && Array.isArray(n.outputs) ? n.outputs : [];
        };
        // 获取某节点的所有输入端口索引
        const getInputs = (nodeId) => {
            const n = nodes.find(x => x.id === nodeId);
            return n && Array.isArray(n.inputs) ? n.inputs : [];
        };

        // 遍历所有连线，通过 BFS 把相连的端口全部打上同一个 ID
        connections.forEach(c => {
            if (!compSet.has(c.from) || !compSet.has(c.to)) return;

            const fromPortIdx = c.fromPort ?? c.fromPortId ?? c.outputPortId ?? c.sourcePort;
            const toPortIdx = c.toPort ?? c.toPortId ?? c.inputPortId ?? c.targetPort;
            if (fromPortIdx === undefined || toPortIdx === undefined) return;

            const startOutKey = `${c.from}::out::${fromPortIdx}`;
            const startInKey = `${c.to}::in::${toPortIdx}`;

            // 如果这条线的两端都已分配，跳过
            if (visitedPorts.has(startOutKey) && visitedPorts.has(startInKey)) return;

            // 分配一个新的 port ID
            const pid = `port_${++portCounter}`;
            const queue = [{ nodeId: c.from, dir: 'out', idx: fromPortIdx }, { nodeId: c.to, dir: 'in', idx: toPortIdx }];

            while (queue.length > 0) {
                const curr = queue.shift();
                const key = `${curr.nodeId}::${curr.dir}::${curr.idx}`;
                
                if (visitedPorts.has(key)) continue;
                visitedPorts.add(key);
                portIdMap[key] = pid;

                // 如果当前是输出端口，找它连向的所有下游输入端口
                if (curr.dir === 'out') {
                    connections.forEach(nc => {
                        if (nc.from === curr.nodeId && (nc.fromPort ?? nc.fromPortId ?? nc.outputPortId ?? nc.sourcePort) === curr.idx) {
                            const ncToPort = nc.toPort ?? nc.toPortId ?? nc.inputPortId ?? nc.targetPort;
                            if (ncToPort !== undefined) {
                                queue.push({ nodeId: nc.to, dir: 'in', idx: ncToPort });
                            }
                        }
                    });
                }
                // 如果当前是输入端口，找连向它的所有上游输出端口（处理汇聚）
                else if (curr.dir === 'in') {
                    connections.forEach(nc => {
                        if (nc.to === curr.nodeId && (nc.toPort ?? nc.toPortId ?? nc.inputPortId ?? nc.targetPort) === curr.idx) {
                            const ncFromPort = nc.fromPort ?? nc.fromPortId ?? nc.outputPortId ?? nc.sourcePort;
                            if (ncFromPort !== undefined) {
                                queue.push({ nodeId: nc.from, dir: 'out', idx: ncFromPort });
                            }
                        }
                    });
                }
            }
        });

        // 2. 给未连线的闲置端口分配独立 ID（solo_x）
        compIds.forEach(nId => {
            const ins = getInputs(nId);
            ins.forEach((_, idx) => {
                const key = `${nId}::in::${idx}`;
                if (!portIdMap[key]) portIdMap[key] = `solo_${++portCounter}`;
            });
            const outs = getOutputs(nId);
            outs.forEach((_, idx) => {
                const key = `${nId}::out::${idx}`;
                if (!portIdMap[key]) portIdMap[key] = `solo_${++portCounter}`;
            });
        });

        // ==========================================
        // 🔥 新增：计算节点的上下游关联及层级序号 (Level)
        // ==========================================
        const upstreamMap = {};
        const downstreamMap = {};
        const orderLevelMap = {};
        
        compIds.forEach(id => {
            upstreamMap[id] = new Set();
            downstreamMap[id] = new Set();
            orderLevelMap[id] = 0; // 默认层级为 0
        });

        // 收集上下游关系
        connections.forEach(c => {
            if (compSet.has(c.from) && compSet.has(c.to)) {
                upstreamMap[c.to].add(c.from);    // c.to 的上游是 c.from
                downstreamMap[c.from].add(c.to);  // c.from 的下游是 c.to
            }
        });

        // 计算层级：基于拓扑排序的层级划分
        const localInDegree = {};
        compIds.forEach(id => { localInDegree[id] = 0; });
        connections.forEach(c => {
          if (compSet.has(c.from) && compSet.has(c.to)) {
            localInDegree[c.to]++;
          }
        });

        const subQueue = compIds.filter(id => localInDegree[id] === 0);
        const orderedIds = [];
        const tempLocalInDegree = { ...localInDegree };
        
        while (subQueue.length > 0) {
          const cur = subQueue.shift();
          orderedIds.push(cur);
          
          adjList[cur].forEach(edge => {
            if (compSet.has(edge.to)) {
              // 当前节点引出的所有下游，其层级至少为当前节点层级 + 1
              orderLevelMap[edge.to] = Math.max(orderLevelMap[edge.to], orderLevelMap[cur] + 1);
              
              tempLocalInDegree[edge.to]--;
              if (tempLocalInDegree[edge.to] === 0) {
                subQueue.push(edge.to);
              }
            }
          });
        }

        // 兜底：处理有环导致没有入队的节点
        if (orderedIds.length < compIds.length) {
          compIds.forEach(id => {
            if (!orderedIds.includes(id)) orderedIds.push(id);
          });
        }

        return {
          id: `collection_${index + 1}`,
          name: `集合 ${index + 1}`, 
          isIsolated: compIds.length === 1 && connectedGraph[compIds[0]].size === 0,
          nodeIds: orderedIds,
          nodeLabels: orderedIds.map(id => nodes.find(n => n.id === id)?.label || id),
          originIds: orderedIds.map(id => {
            const n = nodes.find(x => x.id === id);
            return n ? (n.originId || n.data?.originId || n.type) : id; 
          }),
          
          // 🔥 构建 payloads：把算好的上下级关系和层级直接注入节点对象
          payloads: orderedIds.map(id => {
            const originalNode = nodes.find(x => x.id === id);
            if (!originalNode) return {};

            const clonedNode = JSON.parse(JSON.stringify(originalNode));

            // 🔥 注入端口 ID
            if (Array.isArray(clonedNode.inputs)) {
              clonedNode.inputs.forEach((port, idx) => {
                port.portId = portIdMap[`${id}::in::${idx}`]; 
              });
            }

            if (Array.isArray(clonedNode.outputs)) {
              clonedNode.outputs.forEach((port, idx) => {
                port.portId = portIdMap[`${id}::out::${idx}`];
              });
            }

            // 🔥 直接附加到节点对象属性上
            clonedNode.upstreamIds = Array.from(upstreamMap[id]);
            clonedNode.downstreamIds = Array.from(downstreamMap[id]);
            clonedNode.orderLevel = orderLevelMap[id];

            return clonedNode;
          })
        };
      });

      const finalCollections = sortedCollections;
      console.log('=== 最终获取到的集合数据 (可直接使用) ===');
      console.log(finalCollections);
      
      finalCollections.forEach((c, i) => {
        addLog(`[${c.name}] 节点顺序: ${c.nodeLabels.join(' ➔ ')}`);
      });

      const { compileAndRunWorkflow } = await import('./WorkflowCompiler.js');
      await compileAndRunWorkflow(finalCollections, addLog, runLang, startNodeId);

    } catch (err) {
      addLog(`运行出错: ${err.message}`, "error");
    } finally {
      isRunning.value = false;
    }
  };

  return {
    isRunning,
    isLogOpen,
    logs,
    logContentRef,
    addLog,
    clearLogs,
    updateAppearance,
    toggleFlow,
    runWorkflow
  };
}