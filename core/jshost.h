// ACID-X Native: the embedded JavaScript engine (QuickJS) that runs the app's own logic (state, sequencer, sound
// design) with web/prelude.js standing in for the browser. One thread owns it (the control thread); the screens talk
// to it through call(). It reaches the audio engine through a Bridge.
#pragma once
#include <functional>
#include <map>
#include <mutex>
#include <string>
#include <vector>
#include <cstdint>

struct JSRuntime;
struct JSContext;

namespace acid {

struct Bridge {  // what the page's AcidNative object does
  virtual ~Bridge() = default;
  virtual std::string open(const std::string& opts) = 0;
  virtual std::string cmd(const std::string& batch) = 0;
  virtual std::string info() = 0;
  virtual void resume() = 0;
  virtual void suspend() = 0;
  virtual std::string analyser(int id, int kind) = 0;
  virtual std::string recWav(int id, bool limit) = 0;
  virtual bool saveFile(const std::string& name, const std::string& mime, const std::string& b64) = 0;
  virtual std::string midiList() { return "[]"; }
  virtual double nowMs() = 0;                          // performance.now()
  virtual void wake() {}                               // a timer was added: the control loop should re-check
  virtual void log(int level, const std::string& msg) = 0;
  // persistent key/value store (localStorage)
  virtual bool storeGet(const std::string& k, std::string& v) = 0;
  virtual void storeSet(const std::string& k, const std::string& v) = 0;
  virtual void storeRemove(const std::string& k) = 0;
  virtual std::string storeKeysJson() = 0;
  // files and audio (ACID-X N; core/media.h does the work). Completions come back as __decodeDone(id) /
  // __httpDone(id,...) calls that the platform queues for the control thread.
  virtual bool blobPut(const std::string&, const uint8_t*, size_t) { return false; }
  virtual bool blobGet(const std::string&, std::vector<uint8_t>&) { return false; }
  virtual void blobDel(const std::string&) {}
  virtual std::string blobKeysJson() { return "[]"; }
  virtual int decodeStart(std::vector<uint8_t>&&) { return -1; }
  virtual std::string decodeTake(int) { return "{\"err\":\"no decoder\"}"; }
  virtual bool bufData(int, int, std::vector<float>&) { return false; }
  virtual void bufFree(int) {}
  virtual std::string micStart() { return "No microphone here."; }                  // "" = recording
  virtual std::string micStop() { return "{\"err\":\"No microphone here.\"}"; }  // {"key","len","sr"}: a WAV blob
  virtual double micLevel() { return 0; }
  virtual bool httpStart(int, const std::string&, const std::string&, const std::string&, std::vector<uint8_t>&&) { return false; }
};

class JsHost {
 public:
  explicit JsHost(Bridge* b);
  ~JsHost();
  bool eval(const std::string& src, const std::string& name);  // runs a script, then pending jobs; false on error
  double runTimers();                                         // fires due timers + jobs; ms until the next (-1 none)
  std::string call(const std::string& expr);                  // evaluates an expression, returns JSON.stringify(result)
  void runJobs();
  Bridge* bridge() { return b_; }
  JSContext* ctx() { return ctx_; }

 private:
  Bridge* b_;
  JSRuntime* rt_ = nullptr;
  JSContext* ctx_ = nullptr;
  void reportException(const std::string& where);
  void install();
};

}  // namespace acid
