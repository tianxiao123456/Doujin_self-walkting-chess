# 重建 installer/package（便携版打包暂存目录），供压缩 zip 使用。
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File installer\stage-package.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$pkg = Join-Path $PSScriptRoot 'package'

New-Item -ItemType Directory -Force -Path $pkg | Out-Null

foreach ($name in @('server', 'shared', 'public')) {
  robocopy (Join-Path $root $name) (Join-Path $pkg $name) /MIR /NFL /NDL /NJH /NJS /NP /XD node_modules .git | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed for $name (exit $LASTEXITCODE)" }
}

robocopy (Join-Path $root 'release\desktop') (Join-Path $pkg 'desktop') /MIR /NFL /NDL /NJH /NJS /NP /XD .jiangding-data | Out-Null
if ($LASTEXITCODE -ge 8) { throw 'robocopy failed for desktop' }

if (-not (Test-Path (Join-Path $pkg 'nodejs\node.exe'))) {
  New-Item -ItemType Directory -Force -Path (Join-Path $pkg 'nodejs') | Out-Null
  Copy-Item (Join-Path $root 'installer\nodejs\node.exe') (Join-Path $pkg 'nodejs\node.exe') -Force
}

foreach ($name in @('package.json', 'README.md')) {
  Copy-Item (Join-Path $root $name) (Join-Path $pkg $name) -Force
}
Copy-Item (Join-Path $PSScriptRoot 'start-game.bat') (Join-Path $pkg 'start-game.bat') -Force
Copy-Item (Join-Path $PSScriptRoot 'install.bat') (Join-Path $pkg 'install.bat') -Force

Write-Output ("Package staged: " + $pkg)
