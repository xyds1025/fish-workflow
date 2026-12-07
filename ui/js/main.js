import { WorkflowCanvas } from './components/WorkflowCanvas.js';
import { useWorkflowRunner } from './WorkflowRunner.js';

const { createApp, ref, reactive, onMounted, onUnmounted, nextTick, computed } = Vue;
// 将 Markdown 转换为带样式的 HTML 用于 iframe 渲染
// 在 main.js 的顶部区域添加


const App = {
  components: { WorkflowCanvas },
  setup() {
    const tabs = ref([]);
    const activeTabId = ref(null);
    const isSidebarExpanded = ref(false);
    const activePanel = ref(null);
    const localNodes = ref([]);
    const customParamTypes = ref([]);
    const dialog = reactive({ visible: false, title: '', type: 'node', targetTabId: null, fileName: null });
    const form = reactive({ nodeLabel: '', nodeColor: '#89b4fa', inputs: [], outputs: [], typeLabel: '', typeValue: '', renameValue: '' });
    const toast = reactive({ visible: false, message: '', isError: false });
    const menu = reactive({ visible: false, x: 0, y: 0, type: '', data: null });

    const modal = reactive({ visible: false, title: '提示', message: '', isConfirm: false, resolve: null });
    const showAlert = (message, title = '提示') => {
      modal.title = title; modal.message = message; modal.isConfirm = false; modal.visible = true;
      return new Promise((resolve) => { modal.resolve = resolve; });
    };
    const showConfirm = (message, title = '确认操作') => {
      modal.title = title; modal.message = message; modal.isConfirm = true; modal.visible = true;
      return new Promise((resolve) => { modal.resolve = resolve; });
    };
    const closeModal = (result) => {
      modal.visible = false;
      if (modal.resolve) { modal.resolve(result); modal.resolve = null; }
    };

    const { isRunning, isLogOpen, logs, logContentRef, runWorkflow, addLog } = useWorkflowRunner();

    const scriptLangPanelVisible = ref(false);
    const scriptManagerVisible = ref(false);
    const activeRunLang = ref('python'); // 标题栏下拉选中的运行语言
    const currentLang = ref('python');
    const currentScriptNodeId = ref('');
    const editorContainer = ref(null);
    const terminalLogContainer = ref(null);
    const terminalCommand = ref('');
    const execPathInput = ref(null);
    const terminalInput = ref(null);
    const terminalHistory = ref([]);
        // --- 1. 工作流管理相关状态 ---
    const workflowManagerVisible = ref(false);
    const flowTab = ref('local'); // 'local' | 'cloud'
    const flowSearch = ref('');
    
    const localFlows = ref([]); // 本地工作流列表
    const flowMarketLoading = ref(false);
    const flowMarketItems = ref([]); // 云端工作流列表

    // --- 2. 计算属性：过滤与搜索 ---
    const filteredLocalFlows = computed(() => {
      if (!flowSearch.value) return localFlows.value;
      const kw = flowSearch.value.toLowerCase();
      return localFlows.value.filter(item => item.name.toLowerCase().includes(kw));
    });

    const filteredCloudFlows = computed(() => {
      if (!flowSearch.value) return flowMarketItems.value;
      const kw = flowSearch.value.toLowerCase();
      return flowMarketItems.value.filter(item => 
        item.label.toLowerCase().includes(kw) || 
        (item.description && item.description.toLowerCase().includes(kw))
      );
    });

    // 检查云端工作流是否已经存在于本地
    const isFlowDownloaded = (flowName) => {
      return localFlows.value.some(f => f.name === flowName);
    };
    const onRunLangChange = async () => {
      currentLang.value = activeRunLang.value;
      // 同步保存到配置
      envConfig._lastRunLang = activeRunLang.value;
      await window.AppAPI.fsWriteFile('settings.json', JSON.stringify(envConfig, null, 2));
      showToast(`已切换默认运行语言：${languages.find(l=>l.key===activeRunLang.value).label}`);
    };
    // --- 3. 获取本地工作流列表 ---
    const loadLocalFlows = async () => {
      // 假设你的 AppAPI 提供了读取 custom_workflow 目录下所有 JSON 的接口
      // 如果你没有这个接口，可以用 fsReadDirJson，就像读取 nodes 一样
      const res = await window.AppAPI.fsReadDirJson("custom_workflow");
      if (res && res.success) {
        localFlows.value = res.data.map(f => {
          return {
            name: f.fileName.replace('.json', ''),
            nodeCount: f.content.nodes ? f.content.nodes.length : 0,
            data: f.content // 缓存画布数据
          };
        });
      }
    };

    // --- 4. 打开工作流管理 ---
    const openWorkflowManager = async () => {
      workflowManagerVisible.value = true;
      flowTab.value = 'local'; // 默认展示本地
      await loadLocalFlows(); // 刷新本地列表

      // 如果云端列表为空，去拉取
      if (flowMarketItems.value.length === 0) {
        flowMarketLoading.value = true;
        try {
          const response = await fetch("https://wx.tronk.top/api/workflow-market/list");
          if (response.ok) {
            flowMarketItems.value = (await response.json()).map(item => ({ ...item, downloading: false }));
          }
        } catch (e) {
          console.error("拉取云端失败", e);
        } finally {
          flowMarketLoading.value = false;
        }
      }
    };

    
    // --- 5. 打开本地工作流（新建 Tab） ---
    const openLocalFlow = async (item) => {
      // 检查是否已经打开
      const existTab = tabs.value.find(t => t.name === item.name);
      if (existTab) {
        activeTabId.value = existTab.id;
      } else {
        await createNewTab(item.name, item.data);
      }
      workflowManagerVisible.value = false; // 关闭弹窗
    };

    // --- 6. 下载云端工作流 ---
    const downloadMarketFlow = async (item) => {
      item.downloading = true;
      try {
        const response = await fetch(`https://wx.tronk.top/api/workflow-market/detail/${item.id}`);
        if (!response.ok) throw new Error("获取工作流详情失败");
        const detail = await response.json();

        // 6.1 保存画布文件
        await window.AppAPI.fsWriteFile(`custom_workflow/${detail.label}.json`, JSON.stringify(detail.canvas_data, null, 2));

        // 6.2 保存所有依赖的节点和脚本
        for (const node of detail.nodes) {
            const jsonPath = `nodes/${node.id}.json`;
            const jsonContent = typeof node.json_content === 'string' 
                                ? node.json_content 
                                : JSON.stringify(node.json_content, null, 2);
            await window.AppAPI.fsWriteFile(jsonPath, jsonContent);

            const langExt = node.lang === 'python' ? '.py' : '.js';
            const scriptPath = `scripts/${node.lang}/${node.id}${langExt}`;
            await window.AppAPI.fsWriteFile(scriptPath, node.script_content);
        }

        showToast(`工作流 [${detail.label}] 下载成功！`);
        
        // 6.3 刷新本地列表和左侧节点库
        await loadLocalFlows();
        await loadData(); // 这个方法是你原本加载 nodes 的方法

      } catch (error) {
        console.error("工作流下载失败:", error);
        showToast(`下载失败: ${error.message}`, true);
      } finally {
        item.downloading = false;
      }
    };

        // --- 删除本地工作流 ---
    const deleteLocalFlow = async (item) => {
      // 弹窗确认
      const isConfirm = await showConfirm(`确定要永久删除工作流「${item.name}」吗？`, '删除确认');
      if (!isConfirm) return;

      try {
        // 1. 删除本地磁盘文件
        const fileName = `${item.name}.json`;
        await window.AppAPI.fsDeleteFile(`custom_workflow/${fileName}`).catch(e => console.warn("删除文件失败或已不存在", e));

        // 2. 如果这个工作流在标签页中打开着，把它关掉
        const openedTab = tabs.value.find(t => t.name === item.name);
        if (openedTab) {
          tabs.value = tabs.value.filter(t => t.id !== openedTab.id);
          if (activeTabId.value === openedTab.id) {
             activeTabId.value = tabs.value.length > 0 ? tabs.value[tabs.value.length - 1].id : null;
          }
          await saveAppState();
          if (tabs.value.length === 0) {
            await createNewTab(); // 如果全关完了，就建一个空画布
          }
        }

        // 3. 刷新列表 UI
        showToast("工作流删除成功");
        await loadLocalFlows();
        
      } catch (error) {
        console.error("删除工作流失败:", error);
        showToast("删除失败，请重试", true);
      }
    };

    let cmEditor = null;

    const languages = [
      { key: 'python', label: 'Python', ext: '.py', mode: 'python' },
      { key: 'node', label: 'Node.js', ext: '.js', mode: 'javascript' },
      { key: 'java', label: 'Java', ext: '.java', mode: 'text/x-java' },
      { key: 'go', label: 'Go', ext: '.go', mode: 'go' },
      { key: 'php', label: 'PHP', ext: '.php', mode: 'php' },
      { key: 'rust', label: 'Rust', ext: '.rs', mode: 'rust' }
    ];
    const filteredFlowItems = computed(() => {
      if (!flowMarketSearch.value) return flowMarketItems.value;
      const kw = flowMarketSearch.value.toLowerCase();
      return flowMarketItems.value.filter(item => 
        item.label.toLowerCase().includes(kw) || 
        (item.description && item.description.toLowerCase().includes(kw))
      );
    });

    
    const envConfig = reactive({ python: 'python', node: 'node', java: 'java', go: 'go', php: 'php' , rust: 'rust'});
    const marketVisible = ref(false);
    const marketLoading = ref(false);
    const marketItems = ref([]); // 存储商城节点数据
    const marketSearch = ref('');
     const filteredMarketItems = computed(() => {
      if (!marketSearch.value) return marketItems.value;
      const kw = marketSearch.value.toLowerCase();
      return marketItems.value.filter(item => 
        item.label.toLowerCase().includes(kw) || 
        (item.description && item.description.toLowerCase().includes(kw))
      );
    });
    const currentLangLabel = ref('Python');
    const currentInterpreterPath = ref('python');

    const focusTerminal = () => {
      if (terminalInput.value) terminalInput.value.focus();
    };

    const loadSettings = async () => {
      const res = await window.AppAPI.fsReadFile('settings.json');
      if (res.success && res.content) {
        try {
          Object.assign(envConfig, JSON.parse(res.content));
          // 加载上次选择的运行语言
          if(envConfig._lastRunLang && languages.some(x=>x.key === envConfig._lastRunLang)){
            activeRunLang.value = envConfig._lastRunLang;
            currentLang.value = envConfig._lastRunLang;
          }
        } catch (e) {}
      }
    };

    const toggleScriptLangPanel = () => {
      scriptLangPanelVisible.value = !scriptLangPanelVisible.value;
    };
// 找到 openScriptManager 函数，改为以下逻辑
    const openScriptManager = (lang) => {
      scriptLangPanelVisible.value = false;
      
      // 干净地打开窗口
      window.AppAPI.winOpen('script_editor.html', `${lang.toUpperCase()} 脚本管理`, 1100, 700);
      
      // 利用现成的广播系统，500ms 后把语言发过去
      setTimeout(() => {
        window.AppAPI.busSend('init-script-editor', { lang });
      }, 500);
    };
    const openScriptManager_old = async (lang) => {
      currentLang.value = lang;
      currentLangLabel.value = languages.find(l => l.key === lang).label;
      currentInterpreterPath.value = envConfig[lang] || lang;
      
      scriptLangPanelVisible.value = false;
      scriptManagerVisible.value = true;
      currentScriptNodeId.value = '';
      
      await loadSettings();
      await nextTick();
      setTimeout(() => {
        initCM();
        if (execPathInput.value) execPathInput.value.focus();
      }, 50);
    };

    const saveInterpreterConfig = async () => {
      envConfig[currentLang.value] = currentInterpreterPath.value;
      await window.AppAPI.fsWriteFile('settings.json', JSON.stringify(envConfig, null, 2));
      showToast(`${currentLangLabel.value} 执行器配置已保存`);
    };

    const initCM = () => {
      if (cmEditor) cmEditor.toTextArea();
      if (!editorContainer.value) return;
      
      cmEditor = CodeMirror.fromTextArea(editorContainer.value, {
        lineNumbers: true, theme: 'dracula', indentUnit: 4, tabSize: 4, indentWithTabs: true, lineWrapping: true,
        mode: languages.find(l => l.key === currentLang.value).mode
      });
      
      cmEditor.on('change', () => {
        clearTimeout(window.cmSaveTimeout);
        window.cmSaveTimeout = setTimeout(async () => {
          if (!currentScriptNodeId.value) return;
          const langConfig = languages.find(l => l.key === currentLang.value);
          const filePath = `scripts/${currentLang.value}/${currentScriptNodeId.value}${langConfig.ext}`;
          await window.AppAPI.fsWriteFile(filePath, cmEditor.getValue());
        }, 1000);
      });
    };

    const loadScript = async (node) => {
      const nodeId = node.fileName.replace('.json', '');
      const nodeName = node.content.label || nodeId;
      currentScriptNodeId.value = nodeId;
      const langConfig = languages.find(l => l.key === currentLang.value)
      const content = await window.ScriptTemp(languages, currentLang, node);
      
      if (!cmEditor) { await nextTick(); initCM(); }
      cmEditor.setOption('mode', langConfig.mode);
      cmEditor.setValue(content);
    };

    const runCurrentScript = () => {
      if (!currentScriptNodeId.value) return;
      const langConfig = languages.find(l => l.key === currentLang.value);
      const filePath = `scripts/${currentLang.value}/${currentScriptNodeId.value}${langConfig.ext}`;
      const execPath = currentInterpreterPath.value;
      
      terminalHistory.value = []; // 运行脚本前清空终端
      window.AppAPI.runScript({ lang: currentLang.value, scriptPath: filePath, interpreterPath: execPath });
    };

    const runTerminalCommand = () => {
      const cmd = terminalCommand.value.trim();
      if (!cmd) return;
      
      terminalHistory.value.push({ type: 'cmd', content: cmd });
      terminalCommand.value = '';

      window.AppAPI.terminalExec(cmd, '.');

      nextTick(() => {
        if (terminalLogContainer.value) {
          terminalLogContainer.value.scrollTop = terminalLogContainer.value.scrollHeight;
        }
        if (terminalInput.value) terminalInput.value.focus();
      });
    };

    // 现在只需要往终端推送
    window.AppAPI.onScriptOutput((data) => {
      const formattedData = data
        .replace(/\n/g, '<br>')
        .replace(/\x1b\[31m/g, '<span style="color:#f38ba8">')
        .replace(/\x1b\[36m/g, '<span style="color:#89b4fa">')
        .replace(/\x1b\[0m/g, '</span>');

      if (terminalLogContainer.value) {
         if (!formattedData.includes('[命令执行完毕')) {
            terminalHistory.value.push({ type: 'out', content: formattedData });
         }
         nextTick(() => {
           terminalLogContainer.value.scrollTop = terminalLogContainer.value.scrollHeight;
         });
      }
    });

    const handleRun = () => {
      const activeTab = tabs.value.find(t => t.id === activeTabId.value);
      runWorkflow(() => {
        if (!activeTab || !activeTab.data) return null;
        const data = JSON.parse(JSON.stringify(activeTab.data));
        if (data.connections) {
          const validNodeIds = new Set((data.nodes || []).map(n => n.id));
          const seenKeys = new Set();
          data.connections = data.connections.filter(c => {
            const k = `${c.from}|${c.fromPort}|${c.to}|${c.toPort}`;
            const isValid = validNodeIds.has(c.from) && validNodeIds.has(c.to) && !seenKeys.has(k);
            if (isValid) seenKeys.add(k);
            return isValid;
          });
        }
        return data;
      }, null, activeRunLang.value); // 第三个参数传入运行语言
    };

    const handleSpecificNodeRun = (e) => {
      const nodeId = e.detail.nodeId;
      const activeTab = tabs.value.find(t => t.id === activeTabId.value);
      if (!activeTab || !activeTab.data) return;
      
      runWorkflow(() => {
        const data = JSON.parse(JSON.stringify(activeTab.data));
        if (data.connections) {
          const validNodeIds = new Set((data.nodes || []).map(n => n.id));
          const seenKeys = new Set();
          data.connections = data.connections.filter(c => {
            const k = `${c.from}|${c.fromPort}|${c.to}|${c.toPort}`;
            const isValid = validNodeIds.has(c.from) && validNodeIds.has(c.to) && !seenKeys.has(k);
            if (isValid) seenKeys.add(k);
            return isValid;
          });
        }
        return data;
      }, nodeId, activeRunLang.value);
    };

    onMounted(() => { window.addEventListener('run-specific-node', handleSpecificNodeRun); });
    onUnmounted(() => { window.removeEventListener('run-specific-node', handleSpecificNodeRun); });

    const showToast = (msg, isError = false) => {
      toast.message = msg; toast.isError = isError; toast.visible = true;
      setTimeout(() => { toast.visible = false; }, 3000);
    };

    const saveAppState = async () => {
      const stateData = tabs.value.map(t => ({ id: t.id, name: t.name }));
      await window.AppAPI.fsWriteFile("app_state.json", JSON.stringify(stateData, null, 2));
    };

    const createNewTab = async (name = null, loadedData = null) => {
      const id = `tab-${Date.now()}`;
      const tabName = name || `工作流 ${tabs.value.length + 1}`;
      tabs.value.push({ id, name: tabName, data: loadedData });
      activeTabId.value = id;
      await saveAppState();
    };

    const removeTab = async (id) => {
      if (tabs.value.length <= 1) return showToast("必须保留至少一个工作流", true);
      const isConfirm = await showConfirm("确定关闭该工作流吗？", "关闭确认");
      if (!isConfirm) return;
      tabs.value = tabs.value.filter(t => t.id !== id);
      if (activeTabId.value === id) activeTabId.value = tabs.value[tabs.value.length - 1].id;
      await saveAppState();
    };

    const handleCanvasChange = async (tabId, data) => {
      const tab = tabs.value.find(t => t.id === tabId);
      if (tab) {
        tab.data = data;
        await window.AppAPI.fsWriteFile(`custom_workflow/${tab.name}.json`, JSON.stringify(data, null, 2));
      }
    };

    const loadData = async () => {
      const res = await window.AppAPI.fsReadDirJson("nodes");
      if (res && res.success) localNodes.value = res.data;
      const typeRes = await window.AppAPI.fsReadDirJson("param_types");
      if (typeRes && typeRes.success) customParamTypes.value = typeRes.data;
    };
    const sendToEditor =(channel, val)=>{
        window.AppAPI.busSend("editor-"+channel, val);
    }
    const updateAppearance = (targetId, changes) => {
      console.log('--- updateAppearance', targetId, changes);
      window.dispatchEvent(new CustomEvent('update-appearance', {
        detail: { nodeId: targetId, changes }
      }));
    };
    const msgHandler = async () => {

            // 监听子窗口发来的同步数据
      window.AppAPI.busReceive((data) => {
        if (data) {
          if(!data.channel.startsWith("node-")){
            console.log("--- node accept:", data.channel)
            return;
          }
          console.log("--- node accept:", data.channel, data.channel === 'node-request-data')
          if(data.channel === 'node-sync-data'){
              const { originId, portIndex, value } = data.payload;
              
              const activeTab = tabs.value.find(t => t.id === activeTabId.value);
              if (!activeTab || !activeTab.data || !activeTab.data.nodes) return;

              // 👇 关键逻辑：根据 originId 找到画布上第一个匹配的节点
              const targetNode = activeTab.data.nodes.find(n => n.originId === originId);

              if (targetNode) {
                // 触发画布重绘
                window.drawNode(targetNode, value);
              
                
                // 顺便保存画布数据
                handleCanvasChange(activeTab.id, activeTab.data);
              } else {
                console.warn(`未找到匹配 originId: ${originId} 的画布节点`);
              }
            }else if(data.channel === 'node-request-data'){
                logs.value = [];
                isLogOpen.value = true;
                const { originId, portIndex, value } = data.payload;
                const activeTab = tabs.value.find(t => t.id === activeTabId.value);
                if (!activeTab || !activeTab.data || !activeTab.data.nodes) return;

                // 👇 关键逻辑：根据 originId 找到画布上第一个匹配的节点
                const targetNode = activeTab.data.nodes.find(n => n.originId === originId);
                activeTab.data.nodes.forEach(n => updateAppearance(n.id, { borderColor: 'transparent' }));

                const paload =  {"id": targetNode.id, "originId": originId, "label": targetNode.label, 
                  "type": targetNode.type, 
                  "inputs": JSON.parse(JSON.stringify(targetNode.inputs)), 
                  "outputs": JSON.parse(JSON.stringify(targetNode.outputs))};
                
                sendToEditor("node-data", paload);
                updateAppearance(targetNode.id, { borderColor: '#a6e3a1' });
            }else if(data.channel === 'node-run-log'){
               const { node_id, mdata } = data.payload;
               console.log("---- mdata:", node_id, mdata)
               const { msg, mtype } = mdata;
               if(msg.indexOf("进程退出") > -1){
                  const activeTab = tabs.value.find(t => t.id === activeTabId.value);
                  const targetNode = activeTab.data.nodes.find(n => n.originId === node_id);
                  updateAppearance(targetNode.id, { borderColor: 'transparent' });
               }
               addLog(msg, mtype);
            }
          }
      });
    }
    onMounted(async () => {
      try {

        await msgHandler();
        await loadData();
        const stateRes = await window.AppAPI.fsReadFile("app_state.json");
        if (stateRes && stateRes.success && stateRes.content) {
          const stateData = JSON.parse(stateRes.content);
          if (stateData.length > 0) {
            for (const item of stateData) {
              let canvasData = null;
              const flowRes = await window.AppAPI.fsReadFile(`custom_workflow/${item.name}.json`);
              if (flowRes && flowRes.success && flowRes.content) {
                canvasData = JSON.parse(flowRes.content);
              }
              tabs.value.push({ id: item.id, name: item.name, data: canvasData });
            }
            activeTabId.value = tabs.value[0].id;
          } else {
            await createNewTab();
          }
        } else {
          await createNewTab();
        }
      } catch (e) {
        await createNewTab();
      }

    });

    const togglePanel = (panel) => {
      if (!isSidebarExpanded.value) { isSidebarExpanded.value = true; activePanel.value = panel; }
      else { activePanel.value = activePanel.value === panel ? null : panel; }
      scriptLangPanelVisible.value = false;
    };
    // 👇 新增：节点商城交互逻辑
    const openNodeSop = async () => {
      marketVisible.value = true;
      if (marketItems.value.length > 0) return; 

      marketLoading.value = true;
      try {
        // 请求 FastAPI 列表接口
        const response = await fetch("https://wx.tronk.top/api/node-market/list");
        if (!response.ok) throw new Error("网络请求失败");
        
        const data = await response.json();
        // 这里的 data 只是一个包含摘要信息的数组
        marketItems.value = data.map(item => ({ ...item, downloading: false }));
      } catch (error) {
        console.error("拉取商城数据失败:", error);
        if (typeof showToast === 'function') showToast("拉取商城数据失败", true);
      } finally {
        marketLoading.value = false;
      }
    };

    // 2. 点击下载时，再去请求详情接口拉取源码
        const downloadMarketNode = async (item) => {
      item.downloading = true;
      try {
        // 1. 从 FastAPI 拉取节点详情（包含 JSON 和代码）
        const response = await fetch(`https://wx.tronk.top/api/node-market/detail/${item.id}`);
        if (!response.ok) throw new Error("获取节点详情失败");
        const detailData = await response.json();

        // 2. 准备文件名和内容
        // 这里假设你的后端返回的数据里脚本语言是 'python' 或 'node'
        const langExt = detailData.lang === 'python' ? '.py' : '.js'; 
        
        const jsonFileName = `${detailData.id}.json`;
        const jsonContent = typeof detailData.json_content === 'string' 
                              ? detailData.json_content 
                              : JSON.stringify(detailData.json_content, null, 2);

        const scriptFileName = `${detailData.id}${langExt}`;
        const scriptContent = detailData.script_content;

        // 3. 调用你现成的文件写入接口
        // 写入 JSON 到 nodes 目录
        const res1 = await window.AppAPI.fsWriteFile(`nodes/${jsonFileName}`, jsonContent);
        // 写入脚本代码到对应的语言目录 (例如 scripts/python/ 或 scripts/node/)
        const res2 = await window.AppAPI.fsWriteFile(`scripts/${detailData.lang}/${scriptFileName}`, scriptContent);

        // 4. 判断结果并刷新
        if (res1.success && res2.success) {
          showToast(`节点 [${detailData.label}] 下载成功！`);
          await loadData(); // 刷新左侧本地节点库列表
        } else {
          throw new Error("写入本地文件失败");
        }
        
      } catch (error) {
        console.error("节点下载失败:", error);
        showToast(`下载失败: ${error.message}`, true);
      } finally {
        item.downloading = false;
      }
    };

    const addNodeToCanvas = (item) => {
      const conf = item.content;
      if (!activeTabId.value) return showToast("请先打开一个工作流", true);
      const tab = tabs.value.find(t => t.id === activeTabId.value);
      if (!tab.data) tab.data = { nodes: [], connections: [] };
      
      const inputs = (conf.inputs || []).map(i => ({ label: i.label, widget: i.widget || 'none', type: i.type || 'any', value: "" }));
      const outputs = (conf.outputs || []).map(o => ({ label: o.label, widget: o.widget || 'none', type: o.type || 'any', value: "" }));
      
      tab.data.nodes.push({
        id: `node-${Date.now()}`,
        originId: item.fileName ? item.fileName.replace('.json', '') : null,
        type: conf.type, label: conf.label, color: conf.color || "#45475a",
        x: Math.random() * 300 + 50, y: Math.random() * 300 + 50,
        inputs: inputs, outputs: outputs
      });
    };

    const openNewNodeDialog = () => { form.nodeLabel = ''; form.nodeColor = '#89b4fa'; form.inputs = []; form.outputs = []; dialog.type = 'node'; dialog.title = '新建节点'; dialog.visible = true; dialog.fileName = null; };
    const openNewTypeDialog = () => { form.typeLabel = ''; form.typeValue = ''; dialog.type = 'type'; dialog.title = '新建参数类型'; dialog.visible = true; };
    const openRenameDialog = (tab) => { form.renameValue = tab.name; dialog.targetTabId = tab.id; dialog.type = 'rename'; dialog.title = '重命名工作流'; dialog.visible = true; };

    const saveDialog = async () => {
      if (dialog.type === 'node') {
        if (!form.nodeLabel) return showToast("名称不能为空", true);
        const isDuplicate = localNodes.value.some(node => node.content.label === form.nodeLabel && node.fileName !== dialog.fileName);
        if (isDuplicate) return await showAlert(`节点名称「${form.nodeLabel}」已存在，请更换！`, "重名提示");

        const cleanInputs = form.inputs.map(i => ({ label: i.label, widget: i.widget || 'none', type: i.type || 'any' })).filter(i => i.label);
        const cleanOutputs = form.outputs.map(o => ({ label: o.label, widget: o.widget || 'none', type: o.type || 'any' })).filter(o => o.label);

        const targetFileName = dialog.fileName || `Node_${Date.now()}.json`;

        await window.AppAPI.fsWriteFile(`nodes/${targetFileName}`, JSON.stringify({ 
          type: "Node_" + Date.now(), label: form.nodeLabel, color: form.nodeColor, inputs: cleanInputs, outputs: cleanOutputs 
        }, null, 2));
        await loadData();
        showToast(dialog.fileName ? "节点更新成功" : "节点创建成功");
      } else if (dialog.type === 'type') {
        if (!form.typeLabel || !form.typeValue) return showToast("不能为空", true);
        await window.AppAPI.fsWriteFile(`param_types/${form.typeValue}.json`, JSON.stringify({ label: form.typeLabel, value: form.typeValue }, null, 2));
        await loadData();
      } else if (dialog.type === 'rename') {
        if (!form.renameValue.trim()) return showToast("名称不能为空", true);
        const tab = tabs.value.find(t => t.id === dialog.targetTabId);
        if (tab) {
          const oldName = tab.name;
          const newName = form.renameValue.trim();
          tab.name = newName;
          await saveAppState();
          if (tab.data) {
            await window.AppAPI.fsWriteFile(`custom_workflow/${newName}.json`, JSON.stringify(tab.data, null, 2));
            await window.AppAPI.fsDeleteFile(`custom_workflow/${oldName}.json`).catch(() => {});
          }
        }
      }
      dialog.visible = false;
    };

    const openTabMenu = (e, tab) => { menu.visible = false; setTimeout(() => { menu.x = e.clientX; menu.y = e.clientY; menu.type = 'tab'; menu.data = tab; menu.visible = true; }, 10); };
    const openNodeMenu = (e, item) => { menu.visible = false; setTimeout(() => { menu.x = e.clientX; menu.y = e.clientY; menu.type = 'node'; menu.data = item; menu.visible = true; }, 10); };

    const handleMenuAction = async (action) => {
      if (menu.type === 'tab') {
        if (action === 'rename') { openRenameDialog(menu.data); }
        else if (action === 'export') { await window.AppAPI.dialogSaveFile(JSON.stringify(menu.data.data || {}, null, 2), `${menu.data.name}.json`); }
        else if (action === 'delete') { await removeTab(menu.data.id); }
      } else if (menu.type === 'node') {
        if (action === 'editNode') {
          const conf = menu.data.content;
          form.nodeLabel = conf.label; 
          form.nodeColor = conf.color || '#89b4fa';
          form.inputs = (conf.inputs || []).map(i => ({ label: i.label, widget: i.widget || 'none', type: i.type || 'any' }));
          form.outputs = (conf.outputs || []).map(o => ({ label: o.label, widget: o.widget || 'none', type: o.type || 'any' }));
          dialog.type = 'node'; dialog.title = '编辑节点'; dialog.visible = true; dialog.fileName = menu.data.fileName;
        } else if (action === 'deleteNode') {
          const isConfirm = await showConfirm('确定删除该节点吗？', '删除确认');
          if (isConfirm) { await window.AppAPI.fsDeleteFile(`nodes/${menu.data.fileName}`); await loadData(); }
        }
      }
      menu.visible = false;
    };

    window.addEventListener('mousedown', (e) => {
      if (!e.target.closest('.context-menu')) menu.visible = false;
    });

        // --- 一键上传逻辑 ---
    
    // 1. 上传当前激活的画布
    const uploadCurrentActiveFlow = () => {
      const activeTab = tabs.value.find(t => t.id === activeTabId.value);
      if (!activeTab || !activeTab.data) return showToast("当前没有可上传的画布", true);
      
      // 构造一个与本地列表相同结构的 item，复用上传逻辑
      const fakeItem = {
        name: activeTab.name,
        data: activeTab.data,
        uploading: false
      };
      uploadFlowDirectly(fakeItem, true);
    };

    // 2. 核心上传逻辑 (直接接收画布数据或本地列表项)
    const uploadFlowDirectly = async (item, isFromActive = false) => {
      item.uploading = true;
      try {
        // 如果是当前激活的，直接取 tab 数据；如果是列表项，取 item.data
        const activeTab = tabs.value.find(t => t.id === activeTabId.value);
        const canvasData = isFromActive ? activeTab.data : item.data;
        
        if (!canvasData || !canvasData.nodes) throw new Error("画布数据为空");

        const nodeIds = new Set();
        canvasData.nodes.forEach(n => {
          if (n.originId) nodeIds.add(n.originId);
        });

        // 准备数据包
        const nodesPack = [];
        // 遍历画布上的节点，读取本地配置和脚本
        for (const nodeId of nodeIds) {
          const nodeJsonRes = await window.AppAPI.fsReadFile(`nodes/${nodeId}.json`);
          const langKey = activeRunLang.value;
          const extMap = {python:'.py', node:'.js', go:'.go', java:'.java', php:'.php', rust:'.rs'};
          const scriptRes = await window.AppAPI.fsReadFile(`scripts/${langKey}/${nodeId}${extMap[langKey]}`);

          if (nodeJsonRes.success) {
             nodesPack.push({
               id: nodeId,
               lang: 'python',
               json_content: nodeJsonRes.content,
               script_content: scriptRes.success ? scriptRes.content : ""
             });
          }
        }

        const formData = new FormData();
        // 工作流名称就用文件名
        formData.append("label", item.name);
        formData.append("description", "从本地一键上传的工作流");
        formData.append("canvas_data", JSON.stringify(canvasData));
        formData.append("nodes_data", JSON.stringify(nodesPack));

        // 发送请求
        const response = await fetch("https://wx.tronk.top/api/workflow-market/upload", {
          method: "POST",
          body: formData
        });

        if (!response.ok) throw new Error("服务器拒绝请求");
        
        showToast(`工作流 [${item.name}] 上传成功！`);
        
        // 刷新云端列表
        flowMarketItems.value = []; 
        if (workflowManagerVisible.value) {
          flowTab.value = 'cloud';
          const listRes = await fetch("https://wx.tronk.top/api/workflow-market/list");
          if (listRes.ok) {
            flowMarketItems.value = (await listRes.json()).map(i => ({ ...i, downloading: false }));
          }
        }
      } catch (error) {
        console.error("上传失败:", error);
        showToast(`上传失败: ${error.message}`, true);
      } finally {
        item.uploading = false;
      }
    };

    return { 
      tabs, activeTabId, isSidebarExpanded, activePanel, 
      localNodes, customParamTypes, dialog, form, toast, menu,
      createNewTab, removeTab, handleCanvasChange, addNodeToCanvas, togglePanel,
      openNewNodeDialog, openNewTypeDialog, saveDialog, openTabMenu, openNodeMenu, handleMenuAction,
      minimize: () => window.AppAPI?.winMinimize(), maximize: () => window.AppAPI?.winMaximize(), close: () => window.AppAPI?.winClose(),
      isRunning, isLogOpen, logs, logContentRef, handleRun,
      modal, closeModal,
      // 脚本管理相关（终端合并后）
      scriptLangPanelVisible, scriptManagerVisible, currentLang, currentScriptNodeId, 
      editorContainer, terminalLogContainer, terminalCommand, execPathInput, terminalInput,
      languages, envConfig, currentLangLabel, currentInterpreterPath,
      terminalHistory, focusTerminal, toggleScriptLangPanel, openScriptManager, loadScript, saveInterpreterConfig, 
      runCurrentScript, runTerminalCommand,

      // 👇 新增：暴露商城相关的变量和方法
      marketVisible, marketLoading, marketItems, marketSearch, filteredMarketItems,
      openNodeSop, downloadMarketNode,
      // 👆 新增结束
      workflowManagerVisible, flowTab, flowSearch, 
      localFlows, flowMarketLoading, flowMarketItems,
      filteredLocalFlows, filteredCloudFlows,
      isFlowDownloaded, openWorkflowManager, openLocalFlow, downloadMarketFlow, deleteLocalFlow,
      uploadCurrentActiveFlow,
      uploadFlowDirectly,
      activeRunLang,
      onRunLangChange,
    };
  }
};

const app = createApp(App);
app.config.globalProperties.$getIframeProps = getIframeProps; // 👈 挂载到 Vue 全局
app.mount('#app');