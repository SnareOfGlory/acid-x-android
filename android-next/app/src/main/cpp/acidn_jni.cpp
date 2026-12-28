// ACID-X N (native app): audio output (Oboe), the control thread that runs the app's logic (QuickJS + app script),
// and the JNI calls the native screens use. Threads:
//   audio   — Oboe callback, renders the engine in 128-frame quanta
//   control — owns the JavaScript engine: sequencer timers, every state change, every engine command
//   UI      — Java; asks the control thread for what to draw (query) and tells it what was touched (post)
#include <android/log.h>
#include <jni.h>
#include <pthread.h>
#include <sys/resource.h>
#include <unistd.h>

#include <cstring>  // before Oboe
#include <oboe/Oboe.h>

#include <atomic>
#include <chrono>
#include <condition_variable>
#include <deque>
#include <dirent.h>
#include <fstream>
#include <functional>
#include <future>
#include <memory>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

#include <fcntl.h>
#include <sys/stat.h>
#include <cmath>
#include <media/NdkMediaCodec.h>
#include <media/NdkMediaExtractor.h>
#include <media/NdkMediaFormat.h>

#include "jshost.h"
#include "media.h"
#include "wan.h"
#include "reactive_meter.h"

namespace wan { std::string analyserData(Node* n, int kind); }

#define LOG(...) __android_log_print(ANDROID_LOG_INFO, "ACIDXN", __VA_ARGS__)

