const { createApp, ref, reactive, onMounted, nextTick } = Vue;

createApp({
  setup() {
    const default_python = "python";
    const localNodes = ref([]);
    const currentLang = ref(default_python);
    const currentLangLabel = ref(default_python);
    const currentInterpreterPath = ref(default_python);
    const currentScriptNodeId = ref('');
    const editorContainer = ref(null);
    const terminalLogContainer = ref(null);
    const terminalCommand = ref('');
    const terminalInput = ref(null);
    const terminalHistory = ref([]);
    const isExecuting = ref(false); // 👈 中断状态控制

    let cmEditor = null;
    let cur_node_id = null;

    const languages = [
      { key: 'python', label: 'Python', ext: '.py', mode: 'python' },
      { key: 'node', label: 'Node.js', ext: '.js', mode: 'javascript' },
      { key: 'java', label: 'Java', ext: '.java', mode: 'text/x-java' },
      { key: 'go', label: 'Go', ext: '.go', mode: 'go' },
      { key: 'php', label: 'PHP', ext: '.php', mode: 'php' },
      { key: 'rust', label: 'Rust', ext: '.rs', mode: 'rust' }
    ];

    const envConfig = reactive({ python: 'python', node: 'node', java: 'java', go: 'go run', php: 'php' , rust: 'rust'});

    const close = () => window.AppAPI?.winClose();
    const minimize = () => window.AppAPI?.winMinimize();
    const maximize = () => window.AppAPI?.winMaximize();

    const focusTerminal = () => {
      if (terminalInput.value) terminalInput.value.focus();
    };

    const loadSettings = async () => {
      const res = await window.AppAPI.fsReadFile('settings.json');
      if (res.success && res.content) {
        try { Object.assign(envConfig, JSON.parse(res.content)); } catch (e) {}
      }
    };

    const initCM = () => {
      if (cmEditor) cmEditor.toTextArea();
      if (!editorContainer.value) return;
      
      cmEditor = CodeMirror.fromTextArea(editorContainer.value, {
        lineNumbers: true, 
        theme: 'dracula', 
        indentUnit: 4, 
        tabSize: 4, 
        indentWithTabs: false, 
        lineWrapping: true,
        fixedGutter: true,     
        mode: languages.find(l => l.key === currentLang.value).mode
      });
      
      cmEditor.on('change', () => {
        clearTimeout(window.cmSaveTimeout);
        window.cmSaveTimeout = setTimeout(async () => {
          if (!currentScriptNodeId.value) return;
          const langConfig = languages.find(l => l.key === currentLang.value);
          const filePath = `scripts/${currentLang.value}/${currentScriptNodeId.value}${langConfig.ext}`;
          await window.AppAPI.fsWriteFile(filePath, cmEditor.getValue().replaceAll("	", "    "));
        }, 1000);
      });
      
      setTimeout(() => cmEditor.refresh(), 100);
    };

    const loadScript = async (node) => {
      const nodeId = node.fileName.replace('.json', '');
      currentScriptNodeId.value = nodeId;
      const langConfig = languages.find(l => l.key === currentLang.value);
      const filePath = `scripts/${currentLang.value}/${nodeId}${langConfig.ext}`;
      
      const res = await window.AppAPI.fsReadFile(filePath);
      let content = await window.ScriptTemp(languages, currentLang, node);

      if (!cmEditor) { await nextTick(); initCM(); }
      cmEditor.setOption('mode', langConfig.mode);
      cmEditor.setValue(content);
    };

    const saveInterpreterConfig = async () => {
      envConfig[currentLang.value] = currentInterpreterPath.value;
      await window.AppAPI.fsWriteFile('settings.json', JSON.stringify(envConfig, null, 2));
      alert(`${currentLangLabel.value} 执行器配置已保存`);
    };
    const sendToNode =(node_id, channel, val, portIndex)=>{
        console.log("--- to node:", channel)
        window.AppAPI.busSend("node-"+channel, {
            originId: node_id,
            portIndex: portIndex?portIndex:0,
            value: val
        });
    }
    const sendToNode2 =(node_id, channel, data)=>{
        console.log("--- to node:", channel)
        const mdata = {"node_id": node_id, "mdata": data};
        window.AppAPI.busSend("node-"+channel, mdata);
    }
    const runCurrentScript = () => {
      if (!currentScriptNodeId.value) return;
      cur_node_id = currentScriptNodeId.value;
      console.log(`[前端] 当前 isExecuting 状态: ${isExecuting.value}`);
      // 如果正在运行，发送中断信号
      if (isExecuting.value) {
        console.log("[前端] 触发中断按钮，调用 killScript");
        window.AppAPI.killScript();
        return;
      }
      sendToNode(cur_node_id, "request-data", "开始运行节点");
    };
    const runScriptByNodeComfirm =(node_data)=>{
        window.AppAPI.stopCommand();
        const langConfig = languages.find(l => l.key === currentLang.value);
        const fileName = `${currentScriptNodeId.value}${langConfig.ext}`;
        const filePath = `scripts/${currentLang.value}/${currentScriptNodeId.value}${langConfig.ext}`;
        const execPath = currentInterpreterPath.value;
        
        terminalHistory.value = [];
        
        // 先假定运行成功，避免等待主进程响应时的视觉延迟
        isExecuting.value = true; 
        
        console.log("[前端] 发送运行指令");
        const originId = node_data.payload.originId;
        let env_data = {};
        env_data[originId] =  node_data.payload;
        console.log("--- filePath:", filePath);
        console.log("--- execPath:", currentLang.value, env_data);
        let cmd = "";
        switch(currentLang.value){
          case "python":
            cmd = `${currentLang.value} ${filePath}`;
            break;
          case "go":
            const api_file = `scripts/${currentLang.value}/fish_api${langConfig.ext}`;
            cmd = `${currentLang.value} run ${filePath} ${api_file}`;
            break;
          case "rust":
            const ocv = "opencv";
            cmd = `cd scripts/rust && powershell -ExecutionPolicy Bypass -File ./run_node.ps1 ${fileName}`;
            // cmd = "dir"
            break;
          default:
            cmd = `echo '${currentLang.value} 运行命令未实现'`;
        }
        

        window.AppAPI.runCommand({command: cmd, envData: env_data})
        // window.AppAPI.runScript({ lang: currentLang.value, scriptPath: filePath, interpreterPath: execPath, envData: env_data});
    }
    

    const runTerminalCommand = () => {
      const cmd = terminalCommand.value.trim();
      if (!cmd) return;
      terminalHistory.value.push({ type: 'cmd', content: cmd });
      terminalCommand.value = '';
      window.AppAPI.terminalExec(cmd, '.');
      nextTick(() => {
        if (terminalLogContainer.value) terminalLogContainer.value.scrollTop = terminalLogContainer.value.scrollHeight;
        if (terminalInput.value) terminalInput.value.focus();
      });
    };

    // 监听状态，如果主进程告知已停止，则恢复按钮
    window.AppAPI.onScriptStatus((status) => {
      console.log(`[前端] 接收到主进程状态: ${status}`);
      isExecuting.value = (status === 'running');
    });

    window.AppAPI.onScriptOutput((data) => {
      // 👇 修复核心：按行分割，逐行处理
      
      const lines = data.split('\n');
      
      lines.forEach(line => {
        // 如果这一行包含了同步标记
        if (line.includes('@@SYNC@@')) {
          try {
            // 拿到标记后面的 JSON 字符串
            const line_spit = line.split('@@SYNC@@');
            const jsonStr = line_spit[1].trim();
            const tar_node_id = line_spit[0].trim();
            if (!jsonStr) return;
            
            // 解析数据
            const payload = JSON.parse(jsonStr);
            
            sendToNode(tar_node_id, "sync-data", payload);
          } catch (e) {
            console.error("同步数据解析失败，原始字符串:", line, e);
          }
        } else {
          // 如果不是同步数据，就当做普通日志渲染到终端
          const formattedData = line
            .replace(/\x1b\[[0-9;]*m/g, '') 
            .replace(/\x1b\[31m/g, '<span style="color:#f38ba8">')
            .replace(/\x1b\[36m/g, '<span style="color:#89b4fa">')
            .replace(/\x1b\[0m/g, '</span>');

          // 只有非空行才推入日志
          if (line.trim() && !formattedData.includes('[命令执行完毕')) {
            terminalHistory.value.push({ type: 'out', content: formattedData + '<br>' });
          }
          sendToNode2(cur_node_id, "run-log", {"msg": formattedData, "mtype": "info"})
        }
      });

      // 滚动到底部
      if (terminalLogContainer.value) {
         nextTick(() => {
           terminalLogContainer.value.scrollTop = terminalLogContainer.value.scrollHeight;
         });
      }
    });
    onMounted(async () => {
      window.AppAPI.busReceive((data) => {
        if (data) {
            if(data.channel === 'init-script-editor'){
                currentLang.value = data.payload.lang;
                currentLangLabel.value = languages.find(l => l.key === data.payload.lang)?.label || 'Python';
                loadSettings().then(() => {
                    currentInterpreterPath.value = envConfig[currentLang.value] || currentLang.value;
                });
            }else if(data.channel === 'editor-node-data'){
                runScriptByNodeComfirm(data);
            }
        }
      });
      
      await loadSettings();
      const res = await window.AppAPI.fsReadDirJson("nodes");
      if (res.success) localNodes.value = res.data;
      
      nextTick(() => initCM());
    });

    return {
      localNodes, currentLang, currentLangLabel, currentInterpreterPath, currentScriptNodeId,
      editorContainer, terminalLogContainer, terminalCommand, terminalInput, terminalHistory,
      isExecuting, 
      close, minimize, maximize,
      focusTerminal, loadScript, saveInterpreterConfig, runCurrentScript, runTerminalCommand
    };
  }
}).mount('#app');