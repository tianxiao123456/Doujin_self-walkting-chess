package com.jiangding.lawn;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.net.DhcpInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * 僵顶之战 Android 客户端。
 * WebView 外壳：启动页负责填写/自动发现服务器地址，进入后加载局域网游戏页面。
 * 目标 API 35，最低 API 23，横屏 + 沉浸式全屏。
 */
public class MainActivity extends Activity {
    private static final String PREFS = "jiangding_android";
    private static final String KEY_SERVER = "server_url";
    private static final String KEY_NODE_ASSET_VERSION = "node_asset_version";
    private static final String LAUNCHER = "file:///android_asset/launcher.html";
    private static final String LOCAL_URL = "http://127.0.0.1:3000/";
    private static final String NODE_ASSET_VERSION = "1.7.0";
    private static final String VERSION = "1.7.0";
    private static final int DISCOVERY_PORT = 47821;

    private WebView webView;
    private FrameLayout rootLayout;
    private LinearLayout loadingOverlay;
    private TextView loadingText;
    private SharedPreferences prefs;
    private long lastBackAt = 0L;
    private boolean launcherShowing = true;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        setupImmersiveMode();

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.rgb(4, 11, 7));
        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(4, 11, 7));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setLongClickable(false);
        webView.setOnLongClickListener(v -> true);
        configureWebView();
        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        buildLoadingOverlay();
        setContentView(rootLayout);

        startLocalServer();
    }

    private void configureWebView() {
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        s.setUserAgentString(s.getUserAgentString() + " JiangDingAndroid/" + VERSION);

        webView.addJavascriptInterface(new AndroidBridge(), "Android");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                return !(url.startsWith("http://") || url.startsWith("https://")
                        || url.startsWith("file:///android_asset/"));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                hideLoading();
                launcherShowing = url.startsWith(LAUNCHER);
                if (url.startsWith(LOCAL_URL) && webView != null) {
                    webView.evaluateJavascript(
                            "document.body.classList.add('android-standalone');" +
                                    "document.documentElement.classList.add('android-standalone');",
                            null);
                }
                if (!launcherShowing && (url.startsWith("http://") || url.startsWith("https://"))) {
                    String normalized = normalizeServer(url);
                    if (normalized != null) prefs.edit().putString(KEY_SERVER, normalized).apply();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (!request.isForMainFrame()) return;
                String current = view.getUrl() == null ? "" : view.getUrl();
                if (current.startsWith(LAUNCHER)) return;
                String detail = error.getDescription() == null ? "无法连接服务器" : error.getDescription().toString();
                showLauncher(detail);
            }
        });
    }

    private void startLocalServer() {
        launcherShowing = false;
        showLoading("正在启动离线草坪…");
        new Thread(() -> {
            try {
                installNodeApp();
                if (!NodeRunner.startIfNeeded(MainActivity.this)) {
                    throw new IOException("Node 运行库未找到");
                }
                if (!waitForLocalServer(30000)) {
                    throw new IOException("本地服务启动超时");
                }
                mainHandler.post(() -> {
                    showLoading("正在加载棋盘…");
                    webView.loadUrl(LOCAL_URL);
                });
            } catch (Throwable error) {
                error.printStackTrace();
                final String message = error.getMessage() == null ? error.getClass().getSimpleName() : error.getMessage();
                mainHandler.post(() -> showLauncher("离线引擎启动失败：" + message));
            }
        }, "local-bootstrap").start();
    }

    private void installNodeApp() throws IOException {
        File target = new File(getFilesDir(), "nodeapp");
        File marker = new File(target, ".asset-version");
        File script = new File(target, "server/index.js");
        if (script.isFile() && NODE_ASSET_VERSION.equals(prefs.getString(KEY_NODE_ASSET_VERSION, ""))) {
            return;
        }
        deleteRecursive(target);
        if (!target.mkdirs()) throw new IOException("无法创建本地游戏目录");
        copyAssetDir("nodeapp", target);
        if (!script.isFile()) throw new IOException("离线游戏文件不完整");
        prefs.edit().putString(KEY_NODE_ASSET_VERSION, NODE_ASSET_VERSION).apply();
        if (!marker.isFile()) {
            // marker 仅用于可读性，版本以 SharedPreferences 为准。
            //noinspection ResultOfMethodCallIgnored
            marker.createNewFile();
        }
    }

    private void copyAssetDir(String assetPath, File target) throws IOException {
        AssetManager assets = getAssets();
        String[] children = assets.list(assetPath);
        if (children == null) children = new String[0];
        if (!target.exists() && !target.mkdirs()) throw new IOException("无法创建资源目录");
        for (String child : children) {
            String childPath = assetPath + "/" + child;
            File childTarget = new File(target, child);
            String[] grandChildren = assets.list(childPath);
            if (grandChildren == null || grandChildren.length == 0) {
                File parent = childTarget.getParentFile();
                if (parent != null && !parent.exists() && !parent.mkdirs()) {
                    throw new IOException("无法创建资源父目录");
                }
                try (InputStream input = assets.open(childPath);
                     FileOutputStream output = new FileOutputStream(childTarget)) {
                    byte[] buffer = new byte[32768];
                    int read;
                    while ((read = input.read(buffer)) != -1) {
                        output.write(buffer, 0, read);
                    }
                }
            } else {
                copyAssetDir(childPath, childTarget);
            }
        }
    }

    private void deleteRecursive(File file) {
        if (file == null || !file.exists()) return;
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) deleteRecursive(child);
            }
        }
        //noinspection ResultOfMethodCallIgnored
        file.delete();
    }

    private boolean waitForLocalServer(long timeoutMs) {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            if (isLocalServerReady()) return true;
            try {
                Thread.sleep(250);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
                return false;
            }
        }
        return false;
    }

    private boolean isLocalServerReady() {
        HttpURLConnection connection = null;
        try {
            URL url = new URL("http://127.0.0.1:3000/api/health");
            connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(800);
            connection.setReadTimeout(1000);
            connection.setUseCaches(false);
            int code = connection.getResponseCode();
            if (code < 200 || code >= 300) return false;
            try (InputStream input = connection.getInputStream()) {
                byte[] buffer = new byte[256];
                int read = input.read(buffer);
                if (read <= 0) return false;
                String body = new String(buffer, 0, read, StandardCharsets.UTF_8);
                return body.contains("\"ok\":true");
            }
        } catch (Exception ignored) {
            return false;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void buildLoadingOverlay() {
        loadingOverlay = new LinearLayout(this);
        loadingOverlay.setOrientation(LinearLayout.VERTICAL);
        loadingOverlay.setGravity(Gravity.CENTER);
        loadingOverlay.setBackgroundColor(Color.rgb(4, 11, 7));
        loadingOverlay.setClickable(true);

        TextView title = new TextView(this);
        title.setText("僵顶之战");
        title.setTextColor(Color.rgb(238, 244, 228));
        title.setTextSize(30);
        title.setGravity(Gravity.CENTER);
        title.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);

        TextView sub = new TextView(this);
        sub.setText("LAWN OF LEGENDS");
        sub.setTextColor(Color.rgb(203, 174, 105));
        sub.setTextSize(10);
        sub.setLetterSpacing(0.18f);
        sub.setGravity(Gravity.CENTER);

        ProgressBar bar = new ProgressBar(this, null, android.R.attr.progressBarStyleSmall);
        LinearLayout.LayoutParams barParams = new LinearLayout.LayoutParams(dp(28), dp(28));
        barParams.topMargin = dp(22);

        loadingText = new TextView(this);
        loadingText.setText("正在连接草坪…");
        loadingText.setTextColor(Color.rgb(157, 176, 145));
        loadingText.setTextSize(11);
        loadingText.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams textParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        textParams.topMargin = dp(10);

        loadingOverlay.addView(title);
        loadingOverlay.addView(sub);
        loadingOverlay.addView(bar, barParams);
        loadingOverlay.addView(loadingText, textParams);
        rootLayout.addView(loadingOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void showLoading(String message) {
        if (loadingOverlay == null) return;
        loadingText.setText(message == null || message.isEmpty() ? "正在连接草坪…" : message);
        loadingOverlay.setVisibility(View.VISIBLE);
        loadingOverlay.bringToFront();
    }

    private void hideLoading() {
        if (loadingOverlay != null) loadingOverlay.setVisibility(View.GONE);
    }

    private void loadServer(String raw) {
        String normalized = normalizeServer(raw);
        if (normalized == null) {
            showLauncher("服务器地址格式不正确");
            return;
        }
        prefs.edit().putString(KEY_SERVER, normalized).apply();
        launcherShowing = false;
        showLoading("正在连接 " + normalized.replace("http://", "").replace("https://", ""));
        webView.loadUrl(normalized);
    }

    private void showLauncher(String error) {
        launcherShowing = true;
        String url = LAUNCHER;
        if (error != null && !error.isEmpty()) {
            url += "?error=" + android.net.Uri.encode(error);
        }
        showLoading("正在打开草坪入口…");
        webView.loadUrl(url);
    }

    /**
     * 接受 IP、IP:端口、http(s) 地址。默认端口 3000，只保留服务器根地址。
     */
    private String normalizeServer(String raw) {
        if (raw == null) return null;
        String value = raw.trim();
        if (value.isEmpty()) return null;
        if (!value.startsWith("http://") && !value.startsWith("https://")) {
            value = "http://" + value;
        }
        try {
            URL url = new URL(value);
            String protocol = url.getProtocol();
            if (!protocol.equals("http") && !protocol.equals("https")) return null;
            String host = url.getHost();
            if (host == null || host.isEmpty()) return null;
            int port = url.getPort();
            if (port < 0) port = 3000;
            if (port < 1 || port > 65535) return null;
            return protocol + "://" + host + ":" + port;
        } catch (Exception ignored) {
            return null;
        }
    }

    private void setupImmersiveMode() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.hide(WindowInsets.Type.systemBars());
                controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams attrs = getWindow().getAttributes();
            attrs.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(attrs);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) setupImmersiveMode();
    }

    @Override
    public void onBackPressed() {
        String current = webView == null || webView.getUrl() == null ? "" : webView.getUrl();
        if (current.startsWith(LOCAL_URL)) {
            long now = System.currentTimeMillis();
            if (now - lastBackAt < 2200) {
                finishAffinity();
            } else {
                lastBackAt = now;
                Toast.makeText(this, "再按一次退出僵顶之战", Toast.LENGTH_SHORT).show();
            }
            return;
        }
        if (launcherShowing) {
            long now = System.currentTimeMillis();
            if (now - lastBackAt < 2200) {
                finishAffinity();
            } else {
                lastBackAt = now;
                Toast.makeText(this, "再按一次退出僵顶之战", Toast.LENGTH_SHORT).show();
            }
            return;
        }
        showLauncher("");
        Toast.makeText(this, "已返回服务器入口，对局仍在服务器进行", Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
        setupImmersiveMode();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        if (isFinishing()) {
            try {
                android.os.Process.killProcess(android.os.Process.myPid());
            } catch (Throwable ignored) {
                // 进程退出由系统接管。
            }
        }
        super.onDestroy();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    public class AndroidBridge {
        @JavascriptInterface
        public String getSavedServer() {
            return prefs.getString(KEY_SERVER, "");
        }

        @JavascriptInterface
        public String getVersion() {
            return VERSION;
        }

        @JavascriptInterface
        public void connect(String raw) {
            mainHandler.post(() -> loadServer(raw));
        }

        @JavascriptInterface
        public void discover() {
            new Thread(MainActivity.this::runDiscovery, "jiangding-lan-discovery").start();
        }

        @JavascriptInterface
        public void openLauncher() {
            mainHandler.post(() -> showLauncher(""));
        }

        @JavascriptInterface
        public void toast(String message) {
            mainHandler.post(() -> Toast.makeText(MainActivity.this, message, Toast.LENGTH_SHORT).show());
        }
    }

    /**
     * 向 47821 发送 UDP 查询，收集局域网内服务器回复。
     * 结果通过 window.onServers(JSON 字符串) 返回启动页。
     */
    private void runDiscovery() {
        JSONArray results = new JSONArray();
        Map<String, JSONObject> unique = new LinkedHashMap<>();
        DatagramSocket socket = null;
        try {
            socket = new DatagramSocket();
            socket.setBroadcast(true);
            socket.setSoTimeout(450);

            String query = "{\"magic\":\"jiangding-lan-v1\",\"type\":\"query\",\"instanceId\":\"android-"
                    + UUID.randomUUID() + "\",\"httpPort\":3000,\"game\":\"僵顶之战\"}";
            byte[] payload = query.getBytes(StandardCharsets.UTF_8);
            for (String address : discoveryTargets()) {
                try {
                    socket.send(new DatagramPacket(payload, payload.length,
                            InetAddress.getByName(address), DISCOVERY_PORT));
                } catch (Exception ignored) {
                    // 某些网络接口不允许广播，继续尝试其他地址。
                }
            }

            long deadline = System.currentTimeMillis() + 3200;
            byte[] buffer = new byte[8192];
            while (System.currentTimeMillis() < deadline) {
                try {
                    DatagramPacket packet = new DatagramPacket(buffer, buffer.length);
                    socket.receive(packet);
                    String text = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8);
                    JSONObject beacon = new JSONObject(text);
                    if (!"jiangding-lan-v1".equals(beacon.optString("magic"))) continue;
                    if (!"beacon".equals(beacon.optString("type"))) continue;
                    int port = beacon.optInt("httpPort", 3000);
                    String host = packet.getAddress().getHostAddress();
                    String url = "http://" + host + ":" + port;
                    if (unique.containsKey(url)) continue;
                    JSONObject entry = new JSONObject();
                    entry.put("url", url);
                    entry.put("host", host);
                    entry.put("port", port);
                    entry.put("name", beacon.optString("game", "僵顶之战"));
                    entry.put("hostName", beacon.optString("host", ""));
                    entry.put("rooms", beacon.optJSONArray("rooms") == null ? 0 : beacon.optJSONArray("rooms").length());
                    unique.put(url, entry);
                    results.put(entry);
                } catch (SocketTimeoutException ignored) {
                    // 继续等待。
                } catch (Exception ignored) {
                    // 忽略单条坏包。
                }
            }
        } catch (Exception ignored) {
            // 返回空列表，启动页仍可手动输入。
        } finally {
            if (socket != null) socket.close();
        }

        String json = results.toString();
        mainHandler.post(() -> {
            if (webView == null) return;
            String script = "window.onServers && window.onServers(" + JSONObject.quote(json) + ")";
            webView.evaluateJavascript(script, null);
        });
    }

    private String[] discoveryTargets() {
        java.util.LinkedHashSet<String> targets = new java.util.LinkedHashSet<>();
        targets.add("255.255.255.255");
        try {
            WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wifi != null) {
                DhcpInfo info = wifi.getDhcpInfo();
                if (info != null && info.ipAddress != 0 && info.netmask != 0) {
                    int broadcast = (info.ipAddress & info.netmask) | ~info.netmask;
                    targets.add(ipv4(broadcast));
                }
            }
        } catch (Exception ignored) {
            // 只使用全局广播。
        }
        return targets.toArray(new String[0]);
    }

    private String ipv4(int value) {
        return (value & 0xFF) + "." + ((value >> 8) & 0xFF) + "."
                + ((value >> 16) & 0xFF) + "." + ((value >> 24) & 0xFF);
    }
}
