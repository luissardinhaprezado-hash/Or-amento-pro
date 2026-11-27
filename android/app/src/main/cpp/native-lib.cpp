#include <jni.h>
#include <string>
#include <vector>
#include <node.h>
#include <android/log.h>

extern "C"
JNIEXPORT jint JNICALL
Java_pt_orcamentopro_app_MainActivity_startNodeWithArguments(
    JNIEnv* env, jobject, jobjectArray arguments) {

    jsize count = env->GetArrayLength(arguments);
    std::vector<std::string> storage;
    std::vector<char*> argv;
    storage.reserve(count);
    argv.reserve(count);

    for (jsize i = 0; i < count; ++i) {
        jstring value = (jstring)env->GetObjectArrayElement(arguments, i);
        const char* chars = env->GetStringUTFChars(value, nullptr);
        storage.emplace_back(chars ? chars : "");
        if (chars) env->ReleaseStringUTFChars(value, chars);
        env->DeleteLocalRef(value);
    }

    for (auto& value : storage)
        argv.push_back(const_cast<char*>(value.c_str()));

    __android_log_print(ANDROID_LOG_INFO, "ORCAMENTO_NODE", "A iniciar Node");
    return node::Start(static_cast<int>(argv.size()), argv.data());
}
