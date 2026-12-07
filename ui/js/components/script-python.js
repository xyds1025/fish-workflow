export async function convertPythonScript(finalCollections) {

  let finalCode = `# === 自动生成的工作流 ===\n`;
  finalCode += `# 生成时间: ${new Date().toLocaleString()}\n\n`;

  let env_data = {};
  let allNodesCode = []; // 暂存提取出来的节点函数

  // 🔥 用于收集所有 import 语句（去重、保持首次出现顺序）
  const importSet = new Set();

  // 1. 遍历集合，读取文件，剥离测试代码，并抽取 import
  for (let i = 0; i < finalCollections.length; i++) {
    const comp = finalCollections[i];
    for (let j = 0; j < comp.nodeIds.length; j++) {
      const nodeId = comp.nodeIds[j].replace("-", "_");
      const nodeLabel = comp.nodeLabels[j];
      const originId = comp.originIds[j]

      // 塞入环境变量
      const nodeData = comp.payloads ? comp.payloads[j] : {};

      env_data[nodeId] = nodeData;
      // console.log("--")
      const filePath = `scripts/python/${originId}.py`;
      const readRes = await window.AppAPI.fsReadFile(filePath);
      if (readRes.success && readRes.content) {
        let codeContent = readRes.content;

        // 🔥 核心修复：切割掉所有 if __name__ == '__main__': 后面的测试代码
        const mainIndex = codeContent.indexOf("if __name__ == '__main__':");
        if (mainIndex !== -1) {
          codeContent = codeContent.substring(0, mainIndex);
        }
        // 替换 node_id 的值
        codeContent = codeContent.replace(/(node_id\s*=\s*")[^"]*(")/g, `$1${nodeId}$2`);
        codeContent = codeContent.replace(`def ${originId}`, `def ${nodeId}`);
        codeContent = codeContent.replaceAll(`callback(`, `callback(node_id, `);
        // 🔥 核心新增：从本节点代码中抽取 import 行，其余行保留为函数体
        const { bodyCode } = extractImports(codeContent, importSet);

        // 把清理后的代码存起来
        allNodesCode.push({
          label: nodeLabel,
          originId: originId,
          nodeId: nodeId,
          nodeData: nodeData,
          code: bodyCode.trim()
        });
      } else {
        console.log(`[警告] 找不到节点 [${nodeLabel}] 的脚本文件 (${filePath})`, "error");
      }
    }
  }

  // 2. 🔥 把所有 import 统一拼到文件顶部
  if (importSet.size > 0) {
    finalCode += Array.from(importSet).join("\n") + "\n\n\n";
  }

  // 3. 把节点代码（纯净版，已移除 import）写入主文件
  let nodes_ports = {};
  let next_nodes = {};
  let port_val = {};
  let node_funcs = {};
  allNodesCode.forEach(node => {
    finalCode += `\n# --- 节点: ${node.label} [源ID: ${node.originId}] ---\n`;
    finalCode += node.code + `\n\n`;
    const nodeData = node.nodeData;
    next_nodes[node.nodeId] = nodeData.downstreamIds;
    nodes_ports[node.nodeId] = {"inputs": nodeData.inputs, "outputs": nodeData.outputs, "name": nodeData.label};
    node_funcs[node.nodeId] = `#${node.nodeId}#`;
    for(let i=0;i<nodeData.inputs.length;i++){
        if(!port_val[nodeData.inputs[i].portId]){
        port_val[nodeData.inputs[i].portId] = nodeData.inputs[i].value;
        }
    }
    
  });

  // 4. 生成真正的执行流程
  finalCode += `\n# ================= 实际执行流程 =================\n`;
  finalCode += `# 节点参数全局变量\n`;
  finalCode += `NODES_PORTS = ${JSON.stringify(nodes_ports).replaceAll("null", "None")}\n`;
  finalCode += `NEXT_NODES = ${JSON.stringify(next_nodes)}\n`;
  finalCode += `NODES_FUNCS = ${JSON.stringify(node_funcs).replaceAll('#"', "").replaceAll('"#', "")}\n`;
  finalCode += `PORT_VALS = ${JSON.stringify(port_val).replaceAll("null", "None")}\n`;
  const space = "    ";
  finalCode += `def loop_callbacks(node_id, *outs):\n`;
  finalCode += `${space}global PORT_VALS\n`;
  finalCode += `${space}outputs = NODES_PORTS[node_id]["outputs"]\n`;
  finalCode += `${space}for vout, out in zip(outs, outputs):\n`;
  finalCode += `${space}${space}PORT_VALS[out['portId']] = vout\n`;
  finalCode += `${space}next_nodes = NEXT_NODES[node_id]\n`;

  finalCode += `${space}for node_id in next_nodes:\n`;
  finalCode += `${space}${space}nodeID = node_id.replace("-", "_")\n`;
  
  finalCode += `${space}${space}inputs = [PORT_VALS[item['portId']] for item in NODES_PORTS[nodeID]['inputs']]\n`;
  finalCode += `${space}${space}# params = [PORT_VALS['']]\n`;
  finalCode += `${space}${space}print("--- 即将运行：", nodeID, NODES_PORTS[nodeID]['name'])\n`;
  finalCode += `${space}${space}NODES_FUNCS[nodeID](loop_callbacks, *inputs)\n`;

  finalCode += `\nif __name__ == '__main__':\n`;
  finalCode += `    print("=== 工作流开始执行 ===")\n`;

  for (let k = 0; k < allNodesCode.length; k++) {
    const node = allNodesCode[k];
    const nodeData = node.nodeData;
    const inputs = nodeData.inputs;
    const orderLevel = nodeData.orderLevel;
    if(orderLevel !== 0) continue;
    nodeData.downstreamIds;
    let params= "";
    for(let i=0;i<inputs.length;i++){
        params += `, PORT_VALS["${inputs[i].portId}"]`
    }
    finalCode += `    print(">>> 运行节点: ${node.label}")\n`;
    finalCode += `    ${node.nodeId}(loop_callbacks${params})\n\n`;
  }

  finalCode += `    print("=== 工作流执行完毕 ===")\n`;
  return { finalCode, env_data };
}


/**
 * 从一段 Python 代码中抽取所有 import 语句
 * - 顶层 import / from ... import ... 会被抽出并从正文移除
 * - 函数内部的缩进 import 会被保留（避免影响作用域）
 *
 * @param {string} code - 原始代码字符串
 * @param {Set<string>} importSet - 全局 import 去重集合（会被写入）
 * @returns {{ bodyCode: string }}
 */
function extractImports(code, importSet) {
  const lines = code.split("\n");
  const bodyLines = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const hasIndent = line.length !== line.trimStart().length;

    // 只处理顶层（无缩进）的 import，函数内部的 import 保留原样
    if (!hasIndent && isImportLine(trimmed)) {
      // 去掉尾部多余空白，入集合去重
      importSet.add(trimmed);
      continue;
    }

    bodyLines.push(line);
  }

  return { bodyCode: bodyLines.join("\n") };
}


/**
 * 判断一行是否为 import 语句（顶层）
 */
function isImportLine(trimmed) {
  if (!trimmed) return false;

  // import os / import os as o / import os.path
  if (/^import\s+[\w.]+(\s+as\s+\w+)?\s*$/.test(trimmed)) return true;

  // from x import y / from x import y as z / from x import a, b
  if (/^from\s+[\w.]+\s+import\s+.+$/.test(trimmed)) return true;

  return false;
}