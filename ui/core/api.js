/**
 * 全局业务 API SDK，挂载于 window.AppAPI
 */
window.AppAPI = {
  // ================== 1. 窗口与外部应用管理 ==================
  /** 最小化当前窗口 */
  winMinimize: () => window.electronAPI?.minimize(),
  /** 最大化/还原当前窗口 */
  winMaximize: () => window.electronAPI?.maximize(),
  /** 关闭当前窗口 */
  winClose: () => window.electronAPI?.close(),
  /** 隐藏当前窗口 */
  winHide: () => window.electronAPI?.hide(),
  /** 重新显示窗口 */
  winShow: () => window.electronAPI?.show(),
  /** 窗口居中 */
  winCenter: () => window.electronAPI?.center(),
  /** 窗口置顶 (flag 为 true/false) */
  winAlwaysOnTop: (flag) => window.electronAPI?.setAlwaysOnTop(flag),
  /** 监听当前窗口最大化状态改变 callback({isMaximized}) */
  onWinMaximizeChange: (callback) => window.electronAPI?.onWindowState(callback),
  
  /** 
   * 打开一个全新的独立窗口
   * @param {string} file ui/window/ 目录下的 HTML 文件名
   * @param {string} title 窗口标题
   * @param {number} width 窗口宽度
   * @param {number} height 窗口高度
   */
  winOpenNew: (file, title, width = 900, height = 700) => 
    window.electronAPI?.openWindow(file, title, width, height),

  /** 使用默认第三方应用打开本地路径或文件 */
  systemOpenApp: (target) => window.electronAPI?.openExternal(target),
  /** 使用系统默认浏览器打开外部 URL */
  systemOpenWeb: (url) => window.electronAPI?.openUrl(url),
  /** 执行任意系统终端命令（注意安全） */
  systemExec: (cmd) => window.electronAPI?.execCommand(cmd),


  // ================== 2. 跨窗口通信 ==================
  /** 
   * 向其他所有窗口发送广播消息
   * @param {string} channel 自定义频道名，例如 "sync-theme"
   * @param {any} payload 携带的数据对象
   */
  busSend: (channel, payload) => window.electronAPI?.sendMessage(channel, payload),

  /**
   * 监听其他窗口的广播消息
   * @param {Function} callback 回调: ({ channel, payload, point })
   * 注意：point 是发送者鼠标在屏幕上的绝对坐标
   */
  busListen: (callback) => window.electronAPI?.onMessage(callback),


  // ================== 3. 文件系统交互 ==================
  /** 
   * 读取本地相对目录下所有 JSON 文件
   * @returns Promise<{ success, data: [{fileName, content}], error }>
   */
  fsReadDirJson: (dirPath) => window.electronAPI?.readDirJson(dirPath),

  /** 
   * 读取本地纯文本文件
   * @returns Promise<{ success, content, error }>
   */
  fsReadFile: (filePath) => window.electronAPI?.readFile(filePath),

  /** 
   * 写入/覆盖文本内容到本地
   * @returns Promise<{ success, error }>
   */
  fsWriteFile: (filePath, content) => window.electronAPI?.writeFile(filePath, content),

  /** 
   * 删除指定文件
   * @returns Promise<{ success, error }>
   */
  fsDeleteFile: (filePath) => window.electronAPI?.deleteFile(filePath),

  /** 
   * 删除指定目录及其内部所有内容
   * @returns Promise<{ success, error }>
   */
  fsDeleteDir: (dirPath) => window.electronAPI?.deleteDir(dirPath),


  // ================== 4. 系统对话框与上传下载 ==================
  /** 
   * 调起系统文件选择框（可多选）
   * @returns Promise<{ success, files: [{path, name, content}], error }>
   */
  dialogOpenFile: () => window.electronAPI?.openFileDialog(),

  /** 
   * 调起系统文件保存框，将内容写入
   * @returns Promise<{ success, path, error }>
   */
  dialogSaveFile: (content, defaultName = "export.json") => 
    window.electronAPI?.saveFileDialog(content, defaultName),

  /** 
   * 显示系统原生弹窗（警告/确认）
   * @param {Object} options 等同于 Electron 的 dialog.showMessageBox 选项
   * @returns Promise<{ response: number, checkboxChecked: boolean }>
   */
  dialogMessage: (options) => window.electronAPI?.showMessageBox(options),


  // ================== 5. 本地内置网页浏览器控制工具 ==================
  /**
   * 创建一个内嵌浏览器容器并挂载到目标 DOM
   * @param {string} containerId 挂载容器的 HTML ID
   * @param {string} url 初始加载的网址
   * @returns {webview} 返回 webview 元素，后续可继续操作
   */
  createWebView: (containerId, url) => {
    const container = document.getElementById(containerId);
    if (!container) return null;
    
    // 清理旧内容
    container.innerHTML = "";
    
    const webview = document.createElement("webview");
    webview.src = url;
    webview.style.width = "100%";
    webview.style.height = "100%";
    webview.setAttribute("allowpopups", "true");
    container.appendChild(webview);
    
    return {
      element: webview,
      loadUrl: (newUrl) => webview.loadURL(newUrl),
      reload: () => webview.reload(),
      goBack: () => webview.goBack(),
      goForward: () => webview.goForward(),
      // 执行 JS 注入
      executeJS: (code) => webview.executeJavaScript(code),
      // 获取页面 HTML
      getContent: () => webview.executeJavaScript("document.documentElement.outerHTML"),
      // 点击某个选择器
      click: (selector) => webview.executeJavaScript(`document.querySelector("${selector}")?.click()`)
    };
  },
   onHotReload: (callback) => window.electronAPI?.onReload(callback),
};