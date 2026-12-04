#include <jni.h>
#include <android/log.h>
#include <cstdlib>
#include <cstring>
#include <string>
#include <unistd.h>
#include "node.h"

#define LOG_TAG "JiangDingNode"
#define LOGI(...) __android_log_print(ANDROID_LOG_INFO, LOG_TAG, __VA_ARGS__)
#define LOGE(...) __android_log_print(ANDROID_LOG_ERROR, LOG_TAG, __VA_ARGS__)

static std::string fromJava(JNIEnv* env, jstring value) {
    if (!value) return std::string();
    const char* chars = env->GetStringUTFChars(value, nullptr);
    std::string result(chars ? chars : "");
    if (chars) env->ReleaseStringUTFChars(value, chars);
    return result;
}

extern "C" JNIEXPORT jint JNICALL
Java_com_jiangding_lawn_NodeRunner_startNode(
        JNIEnv* env,
        jclass /* clazz */,
        jstring dataDirValue,
        jstring scriptValue,
        jstring modulesPathValue) {
    const std::string dataDir = fromJava(env, dataDirValue);
    const std::string script = fromJava(env, scriptValue);
    const std::string modulesPath = fromJava(env, modulesPathValue);

    if (dataDir.empty() || script.empty()) {
        LOGE("Node start rejected: empty data dir or script");
        return -1;
    }

    chdir(dataDir.c_str());
    setenv("HOME", dataDir.c_str(), 1);
    setenv("TMPDIR", dataDir.c_str(), 1);
    setenv("NODE_PATH", modulesPath.c_str(), 1);
    setenv("PORT", "3000", 1);
    setenv("HOST", "127.0.0.1", 1);
    setenv("NODE_ENV", "production", 1);
    setenv("UV_THREADPOOL_SIZE", "6", 1);

    LOGI("Starting Node: %s", script.c_str());
    LOGI("Data dir: %s", dataDir.c_str());

    std::string arg0 = "node";
    std::string arg1 = "--no-warnings";
    std::string arg2 = script;
    char* argv[] = {
        const_cast<char*>(arg0.c_str()),
        const_cast<char*>(arg1.c_str()),
        const_cast<char*>(arg2.c_str()),
        nullptr,
    };

    int code = node::Start(3, argv);
    LOGE("Node exited with code %d", code);
    return code;
}