namespace {

JavaVM* gVm = nullptr;
jclass gCore = nullptr;
jmethodID gSaveFile = nullptr, gHttp = nullptr;
std::mutex gAudioMu;
acid::MediaHub* gHub = nullptr;
std::string gTmpDir;

// ------------------------------------------------------------------------------------------------ files the common
// decoder can't read (M4A/AAC, OGG/Opus, WebM...): the phone's own decoders, through a temp file
bool androidDecode(const uint8_t* d, size_t n, acid::Decoded& out, std::string& err) {
  static std::atomic<int> seq{0};
  std::string p = gTmpDir + "/dec-" + std::to_string(++seq) + ".bin";
  if (FILE* f = std::fopen(p.c_str(), "wb")) { std::fwrite(d, 1, n, f); std::fclose(f); } else { err = "No room to decode."; return false; }
  int fd = ::open(p.c_str(), O_RDONLY);
  AMediaExtractor* ex = AMediaExtractor_new();
  AMediaCodec* codec = nullptr;
  bool ok = false;
  do {
    if (fd < 0 || AMediaExtractor_setDataSourceFd(ex, fd, 0, (off64_t)n) != AMEDIA_OK) { err = "This file is not audio the phone can read."; break; }
    AMediaFormat* fmt = nullptr;
    const char* mime = nullptr;
    for (size_t i = 0; i < AMediaExtractor_getTrackCount(ex); i++) {
      AMediaFormat* f = AMediaExtractor_getTrackFormat(ex, i);
      const char* m = nullptr;
      if (AMediaFormat_getString(f, AMEDIAFORMAT_KEY_MIME, &m) && m && !std::strncmp(m, "audio/", 6)) { AMediaExtractor_selectTrack(ex, i); fmt = f; mime = m; break; }
      AMediaFormat_delete(f);
    }
    if (!fmt) { err = "No audio track in this file."; break; }
    int32_t sr = 44100, ch = 2, enc = 2;
    AMediaFormat_getInt32(fmt, AMEDIAFORMAT_KEY_SAMPLE_RATE, &sr);
    AMediaFormat_getInt32(fmt, AMEDIAFORMAT_KEY_CHANNEL_COUNT, &ch);
    codec = AMediaCodec_createDecoderByType(mime);
    if (!codec || AMediaCodec_configure(codec, fmt, nullptr, nullptr, 0) != AMEDIA_OK || AMediaCodec_start(codec) != AMEDIA_OK) { AMediaFormat_delete(fmt); err = "The phone has no decoder for this file."; break; }
    AMediaFormat_delete(fmt);
    std::vector<float> inter;
    bool inEOS = false, outEOS = false;
    int idle = 0;
    const size_t maxFrames = (size_t)48000 * 60 * 12 * 2;
    while (!outEOS && idle < 400) {
      if (!inEOS) {
        ssize_t ib = AMediaCodec_dequeueInputBuffer(codec, 2000);
        if (ib >= 0) {
          size_t cap = 0;
          uint8_t* buf = AMediaCodec_getInputBuffer(codec, ib, &cap);
          ssize_t sz = AMediaExtractor_readSampleData(ex, buf, cap);
          if (sz < 0) { AMediaCodec_queueInputBuffer(codec, ib, 0, 0, 0, AMEDIACODEC_BUFFER_FLAG_END_OF_STREAM); inEOS = true; }
          else { AMediaCodec_queueInputBuffer(codec, ib, 0, sz, AMediaExtractor_getSampleTime(ex), 0); AMediaExtractor_advance(ex); }
        }
      }
      AMediaCodecBufferInfo info;
      ssize_t ob = AMediaCodec_dequeueOutputBuffer(codec, &info, 2000);
      if (ob >= 0) {
        idle = 0;
        size_t cap = 0;
        uint8_t* buf = AMediaCodec_getOutputBuffer(codec, ob, &cap);
        if (buf && info.size > 0) {
          const uint8_t* b = buf + info.offset;
          if (enc == 4) { const float* f = reinterpret_cast<const float*>(b); inter.insert(inter.end(), f, f + info.size / 4); }
          else { const int16_t* s16 = reinterpret_cast<const int16_t*>(b); size_t k = info.size / 2; for (size_t i = 0; i < k; i++) inter.push_back(s16[i] / 32768.f); }
        }
        if (info.flags & AMEDIACODEC_BUFFER_FLAG_END_OF_STREAM) outEOS = true;
        AMediaCodec_releaseOutputBuffer(codec, ob, false);
        if (inter.size() > maxFrames * 2) { err = "Audio longer than 12 minutes."; break; }
      } else if (ob == AMEDIACODEC_INFO_OUTPUT_FORMAT_CHANGED) {
        AMediaFormat* of = AMediaCodec_getOutputFormat(codec);
        AMediaFormat_getInt32(of, AMEDIAFORMAT_KEY_SAMPLE_RATE, &sr);
        AMediaFormat_getInt32(of, AMEDIAFORMAT_KEY_CHANNEL_COUNT, &ch);
        AMediaFormat_getInt32(of, "pcm-encoding", &enc);
        AMediaFormat_delete(of);
      } else idle++;
    }
    if (!err.empty()) break;
    ch = std::max(1, ch);
    size_t frames = inter.size() / ch;
    if (!frames) { err = "The file decoded to silence."; break; }
    out.ch = ch > 1 ? 2 : 1; out.len = (int)frames; out.sr = (float)sr;
    for (int c = 0; c < out.ch; c++) out.data[c].resize(frames);
    for (size_t i = 0; i < frames; i++) { out.data[0][i] = inter[i * ch]; if (out.ch == 2) out.data[1][i] = inter[i * ch + 1]; }
    ok = true;
  } while (false);
  if (codec) { AMediaCodec_stop(codec); AMediaCodec_delete(codec); }
  AMediaExtractor_delete(ex);
  if (fd >= 0) ::close(fd);
  ::unlink(p.c_str());
  return ok;
}

// ------------------------------------------------------------------------------------------------ microphone (vocals)
class Mic : public oboe::AudioStreamDataCallback {
 public:
  std::shared_ptr<oboe::AudioStream> s;
  std::vector<float> buf;
  std::atomic<size_t> n{0};
  std::atomic<float> level{0};
  int sr = 48000, chans = 1, seq = 0;
  oboe::DataCallbackResult onAudioReady(oboe::AudioStream*, void* data, int32_t frames) override {
    const float* in = static_cast<const float*>(data);
    size_t at = n.load(std::memory_order_relaxed), k = std::min((size_t)frames, buf.size() - at);
    float pk = 0;
    for (size_t i = 0; i < k; i++) { float v = chans == 1 ? in[i] : (in[2 * i] + in[2 * i + 1]) * .5f; buf[at + i] = v; pk = std::max(pk, std::fabs(v)); }
    n.store(at + k, std::memory_order_release);
    level = pk;
    return oboe::DataCallbackResult::Continue;
  }
  std::string start() {
    if (s) return "Already recording.";
    oboe::AudioStreamBuilder b;
    b.setDirection(oboe::Direction::Input)->setSharingMode(oboe::SharingMode::Shared)->setFormat(oboe::AudioFormat::Float)
        ->setChannelCount(oboe::ChannelCount::Mono)->setInputPreset(oboe::InputPreset::VoiceRecognition)->setDataCallback(this)
        ->setFormatConversionAllowed(true)->setChannelConversionAllowed(true);
    oboe::Result r = b.openStream(s);
    if (r != oboe::Result::OK) { s.reset(); return "The microphone would not open. Allow microphone access for ACID-X N."; }
    sr = s->getSampleRate(); chans = s->getChannelCount();
    buf.assign((size_t)sr * 21, 0.f); n = 0;
    if (s->requestStart() != oboe::Result::OK) { s->close(); s.reset(); return "The microphone would not start."; }
    return "";
  }
  std::string stop() {
    if (!s) return "{\"err\":\"Not recording.\"}";
    s->requestStop(); s->close(); s.reset(); level = 0;
    size_t len = n.load();
    auto w = acid::wavBytes(buf.data(), len, sr);
    std::string key = "mic/" + std::to_string(++seq);
    if (!gHub || !gHub->put(key, w.data(), w.size())) return "{\"err\":\"Could not keep the recording.\"}";
    buf.clear(); buf.shrink_to_fit();
    return "{\"key\":\"" + key + "\",\"len\":" + std::to_string(len) + ",\"sr\":" + std::to_string(sr) + "}";
  }
};
Mic gMic;

// ------------------------------------------------------------------------------------------------ audio
class Audio : public oboe::AudioStreamDataCallback, public oboe::AudioStreamErrorCallback {
 public:
  std::shared_ptr<oboe::AudioStream> stream;
  std::unique_ptr<oboe::LatencyTuner> tuner;
  std::atomic<wan::Engine*> engine{nullptr};
  std::atomic<bool> wantRunning{false}, foreground{true};
  std::atomic<int32_t> deviceId{0};          // TRACE AUDIO-ROUTE-01: 0 = Android's choice, else the output picked by AudioRoute.java
  int32_t sampleRate = 0;
  float L[wan::Q], R[wan::Q];
  int pos = wan::Q;
  acid::ReactiveMeter visualMeter;
  std::atomic<int32_t> visualXRuns{-1};

