# 构建「僵顶之战」Android APK（无 Gradle，直接使用 aapt2/d8/apksigner）
# 用法：pwsh -File android/build-apk.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$sdk = Join-Path $PSScriptRoot 'sdk'
$buildTools = Join-Path $sdk 'build-tools\35.0.0'
$androidJar = Join-Path $sdk 'platforms\android-35\android.jar'
$aapt2 = Join-Path $buildTools 'aapt2.exe'
$d8 = Join-Path $buildTools 'd8.bat'
$zipalign = Join-Path $buildTools 'zipalign.exe'
$apksigner = Join-Path $buildTools 'apksigner.bat'
$javaHome = Split-Path (Split-Path (Get-Command java).Source)
$javac = Join-Path $javaHome 'bin\javac.exe'
$jar = Join-Path $javaHome 'bin\jar.exe'
$keytool = Join-Path $javaHome 'bin\keytool.exe'

foreach ($required in @($aapt2, $d8, $zipalign, $apksigner, $androidJar, $javac, $jar, $keytool)) {
  if (-not (Test-Path $required)) { throw "缺少构建工具：$required" }
}

$app = Join-Path $PSScriptRoot 'app\src\main'
$build = Join-Path $PSScriptRoot 'build'
$release = Join-Path $root 'release'
$keystoreDir = Join-Path $PSScriptRoot 'keystore'
$keystore = Join-Path $keystoreDir 'jiangding-release.jks'
$storePass = 'jiangding-2026'
$keyPass = 'jiangding-2026'
$alias = 'jiangding'
$version = '1.6.2'

New-Item -ItemType Directory -Force -Path $build, $release, $keystoreDir | Out-Null
$compiled = Join-Path $build 'compiled-res.zip'
$baseApk = Join-Path $build 'base.apk'
$alignedApk = Join-Path $build 'aligned.apk'
$finalApk = Join-Path $release "僵顶之战-Android-v$version.apk"
$asciiApk = Join-Path $release "jiangding-android-v$version.apk"
$classes = Join-Path $build 'classes'
$dex = Join-Path $build 'dex'
$gen = Join-Path $build 'gen'

Remove-Item -Recurse -Force $build -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $build, $classes, $dex, $gen | Out-Null

Write-Host '[1/7] 编译 Android 资源…'
& $aapt2 compile --dir (Join-Path $app 'res') -o $compiled
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile 失败' }

Write-Host '[2/7] 链接 APK 资源与 assets…'
& $aapt2 link -o $baseApk -I $androidJar --manifest (Join-Path $app 'AndroidManifest.xml') -R $compiled --java $gen --auto-add-overlay -A (Join-Path $app 'assets') --min-sdk-version 23 --target-sdk-version 35
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link 失败' }

Write-Host '[3/7] 编译 Java…'
$javaFiles = @(Get-ChildItem -Recurse -Filter *.java (Join-Path $app 'java')) + @(Get-ChildItem -Recurse -Filter *.java $gen)
& $javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -classpath $androidJar -d $classes $javaFiles.FullName
if ($LASTEXITCODE -ne 0) { throw 'javac 失败' }

Write-Host '[4/7] 转换为 DEX…'
& $d8 --release --lib $androidJar --output $dex (Get-ChildItem -Recurse -Filter *.class $classes | ForEach-Object FullName)
if ($LASTEXITCODE -ne 0) { throw 'd8 失败' }

Write-Host '[5/7] 写入 classes.dex…'
& $jar uf $baseApk -C $dex classes.dex
if ($LASTEXITCODE -ne 0) { throw '写入 classes.dex 失败' }

Write-Host '[6/7] 对齐与签名…'
& $zipalign -f 4 $baseApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw 'zipalign 失败' }
if (-not (Test-Path $keystore)) {
  & $keytool -genkeypair -keystore $keystore -storepass $storePass -keypass $keyPass -alias $alias -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=JiangDing, OU=Lawn, O=JiangDing, L=Shanghai, ST=Shanghai, C=CN'
  if ($LASTEXITCODE -ne 0) { throw '生成签名证书失败' }
}
& $apksigner sign --ks $keystore --ks-key-alias $alias --ks-pass "pass:$storePass" --key-pass "pass:$keyPass" --out $finalApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw 'apksigner 签名失败' }
Copy-Item $finalApk $asciiApk -Force

Write-Host '[7/7] 校验…'
& $apksigner verify --verbose --print-certs $finalApk
& $aapt2 dump badging $finalApk | Select-Object -First 8

$size = [math]::Round((Get-Item $finalApk).Length / 1MB, 2)
Write-Host "`n完成：$finalApk ($size MB)" -ForegroundColor Green
Write-Host "副本：$asciiApk"
