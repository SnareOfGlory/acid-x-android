// ACID-X Native: the embedded JavaScript engine (QuickJS) that runs the app's own logic (state, sequencer, sound
// design) with web/prelude.js standing in for the browser. One thread owns it (the control thread); the screens talk
// to it through call(). It reaches the audio engine through a Bridge.
#pragma once
#include <functional>
#include <map>
#include <mutex>
#include <string>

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
  virtual std::string recWav(int id) = 0;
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