  oboe::DataCallbackResult onAudioReady(oboe::AudioStream*, void* data, int32_t n) override {
    float* out = static_cast<float*>(data);
    wan::Engine* e = engine.load(std::memory_order_acquire);
    if (!e) { std::memset(out, 0, sizeof(float) * 2 * n); return oboe::DataCallbackResult::Continue; }
    if (tuner) tuner->tune();
    for (int i = 0; i < n; i++) {
      if (pos == wan::Q) {
        e->renderQuantum(L, R);
        // TRACE MF-uX/P1: observe the existing quantum; never modify output.
        visualMeter.process(L, R, wan::Q, static_cast<int>(e->sr));
        pos = 0;
      }
      out[2 * i] = L[pos]; out[2 * i + 1] = R[pos]; pos++;
    }
    return oboe::DataCallbackResult::Continue;
  }
  void onErrorAfterClose(oboe::AudioStream*, oboe::Result err) override {
    LOG("stream closed: %s, reopening", oboe::convertToText(err));
    std::thread([this] { std::lock_guard<std::mutex> g(gAudioMu); openStream(); if (wantRunning && foreground) startStream(); }).detach();
  }
  bool openStream() {
    oboe::AudioStreamBuilder b;
    b.setDirection(oboe::Direction::Output)->setPerformanceMode(oboe::PerformanceMode::LowLatency)->setSharingMode(oboe::SharingMode::Exclusive)
        ->setFormat(oboe::AudioFormat::Float)->setChannelCount(oboe::ChannelCount::Stereo)->setUsage(oboe::Usage::Media)
        ->setContentType(oboe::ContentType::Music)->setFormatConversionAllowed(true)->setChannelConversionAllowed(true)
        ->setDataCallback(this)->setErrorCallback(this);
    if (sampleRate > 0) b.setSampleRate(sampleRate)->setSampleRateConversionQuality(oboe::SampleRateConversionQuality::Medium);
    int32_t dev = deviceId.load();
    if (dev > 0) b.setDeviceId(dev);
    std::shared_ptr<oboe::AudioStream> s;
    oboe::Result r = b.openStream(s);
    if (r != oboe::Result::OK) { b.setSharingMode(oboe::SharingMode::Shared); r = b.openStream(s); }
    if (r != oboe::Result::OK && dev > 0) { LOG("device %d would not open, using the default output", dev); b.setDeviceId(oboe::kUnspecified); r = b.openStream(s); }
    if (r != oboe::Result::OK) { LOG("open failed: %s", oboe::convertToText(r)); stream.reset(); tuner.reset(); return false; }
    tuner.reset();
    stream = s;
    visualXRuns.store(-1, std::memory_order_relaxed);
    if (sampleRate == 0) sampleRate = s->getSampleRate();
    s->setBufferSizeInFrames(s->getFramesPerBurst() * 2);
    tuner = std::make_unique<oboe::LatencyTuner>(*s);
    s->setPerformanceHintEnabled(true);
    LOG("stream rate %d burst %d buffer %d", s->getSampleRate(), s->getFramesPerBurst(), s->getBufferSizeInFrames());
    return true;
  }
  void startStream() { if (stream) stream->requestStart(); }
  /** TRACE AUDIO-ROUTE-01: move the output to another device (the MPC over USB, a headphone adapter...), 0 = default */
  void route(int32_t id) {
    if (deviceId.load() == id && (!stream || id == 0 || stream->getDeviceId() == id)) return;
    deviceId.store(id);
    if (!stream) return;
    std::shared_ptr<oboe::AudioStream> old = stream;
    old->stop(); old->close();            // its callback has returned before the tuner goes
    stream.reset(); tuner.reset();
    openStream();
    if (wantRunning && foreground) startStream();
  }
  int32_t routedTo() { return stream ? stream->getDeviceId() : 0; }
  void stopStream() { if (stream) stream->stop(); }
  bool running() { return stream && stream->getState() == oboe::StreamState::Started; }
  void resetEngine() {
    bool was = running();
    stopStream();
    delete engine.exchange(nullptr);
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
  std::string infoJson() {
    wan::Engine* e = engine.load();
    char b[256];
    std::snprintf(b, sizeof b, "{\"sr\":%d,\"base\":%.6f,\"out\":%.6f,\"running\":%s,\"t\":%.9f}", sampleRate, wan::Q / (double)std::max(1, sampleRate),
                  latencySeconds(), wantRunning ? "true" : "false", e ? e->frame / (double)e->sr : 0.0);
    return b;
  }
};
Audio gAudio;

// ------------------------------------------------------------------------------------------------ control thread
std::string hexKey(const std::string& k) { static const char* H = "0123456789abcdef"; std::string o; for (unsigned char c : k) { o += H[c >> 4]; o += H[c & 15]; } return o; }
std::string unhex(const std::string& h) { std::string o; for (size_t i = 0; i + 1 < h.size(); i += 2) o += (char)std::stoi(h.substr(i, 2), nullptr, 16); return o; }

class Control;
Control* gCtl = nullptr;
std::mutex gMidiMu;
std::string gMidiJson = "[]";  // USB MIDI inputs, set by Midi.java

class DeviceBridge : public acid::Bridge {
 public:
  std::string dir;  // <files>/store
  std::chrono::steady_clock::time_point t0 = std::chrono::steady_clock::now();
  std::function<void()> onWake;
  std::string open(const std::string&) override {
    std::lock_guard<std::mutex> g(gAudioMu);
    if (!gAudio.stream) gAudio.openStream();
    if (gAudio.sampleRate == 0) gAudio.sampleRate = 48000;
    gAudio.resetEngine();
    if (gHub) gHub->attach(gAudio.engine.load());
    gAudio.wantRunning = true;
    if (gAudio.foreground && !gAudio.running()) gAudio.startStream();
    return gAudio.infoJson();
  }
  std::string cmd(const std::string& j) override {
    wan::Engine* e = gAudio.engine.load();
    if (!e) return "{}";
    if (gAudio.stream) {
      auto x = gAudio.stream->getXRunCount();
      if (x) {
        e->underruns = x.value();
        // Reuse the existing Oboe query, on the control thread only.
        gAudio.visualXRuns.store(x.value(), std::memory_order_relaxed);
      } else {
        gAudio.visualXRuns.store(-1, std::memory_order_relaxed);
      }
    }
    return e->handle(j.data(), j.size(), e->frame / (double)e->sr);
  }
  std::string info() override { return gAudio.infoJson(); }
  void resume() override { std::lock_guard<std::mutex> g(gAudioMu); gAudio.wantRunning = true; if (!gAudio.stream) gAudio.openStream(); if (gAudio.foreground && !gAudio.running()) gAudio.startStream(); }
  void suspend() override { std::lock_guard<std::mutex> g(gAudioMu); gAudio.wantRunning = false; gAudio.stopStream(); }
  std::string analyser(int id, int kind) override {
    wan::Engine* e = gAudio.engine.load();
    if (!e) return "";
    auto it = e->nodes.find(id);
    return it == e->nodes.end() ? "" : wan::analyserData(it->second, kind);
  }
  std::string recWav(int id, bool limit) override { wan::Engine* e = gAudio.engine.load(); return e ? e->recordingWav(id, limit) : ""; }
  bool saveFile(const std::string& name, const std::string& mime, const std::string& b64) override {
    JNIEnv* env = nullptr;
    if (!gVm || gVm->GetEnv((void**)&env, JNI_VERSION_1_6) != JNI_OK || !gCore) return false;
    jstring a = env->NewStringUTF(name.c_str()), b = env->NewStringUTF(mime.c_str()), c = env->NewStringUTF(b64.c_str());
    jboolean ok = env->CallStaticBooleanMethod(gCore, gSaveFile, a, b, c);
    env->DeleteLocalRef(a); env->DeleteLocalRef(b); env->DeleteLocalRef(c);
    return ok;
  }
  std::string midiList() override { std::lock_guard<std::mutex> g(gMidiMu); return gMidiJson; }
  // files and audio (core/media.h): all on the control thread except the decode itself
  bool blobPut(const std::string& k, const uint8_t* d, size_t n) override { return gHub && gHub->put(k, d, n); }
  bool blobGet(const std::string& k, std::vector<uint8_t>& v) override { return gHub && gHub->get(k, v); }
  void blobDel(const std::string& k) override { if (gHub) gHub->del(k); }
  std::string blobKeysJson() override { return gHub ? gHub->keysJson() : "[]"; }
  int decodeStart(std::vector<uint8_t>&& b) override { return gHub ? gHub->start(std::move(b)) : -1; }
  std::string decodeTake(int id) override { return gHub ? gHub->take(id, gAudio.engine.load()) : "{\"err\":\"no decoder\"}"; }
  bool bufData(int nid, int ch, std::vector<float>& out) override { return gHub && gHub->channel(nid, ch, out); }
  void bufFree(int nid) override { if (gHub) gHub->free(nid, gAudio.engine.load()); }
  std::string micStart() override { return gMic.start(); }
  std::string micStop() override { return gMic.stop(); }
  double micLevel() override { return gMic.level.load(); }
  bool httpStart(int id, const std::string& method, const std::string& url, const std::string& headers, std::vector<uint8_t>&& body) override {
    JNIEnv* env = nullptr;
    if (!gVm || gVm->GetEnv((void**)&env, JNI_VERSION_1_6) != JNI_OK || !gCore || !gHttp) return false;
    jstring m = env->NewStringUTF(method.c_str()), u = env->NewStringUTF(url.c_str()), h = env->NewStringUTF(headers.c_str());
    jbyteArray b = nullptr;
    if (!body.empty()) { b = env->NewByteArray((jsize)body.size()); env->SetByteArrayRegion(b, 0, (jsize)body.size(), reinterpret_cast<const jbyte*>(body.data())); }
    env->CallStaticVoidMethod(gCore, gHttp, (jint)id, m, u, h, b);
    env->DeleteLocalRef(m); env->DeleteLocalRef(u); env->DeleteLocalRef(h); if (b) env->DeleteLocalRef(b);
    return true;
  }
  double nowMs() override { return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count(); }
  void wake() override { if (onWake) onWake(); }
  void log(int lv, const std::string& m) override { __android_log_print(lv == 2 ? ANDROID_LOG_ERROR : lv == 1 ? ANDROID_LOG_WARN : ANDROID_LOG_INFO, "ACIDXN-JS", "%s", m.c_str()); }
  bool storeGet(const std::string& k, std::string& v) override {
    std::ifstream f(dir + "/" + hexKey(k), std::ios::binary);
    if (!f) return false;
    std::stringstream s; s << f.rdbuf(); v = s.str(); return true;
  }
  void storeSet(const std::string& k, const std::string& v) override {
    std::string p = dir + "/" + hexKey(k), tmp = p + ".tmp";
    { std::ofstream f(tmp, std::ios::binary | std::ios::trunc); f << v; }
    std::rename(tmp.c_str(), p.c_str());
  }
  void storeRemove(const std::string& k) override { std::remove((dir + "/" + hexKey(k)).c_str()); }
  std::string storeKeysJson() override {
    std::string out = "[";
    if (DIR* d = opendir(dir.c_str())) {
      while (dirent* e = readdir(d)) {
        std::string n = e->d_name;
        if (n == "." || n == ".." || n.find(".tmp") != std::string::npos) continue;
        std::string k = unhex(n), esc;
        for (char c : k) { if (c == '"' || c == '\\') esc += '\\'; esc += c; }
        if (out.size() > 1) out += ",";
        out += "\"" + esc + "\"";
      }
      closedir(d);
    }
    return out + "]";
  }
};

class Control {
 public:
  DeviceBridge bridge;
  std::unique_ptr<acid::JsHost> js;
  pthread_t th{};
  std::mutex m;
  std::condition_variable cv;
  std::deque<std::function<void()>> q;
  bool wakeFlag = false;
  std::atomic<bool> ready{false};
  std::vector<std::pair<std::string, std::string>> scripts;

