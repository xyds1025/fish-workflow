export async function convertGoScript(finalCollections) {
    const one_space = "    ";

    const one_line = (code_line, index) => {
        const space = one_space.repeat(index);
        if (!code_line) code_line = "";
        return `${space}${code_line}\n`;
    };

    const lines = [];
    let env_data = {};
    let allNodesCode = [];

    const importSet = new Set();
    importSet.add('"fmt"');
    importSet.add('"time"');
    importSet.add('"encoding/json"');

    // 1. 提取节点源码
    for (let i = 0; i < finalCollections.length; i++) {
        const comp = finalCollections[i];
        for (let j = 0; j < comp.nodeIds.length; j++) {
            const originId = comp.originIds[j];
            const nodeLabel = comp.nodeLabels[j];
            const nodeData = comp.payloads ? comp.payloads[j] : {};
            env_data[originId] = nodeData;

            const filePath = `scripts/go/${originId}.go`;
            const readRes = await window.AppAPI.fsReadFile(filePath);

            if (readRes.success && readRes.content) {
                let codeContent = readRes.content;

                const mainIndex = codeContent.indexOf("func main()");
                if (mainIndex !== -1) {
                    codeContent = codeContent.substring(0, mainIndex);
                }

                codeContent = codeContent.replace(/package main\s*/, "");

                const importRegex = /import\s*\(([\s\S]*?)\)/g;
                codeContent = codeContent.replace(importRegex, (match, p1) => {
                    const imports = p1.split('\n');
                    imports.forEach(imp => {
                        const trimmed = imp.trim();
                        if (trimmed) importSet.add(trimmed);
                    });
                    return "";
                });

                const singleImportRegex = /import\s+"([^"]+)"/g;
                codeContent = codeContent.replace(singleImportRegex, (match, p1) => {
                    importSet.add(`"${p1}"`);
                    return "";
                });

                codeContent = codeContent.trim();

                allNodesCode.push({
                    label: nodeLabel,
                    originId: originId,
                    code: codeContent
                });
            }
        }
    }

    // 2. 文件头部
    lines.push(one_line(`// Auto Generated Workflow`, 0));
    lines.push(one_line(`package main`, 0));
    lines.push(one_line("", 0));

    lines.push(one_line(`import (`, 0));
    importSet.forEach(imp => {
        lines.push(one_line(imp, 1));
    });
    lines.push(one_line(`)`, 0));
    lines.push(one_line("", 0));

    // 3. 拼接节点代码
    allNodesCode.forEach(node => {
        lines.push(one_line(`// ==========================================`, 0));
        lines.push(one_line(`// 节点: ${node.label} (${node.originId})`, 0));
        lines.push(one_line(`// ==========================================`, 0));
        lines.push(one_line(node.code, 0));
        lines.push(one_line("", 0));
    });

    // 4. 生成 main
    lines.push(one_line(`func main() {`, 0));
    lines.push(one_line(`fmt.Println("=== 工作流开始执行 ===")`, 1));

    finalCollections.forEach((item) => {
        const originIds = item.originIds;
        if (originIds.length > 0) {
            lines.push(one_line(`// 启动集合: ${item.name}`, 1));

            if (originIds.length === 1) {
                lines.push(one_line(`RunNode_${originIds[0]}(nil)`, 1));
                return;
            }

            // 生成：
            // RunNode_A(func(args ...interface{}) {
            //     RunNode_B(func(args ...interface{}) {
            //         RunNode_C(nil, args...)
            //     }, args...)
            // }, args...)
            let chain = `nil`;
            for (let i = originIds.length - 1; i >= 1; i--) {
                const nextFunc = `RunNode_${originIds[i]}`;
                if (i === originIds.length - 1) {
                    chain = `func(args ...interface{}) { ${nextFunc}(nil, args...) }`;
                } else {
                    chain = `func(args ...interface{}) { ${nextFunc}(${chain}, args...) }`;
                }
            }

            lines.push(one_line(`RunNode_${originIds[0]}(${chain})`, 1));
        }
    });

    lines.push(one_line("", 1));
    lines.push(one_line(`select {} // 保持主线程运行`, 1));
    lines.push(one_line(`}`, 0));

    const finalCode = lines.join("");
    return { finalCode, env_data };
}