@echo off
chcp 936 >nul
cd /d "%~dp0"
title 僵顶之战 · 启动器

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [错误] 没有找到 Node.js。
  echo  请先安装 Node.js 20 或更高版本：https://nodejs.org/
  echo.
  pause
  exit /b 1
)

powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:3000/api/health' -TimeoutSec 1; if ($r.StatusCode -eq 200) { exit 0 } } catch {}; exit 1"
if errorlevel 1 (
  echo.
  echo  正在唤醒僵顶之战服务器...
  echo  ─────────────────────────────────────────────
  start "僵顶之战 · 服务器" cmd /k "node server\index.js"
  timeout /t 2 /nobreak >nul
) else (
  echo.
  echo  服务器已经在运行，直接打开草坪...
)

echo  正在打开浏览器...
start "" "http://127.0.0.1:3000"
echo.
echo  如果浏览器没有自动打开，请访问：http://127.0.0.1:3000
echo  关闭服务器窗口即可停止游戏。
echo.
exit /b 0