  void start() {
    bridge.onWake = [this] { std::lock_guard<std::mutex> g(m); wakeFlag = true; cv.notify_one(); };
    // the JavaScript engine needs a deep stack (QuickJS is allowed 4 MB): run it on an 8 MB thread
    pthread_attr_t a;
    pthread_attr_init(&a);
    pthread_attr_setstacksize(&a, 8 * 1024 * 1024);
    pthread_create(&th, &a, [](void* self) -> void* { static_cast<Control*>(self)->loop(); return nullptr; }, this);
    pthread_attr_destroy(&a);
  }
  void post(std::function<void()> f) { { std::lock_guard<std::mutex> g(m); q.push_back(std::move(f)); } cv.notify_one(); }
  std::string query(const std::string& expr, int timeoutMs) {
    if (!ready) return "null";
    auto p = std::make_shared<std::promise<std::string>>();
    auto fut = p->get_future();
    post([this, expr, p] { p->set_value(js->call(expr)); });
    if (fut.wait_for(std::chrono::milliseconds(timeoutMs)) != std::future_status::ready) return "null";
    return fut.get();
  }
  void loop() {
    JNIEnv* env = nullptr;
#ifdef __ANDROID__
    gVm->AttachCurrentThread(&env, nullptr);
#else
    gVm->AttachCurrentThread((void**)&env, nullptr);
#endif
    setpriority(PRIO_PROCESS, gettid(), -16);  // like Android's THREAD_PRIORITY_AUDIO; ignored if not allowed
    js = std::make_unique<acid::JsHost>(&bridge);
    for (auto& s : scripts) if (!js->eval(s.second, s.first)) LOG("script failed: %s", s.first.c_str());
    scripts.clear();
    ready = true;
    double nextMs = 0;
    for (;;) {
      std::deque<std::function<void()>> work;
      {
        std::unique_lock<std::mutex> lk(m);
        double wait = nextMs < 0 ? 50 : nextMs;
        if (q.empty() && !wakeFlag) cv.wait_for(lk, std::chrono::microseconds((long)(wait * 1000)), [this] { return !q.empty() || wakeFlag; });
        wakeFlag = false;
        work.swap(q);
      }
      for (auto& f : work) f();
      nextMs = js->runTimers();
    }
  }
};

std::string jstr(JNIEnv* env, jstring s) {
  if (!s) return {};
  const char* c = env->GetStringUTFChars(s, nullptr);
  std::string r(c, env->GetStringUTFLength(s));
  env->ReleaseStringUTFChars(s, c);
  return r;
}

}  // namespace

extern "C" {

JNIEXPORT jint JNI_OnLoad(JavaVM* vm, void*) { gVm = vm; return JNI_VERSION_1_6; }

// scripts: name0, src0, name1, src1, ... (prelude, shim, app, headless)
JNIEXPORT void JNICALL Java_com_snareofglory_acidx_next_Core_start(JNIEnv* env, jclass cls, jstring storeDir, jobjectArray scripts) {
  if (gCtl) return;
  gCore = (jclass)env->NewGlobalRef(cls);
  gSaveFile = env->GetStaticMethodID(gCore, "saveFile", "(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)Z");
  gHttp = env->GetStaticMethodID(gCore, "http", "(ILjava/lang/String;Ljava/lang/String;Ljava/lang/String;[B)V");
  gCtl = new Control();
  gCtl->bridge.dir = jstr(env, storeDir);
  // audio files live next to the store: <files>/blobs, decoder scratch in <files>/tmp
  std::string base = gCtl->bridge.dir.substr(0, gCtl->bridge.dir.find_last_of('/'));
  gTmpDir = base + "/tmp";
  ::mkdir(gTmpDir.c_str(), 0700);
  gHub = new acid::MediaHub(base + "/blobs");
  gHub->postJs = [](const std::string& e) { if (gCtl) gCtl->post([e] { gCtl->js->call(e); }); };
  acid::decodeFallback = androidDecode;
  int n = env->GetArrayLength(scripts);
  for (int i = 0; i + 1 < n; i += 2) {
    auto a = (jstring)env->GetObjectArrayElement(scripts, i), b = (jstring)env->GetObjectArrayElement(scripts, i + 1);
    gCtl->scripts.emplace_back(jstr(env, a), jstr(env, b));
    env->DeleteLocalRef(a); env->DeleteLocalRef(b);
  }
  gCtl->start();
}

JNIEXPORT jstring JNICALL Java_com_snareofglory_acidx_next_Core_query(JNIEnv* env, jclass, jstring expr, jint timeoutMs) {
  if (!gCtl) return env->NewStringUTF("null");
  return env->NewStringUTF(gCtl->query(jstr(env, expr), timeoutMs).c_str());
}

JNIEXPORT void JNICALL Java_com_snareofglory_acidx_next_Core_post(JNIEnv* env, jclass, jstring expr) {
  if (!gCtl || !gCtl->ready) return;
  std::string e = jstr(env, expr);
  gCtl->post([e] { gCtl->js->call(e); });
}

JNIEXPORT void JNICALL Java_com_snareofglory_acidx_next_Core_midiDevices(JNIEnv* env, jclass, jstring json) {
  const char* c = env->GetStringUTFChars(json, nullptr);
  { std::lock_guard<std::mutex> g(gMidiMu); gMidiJson = c ? c : "[]"; }
  env->ReleaseStringUTFChars(json, c);
}

JNIEXPORT jboolean JNICALL Java_com_snareofglory_acidx_next_Core_ready(JNIEnv*, jclass) { return gCtl && gCtl->ready; }
JNIEXPORT void JNICALL Java_com_snareofglory_acidx_next_Core_setOutputDevice(JNIEnv*, jclass, jint id) {
  std::lock_guard<std::mutex> g(gAudioMu);
  gAudio.route(id);
}
JNIEXPORT jint JNICALL Java_com_snareofglory_acidx_next_Core_outputDevice(JNIEnv*, jclass) {
  std::lock_guard<std::mutex> g(gAudioMu);
  return gAudio.routedTo();
}

// a file the user picked (or anything Java hands over): stored as a blob the core then reads by key
JNIEXPORT jboolean JNICALL Java_com_snareofglory_acidx_next_Core_putBlob(JNIEnv* env, jclass, jstring key, jbyteArray data) {
  if (!gHub || !data) return JNI_FALSE;
  jsize n = env->GetArrayLength(data);
  jbyte* p = env->GetByteArrayElements(data, nullptr);
  bool ok = gHub->put(jstr(env, key), reinterpret_cast<const uint8_t*>(p), (size_t)n);
  env->ReleaseByteArrayElements(data, p, JNI_ABORT);
  return ok;
}

// an https answer (Core.http ran it on a Java thread): body into a blob, then __httpDone on the control thread
JNIEXPORT void JNICALL Java_com_snareofglory_acidx_next_Core_httpDone(JNIEnv* env, jclass, jint id, jint status, jstring headers, jbyteArray body, jstring err) {
  if (!gHub || !gCtl) return;
  if (body) {
    jsize n = env->GetArrayLength(body);
    jbyte* p = env->GetByteArrayElements(body, nullptr);
    gHub->put("http/" + std::to_string(id), reinterpret_cast<const uint8_t*>(p), (size_t)n);
    env->ReleaseByteArrayElements(body, p, JNI_ABORT);
  }
  auto q = [](const std::string& v) { std::string o = "\""; for (char c : v) { if (c == '"' || c == '\\') o += '\\'; if ((unsigned char)c >= 0x20) o += c; } return o + "\""; };
  std::string e = err ? q(jstr(env, err)) : "null";
  std::string call = "__httpDone(" + std::to_string(id) + "," + std::to_string(status) + "," + q(jstr(env, headers)) + "," + e + ")";
  gCtl->post([call] { gCtl->js->call(call); });
}

// TRACE MF-uX/P1: independent scalar JNI bridge, no JS/control-thread queries.
JNIEXPORT void JNICALL Java_com_snareofglory_acidx_next_Core_setVisualMeterEnabled(JNIEnv*, jclass, jboolean enabled) {
  gAudio.visualMeter.setEnabled(enabled == JNI_TRUE);
}

JNIEXPORT jlong JNICALL Java_com_snareofglory_acidx_next_Core_visualMeter(JNIEnv*, jclass) {
  // TRACE MF-uX/P1.1: cached stereo FFT on the polling thread, not audio.
  return static_cast<jlong>(gAudio.visualMeter.snapshot());
}

JNIEXPORT jint JNICALL Java_com_snareofglory_acidx_next_Core_visualXRuns(JNIEnv*, jclass) {
  return gAudio.visualXRuns.load(std::memory_order_relaxed);
}

JNIEXPORT void JNICALL Java_com_snareofglory_acidx_next_Core_setForeground(JNIEnv*, jclass, jboolean fg) {
  std::lock_guard<std::mutex> g(gAudioMu);
  gAudio.foreground = fg;
  if (!fg) gAudio.stopStream();
  else if (gAudio.wantRunning) { if (!gAudio.stream) gAudio.openStream(); gAudio.startStream(); }
}

}  // extern "C"
