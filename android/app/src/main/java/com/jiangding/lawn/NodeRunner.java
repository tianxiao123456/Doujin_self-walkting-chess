package com.jiangding.lawn;

import android.content.Context;

import java.io.File;

/**
 * JNI 桥：在应用进程内启动 Node.js 移动运行时。
 * libnode.so 由 nodejs-mobile 提供，libnodebridge.so 由 android/build-apk.ps1 编译。
 */
public final class NodeRunner {
    private static volatile boolean started = false;

    static {
        System.loadLibrary("node");
        System.loadLibrary("nodebridge");
    }

    private NodeRunner() {}

    public static native int startNode(String dataDir, String scriptPath, String modulesPath);

    public static synchronized boolean startIfNeeded(Context context) {
        if (started) return true;
        String dataDir = context.getFilesDir().getAbsolutePath() + "/nodeapp";
        String script = dataDir + "/server/index.js";
        String modules = dataDir + "/node_modules";
        if (!new File(script).isFile()) return false;
        final String dataDirFinal = dataDir;
        final String scriptFinal = script;
        final String modulesFinal = modules;
        Thread thread = new Thread(() -> {
            try {
                startNode(dataDirFinal, scriptFinal, modulesFinal);
            } catch (Throwable error) {
                error.printStackTrace();
            }
        }, "JiangDing-Node");
        thread.setDaemon(false);
        thread.start();
        started = true;
        return true;
    }
}
