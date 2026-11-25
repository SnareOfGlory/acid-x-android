// ACID-X Android: the native engine on the low-latency audio path.
// One Oboe output stream (AAudio where available, OpenSL ES otherwise), float stereo at the device's native
// rate. The callback renders the engine in 128-frame quanta through a small FIFO, so any burst size works.
// The JavaScript bridge thread (JavascriptInterface) is the engine's single control thread.
#include <android/log.h>
#include <jni.h>

#include <cstring>  // before Oboe: its headers use memset
#include <oboe/Oboe.h>

#include <atomic>
#include <cmath>
#include <memory>
#include <mutex>
#include <string>
#include <thread>

#include "wan.h"

namespace wan { std::string analyserData(Node* n, int kind); }

#define LOG(...) __android_log_print(ANDROID_LOG_INFO, "ACIDX", __VA_ARGS__)

namespace {

class Audio;
Audio* gAudio = nullptr;
std::mutex gCtl;  // serialises open/resume/suspend/reopen against each other

class Audio : public oboe::AudioStreamDataCallback, public oboe::AudioStreamErrorCallback {
 public:
  std::shared_ptr<oboe::AudioStream> stream;
  std::unique_ptr<oboe::LatencyTuner> tuner;
  std::atomic<wan::Engine*> engine{nullptr};
  std::atomic<bool> wantRunning{false};   // what JS asked for (resume/suspend)
  std::atomic<bool> foreground{true};     // the activity is visible
  int32_t sampleRate = 0;                 // fixed for the engine's life; later streams resample to it if needed
  float L[wan::Q], R[wan::Q];
  int pos = wan::Q;

  oboe::DataCallbackResult onAudioReady(oboe::AudioStream* s, void* data, int32_t n) override {
    float* out = static_cast<float*>(data);
    wan::Engine* e = engine.load(std::memory_order_acquire);
    if (!e) { std::memset(out, 0, sizeof(float) * 2 * n); return oboe::DataCallbackResult::Continue; }
    if (tuner) tuner->tune();
    for (int i = 0; i < n; i++) {
      if (pos == wan::Q) { e->renderQuantum(L, R); pos = 0; }
      out[2 * i] = L[pos];
      out[2 * i + 1] = R[pos];
      pos++;
    }
    return oboe::DataCallbackResult::Continue;
  }

  void onErrorAfterClose(oboe::AudioStream*, oboe::Result err) override {
    // the device changed (headphones, Bluetooth, USB): open a new stream on another thread
    LOG("stream closed: %s, reopening", oboe::convertToText(err));
    std::thread([this] {
      std::lock_guard<std::mutex> g(gCtl);
      openStream();
      if (wantRunning && foreground) startStream();
    }).detach();
  }

  bool openStream() {
    oboe::AudioStreamBuilder b;
    b.setDirection(oboe::Direction::Output)
        ->setPerformanceMode(oboe::PerformanceMode::LowLatency)
        ->setSharingMode(oboe::SharingMode::Exclusive)
        ->setFormat(oboe::AudioFormat::Float)
        ->setChannelCount(oboe::ChannelCount::Stereo)
        ->setUsage(oboe::Usage::Media)
        ->setContentType(oboe::ContentType::Music)
        ->setFormatConversionAllowed(true)
        ->setChannelConversionAllowed(true)
        ->setDataCallback(this)
        ->setErrorCallback(this);
    if (sampleRate > 0) b.setSampleRate(sampleRate)->setSampleRateConversionQuality(oboe::SampleRateConversionQuality::Medium);
    std::shared_ptr<oboe::AudioStream> s;
    oboe::Result r = b.openStream(s);
    if (r != oboe::Result::OK) {
      LOG("exclusive open failed (%s), trying shared", oboe::convertToText(r));
      b.setSharingMode(oboe::SharingMode::Shared);
      r = b.openStream(s);
    }
    if (r != oboe::Result::OK) { LOG("open failed: %s", oboe::convertToText(r)); stream.reset(); tuner.reset(); return false; }
    tuner.reset();
    stream = s;
    if (sampleRate == 0) sampleRate = s->getSampleRate();
    s->setBufferSizeInFrames(s->getFramesPerBurst() * 2);
    tuner = std::make_unique<oboe::LatencyTuner>(*s);
    s->setPerformanceHintEnabled(true);
    LOG("stream: %s rate %d burst %d buffer %d api %s", s->getSharingMode() == oboe::SharingMode::Exclusive ? "exclusive" : "shared",
        s->getSampleRate(), s->getFramesPerBurst(), s->getBufferSizeInFrames(), s->getAudioApi() == oboe::AudioApi::AAudio ? "AAudio" : "OpenSLES");
    return true;
  }
  void startStream() { if (stream) stream->requestStart(); }
  void stopStream() { if (stream) stream->stop(); }

  // a fresh engine (page load or reload): the stream is stopped while the old one is swapped out
  void resetEngine() {
    bool was = stream && stream->getState() == oboe::StreamState::Started;
    stopStream();
    wan::Engine* old = engine.exchange(nullptr);
    delete old;
    pos = wan::Q;
    engine.store(new wan::Engine((float)sampleRate), std::memory_order_release);
    if (was) startStream();
  }

