# 僵顶之战 · Windows 桌面窗口版

这是游戏的 Windows 本地窗口宿主。它不再打开外部浏览器标签页，而是以独立窗口启动游戏。

## 运行

直接运行：

```
release/desktop/僵顶之战桌面版.exe
```

或从构建目录运行：

```
desktop/bin/JiangDingDesktop.exe
```

游戏根目录的 **`僵顶之战.lnk`** 快捷方式即指向 `release/desktop/僵顶之战桌面版.exe`。

第一次运行会自动检查 `http://127.0.0.1:3000/api/health`，如果本地服务器没有启动，会优先用游戏目录下随包的 `nodejs\node.exe`（Windows 安装包自带）在后台启动 `server/index.js`，没有随包运行时再回退到系统 Node.js；关闭桌面程序时会一并关闭由它启动的服务器。

## 窗口模式

在游戏内打开 **设置 → 窗口模式**：

- **窗口化**：可拖动、可调整大小，保留 Windows 标题栏。
- **无边框**：无标题栏，铺满桌面工作区；拖动顶部空白区域可移动窗口。
- **全屏**：沉浸式全屏，覆盖 Windows 任务栏。

快捷键：

- `F11`：全屏 / 窗口化切换
- `Esc`：从全屏 / 无边框返回窗口化
- `Alt + Enter`：窗口化 → 无边框 → 全屏循环

窗口模式保存在本机浏览器存储中，下次启动自动应用。

## 性能设置

桌面宿主已启用：

- WebView2 GPU 光栅化、零拷贝、忽略 GPU 黑名单；
- 关闭窗口遮挡节流、后台定时器节流与渲染进程降级；
- 关闭右键菜单、状态栏、缩放控件与自动填充；
- 缓存与用户数据放在程序目录 `.jiangding-data/WebView2`，避免污染系统配置；
- 页面自身只保留轻量 transform/opacity 动效，移动端断点会收敛 3D 与阴影。

## 构建

需要：

- Windows 10/11 x64；
- .NET Framework 4.8（Windows 自带）；
- Node.js 20+；
- Microsoft Edge WebView2 Runtime（Windows 10/11 通常已安装）。

执行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File desktop/build.ps1
```

构建产物：

```
desktop/bin/JiangDingDesktop.exe
release/desktop/JiangDingDesktop.exe
release/desktop/僵顶之战桌面版.exe
```

`Microsoft.Web.WebView2.Core.dll`、`Microsoft.Web.WebView2.WinForms.dll`、`WebView2Loader.dll` 需要与 exe 放在同一目录。`icon.ico` 由 `desktop/make-icon.mjs` 生成并通过 csc `/win32icon` 嵌入 exe 图标。

## 技术说明

当前游戏界面是 HTML/CSS/SVG + Web Audio 的高密度战术 UI。桌面版使用 Windows 系统 WebView2 运行时承载现有界面，以获得完整的 3D 棋盘、动画与联机功能；它不会再启动 Chrome/Edge 的可见浏览器窗口。若需要完全去除 Web 渲染运行时，需要将整个客户端重写为原生 UI/渲染管线。
