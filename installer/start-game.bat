@echo off
chcp 65001 >nul 2>&1
title Lawn of Legends - JiangDing
setlocal
set "ROOT=%~dp0"
cd /d "%ROOT%"

rem Prefer the desktop window: it starts the bundled Node.js server itself.
if exist "%ROOT%desktop\JiangDingDesktop.exe" (
    start "" "%ROOT%desktop\JiangDingDesktop.exe"
    exit /b 0
)

rem Fallback: run the server and open the game in the default browser.
set "NODE_EXE=%ROOT%nodejs\node.exe"
if exist "%NODE_EXE%" goto :have_node
where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js not found. Please install Node.js 20+ or reinstall this game.
    pause
    exit /b 1
)
set "NODE_EXE=node"

:have_node
where curl >nul 2>&1
if errorlevel 1 goto :start_server

curl -s -m 1 http://127.0.0.1:3000/api/health | findstr "ok" >nul 2>&1
if not errorlevel 1 goto :open

:start_server
echo [INFO] Starting game server...
start "" /min "%NODE_EXE%" "%ROOT%server\index.js"

where curl >nul 2>&1
if errorlevel 1 (
    timeout /t 3 /nobreak >nul
    goto :open
)

for /l %%i in (1,1,30) do (
    timeout /t 1 /nobreak >nul
    curl -s -m 1 http://127.0.0.1:3000/api/health | findstr "ok" >nul 2>&1
    if not errorlevel 1 goto :open
)

:open
start "" "http://127.0.0.1:3000/"
