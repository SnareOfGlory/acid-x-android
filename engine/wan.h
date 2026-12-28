// WAN: a native implementation of the subset of the Web Audio API that ACID-X uses.
// The app's own JavaScript builds and drives the graph exactly as it does in a browser;
// a bridge forwards every call here, and this renders it on the device's low-latency audio path.
// Render model follows the Web Audio spec: 128-frame quanta, pull graph from the destination,
// a-rate/k-rate AudioParams with timeline automation, channel up/down-mixing ("speakers").
#pragma once
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstring>
#include <deque>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

namespace wan {

#ifdef WAN_PROFILE
}
#include <map>
#include <string>
namespace wan {
std::map<std::string, std::pair<double, long>>& profTable();
void profAdd(const std::string& k, double s);
#endif
constexpr int Q = 128;  // render quantum
struct Engine;
struct Node;
struct Json;

struct Bus {
  int ch = 1;
  bool silent = true;
  alignas(16) float d[2][Q];
  void clear(int c) { ch = c; silent = true; std::memset(d, 0, sizeof(d)); }
};

// ---------------------------------------------------------------- AudioParam
struct Ev {
  int type;       // 0 set, 1 linear, 2 exponential, 3 target, 6 curve
  double t;       // event time (end time for ramps)
  double v;       // value / target
  double tau = 0; // time constant (target)
  double dur = 0; // curve duration
  double ct = 0;  // context time when the call was made (ramps after target)
  std::shared_ptr<std::vector<float>> curve;
  // cached start of this segment (for ramps and targets)
  bool has0 = false;
  double t0 = 0, v0 = 0;
  bool holdT = false;  // a hold that cut a setTarget: Chrome starts a following ramp from 0
};

struct Param {
  std::string name;
  float value = 0, def = 0, minV = -3.4e38f, maxV = 3.4e38f;
  double sr = 48000;
  bool aRate = true;
  std::vector<Ev> ev;
  std::vector<Node*> inputs;
  alignas(16) float vals[Q];
  bool varies = false;  // values differ inside this quantum
  void init(const char* n, float d, float lo, float hi, bool a) { name = n; value = def = d; minV = lo; maxV = hi; aRate = a; }
  void setValue(float v, double now);
  void insert(Ev e);
  void cancel(double t);
  void cancelAndHold(double t, double now);
  void fillAuto(double sr, double F);
  double eval(double t);  // automation value (no inputs)
  void compute(Engine& E, int64_t q, double t0);
  float first() const { return vals[0]; }
 private:
  void ensureStart(size_t i);
  double valueBefore(size_t i);
};

// ---------------------------------------------------------------- Node
enum Mode { MAX = 0, CLAMPED = 1, EXPLICIT = 2 };

struct Node {
  int id = 0;
  Engine* E = nullptr;
  std::string kind;
  std::vector<Node*> in;                   // connections into input 0
  std::vector<Node*> outNodes;             // nodes we feed
  std::vector<std::pair<Node*, Param*>> outParams;  // params we feed
  std::vector<Param*> params;
  Bus out, inb;
  int64_t lastQ = -1;
  bool visiting = false;
  int chCount = 2, chMode = MAX;
  int numInputs = 1, numOutputs = 1;
  bool released = false, dead = false, autoPull = false;
  int quietQ = 0;   // consecutive quanta with silent input and no tail left
  float dbgPeak = 0;
  virtual ~Node() {}
  Param* param(const std::string& n) { for (auto* p : params) if (p->name == n) return p; return nullptr; }
  virtual Bus& pull(int64_t q);
  virtual std::string profTag() { return ""; }
  virtual void process(int64_t q, double t0) { out.clear(inb.ch); std::memcpy(out.d, inb.d, sizeof(out.d)); out.silent = inb.silent; }
  virtual int outChannels(int inCh) { return inCh; }
  virtual bool isSource() { return false; }
  virtual bool active() { return false; }      // a started, not ended source
  virtual bool finished() { return false; }    // a source that has ended (or never will run)
  virtual int tailQ() { return 0; }            // quanta of output after input goes silent
  virtual void set(const std::string& prop, const Json& v) {}
  virtual void message(const Json& m) {}
  void mixInputs(int64_t q);
  int computedChannels();
  void computeParams(int64_t q, double t0) { for (auto* p : params) p->compute(*E, q, t0); }
};

struct Buffer {
  int ch = 1, len = 0;
  float sr = 48000;
  std::vector<float> data[2];
};

// ---------------------------------------------------------------- Engine
struct Cmd;
struct Engine {
  explicit Engine(float sampleRate);
  ~Engine();
  float sr;
  int64_t frame = 0;  // frames rendered so far (start of next quantum)
  int64_t q = 0;
  Node* dest = nullptr;
  std::map<int, Node*> nodes;                       // owned by control side
  std::map<int, std::shared_ptr<Buffer>> buffers;   // control side
  std::map<int, std::shared_ptr<std::vector<float>>> curves;   // control side: shaper curves sent once (TRACE BRIDGE-CURVES-01)
  std::vector<Node*> live;                          // audio side: every node in the graph
  std::vector<Node*> autoPull;
  // events back to JS (audio thread writes, control thread drains)
  std::mutex evMu;
  std::vector<int> ended;
  std::vector<std::pair<int, std::string>> messages;
  std::vector<Node*> graveyard;                     // dead nodes waiting for control-thread delete
  std::vector<std::vector<Cmd>*> doneBatches;       // applied command batches, freed on the control side
  std::atomic<int64_t> underruns{0};
  // recording (MediaStreamDestination sinks)
  std::atomic<bool> recording{false};

  void renderQuantum(float* L, float* R);  // one quantum, applies pending commands first
  // control side
  std::string handle(const char* json, size_t len, double nowSeconds);  // parse+queue a batch; returns events JSON
  void applyPending();                       // audio side: run queued command batches
  void collect();                            // control side: delete dead nodes
  void postEnded(int id);
  void postMessage(int id, const std::string& m);
  // queue (single producer, single consumer)
  static constexpr int QN = 4096;
  std::vector<Cmd>* qbuf[QN];
  std::atomic<int> qHead{0}, qTail{0};
  bool push(std::vector<Cmd>* b);
  bool direct = false;  // offline replay: apply immediately
  void gcSweep();
  Node* create(int id, const std::string& type, const Json& opts);
  std::string recordingWav(int id, bool limit = false);   // limit: true-peak limit (the master recording; TRACE TP-EXPORT-01)
};

double now(Engine& E);
}  // namespace wan
