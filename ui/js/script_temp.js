(()=>{

const one_space = '    ';
const one_line =(code_line, index)=>{
    const space = one_space.repeat(index);
    if(!code_line) code_line = "";
    return `${space}${code_line}\n`;
}
const pythonTemplate = (nodeId, nodeName, inputs, outputs) => {
    console.log("--- inputs:", inputs);
    console.log("--- outputs:", outputs);
    const inputs_str = inputs.map((item, index) => `\ninput_${index}=None, # ${item.label}`).join('').replaceAll("-", "_");
    
    const outputs_str = outputs.map((item, index) => `output_${index}`).join(',').replaceAll("-", "_");
    const noneLabels = outputs.map(item => `${item.label} = None`).join('\n').replaceAll("-", "_");
    let code = one_line("import sys");
    code += one_line("import os");
    code += one_line("import json");
    code += one_line("from fish_api import api");
    code += one_line();
    code += one_line("def " + nodeId + `(callback, ${inputs_str}\n):`);   
    code += one_line(`""" ${nodeName} """`, 1);
    code += one_line(`node_id = "${nodeId}"`, 1);
    if(outputs && outputs.length){
        outputs.map((item, index) => {
            code += one_line(`output_${index} = None  # ${item.label}`, 1);
        })

    }
    code += one_line();
    if(inputs && inputs.length){
        code += one_line("params = os.environ.get(node_id, '{}')", 1);
        code += one_line("inputs = json.loads(params).get('inputs', [])", 1);
        code += one_line(`if len(inputs) >= ${inputs.length}:`, 1);
        inputs.map((item, index) => {
            code += one_line(`input_${index} = inputs[${index}].get("value") if inputs[${index}].get("value") else input_${index}  # ${item.label}`, 2);
        })
        inputs.map((item, index) => {
            if(item.widget === "text" || item.widget === "web"){
                code += one_line(`api.push_json(node_id, ${index}, input_${index})`, 1);
            }
        })

    }
    code += one_line("", 1);
    code += one_line("# 节点实现代码 - start", 1);
    code += one_line("", 1);
    code += one_line("", 1);
    code += one_line("# 节点实现代码 - end", 1);
    code += one_line("", 1);

    if(outputs && outputs.length){
        outputs.map((item, index) => {
            if(item.widget === "text" || item.widget === "web"){
                code += one_line(`api.push_json(node_id, ${index}, output_${index}, port_type="outputs")`, 1);
            }
        })

    }

    code += one_line(`if callback:`, 1);
    code += one_line(`callback(${outputs_str})`, 2);
    code += one_line(`print('运行节点：', '${nodeName}')`, 1);
    code += one_line();
    code += one_line("if __name__ == '__main__':");
    code += one_line(nodeId + "(None)", 1);
    return code;
}

const goTemplate = (nodeId, nodeName, inputs, outputs) => {
    let code = one_line(`// ${nodeName}`);
    code += one_line();
    
    // 1. 单文件运行必须声明包名
    code += one_line(`package main`);
    code += one_line();
    
    // 2. 导入必要的标准库
    code += one_line(`import (`);
    code += one_line(`"os"`, 1);
    code += one_line(`"fmt"`, 1);
    code += one_line(`"encoding/json"`, 1);
    code += one_line(`"strings"`, 1);
    code += one_line(`"path/filepath"`, 1);
    code += one_line(`"time"`, 1);
    code += one_line(`)`);
    code += one_line();

    // 3. 生成节点函数
    code += one_line(`func RunNode_${nodeId}(callback func(...interface{})) {`);
    
    // 🔥 统一加上记录开始时间
    code += one_line(`startTime := time.Now()`, 1);
    code += one_line(`nodeID := "${nodeId}"`, 1);
    
    if (inputs && inputs.length) {
        inputs.forEach((item, index) => {
            code += one_line(`var input_${index} interface{} = nil // ${item.label}`, 1);
        });
    }
    if (outputs && outputs.length) {
        outputs.forEach((item, index) => {
            code += one_line(`var output_${index} interface{} = nil // ${item.label}`, 1);
        });
    }
    code += one_line();

    // 读取参数逻辑
    if (inputs && inputs.length) {
        code += one_line(`paramsStr := os.Getenv(nodeID)`, 1);
        code += one_line(`var inputs []map[string]interface{}`, 1);
        code += one_line(`if paramsStr != "" {`, 1);
        code += one_line(`var nd map[string]interface{}`, 2);
        code += one_line(`json.Unmarshal([]byte(paramsStr), &nd)`, 2);
        code += one_line(`if list, ok := nd["inputs"].([]interface{}); ok {`, 2);
        code += one_line(`for _, item := range list {`, 3);
        code += one_line(`if m, ok := item.(map[string]interface{}); ok {`, 4);
        code += one_line(`inputs = append(inputs, m)`, 5);
        code += one_line(`}`, 4);
        code += one_line(`}`, 3);
        code += one_line(`}`, 2);
        code += one_line(`}`, 1);

        code += one_line(`if len(inputs) >= ${inputs.length} {`, 1);
        inputs.forEach((item, index) => {
            code += one_line(`if val, ok := inputs[${index}]["value"]; ok && val != nil {`, 2);
            code += one_line(`input_${index} = val`, 3);
            code += one_line(`}`, 2);
        });
        code += one_line(`}`, 1);
        
        // 这里调用的 api.PushJSON 将直接使用你工程里的 api.go
        inputs.forEach((item, index) => {
            if (item.widget === "text" || item.widget === "web") {
                code += one_line(`api.PushJSON(nodeID, ${index}, input_${index}, "inputs", "#a6e3a1")`, 1);
            }
        });
    }

    code += one_line();
    code += one_line(`// 节点实现代码 - start`, 1);
    code += one_line();
    code += one_line();
    code += one_line(`// 节点实现代码 - end`, 1);
    code += one_line();

    if (outputs && outputs.length) {
        outputs.forEach((item, index) => {
            if (item.widget === "text" || item.widget === "web") {
                code += one_line(`api.PushJSON(nodeID, ${index}, output_${index}, "outputs", "#a6e3a1")`, 1);
            }
        });
    }

    code += one_line(`if callback != nil {`, 1);
    const outArgs = outputs && outputs.length ? outputs.map((_, i) => `output_${i}`).join(", ") : "";
    code += one_line(`callback(${outArgs})`, 2);
    code += one_line(`}`, 1);
    
    // 🔥 统一加上计算耗时并输出到日志
    code += one_line(`elapsed := time.Since(startTime)`, 1);
    code += one_line(`fmt.Printf("运行节点：${nodeName}，耗时: %v\\n", elapsed)`, 1);
    
    code += one_line(`}`, 0);
    code += one_line();

    // 4. 生成 main 函数，确保节点独立可运行
    code += one_line(`func main() {`);
    code += one_line(`// 启动当前节点`, 1);
    code += one_line(`RunNode_${nodeId}(nil)`, 1);
    code += one_line(`}`, 0);
    code += one_line();

    return code;
};
const rustTemplate = (nodeId, nodeName, inputs, outputs) => {
    console.log("--- inputs:", inputs);
    console.log("--- outputs:", outputs);

    const ins = inputs || [];
    const outs = outputs || [];
    const safe = (s) => (s || "").replaceAll("-", "_");

    const cb_arg = outs.map((_, i) => `Option<serde_json::Value>`).join(", ");
    const callback_type = `Option<Box<dyn Fn(${cb_arg})>>`;
    const none_args = outs.map(() => "None").join(", ");

    let code = "";
    code += one_line("//! ```cargo");
    code += one_line("//! [dependencies]");
    code += one_line("//! serde_json = \"1.0\"");
    code += one_line("//! fish_api = { path = \"./fish_api\" }");
    code += one_line("//! ```");
    code += one_line("use fish_api::API as api;");
    code += one_line("use serde_json::Value;");
    code += one_line("use std::env;");
    code += one_line("#[allow(dead_code, unused_variables, unused_mut, unused_assignments, non_snake_case)]", 0);
    code += one_line();

    code += one_line("#[allow(dead_code, unused_variables, unused_mut, unused_assignments, non_snake_case)]", 0);
    code += one_line(`fn ${nodeId}(`, 0);
    code += one_line(`callback: ${callback_type},`, 1);
    ins.forEach((item, i) => {
        code += one_line(`// ${safe(item.label)}`, 2);
        code += one_line(`input_${i}: Option<serde_json::Value>,`, 1);
    });
    code += one_line(`) {`, 0);
    code += one_line(`// ${nodeName}`, 1);
    code += one_line(`let node_id = "${nodeId}";`, 1);

    ins.forEach((_, index) => {
        code += one_line(`let mut input_${index} = input_${index};`, 1);
        code += one_line(`if input_${index}.is_none() {`, 1);
        code += one_line(`if let Ok(env_json) = env::var(node_id) {`, 2);
        code += one_line(`if let Ok(v) = serde_json::from_str::<Value>(&env_json) {`, 3);
        code += one_line(`if let Some(arr) = v.get("inputs").and_then(|x| x.as_array()) {`, 4);
        code += one_line(`if let Some(val) = arr.get(${index}).and_then(|x| x.get("value")) {`, 5);
        code += one_line(`input_${index} = Some(val.clone());`, 6);
        code += one_line("}", 5);
        code += one_line("}", 4);
        code += one_line("}", 3);
        code += one_line("}", 2);
        code += one_line("}", 1);
    });

    outs.forEach((item, index) => {
        code += one_line(`let mut output_${index}: Option<serde_json::Value> = None; // ${safe(item.label)}`, 1);
    });
    code += one_line();

    ins.forEach((item, index) => {
        if (item.widget === "text" || item.widget === "web") {
            code += one_line(`if let Some(v) = &input_${index} {`, 1);
            code += one_line(`api.push_json(node_id, ${index}, v.clone(), "inputs", "#a6e3a1");`, 2);
            code += one_line("}", 1);
        }
    });

    code += one_line();
    code += one_line("// 节点实现代码 - start", 1);
    code += one_line();
    code += one_line();
    code += one_line("// 节点实现代码 - end", 1);
    code += one_line();

    outs.forEach((item, index) => {
        if (item.widget === "text" || item.widget === "web") {
            code += one_line(`if let Some(v) = &output_${index} {`, 1);
            code += one_line(`api.push_json(node_id, ${index}, v.clone(), "outputs", "#a6e3a1");`, 2);
            code += one_line("}", 1);
        }
    });

    code += one_line("if let Some(cb) = &callback {", 1);
    code += one_line(`cb(${none_args});`, 2);
    code += one_line("}", 1);
    code += one_line(`println!("运行节点: {}", "${nodeName}");`, 1);
    code += one_line("api.finished();", 1);
    code += one_line("}", 0);
    code += one_line();

    code += one_line("fn main() {", 0);
    code += one_line(`${nodeId}(None, ${ins.map(() => "None").join(", ")});`, 1);
    code += one_line("}", 0);

    return code;
};

window.ScriptTemp = async (languages, currentLang, node) => {
    const nodeId = node.fileName.replace('.json', '');
    const nodeName = node.content.label || nodeId;
    const inputs = node.content.inputs;
    const outputs = node.content.outputs;
    const langConfig = languages.find(l => l.key === currentLang.value);
    const filePath = `scripts/${currentLang.value}/${nodeId}${langConfig.ext}`;
    console.log("-- node:", node)
    const res = await window.AppAPI.fsReadFile(filePath);
    let content = '';
    if (res.success && res.content) {
        content = res.content;
    }
    if(!content){
        switch (currentLang.value) {
            case 'python':
                content = pythonTemplate(nodeId, nodeName, inputs, outputs);
                break;
            case 'node':
                content = "console.log('Hello from Node.js');\n";
                break;
            case 'go':
                content = goTemplate(nodeId, nodeName, inputs, outputs);
                break;
            case 'rust':
                content = rustTemplate(nodeId, nodeName, inputs, outputs);
                break;
            default:
                content = '';
        }
    }
    return content;
}

})()
