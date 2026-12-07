// js/WorkflowCompiler.js

const { checkScriptFile } = await import('./scripts-mgr.js');

export async function compileAndRunWorkflow(finalCollections, logCallback, currentLang = 'python', startNodeId = null) {
  if (!finalCollections || finalCollections.length === 0) return;
  if (!window.AppAPI) {
    logCallback("未检测到 AppAPI，无法运行", "error");
    return;
  }

  logCallback(`正在读取节点文件并组装 [${currentLang}] 脚本...`, "info");
  const {finalCode, env_data} = await checkScriptFile(currentLang, finalCollections)
  

  // 2. 确定起点节点 ID 用于命名文件
  let rootNodeId = startNodeId;
  if (!rootNodeId) {
    if (finalCollections[0] && finalCollections[0].nodeIds.length > 0) {
      rootNodeId = finalCollections[0].nodeIds[0];
    } else {
      rootNodeId = "global_workflow";
    }
  }
  let file_ext = "py";
  if(currentLang === "go"){
    file_ext = "go"
  }
  const tempFilePath = `temp_workflows/${currentLang}/run-${rootNodeId}.${file_ext}`;
  
  logCallback(`脚本拼接完成，写入至: ${tempFilePath}`, "info");
  const writeRes = await window.AppAPI.fsWriteFile(tempFilePath, finalCode);
  
  if (!writeRes.success) {
    logCallback(`写入临时脚本失败: ${writeRes.error}`, "error");
    return;
  }

  // 3. 准备监听日志和状态
  if (!window.__scriptListenersBound) {
    window.AppAPI.onScriptOutput((data) => {
      if (!window.__currentLogCallback) return;
      const lines = data.split('\n');
      
      lines.forEach(line => {
        // if (line.includes('@@SYNC@@')) return; 

        const formattedData = line
          .replace(/\x1b\[[0-9;]*m/g, '') 
          .replace(/\x1b\[31m/g, '<span style="color:#f38ba8">')
          .replace(/\x1b\[36m/g, '<span style="color:#89b4fa">')
          .replace(/\x1b\[0m/g, '</span>');

        if (line.trim() && !formattedData.includes('[命令执行完毕')) {
          const isError = line.includes("Traceback") || line.includes("Error") || line.includes("[错误]");
          window.__currentLogCallback(formattedData, isError ? "error" : "info");
        }
      });
    });

    window.AppAPI.onScriptStatus((status) => {
      if (window.__currentLogCallback) {
        window.__currentLogCallback(`运行状态: ${status}`, "info");
        if (status === "stopped") {
          window.__currentLogCallback("运行结束，生成脚本已保留", "success");
        }
      }
    });
    window.__scriptListenersBound = true;
  }

  window.__currentLogCallback = logCallback;

  // 4. 拼装正确的后端参数
  let interpreterCmd = 'python'; 
  if (navigator.userAgent.indexOf("Win") === -1) {
      interpreterCmd = 'python3';
  }

  // const payload = {
  //   lang: currentLang,
  //   scriptPath: tempFilePath,
  //   interpreterPath: interpreterCmd,
  //   envData: env_data 
  // };

  logCallback(`启动 ${currentLang} 进程执行: ${tempFilePath}`, "info");
  // window.AppAPI.runScript(payload);
  window.AppAPI.stopCommand();
  let cmd = "";
  switch(currentLang){
    case "python":
      cmd = `${currentLang} ${tempFilePath}`;
      break;
    case "go":
      const api_file = `temp_workflows/${currentLang}/fish_api.go`;
      cmd = `${currentLang} run ${tempFilePath} ${api_file}`;
      break;
    default:
      cmd = `echo '${currentLang.value} 运行命令未实现'`;
  }
  window.AppAPI.runCommand({command: cmd, envData: env_data})
}