  double latencySeconds() {
    if (!stream) return 0.02;
    auto l = stream->calculateLatencyMillis();
    if (l && l.value() > 0) return l.value() / 1000.0;
    return (double)stream->getBufferSizeInFrames() / std::max(1, sampleRate) + 0.005;
  }
  bool running() { return stream && stream->getState() == oboe::StreamState::Started; }
  double now() { wan::Engine* e = engine.load(); return e ? e->frame / (double)e->sr : 0.0; }
  void syncUnderruns() {  // called on the bridge thread without blocking on a reopen in progress
    std::unique_lock<std::mutex> l(gCtl, std::try_to_lock);
    if (!l) return;
    wan::Engine* e = engine.load();
    if (e && stream) { auto x = stream->getXRunCount(); if (x) e->underruns = x.value(); }
  }
  std::string infoJson() {
    char b[256];
    std::snprintf(b, sizeof b, "{\"sr\":%d,\"base\":%.6f,\"out\":%.6f,\"running\":%s,\"t\":%.9f,\"burst\":%d,\"buffer\":%d}", sampleRate,
                  wan::Q / (double)std::max(1, sampleRate), latencySeconds(), wantRunning ? "true" : "false", now(),
                  stream ? stream->getFramesPerBurst() : 0, stream ? stream->getBufferSizeInFrames() : 0);
    return b;
  }
};

std::string str(JNIEnv* env, jstring s) {
  if (!s) return {};
  const char* c = env->GetStringUTFChars(s, nullptr);
  std::string r(c, env->GetStringUTFLength(s));
  env->ReleaseStringUTFChars(s, c);
  return r;
}
jstring jstr(JNIEnv* env, const std::string& s) { return env->NewStringUTF(s.c_str()); }

}  // namespace

extern "C" {

JNIEXPORT jstring JNICALL Java_com_snareofglory_acidx_NativeAudio_open(JNIEnv* env, jclass, jstring) {
  std::lock_guard<std::mutex> g(gCtl);
  if (!gAudio) gAudio = new Audio();
  if (!gAudio->stream) gAudio->openStream();
  if (gAudio->sampleRate == 0) gAudio->sampleRate = 48000;
  gAudio->resetEngine();
  gAudio->wantRunning = true;
  if (gAudio->foreground && !gAudio->running()) gAudio->startStream();
  return jstr(env, gAudio->infoJson());
}

JNIEXPORT jstring JNICALL Java_com_snareofglory_acidx_NativeAudio_cmd(JNIEnv* env, jclass, jstring json) {
  if (!gAudio) return jstr(env, "{}");
  wan::Engine* e = gAudio->engine.load();
  if (!e) return jstr(env, "{}");
  std::string j = str(env, json);
  gAudio->syncUnderruns();
  return jstr(env, e->handle(j.data(), j.size(), e->frame / (double)e->sr));
}

JNIEXPORT jstring JNICALL Java_com_snareofglory_acidx_NativeAudio_info(JNIEnv* env, jclass) {
  std::lock_guard<std::mutex> g(gCtl);
  if (!gAudio) return jstr(env, "{}");
  return jstr(env, gAudio->infoJson());
}

JNIEXPORT void JNICALL Java_com_snareofglory_acidx_NativeAudio_resume(JNIEnv*, jclass) {
  std::lock_guard<std::mutex> g(gCtl);
  if (!gAudio) return;
  gAudio->wantRunning = true;
  if (!gAudio->stream) gAudio->openStream();
  if (gAudio->foreground && !gAudio->running()) gAudio->startStream();
}

JNIEXPORT void JNICALL Java_com_snareofglory_acidx_NativeAudio_suspend(JNIEnv*, jclass) {
  std::lock_guard<std::mutex> g(gCtl);
  if (!gAudio) return;
  gAudio->wantRunning = false;
  gAudio->stopStream();
}

// activity visibility: audio follows the app to the background and comes back with it
JNIEXPORT void JNICALL Java_com_snareofglory_acidx_NativeAudio_setForeground(JNIEnv*, jclass, jboolean fg) {
  std::lock_guard<std::mutex> g(gCtl);
  if (!gAudio) return;
  gAudio->foreground = fg;
  if (!fg) gAudio->stopStream();
  else if (gAudio->wantRunning) { if (!gAudio->stream) gAudio->openStream(); gAudio->startStream(); }
}

JNIEXPORT jstring JNICALL Java_com_snareofglory_acidx_NativeAudio_analyser(JNIEnv* env, jclass, jint id, jint kind) {
  if (!gAudio) return jstr(env, "");
  wan::Engine* e = gAudio->engine.load();
  if (!e) return jstr(env, "");
  auto it = e->nodes.find(id);
  if (it == e->nodes.end()) return jstr(env, "");
  return jstr(env, wan::analyserData(it->second, kind));
}

JNIEXPORT jstring JNICALL Java_com_snareofglory_acidx_NativeAudio_recWav(JNIEnv* env, jclass, jint id) {
  if (!gAudio) return jstr(env, "");
  wan::Engine* e = gAudio->engine.load();
  if (!e) return jstr(env, "");
  return jstr(env, e->recordingWav(id));
}

}  // extern "C"
