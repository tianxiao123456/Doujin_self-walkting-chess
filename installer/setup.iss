; JiangDing Windows installer — 中文安装向导
; 内容：游戏服务器 server / shared / public / package.json + 桌面窗口 + WebView2 DLL + Node.js v22 离线运行时
; 桌面窗口（desktop\{#MyAppExeName}）会自行用随包的 nodejs\node.exe 启动本地服务器；
; start-game.bat 保留为浏览器模式的兜底启动脚本。

#define MyAppName "僵顶之战"
#define MyAppNameEn "Lawn of Legends"
#define MyAppVersion "1.7.0"
#define MyAppPublisher "天晓"
#define MyAppExeName "僵顶之战桌面版.exe"
#define RootDir RemoveBackslashUnlessRoot(ExtractFilePath(RemoveBackslashUnlessRoot(SourcePath)))

[Setup]
AppId={{7A4C8E52-3B1F-4D6A-9E88-C5F2A1837D01}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\JiangDing
DisableDirPage=no
DisableWelcomePage=no
DisableReadyPage=no
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
OutputDir={#RootDir}\release
OutputBaseFilename=僵顶之战-Setup-v{#MyAppVersion}
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
PrivilegesRequired=lowest
UninstallDisplayIcon={app}\desktop\{#MyAppExeName}
SetupIconFile={#RootDir}\desktop\icon.ico
WizardImageFile={#RootDir}\installer\wizard.bmp
WizardSmallImageFile={#RootDir}\installer\wizard-small.bmp

; ——— 中文向导文本（%n = 换行） ———
[Messages]
SetupAppTitle={#MyAppName} 安装程序
SetupWindowTitle=安装 %1
UninstallAppTitle=卸载
; 欢迎页
WelcomeLabel1=欢迎安装 {#MyAppName}
WelcomeLabel2=这是「{#MyAppName}」的安装向导，将引导您完成安装。%n%n继续之前，建议您先关闭其他正在运行的程序。
; 选择安装位置
WizardSelectDir=选择安装位置
SelectDirDesc=要把 {#MyAppName} 安装到哪里？
SelectDirLabel3=安装程序将把 {#MyAppName} 安装到以下文件夹。
SelectDirBrowseLabel=点击“下一步”继续；如需更换文件夹，请点击“浏览”。
DiskSpaceGBLabel=至少需要 [gb] GB 可用磁盘空间。
DiskSpaceMBLabel=至少需要 [mb] MB 可用磁盘空间。
; 附加任务
WizardSelectTasks=选择附加任务
SelectTasksDesc=安装过程中要执行哪些附加任务？
SelectTasksLabel2=请选择安装程序要执行的附加任务，然后点击“下一步”。
; 准备安装
WizardReady=准备安装
ReadyLabel1=安装程序已准备好安装 {#MyAppName}。
ReadyLabel2a=点击“安装”开始安装；如需检查或修改设置，请点击“返回”。
ReadyMemoDir=安装位置：
ReadyMemoTasks=附加任务：
ReadyMemoGroup=开始菜单文件夹：
WizardPreparing=准备安装
PreparingDesc=安装程序正在准备安装 {#MyAppName}。
; 安装进度
WizardInstalling=正在安装
InstallingLabel=正在安装 {#MyAppName}，请稍候……
StatusCreateDirs=正在创建目录……
StatusExtractFiles=正在解压文件……
StatusCreateIcons=正在创建快捷方式……
StatusCreateRegistryEntries=正在写入注册表……
StatusSavingUninstall=正在保存卸载信息……
StatusRunProgram=正在完成安装……
StatusClosingApplications=正在关闭应用程序……
; 完成页
FinishedHeadingLabel={#MyAppName} 安装完成
FinishedLabelNoIcons={#MyAppName} 已成功安装到您的计算机。
FinishedLabel={#MyAppName} 已成功安装到您的计算机。%n%n现在可以直接启动游戏，或通过桌面快捷方式启动。
ClickFinish=点击“完成”退出安装程序。
ClickNext=点击“下一步”继续，或点击“取消”退出安装程序。
; 按钮
ButtonBack=< 返回(&B)
ButtonNext=下一步(&N) >
ButtonInstall=安装(&I)
ButtonFinish=完成(&F)
ButtonCancel=取消
ButtonBrowse=浏览(&B)...
ButtonWizardBrowse=浏览(&R)...
; 退出确认
ExitSetupTitle=退出安装
ExitSetupMessage=安装尚未完成。如果现在退出，{#MyAppName} 将不会被安装。%n%n您可以稍后重新运行安装程序完成安装。%n%n要退出安装吗？
; 卸载
ConfirmUninstall=确定要完全移除 {#MyAppName} 及其所有组件吗？
UninstallStatusLabel=正在从您的计算机中移除 {#MyAppName}，请稍候。
UninstalledAll={#MyAppName} 已从您的计算机中移除。

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; Flags: checkedonce

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\desktop\{#MyAppExeName}"; WorkingDir: "{app}\desktop"
Name: "{group}\{#MyAppName}（浏览器模式）"; Filename: "{app}\start-game.bat"; WorkingDir: "{app}"
Name: "{group}\卸载 {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\desktop\{#MyAppExeName}"; WorkingDir: "{app}\desktop"; Tasks: desktopicon

[Files]
Source: "{#RootDir}\package.json"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#RootDir}\server\*"; DestDir: "{app}\server"; Flags: recursesubdirs createallsubdirs
Source: "{#RootDir}\shared\*"; DestDir: "{app}\shared"; Flags: recursesubdirs createallsubdirs
Source: "{#RootDir}\public\*"; DestDir: "{app}\public"; Flags: recursesubdirs createallsubdirs
Source: "{#RootDir}\release\desktop\*"; DestDir: "{app}\desktop"; Excludes: ".jiangding-data"; Flags: recursesubdirs createallsubdirs
Source: "{#RootDir}\installer\nodejs\node.exe"; DestDir: "{app}\nodejs"; Flags: ignoreversion
Source: "{#RootDir}\installer\start-game.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#RootDir}\README.md"; DestDir: "{app}"; Flags: ignoreversion

[Run]
Filename: "{app}\desktop\{#MyAppExeName}"; Description: "启动 {#MyAppName}"; WorkingDir: "{app}\desktop"; Flags: nowait postinstall skipifsilent unchecked

[UninstallDelete]
Type: filesandordirs; Name: "{app}\desktop\.jiangding-data"
Type: filesandordirs; Name: "{app}\nodejs"
