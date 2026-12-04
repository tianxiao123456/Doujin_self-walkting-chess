# 僵顶之战 · Android 离线版

这是一款**可以脱离电脑独立运行**的 Android APK：APK 内嵌 Node.js Mobile 运行时、`server / shared / public` 全套游戏数据与 WebView 界面。启动时应用会把资源解压到应用私有目录，在本机运行 `http://127.0.0.1:3000`，然后加载游戏。

## 安装

当前离线版输出：

```
release/僵顶之战-Android-Offline-v1.7.0.apk
release/jiangding-android-offline-v1.7.0.apk
```

把 APK 发送到 Android 手机，允许“安装未知来源应用”后安装。首次启动会解压约 1.1 MB 的网页/服务端资源并启动 Native Node，耗时取决于手机存储速度。

要求：

- Android 7.0+（API 24）
- arm64-v8a 或 armeabi-v7a
- 不再需要电脑、Wi-Fi 或局域网服务器

## 进入游戏

打开「僵顶之战」后，应用会自动启动本机 Node 服务并加载离线草坪，直接进入标题页。离线版默认隐藏“局域网联机 / 填入 IP”入口，保留：

- 人机对战
- 关卡模式 · 草坪书架
- 图鉴、设置、教程

第一次启动如果看到“离线引擎启动失败”，通常表示设备 ABI 不在支持列表；请把 `adb logcat` 中 `JiangDingNode` 标签的日志反馈出来。

## 旧版 LAN 客户端

旧版仍保留在 release 中，作为对照：

```
release/僵顶之战-Android-v1.6.2.apk
release/jiangding-android-v1.6.2.apk
```

旧版 APK 只有 WebView 外壳，需要电脑运行 `server/index.js`；进入方式同为局域网扫描或手动输入 `IP:3000`。新版源码和 `build-standalone.ps1` 已改为离线版。

## 手机操作

- APK 固定为**横屏沉浸式**，隐藏状态栏与导航栏，屏幕常亮。
- 布局按《金铲铲之战》手机横屏的阅读顺序重排：
  - 顶部：阶段、倒计时、设置/声音/离开
  - 左侧：羁绊状态
  - 中央：己方 4 行棋盘
  - 右侧：8 人排行
  - 底部：经济/操作、备战席、商店、准备按钮
- 点击弈子打开右侧资料抽屉；点击商店购买；点击备战席弈子后再点棋盘空格即可上阵。
- 装备/拆卸器/复制器支持先点工具再点弈子，不依赖桌面端拖拽。
- 战斗界面压缩为顶部/底部对阵条 + 居中战场 + 底部战利品/进度条。
- 加成卡抽取保留全屏模糊、三张居中卡牌和点击即抽取。
- 离线版按两次返回退出 App，退出时同时结束本机 Node 进程。
- 离线版专用样式：安全区适配、触屏目标放大、隐藏网络入口、关闭部分高开销氛围层。

## 手机操作

- APK 固定为**横屏沉浸式**，隐藏状态栏与导航栏，屏幕常亮。
- 布局按《金铲铲之战》手机横屏的阅读顺序重排：
  - 顶部：阶段、倒计时、设置/声音/离开
  - 左侧：羁绊状态
  - 中央：己方 4 行棋盘
  - 右侧：8 人排行
  - 底部：经济/操作、备战席、商店、准备按钮
- 点击弈子打开右侧资料抽屉；点击商店购买；点击备战席弈子后再点棋盘空格即可上阵。
- 装备/拆卸器/复制器支持先点工具再点弈子，不依赖桌面端拖拽。
- 战斗界面压缩为顶部/底部对阵条 + 居中战场 + 底部战利品/进度条。
- 加成卡抽取保留全屏模糊、三张居中卡牌和点击即抽取。
- 离线版按两次返回退出 App，退出时同时结束本机 Node 进程。
- 离线版专用样式：安全区适配、触屏目标放大、隐藏网络入口、关闭部分高开销氛围层。

