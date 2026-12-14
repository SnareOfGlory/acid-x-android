#include "wan.h"

#include <algorithm>
#include <cstdio>
#include <cstdlib>
#include <chrono>
#include <map>

#include "json.h"

namespace wan {

Node* makeNode(Engine& E, const std::string& type, const Json& opts);  // nodes.cpp

// ======================================================================= AudioParam
void Param::setValue(float v, double now) {
  if (ev.empty()) { value = v; return; }
  Ev e; e.type = 0; e.t = now; e.v = v; e.ct = now;
  insert(e);
}

// Each event's start (t0, v0) depends only on the events before it, so a change only invalidates events
// from the change onward. Events already pruned from the front keep their cached start.
void Param::insert(Ev e) {
  size_t i = 0;
  while (i < ev.size() && ev[i].t <= e.t) {
    if (ev[i].t == e.t && ev[i].type == e.type) { ev[i] = e; for (size_t k = i; k < ev.size(); k++) ev[k].has0 = false; return; }
    i++;
  }
  ev.insert(ev.begin() + i, e);
  for (size_t k = i; k < ev.size(); k++) ev[k].has0 = false;
}

void Param::cancel(double t) {
  ev.erase(std::remove_if(ev.begin(), ev.end(), [&](const Ev& x) { return x.t >= t; }), ev.end());
}

void Param::cancelAndHold(double t, double now) {
  // Follows Blink's AudioParamTimeline::CancelAndHoldAtTime, including its no-op when nothing
  // is scheduled after t (a following ramp then starts from the last kept event, as in Chrome).
  size_t i = 0;
  while (i < ev.size() && ev[i].t <= t) i++;            // first event strictly after t
  size_t ci = i;
  if (i > 0 && (ev[i - 1].type == 3 || ev[i - 1].type == 6)) ci = i - 1;
  else if (i >= ev.size()) return;
  const Ev c = ev[ci];
  if (c.type == 1 || c.type == 2) {                     // ramp running at t: truncate it at t
    ensureStart(ci);
    double v = eval(t);
    ev.erase(ev.begin() + ci, ev.end());
    if (ev.size() == ci && c.t0 < t) { Ev r = c; r.t = t; r.v = v; r.has0 = false; ev.push_back(r); }
    return;
  }
  if (c.type == 3) {
    if (c.t < t) {                                      // target already running: keep it, hold at t
      double v = eval(t);
      ev.erase(ev.begin() + ci + 1, ev.end());
      Ev s; s.type = 0; s.t = t; s.v = v; s.ct = now; s.holdT = true;
      ev.push_back(s);
    } else ev.erase(ev.begin() + ci, ev.end());
    return;
  }
  if (c.type == 6 && ci < i) {
    if (t > c.t + c.dur) { ev.erase(ev.begin() + ci + 1, ev.end()); return; }
    double v = eval(t);
    ev.erase(ev.begin() + ci + 1, ev.end());
    Ev s; s.type = 0; s.t = t; s.v = v; s.ct = now;
    ev.push_back(s);
    return;
  }
  ev.erase(ev.begin() + ci, ev.end());                  // set value / later events: just removed
}

static double evalN(Param& p, std::vector<Ev>& ev, double t, size_t n);

// Where Chrome starts a target (setTargetAtTime): the value at the last sample frame before it, except right after a
// ramp that ends exactly on the target's own whole frame, where it starts from the ramp's end value.
static double targetV0(Param& p, std::vector<Ev>& ev, size_t i) {
  const Ev& e = ev[i];
  const double f = e.t * p.sr;
  if (i > 0 && (ev[i - 1].type == 1 || ev[i - 1].type == 2) && ev[i - 1].t == e.t && std::fabs(f - std::round(f)) < 1e-6) return ev[i - 1].v;
  return evalN(p, ev, (std::ceil(f - 1e-9) - 1) / p.sr, i);
}

void Param::ensureStart(size_t i) {
  Ev& e = ev[i];
  if (e.has0) return;
  if (e.type == 3) {  // target: starts from the value at the last sample frame before it (as Chrome renders it)
    e.t0 = e.t; e.v0 = targetV0(*this, ev, i);
  } else if (e.type == 1 || e.type == 2) {
    if (i == 0) { e.t0 = e.ct; e.v0 = value; }
    else {
      Ev& pv = ev[i - 1];
      if (pv.type == 3) {
        if (e.ct <= pv.t) { e.t0 = pv.t; ensureStart(i - 1); e.v0 = pv.v0; }
        else { e.t0 = e.ct; ensureStart(i - 1); e.v0 = pv.v + (pv.v0 - pv.v) * std::exp(-(e.ct - pv.t) / std::max(1e-9, pv.tau)); }
      } else if (pv.type == 6) {
        e.t0 = pv.t + pv.dur; e.v0 = (pv.curve && !pv.curve->empty()) ? pv.curve->back() : pv.v;
      } else { e.t0 = pv.t; e.v0 = pv.holdT ? 0.0 : pv.v; }
    }
  } else { e.t0 = e.t; e.v0 = e.v; }
  e.has0 = true;
}

double Param::valueBefore(size_t i) { return evalN(*this, ev, ev[i].t, i); }

static double curveAt(const Ev& e, double t) {
  if (!e.curve || e.curve->empty()) return e.v;
  const auto& c = *e.curve;
  if (t >= e.t + e.dur) return c.back();
  double pos = (t - e.t) / e.dur * (c.size() - 1);
  if (pos <= 0) return c[0];
  size_t k = (size_t)pos;
  if (k + 1 >= c.size()) return c.back();
  double f = pos - k;
  return c[k] + (c[k + 1] - c[k]) * f;
}

static double evalN(Param& p, std::vector<Ev>& ev, double t, size_t n) {
  if (n == 0) return p.value;
  size_t i = 0;
  while (i < n && ev[i].t <= t) i++;
  if (i < n) {
    Ev& nx = ev[i];
    if (nx.type == 1 || nx.type == 2) {
      if (!nx.has0) {
        // compute start without recursion into events >= i
        if (i == 0) { nx.t0 = nx.ct; nx.v0 = p.value; nx.has0 = true; }
        else {
          Ev& pv = ev[i - 1];
          if (pv.type == 3) {
            if (!pv.has0) { pv.t0 = pv.t; pv.v0 = targetV0(p, ev, i - 1); pv.has0 = true; }
            if (nx.ct <= pv.t) { nx.t0 = pv.t; nx.v0 = pv.v0; }
            else { nx.t0 = nx.ct; nx.v0 = pv.v + (pv.v0 - pv.v) * std::exp(-(nx.ct - pv.t) / std::max(1e-9, pv.tau)); }
          } else if (pv.type == 6) { nx.t0 = pv.t + pv.dur; nx.v0 = (pv.curve && !pv.curve->empty()) ? pv.curve->back() : pv.v; }
          else { nx.t0 = pv.t; nx.v0 = pv.holdT ? 0.0 : pv.v; }  // Chrome: a ramp after a hold that cut a setTarget starts at 0
          nx.has0 = true;
        }
      }
      if (t >= nx.t0) {
        double T0 = nx.t0, V0 = nx.v0, T1 = nx.t, V1 = nx.v;
        if (T1 <= T0) return V1;
        double f = (t - T0) / (T1 - T0);
        if (nx.type == 1) return V0 + (V1 - V0) * f;
        if (V0 == 0 || V1 == 0 || (V0 > 0) != (V1 > 0)) return V0;  // exponential needs same-sign non-zero ends
        return V0 * std::pow(V1 / V0, f);
      }
    }
  }
  if (i == 0) return p.value;
  Ev& pv = ev[i - 1];
  switch (pv.type) {
    case 3: {
      if (!pv.has0) { pv.t0 = pv.t; pv.v0 = targetV0(p, ev, i - 1); pv.has0 = true; }
      if (t > pv.t + 10 * std::max(1e-9, pv.tau)) return pv.v;  // Chrome: reached after 10 time constants
      return pv.v + (pv.v0 - pv.v) * std::exp(-(t - pv.t) / std::max(1e-9, pv.tau));
    }
    case 6: return curveAt(pv, t);
    default: return pv.v;
  }
}

double Param::eval(double t) { return evalN(*this, ev, t, ev.size()); }

// Fills [k, kEnd) of vals following the automation, segment by segment: inside one segment the value is a
// closed form or an exact recurrence, so no per-sample event search is needed.
void Param::fillAuto(double sr, double F) {
  const size_t n = ev.size();
  int k = 0;
  while (k < Q) {
    double t = (F + k) / sr;
    size_t i = 0;
    while (i < n && ev[i].t <= t) i++;
    int kEnd = Q;
    if (i < n) {
      double nt = ev[i].t;
      double kk = std::ceil(nt * sr - F);
      if (kk <= k) kk = k + 1;
      if (kk > Q) kk = Q;
      while (kk > k + 1 && nt <= (F + kk - 1) / sr) kk--;
      while (kk < Q && !(nt <= (F + kk) / sr)) kk++;
      kEnd = (int)kk;
    }
    double v = evalN(*this, ev, t, n);  // also fills lazy ramp/target starts
    vals[k] = (float)v;
    bool done = false;
    if (i < n && (ev[i].type == 1 || ev[i].type == 2)) {
      Ev& nx = ev[i];
      if (nx.has0 && t >= nx.t0) {
        double T0 = nx.t0, V0 = nx.v0, T1 = nx.t, V1 = nx.v;
        if (T1 <= T0) { for (int j = k + 1; j < kEnd; j++) vals[j] = (float)V1; }
        else if (nx.type == 1) { double sl = (V1 - V0) / (T1 - T0); for (int j = k + 1; j < kEnd; j++) vals[j] = (float)(V0 + sl * ((F + j) / sr - T0)); }
        else if (V0 == 0 || V1 == 0 || (V0 > 0) != (V1 > 0)) { for (int j = k + 1; j < kEnd; j++) vals[j] = (float)V0; }
        else { double r = std::pow(V1 / V0, 1.0 / ((T1 - T0) * sr)); double x = v; for (int j = k + 1; j < kEnd; j++) { x *= r; vals[j] = (float)x; } }
        done = true;
      }
    } else if (i > 0 && ev[i - 1].type == 3) {
      Ev& pv = ev[i - 1];
      double tau = std::max(1e-9, pv.tau);
      double conv = pv.t + 10 * tau;  // Chrome treats a target as reached after 10 time constants
      double d = v - pv.v, m = std::exp(-1.0 / (sr * tau));
      if (t > conv) { vals[k] = (float)pv.v; for (int j = k + 1; j < kEnd; j++) vals[j] = (float)pv.v; }
      else for (int j = k + 1; j < kEnd; j++) { d *= m; vals[j] = (float)((F + j) / sr > conv ? pv.v : pv.v + d); }
      done = true;
    } else if (i == 0 || ev[i - 1].type != 6) {
      for (int j = k + 1; j < kEnd; j++) vals[j] = (float)v;
      done = true;
    }
    if (!done) for (int j = k + 1; j < kEnd; j++) vals[j] = (float)evalN(*this, ev, (F + j) / sr, n);
    k = kEnd;
  }
}

void Param::compute(Engine& E, int64_t q, double t0) {
  varies = false;
  if (ev.empty()) {
    float v = value;
    for (int k = 0; k < Q; k++) vals[k] = v;
  } else if (aRate) {
    // fast path: everything is in the past and settled
    const Ev& last = ev.back();
    bool settled = last.t <= t0 && (last.type == 0 || last.type == 1 || last.type == 2 || (last.type == 6 && last.t + last.dur <= t0) ||
                                    (last.type == 3 && last.has0 && t0 > last.t + 10 * std::max(1e-9, last.tau)));
    if (settled) { float v = (float)(last.type == 6 ? curveAt(last, t0) : last.v); for (int k = 0; k < Q; k++) vals[k] = v; }
    else {
      fillAuto(E.sr, std::floor(t0 * E.sr + 0.5));
      varies = vals[0] != vals[Q - 1];
      if (!varies) for (int k = 1; k < Q; k++) if (vals[k] != vals[0]) { varies = true; break; }
    }
  } else {
    float v = (float)eval(t0);
    for (int k = 0; k < Q; k++) vals[k] = v;
  }
  if (!inputs.empty()) {
    for (Node* n : inputs) {
      Bus& b = n->pull(q);
      if (b.silent) continue;
      varies = true;
      if (b.ch == 1) for (int k = 0; k < Q; k++) vals[k] += b.d[0][k];
      else for (int k = 0; k < Q; k++) vals[k] += 0.5f * (b.d[0][k] + b.d[1][k]);
    }
    if (!aRate) { float v = vals[0]; for (int k = 0; k < Q; k++) vals[k] = v; varies = false; }
  }
  for (int k = 0; k < Q; k++) { float v = vals[k]; if (!(v >= minV)) v = minV; if (v > maxV) v = maxV; vals[k] = v; }
  // drop events that can no longer matter
  while (ev.size() >= 2 && ev[1].t <= t0) {
    if (ev[1].type == 1 || ev[1].type == 2 || ev[1].type == 3) ensureStart(1);
    ev.erase(ev.begin());
  }
  // the last event stays even when past: Chrome anchors a later ramp on it, however long ago it was
}

// ======================================================================= Node
#ifdef WAN_PROFILE
std::map<std::string, std::pair<double, long>>& profTable() { static std::map<std::string, std::pair<double, long>> m; return m; }
void profAdd(const std::string& k, double s) { auto& e = profTable()[k]; e.first += s; e.second++; }
#endif
int Node::computedChannels() {
  int m = 1;
  for (Node* s : in) m = std::max(m, s->out.ch);
  if (chMode == CLAMPED) m = std::min(m, chCount);
  else if (chMode == EXPLICIT) m = chCount;
  return std::max(1, std::min(2, m));
}

void Node::mixInputs(int64_t q) {
  for (Node* s : in) s->pull(q);
  int ch = computedChannels();
  inb.clear(ch);
  for (Node* s : in) {
    Bus& b = s->out;
    if (b.silent) continue;
    inb.silent = false;
    if (b.ch == ch) {
      for (int c = 0; c < ch; c++) { float* d = inb.d[c]; const float* x = b.d[c]; for (int k = 0; k < Q; k++) d[k] += x[k]; }
    } else if (b.ch == 1) {  // up-mix: mono to both
      for (int k = 0; k < Q; k++) { inb.d[0][k] += b.d[0][k]; inb.d[1][k] += b.d[0][k]; }
    } else {  // down-mix stereo to mono
      for (int k = 0; k < Q; k++) inb.d[0][k] += 0.5f * (b.d[0][k] + b.d[1][k]);
    }
  }
}

Bus& Node::pull(int64_t q) {
  if (lastQ == q || visiting) return out;
  visiting = true;
  mixInputs(q);
  double t0 = E->frame / (double)E->sr;
  bool paramsMove = false;
  for (auto* p : params) if (!p->inputs.empty()) { paramsMove = true; break; }
  if (!isSource() && inb.silent && !paramsMove && quietQ > tailQ()) {
    out.clear(outChannels(inb.ch));  // params are pure functions of time, so skipping them here changes nothing
  } else {
#ifdef WAN_PROFILE
    auto pa = std::chrono::steady_clock::now();
    computeParams(q, t0);
    profAdd(kind + ".params", std::chrono::duration<double>(std::chrono::steady_clock::now() - pa).count());
#else
    computeParams(q, t0);
#endif
#ifdef WAN_PROFILE
    auto a = std::chrono::steady_clock::now();
    process(q, t0);
    profAdd(kind + profTag(), std::chrono::duration<double>(std::chrono::steady_clock::now() - a).count());
    if (getenv("WAN_PROFN") && kind == getenv("WAN_PROFN")) profAdd("#" + std::to_string(id), 0);
#else
    process(q, t0);
#endif
    float m = 0;
    for (int c = 0; c < out.ch; c++) for (int k = 0; k < Q; k++) { float a = std::fabs(out.d[c][k]); if (a > m) m = a; }
    out.silent = !(m > 1e-10f);
    if (m > dbgPeak) dbgPeak = m;
    if (!out.silent) {
      for (int c = 0; c < out.ch; c++) for (int k = 0; k < Q; k++) { float v = out.d[c][k]; if (!std::isfinite(v)) out.d[c][k] = 0; }
    }
  }
  if (inb.silent && out.silent) quietQ++; else quietQ = 0;
  visiting = false;
  lastQ = q;
  return out;
}

// ======================================================================= Engine
enum Op { ADD, CONN, CONNP, DALL, DNODE, DPARAM, PSET, AUTO, START, STOP, PROP, MSG, REL, CHCFG, SETBUF, SETCURVE, RECSTART, RECSTOP, SETCONV };
struct Cmd {
  int op = 0;
  Node* a = nullptr;
  Node* b = nullptr;
  Param* p = nullptr;
  int kind = 0, i = 0;
  double x = 0, y = 0, z = 0, w = 0;
  std::string s;
  std::shared_ptr<Json> j;
  std::shared_ptr<Buffer> buf;
  std::shared_ptr<std::vector<float>> curve;
  std::shared_ptr<void> prep;
};

void setSourceBuffer(Node* n, std::shared_ptr<Buffer> b);                  // nodes.cpp
void setShaperCurve(Node* n, std::shared_ptr<std::vector<float>> c);       // nodes.cpp
void startSource(Node* n, double when, double offset, double duration);    // nodes.cpp
void stopSource(Node* n, double when);                                      // nodes.cpp
std::shared_ptr<void> prepareConv(std::shared_ptr<Buffer> b, bool normalize, float sr);  // conv.cpp
void setConvolverKernel(Node* n, std::shared_ptr<void> k);                  // conv.cpp
bool convNormalize(Node* n);                                                // conv.cpp
void setConvNormalizeCtl(Node* n, bool v);                                  // conv.cpp

Engine::Engine(float sampleRate) : sr(sampleRate) {
  dest = makeNode(*this, "destination", Json());
  dest->id = 0;
  dest->released = false;
  nodes[0] = dest;
  live.reserve(8192);
  live.push_back(dest);
}

Engine::~Engine() {
  for (int i = qTail; i != qHead; i = (i + 1) % QN) delete qbuf[i];
  for (auto& kv : nodes) delete kv.second;
  for (auto* n : graveyard) if (!nodes.count(n->id) || nodes[n->id] != n) delete n;
}

bool Engine::push(std::vector<Cmd>* b) {
  int h = qHead.load(std::memory_order_relaxed), nh = (h + 1) % QN;
  if (nh == qTail.load(std::memory_order_acquire)) return false;
  qbuf[h] = b;
  qHead.store(nh, std::memory_order_release);
  return true;
}

static void unlinkFrom(std::vector<Node*>& v, Node* n) { v.erase(std::remove(v.begin(), v.end(), n), v.end()); }

static void disconnectAll(Node* a) {
  for (Node* d : a->outNodes) unlinkFrom(d->in, a);
  for (auto& pp : a->outParams) unlinkFrom(pp.second->inputs, a);
  a->outNodes.clear();
  a->outParams.clear();
}

static void applyCmd(Engine& E, Cmd& c) {
  double now = E.frame / (double)E.sr;
  switch (c.op) {
    case ADD: E.live.push_back(c.a); if (c.a->autoPull) E.autoPull.push_back(c.a); break;
    case CONN:
      if (std::find(c.b->in.begin(), c.b->in.end(), c.a) == c.b->in.end()) { c.b->in.push_back(c.a); c.a->outNodes.push_back(c.b); }
      break;
    case CONNP:
      if (c.p && std::find(c.p->inputs.begin(), c.p->inputs.end(), c.a) == c.p->inputs.end()) { c.p->inputs.push_back(c.a); c.a->outParams.push_back({c.b, c.p}); }
      break;
    case DALL: disconnectAll(c.a); break;
    case DNODE:
      unlinkFrom(c.b->in, c.a); unlinkFrom(c.a->outNodes, c.b);
      break;
    case DPARAM:
      if (c.p) { unlinkFrom(c.p->inputs, c.a); c.a->outParams.erase(std::remove_if(c.a->outParams.begin(), c.a->outParams.end(), [&](auto& pp) { return pp.second == c.p; }), c.a->outParams.end()); }
      break;
    case PSET: if (c.p) c.p->setValue((float)c.x, now); break;
    case AUTO: {
      if (!c.p) break;
      if (c.kind == 4) { c.p->cancel(c.x); break; }
      if (c.kind == 5) { c.p->cancelAndHold(c.x, now); break; }
      Ev e; e.type = c.kind; e.t = c.x; e.v = c.y; e.ct = now;
      if (c.kind == 3) e.tau = c.z;
      if (c.kind == 6) { e.dur = c.z; e.curve = c.curve; e.v = (c.curve && !c.curve->empty()) ? c.curve->front() : 0; }
      if (c.kind == 2 && e.v == 0) e.v = 1e-7;
      c.p->insert(e);
      break;
    }
    case START: startSource(c.a, c.x, c.y, c.z); break;
    case STOP: stopSource(c.a, c.x); break;
    case PROP: if (c.j) c.a->set(c.s, *c.j); break;
    case MSG: if (c.j) c.a->message(*c.j); break;
    case REL: c.a->released = true; break;
    case CHCFG: if (c.i > 0) c.a->chCount = std::min(2, c.i); if (c.kind >= 0) c.a->chMode = c.kind; break;
    case SETBUF: setSourceBuffer(c.a, c.buf); break;
    case SETCURVE: setShaperCurve(c.a, c.curve); break;
    case RECSTART: E.recording = true; break;
    case RECSTOP: E.recording = false; break;
    case SETCONV: setConvolverKernel(c.a, c.prep); break;
  }
}

void Engine::applyPending() {
  for (;;) {
    int t = qTail.load(std::memory_order_relaxed);
    if (t == qHead.load(std::memory_order_acquire)) break;
    std::vector<Cmd>* b = qbuf[t];
    for (auto& c : *b) applyCmd(*this, c);
    {
      std::lock_guard<std::mutex> g(evMu);
      doneBatches.push_back(b);
    }
    qTail.store((t + 1) % QN, std::memory_order_release);
  }
}

void Engine::postEnded(int id) { std::lock_guard<std::mutex> g(evMu); ended.push_back(id); }
void Engine::postMessage(int id, const std::string& m) { std::lock_guard<std::mutex> g(evMu); messages.push_back({id, m}); }

void Engine::gcSweep() {
  for (size_t i = 0; i < live.size();) {
    Node* n = live[i];
    if (n == dest) { i++; continue; }
    if (n->isSource() && n->finished() && (!n->outNodes.empty() || !n->outParams.empty())) disconnectAll(n);
    bool paramIn = false;
    for (auto* p : n->params) if (!p->inputs.empty()) { paramIn = true; break; }
    bool deletable = n->released && !(n->isSource() && n->active()) && n->in.empty() && !paramIn &&
                     (n->quietQ > n->tailQ() || (n->outNodes.empty() && n->outParams.empty()) || (n->isSource() && n->finished()));
    if (deletable && n->isSource() && !n->finished() && n->active()) deletable = false;
    if (deletable) {
      disconnectAll(n);
      n->dead = true;
      live[i] = live.back(); live.pop_back();
      autoPull.erase(std::remove(autoPull.begin(), autoPull.end(), n), autoPull.end());
      std::lock_guard<std::mutex> g(evMu);
      graveyard.push_back(n);
      continue;
    }
    i++;
  }
}

void Engine::renderQuantum(float* L, float* R) {
  if (!direct) applyPending();
  Bus& o = dest->pull(q);
  for (Node* n : autoPull) if (n->lastQ != q) n->pull(q);
  if (o.silent) { std::memset(L, 0, Q * 4); std::memset(R, 0, Q * 4); }
  else {
    const float* a = o.d[0];
    const float* b = o.ch > 1 ? o.d[1] : o.d[0];
    for (int k = 0; k < Q; k++) { float l = a[k], r = b[k]; L[k] = l > 1 ? 1 : l < -1 ? -1 : l; R[k] = r > 1 ? 1 : r < -1 ? -1 : r; }
  }
  frame += Q;
  q++;
  if ((q & 3) == 0) gcSweep();
}

void Engine::collect() {
  std::vector<Node*> dead;
  std::vector<std::vector<Cmd>*> done;
  {
    std::lock_guard<std::mutex> g(evMu);
    dead.swap(graveyard);
    done.swap(doneBatches);
  }
  for (auto* b : done) delete b;
  for (Node* n : dead) {
    auto it = nodes.find(n->id);
    if (it != nodes.end() && it->second == n) nodes.erase(it);
    delete n;
  }
}

static Param* findParam(Node* n, const Json& name) { return n ? n->param(name.s) : nullptr; }

std::string Engine::handle(const char* json, size_t len, double nowSec) {
  collect();
  Json batch;
  if (len && parseJson(json, len, batch) && batch.t == Json::ARR) {
    auto* cmds = new std::vector<Cmd>();
    cmds->reserve(batch.a.size());
    auto node = [&](const Json& v) -> Node* { auto it = nodes.find((int)v.num(-1)); return it == nodes.end() ? nullptr : it->second; };
    for (const Json& c : batch.a) {
      if (c.t != Json::ARR || c.a.empty() || c.a[0].t != Json::STR) continue;
      const std::string& op = c.a[0].s;
      Cmd k;
      if (op == "n") {
        int id = (int)c[1].num(-1);
        if (id <= 0 || nodes.count(id)) continue;
        Node* n = create(id, c[2].s, c[3]);
        if (!n) continue;
        nodes[id] = n;
        k.op = ADD; k.a = n;
      } else if (op == "c") {
        k.op = CONN; k.a = node(c[1]); k.b = node(c[2]);
        if (!k.a || !k.b) continue;
      } else if (op == "cp") {
        k.op = CONNP; k.a = node(c[1]); k.b = node(c[2]);
        if (!k.a || !k.b) continue;
        k.p = findParam(k.b, c[3]);
        if (!k.p) continue;
      } else if (op == "d") {
        k.op = DALL; k.a = node(c[1]); if (!k.a) continue;
      } else if (op == "dn") {
        k.op = DNODE; k.a = node(c[1]); k.b = node(c[2]); if (!k.a || !k.b) continue;
      } else if (op == "dp") {
        k.op = DPARAM; k.a = node(c[1]); k.b = node(c[2]); if (!k.a || !k.b) continue; k.p = findParam(k.b, c[3]);
      } else if (op == "v") {
        k.op = PSET; k.a = node(c[1]); k.p = findParam(k.a, c[2]); k.x = c[3].num(0); if (!k.p) continue;
      } else if (op == "a") {
        k.op = AUTO; k.a = node(c[1]); k.p = findParam(k.a, c[2]); if (!k.p) continue;
        k.kind = (int)c[3].num(0); k.x = c[4].num(0); k.y = c[5].num(0); k.z = c[6].num(0);
        if (k.kind == 6 && c[7].t == Json::STR) k.curve = std::make_shared<std::vector<float>>(b64floats(c[7].s));
        if (!std::isfinite(k.x) || !std::isfinite(k.y)) continue;
      } else if (op == "s") {
        k.op = PROP; k.a = node(c[1]); if (!k.a) continue; k.s = c[2].s; k.j = std::make_shared<Json>(c[3]);
        if (k.a->kind == "conv" && k.s == "normalize") { setConvNormalizeCtl(k.a, c[3].truthy()); continue; }
      } else if (op == "b") {
        k.op = SETBUF; k.a = node(c[1]); if (!k.a) continue;
        auto it = buffers.find((int)c[2].num(-1));
        if (it != buffers.end()) k.buf = it->second;
        if (k.a->kind == "conv") { k.op = SETCONV; k.prep = prepareConv(k.buf, convNormalize(k.a), sr); k.buf.reset(); }
      } else if (op == "w") {
        k.op = SETCURVE; k.a = node(c[1]); if (!k.a) continue;
        if (c[2].t == Json::STR) k.curve = std::make_shared<std::vector<float>>(b64floats(c[2].s));
        else if (c[2].isNum()) { auto it = curves.find((int)c[2].n); if (it != curves.end()) k.curve = it->second; }   // a curve sent once with "W"
      } else if (op == "W") {   // TRACE BRIDGE-CURVES-01: define a shaper curve once; "w" then names it by number
        curves[(int)c[1].num(-1)] = std::make_shared<std::vector<float>>(b64floats(c[2].s));
        continue;
      } else if (op == "WX") {
        curves.clear();
        continue;
      } else if (op == "B") {
        auto b = std::make_shared<Buffer>();
        b->ch = std::max(1, std::min(2, (int)c[2].num(1)));
        b->len = (int)c[3].num(0);
        b->sr = (float)c[4].num(sr);
        for (int ch = 0; ch < b->ch; ch++) {
          b->data[ch] = b64floats(c[5][ch].s);
          b->data[ch].resize(b->len, 0.f);
        }
        buffers[(int)c[1].num(-1)] = b;
        continue;
      } else if (op == "X") {
        buffers.erase((int)c[1].num(-1));
        continue;
      } else if (op == "st") {
        k.op = START; k.a = node(c[1]); if (!k.a) continue; k.x = c[2].num(0); k.y = c[3].num(0); k.z = c[4].num(-1);
      } else if (op == "sp") {
        k.op = STOP; k.a = node(c[1]); if (!k.a) continue; k.x = c[2].num(0);
      } else if (op == "m") {
        k.op = MSG; k.a = node(c[1]); if (!k.a) continue; k.j = std::make_shared<Json>(c[2]);
      } else if (op == "r") {
        k.op = REL; k.a = node(c[1]); if (!k.a || k.a == dest) continue;
      } else if (op == "cc") {
        k.op = CHCFG; k.a = node(c[1]); if (!k.a) continue; k.i = (int)c[2].num(0); k.kind = (int)c[3].num(-1);
      } else if (op == "rec") {
        k.op = c[1].truthy() ? RECSTART : RECSTOP;
      } else continue;
      cmds->push_back(std::move(k));
    }
    if (direct) { for (auto& k : *cmds) applyCmd(*this, k); delete cmds; }
    else if (!push(cmds)) delete cmds;  // queue full: drop (should not happen)
  }
  // events back
  std::string r;
  char head[64];
  std::snprintf(head, sizeof(head), "{\"t\":%.9f,\"e\":[", nowSec);
  r += head;
  std::vector<int> e;
  std::vector<std::pair<int, std::string>> m;
  {
    std::lock_guard<std::mutex> g(evMu);
    e.swap(ended);
    m.swap(messages);
  }
  for (size_t i = 0; i < e.size(); i++) { if (i) r += ','; r += std::to_string(e[i]); }
  r += "],\"m\":[";
  for (size_t i = 0; i < m.size(); i++) { if (i) r += ','; r += "[" + std::to_string(m[i].first) + "," + m[i].second + "]"; }
  r += "],\"u\":" + std::to_string(underruns.load()) + "}";
  return r;
}

Node* Engine::create(int id, const std::string& type, const Json& opts) {
  Node* n = makeNode(*this, type, opts);
  if (!n) return nullptr;
  n->id = id;
  n->E = this;
  for (auto* p : n->params) p->sr = sr;
  return n;
}

double now(Engine& E) { return E.frame / (double)E.sr; }

}  // namespace wan
