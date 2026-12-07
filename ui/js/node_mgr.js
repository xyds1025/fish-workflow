const getIframeProps = (value) => {
  if (!value) return { src: 'about:blank' };
  
  if (value.startsWith('http://') || value.startsWith('https://')) {
    return { src: value };
  }
  
  const rawHtml = window.marked ? window.marked.parse(value) : value;
  
  const htmlContent = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <style>
          /* ===== 基础页面样式 ===== */
          body { 
            font-family: -apple-system, sans-serif; line-height: 1.6; 
            color: #cdd6f4; background: #1e1e2e; 
            padding: 16px; margin: 0; 
          }
          h1, h2, h3, h4, h5, h6 { color: #89b4fa; border-bottom: 1px solid #313244; padding-bottom: 8px; }
          a { color: #89b4fa; text-decoration: none; }
          code { background: #313244; padding: 2px 6px; border-radius: 4px; font-family: monospace; color: #f38ba8; }
          pre { background: #11111b; padding: 12px; border-radius: 6px; overflow-x: auto; }
          pre code { background: transparent; padding: 0; color: #cdd6f4; }
          blockquote { border-left: 4px solid #89b4fa; margin: 0; padding-left: 16px; color: #a6adc8; background: #181825; padding: 8px 16px; border-radius: 4px; }

          /* ===== 美化滚动条 (适配暗色主题) ===== */
          ::-webkit-scrollbar { width: 8px; height: 8px; }
          ::-webkit-scrollbar-track { background: #181825; border-radius: 4px; }
          ::-webkit-scrollbar-thumb { background: #45475a; border-radius: 4px; }
          ::-webkit-scrollbar-thumb:hover { background: #585b70; }
          
          /* 确保页面平滑滚动 */
          html { scroll-behavior: smooth; }
        </style>
      </head>
      <body>
        ${rawHtml}
        <script>
          // 等待 DOM 和样式加载完毕后，自动滚动到底部
          window.onload = function() {
            window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
          };
        </script>
      </body>
    </html>
  `;
  
  return { srcdoc: htmlContent };
};

(()=>{
     window.drawNode =(targetNode, value)=>{
        window.dispatchEvent(new CustomEvent('update-appearance', {
            detail: {
                nodeId: targetNode.id, // 使用画布的真实随机 ID 更新渲染
                changes: value, // { [`inputs.0.value`]: value }
            }
        }));
     }
})()