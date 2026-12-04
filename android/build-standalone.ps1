# Build the standalone Android APK with embedded Node.js Mobile runtime.
# Output: release/僵顶之战-Android-Offline-v1.7.0.apk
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
$version = '1.7.0'
$app = Join-Path $PSScriptRoot 'app\src\main'
$build = Join-Path $PSScriptRoot 'build-standalone'
$release = Join-Path $root 'release'
$keystoreDir = Join-Path $PSScriptRoot 'keystore'
$keystore = Join-Path $keystoreDir 'jiangding-release.jks'
$storePass = 'jiangding-2026'
$keyPass = 'jiangding-2026'
$alias = 'jiangding'
$baseApk = Join-Path $build 'base.apk'
$alignedApk = Join-Path $build 'aligned.apk'
$zhPrefix = "$([char]0x50F5)$([char]0x9876)$([char]0x4E4B)$([char]0x6218)"
$finalApk = Join-Path $release ($zhPrefix + "-Android-Offline-v$version.apk")
$asciiApk = Join-Path $release "jiangding-android-offline-v$version.apk"
$classes = Join-Path $build 'classes'
$dex = Join-Path $build 'dex'
$gen = Join-Path $build 'gen'
$compiled = Join-Path $build 'compiled-res.zip'
$assetsStage = Join-Path $build 'assets'
$nativeStage = Join-Path $build 'native'
$jniLibs = Join-Path $app 'jniLibs'

foreach ($required in @($aapt2, $d8, $zipalign, $apksigner, $androidJar, $javac, $jar, $keytool)) {
  if (-not (Test-Path $required)) { throw "Missing Android build tool: $required" }
}
foreach ($abi in @('arm64-v8a', 'armeabi-v7a')) {
  foreach ($name in @('libnode.so', 'libnodebridge.so', 'libc++_shared.so')) {
    $path = Join-Path $jniLibs "$abi\$name"
    if (-not (Test-Path $path)) { throw "Missing native library: $path. Run the Node bridge build first." }
  }
}

Remove-Item -Recurse -Force $build -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $build, $classes, $dex, $gen, $assetsStage, $nativeStage | Out-Null
New-Item -ItemType Directory -Force -Path $release, $keystoreDir | Out-Null

Write-Host '[1/9] Staging web and Node app assets...'
Copy-Item (Join-Path $app 'assets\*') $assetsStage -Recurse -Force
$nodeApp = Join-Path $assetsStage 'nodeapp'
New-Item -ItemType Directory -Force -Path $nodeApp | Out-Null
Copy-Item (Join-Path $root 'package.json') $nodeApp -Force
foreach ($dir in @('server', 'shared', 'public')) {
  Copy-Item (Join-Path $root $dir) (Join-Path $nodeApp $dir) -Recurse -Force
}
New-Item -ItemType Directory -Force -Path (Join-Path $nodeApp 'node_modules') | Out-Null
Set-Content -Path (Join-Path $nodeApp 'node_modules\.keep') -Value '' -Encoding ASCII

Write-Host '[2/9] Compiling Android resources...'
& $aapt2 compile --dir (Join-Path $app 'res') -o $compiled
if ($LASTEXITCODE -ne 0) { throw 'aapt2 compile failed' }

Write-Host '[3/9] Linking APK resources, assets and manifest...'
& $aapt2 link -o $baseApk -I $androidJar --manifest (Join-Path $app 'AndroidManifest.xml') -R $compiled --java $gen --auto-add-overlay -A $assetsStage --min-sdk-version 24 --target-sdk-version 35
if ($LASTEXITCODE -ne 0) { throw 'aapt2 link failed' }

Write-Host '[4/9] Compiling Java...'
$javaFiles = @(
  (Join-Path $app 'java\com\jiangding\lawn\MainActivity.java'),
  (Join-Path $app 'java\com\jiangding\lawn\NodeRunner.java')
) + @(Get-ChildItem -Recurse -Filter *.java $gen | ForEach-Object { $_.FullName })
& $javac -encoding UTF-8 -source 8 -target 8 -Xlint:-options -classpath $androidJar -d $classes $javaFiles
if ($LASTEXITCODE -ne 0) { throw 'javac failed' }
if (-not (Test-Path (Join-Path $classes 'com\jiangding\lawn\MainActivity.class'))) { throw 'MainActivity.class was not generated' }
if (-not (Test-Path (Join-Path $classes 'com\jiangding\lawn\NodeRunner.class'))) { throw 'NodeRunner.class was not generated' }

Write-Host '[5/9] Building DEX...'
& $d8 --release --lib $androidJar --output $dex (Get-ChildItem -Recurse -Filter *.class $classes | ForEach-Object FullName)
if ($LASTEXITCODE -ne 0) { throw 'd8 failed' }
& $jar uf $baseApk -C $dex classes.dex
if ($LASTEXITCODE -ne 0) { throw 'classes.dex packaging failed' }

Write-Host '[6/9] Adding Node.js native libraries...'
foreach ($abi in @('arm64-v8a', 'armeabi-v7a')) {
  $abiDir = Join-Path $nativeStage "lib\$abi"
  New-Item -ItemType Directory -Force -Path $abiDir | Out-Null
  Copy-Item (Join-Path $jniLibs "$abi\libnode.so") $abiDir -Force
  Copy-Item (Join-Path $jniLibs "$abi\libnodebridge.so") $abiDir -Force
  Copy-Item (Join-Path $jniLibs "$abi\libc++_shared.so") $abiDir -Force
}
& $jar uf $baseApk -C $nativeStage lib
if ($LASTEXITCODE -ne 0) { throw 'native library packaging failed' }

Write-Host '[7/9] Aligning and signing...'
& $zipalign -f 4 $baseApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw 'zipalign failed' }
if (-not (Test-Path $keystore)) {
  & $keytool -genkeypair -keystore $keystore -storepass $storePass -keypass $keyPass -alias $alias -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=JiangDing, OU=Lawn, O=JiangDing, L=Shanghai, ST=Shanghai, C=CN'
  if ($LASTEXITCODE -ne 0) { throw 'keystore generation failed' }
}
& $apksigner sign --ks $keystore --ks-key-alias $alias --ks-pass "pass:$storePass" --key-pass "pass:$keyPass" --out $finalApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw 'apksigner sign failed' }
Copy-Item $finalApk $asciiApk -Force

Write-Host '[8/9] Verifying signature...'
& $apksigner verify --verbose --print-certs $finalApk

Write-Host '[9/9] Verifying APK contents...'
& $aapt2 dump badging $finalApk | Select-Object -First 8
& $jar tf $finalApk | Select-String '^lib/(arm64-v8a|armeabi-v7a)/(libnode|libnodebridge|libc\+\+_shared)' | Select-Object -First 10
& $jar tf $finalApk | Select-String '^assets/nodeapp/(server/index.js|shared/data.js|public/index.html|package.json)$' | Select-Object -First 10

$size = [math]::Round((Get-Item $finalApk).Length / 1MB, 2)
Write-Host "`nDone: $finalApk ($size MB)" -ForegroundColor Green
Write-Host "Copy: $asciiApk"

exit 0