## 重新构建 APK

构建不依赖 Gradle，使用 Android SDK 的 `aapt2`、`javac`、`d8`、`zipalign`、`apksigner`，并把预编译的 Node.js Mobile 原生库打进 APK。

```powershell
# 项目路径含中文时，aapt2 可能无法读取资源目录；建议先 subst 一个 ASCII 盘符
subst S: "E:\僵顶之战"
powershell -NoProfile -ExecutionPolicy Bypass -File "S:\android\build-standalone.ps1"
```

脚本需要：

```
android/sdk/build-tools/35.0.0/
android/sdk/platforms/android-35/android.jar
android/app/src/main/jniLibs/arm64-v8a/
android/app/src/main/jniLibs/armeabi-v7a/
```

`jniLibs` 中需要：

- `libnode.so` — Node.js Mobile 18.20.4 预编译运行时
- `libnodebridge.so` — `node_runner.cpp` 编译出的 JNI 入口，导出 `Java_com_jiangding_lawn_NodeRunner_startNode`
- `libc++_shared.so` — NDK 的 C++ 运行库

`libnodebridge.so` 使用 Android NDK 27 编译，JNI 入口在 `android/app/src/main/cpp/node_runner.cpp`。脚本会把以下内容打进 APK：

- `assets/nodeapp/server/`
- `assets/nodeapp/shared/`
- `assets/nodeapp/public/`
- `assets/nodeapp/package.json`
- `lib/{arm64-v8a,armeabi-v7a}/libnode.so`
- `lib/{arm64-v8a,armeabi-v7a}/libnodebridge.so`
- `lib/{arm64-v8a,armeabi-v7a}/libc++_shared.so`

签名证书：

```
android/keystore/jiangding-release.jks
alias: jiangding
store/key password: jiangding-2026
```

保留该 keystore 才能覆盖安装后续版本。正式发布前建议替换为自己的证书和密码。

## 构建验证

当前离线 APK 已通过：

- `aapt2 dump badging`：包名 `com.jiangding.lawn`、versionName `1.7.0`、minSdk 24、targetSdk 35
- `apksigner verify`：v2 / v3 签名通过
- `zipalign -c -v 4`：对齐验证通过
- APK 内容：`assets/nodeapp/server/index.js`、`assets/nodeapp/public/index.html`、两套 ABI 的 `libnode.so / libnodebridge.so / libc++_shared.so`
- 安装包大小：约 34.7 MB
- SHA-256：`C29900617B45F2606DCF3C051F71A1FA7F71D4EB415D0B4F0B9098CEAC8DA00B`
- 手机尺寸布局：`test/android-ui-check.mjs` 在 844×390 视口验证离线标题、对局关卡/商店/准备按钮无横向/纵向溢出，并生成 `docs/android-offline-title.png`、`docs/android-offline-game.png`

当前构建环境没有连接 Android 真机或模拟器，因此未执行真机安装；JNI 启动链路已编译并打包，但仍需在真实 arm64/armv7 手机上做最终首次启动验证。

## 版本信息

- package：`com.jiangding.lawn`
- versionName：`1.7.0`
- versionCode：`10700`
- minSdk：24（Android 7.0）
- targetSdk：35
- 架构：Java + Android WebView + Node.js Mobile 18.20.4（arm64-v8a / armeabi-v7a）
- 主题：沉浸式横屏、深森林/黄铜配色

## 已知边界

- 当前离线版是**单机本地服务**：Node 只监听 `127.0.0.1`，不参与跨设备联机；因此离线版隐藏局域网/填 IP 入口。
- 旧版 LAN APK 仍保留在 release 中，但源码已切换为离线版启动流程。
- APK 支持 arm64-v8a / armeabi-v7a；x86 / x86_64 设备（包括部分模拟器）不在当前打包范围。
- 首次启动需要解压 Node 与 Web 资源，低端机可能多花几秒；之后启动会复用已解压目录。

