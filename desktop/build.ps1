param(
  [switch]$DebugBuild
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$desktop = $PSScriptRoot
$sdk = Join-Path $desktop 'sdk'
$bin = Join-Path $desktop 'bin'
$out = Join-Path $bin 'JiangDingDesktop.exe'
if (!(Test-Path $sdk)) { throw "Missing WebView2 SDK files in $sdk" }
New-Item -ItemType Directory -Force -Path $bin | Out-Null

$cscCandidates = @(
  'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe',
  'C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe'
)
$csc = $cscCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (!$csc) { throw 'csc.exe not found (.NET Framework 4.x required)' }

$refs = @(
  'System.dll',
  'System.Core.dll',
  'System.Drawing.dll',
  'System.Windows.Forms.dll',
  'System.Net.Http.dll',
  'System.Web.Extensions.dll',
  (Join-Path $sdk 'Microsoft.Web.WebView2.Core.dll'),
  (Join-Path $sdk 'Microsoft.Web.WebView2.WinForms.dll')
)
$refArgs = $refs | ForEach-Object { '/reference:' + $_ }

$args = @(
  '/nologo',
  '/target:winexe',
  '/platform:x64',
  '/optimize+',
  '/debug-',
  ('/win32manifest:' + (Join-Path $desktop 'app.manifest')),
  ('/out:' + $out)
) + $refArgs + @((Join-Path $desktop 'JiangDingDesktop.cs'))

$icon = Join-Path $desktop 'icon.ico'
if (Test-Path $icon) { $args += ('/win32icon:' + $icon) }

& $csc $args
if ($LASTEXITCODE -ne 0) { throw 'C# build failed' }

Copy-Item (Join-Path $sdk 'Microsoft.Web.WebView2.Core.dll') $bin -Force
Copy-Item (Join-Path $sdk 'Microsoft.Web.WebView2.WinForms.dll') $bin -Force
Copy-Item (Join-Path $sdk 'WebView2Loader.dll') $bin -Force

$release = Join-Path $root 'release'
$desktopRelease = Join-Path $release 'desktop'
New-Item -ItemType Directory -Force -Path $release | Out-Null
New-Item -ItemType Directory -Force -Path $desktopRelease | Out-Null
# Use Unicode code points for the Chinese launcher name so Windows PowerShell 5
# reads this build script correctly regardless of file encoding.
$zhName = [string]::Concat([char]0x50F5, [char]0x9876, [char]0x4E4B, [char]0x6218, [char]0x684C, [char]0x9762, [char]0x7248) + '.exe'
Copy-Item $out (Join-Path $desktopRelease 'JiangDingDesktop.exe') -Force
Copy-Item $out (Join-Path $desktopRelease $zhName) -Force
Copy-Item (Join-Path $sdk 'Microsoft.Web.WebView2.Core.dll') $desktopRelease -Force
Copy-Item (Join-Path $sdk 'Microsoft.Web.WebView2.WinForms.dll') $desktopRelease -Force
Copy-Item (Join-Path $sdk 'WebView2Loader.dll') $desktopRelease -Force

Write-Output ("Built: " + $out)
Write-Output ("Desktop release: " + (Join-Path $desktopRelease 'JiangDingDesktop.exe'))
Write-Output ("Chinese launcher: " + (Join-Path $desktopRelease $zhName))
