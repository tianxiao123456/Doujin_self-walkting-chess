@echo off
chcp 936 >nul 2>&1
title 僵顶之战 - Windows Installer
color 0A

echo ============================================
echo   僵顶之战 · Lawn of Legends
echo   Windows Installer v1.7.0
echo   发行者: 天晓
echo ============================================
echo.

:: Determine install path (default: %LOCALAPPDATA%\JiangDing)
set "INSTALL_DIR=%LOCALAPPDATA%\JiangDing"
set "SOURCE_DIR=%~dp0"

echo [1/4] Installing to: %INSTALL_DIR%
echo.

:: Create directories
if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"
if not exist "%INSTALL_DIR%\nodejs" mkdir "%INSTALL_DIR%\nodejs"

echo [2/4] Copying game files...
xcopy "%SOURCE_DIR%server" "%INSTALL_DIR%\server\" /E /I /Y /Q >nul 2>&1
xcopy "%SOURCE_DIR%shared" "%INSTALL_DIR%\shared\" /E /I /Y /Q >nul 2>&1
xcopy "%SOURCE_DIR%public" "%INSTALL_DIR%\public\" /E /I /Y /Q >nul 2>&1

if exist "%SOURCE_DIR%desktop\JiangDingDesktop.exe" (
    xcopy "%SOURCE_DIR%desktop" "%INSTALL_DIR%\desktop\" /E /I /Y /Q >nul 2>&1
    echo   Desktop window app installed.
)

:: Copy bundled Node.js
if exist "%SOURCE_DIR%nodejs\node.exe" (
    copy /Y "%SOURCE_DIR%nodejs\node.exe" "%INSTALL_DIR%\nodejs\node.exe" >nul 2>&1
    echo   Node.js runtime bundled.
)

:: Copy launch script
copy /Y "%SOURCE_DIR%start-game.bat" "%INSTALL_DIR%\start-game.bat" >nul 2>&1
if exist "%SOURCE_DIR%package.json" copy /Y "%SOURCE_DIR%package.json" "%INSTALL_DIR%\package.json" >nul 2>&1
if exist "%SOURCE_DIR%README.md" copy /Y "%SOURCE_DIR%README.md" "%INSTALL_DIR%\README.md" >nul 2>&1

echo.
echo [3/4] Creating shortcuts...

:: Desktop shortcut (uses PowerShell for .lnk creation)
powershell -NoProfile -Command ^
    "$ws = New-Object -ComObject WScript.Shell;" ^
    "$lnk = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\僵顶之战.lnk');" ^
    "if (Test-Path '%INSTALL_DIR%\desktop\JiangDingDesktop.exe') {" ^
    "  $lnk.TargetPath = '%INSTALL_DIR%\desktop\JiangDingDesktop.exe';" ^
    "  $lnk.WorkingDirectory = '%INSTALL_DIR%\desktop';" ^
    "} else {" ^
    "  $lnk.TargetPath = '%INSTALL_DIR%\start-game.bat';" ^
    "  $lnk.WorkingDirectory = '%INSTALL_DIR%';" ^
    "}" ^
    "$lnk.Save()"

:: Start menu shortcut
powershell -NoProfile -Command ^
    "$ws = New-Object -ComObject WScript.Shell;" ^
    "$sm = [Environment]::GetFolderPath('StartMenu') + '\Programs\JiangDing';" ^
    "if (-not (Test-Path $sm)) { New-Item -ItemType Directory -Path $sm -Force | Out-Null };" ^
    "$lnk = $ws.CreateShortcut($sm + '\僵顶之战.lnk');" ^
    "if (Test-Path '%INSTALL_DIR%\desktop\JiangDingDesktop.exe') {" ^
    "  $lnk.TargetPath = '%INSTALL_DIR%\desktop\JiangDingDesktop.exe';" ^
    "  $lnk.WorkingDirectory = '%INSTALL_DIR%\desktop';" ^
    "} else {" ^
    "  $lnk.TargetPath = '%INSTALL_DIR%\start-game.bat';" ^
    "  $lnk.WorkingDirectory = '%INSTALL_DIR%';" ^
    "}" ^
    "$lnk.Save()"

echo   Desktop + Start Menu shortcuts created.

:: Check Node.js and write PATH if needed
node -v >nul 2>&1
if %errorlevel% neq 0 (
    echo.
    echo [INFO] System Node.js not found. Bundled Node.js will be used by start-game.bat.
)

echo.
echo [4/4] Installation complete!
echo.
echo   Install directory: %INSTALL_DIR%
echo   Launch: Desktop shortcut "僵顶之战" or %INSTALL_DIR%\start-game.bat
echo.
echo   发行者: 天晓
echo.
set /p LAUNCH="Launch game now? (Y/N): "
if /i "%LAUNCH%" equ "Y" (
    if exist "%INSTALL_DIR%\desktop\JiangDingDesktop.exe" (
        start "" "%INSTALL_DIR%\desktop\JiangDingDesktop.exe"
    ) else (
        start "" "%INSTALL_DIR%\start-game.bat"
    )
)

echo.
echo Done. Press any key to close installer...
pause >nul
