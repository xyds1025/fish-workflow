const { convertPythonScript } = await import('./components/script-python.js');
const { convertGoScript } = await import('./components/script-go.js');

export async function checkScriptFile(currentLang, finalCollections) {
    let res = null;
    if(currentLang === "python"){
        try{
            res = await convertPythonScript(finalCollections);
        }catch(e){
            console.error("-- python check error:", e)
        }
    }else if(currentLang === "go"){
        console.error("-- go check error: 尚未实现脚本拼接")
        try{
            res = await convertGoScript(finalCollections);
        }catch(e){
            console.error("-- go check error:", e)
        }
    }
    return res;
}