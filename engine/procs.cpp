// Native ports of ACID-X's AudioWorklet processors (same names, parameters and messages as the JavaScript
// versions in the app) and the browser compressor.
#include <algorithm>
#include <climits>
#include <cstdio>

#include "json.h"
#include "wan.h"

namespace wan {

struct WorkletNode : Node {
  int outCh = -1;  // fixed output channel count, -1 = follow input
  int tailQ() override { return INT_MAX / 2; }
  int outChannels(int inCh) override { return outCh > 0 ? outCh : inCh; }
  void configure(const Json& o) {
    numInputs = (int)o.get("numberOfInputs").num(1);
    numOutputs = (int)o.get("numberOfOutputs").num(1);
    const Json& occ = o.get("outputChannelCount");
    if (occ.t == Json::ARR && occ.size()) outCh = std::max(1, std::min(2, (int)occ[0].num(1)));
    if (o.has("channelCount")) chCount = std::max(1, std::min(2, (int)o.get("channelCount").num(2)));
    const std::string& m = o.get("channelCountMode").s;
    if (m == "explicit") chMode = EXPLICIT; else if (m == "clamped-max") chMode = CLAMPED; else if (!m.empty()) chMode = MAX;
  }
  void post(const std::string& json) { E->postMessage(id, json); }
};

// ------------------------------------------------------------------ acid-ladder-v1
struct LadderProc : WorkletNode {
  Param cutoff, detune, res, drive, mode, act;
  double s0 = 0, s1 = 0, s2 = 0, s3 = 0, fbl = 0, prev = 0, fs, hpA, maxFc, lc = NAN, ld = NAN, g = 0, G = 0, fc = 800;
  bool report = false; int blocks = 0;
  LadderProc(Engine& E) {
    kind = "ladder";
    cutoff.init("cutoff", 800, 10, 24000, true);
    detune.init("detune", 0, -12000, 12000, true);
    res.init("resonance", 0, 0, 4.2f, false);
    drive.init("drive", 1, 0.1f, 8, false);
    mode.init("mode", 0, 0, 2, false);
    act.init("active", 1, 0, 1, false);
    params = {&cutoff, &detune, &res, &drive, &mode, &act};
    fs = E.sr * 2.0;
    hpA = 1 - std::exp(-2 * M_PI * 30 / fs);
    maxFc = std::min(20000.0, E.sr * 0.42);
  }
  void message(const Json& m) override { if (m.has("report")) report = m.get("report").truthy(); }
  void process(int64_t, double) override {
    out.clear(outChannels(inb.ch));
    if (act.vals[0] < 0.5f) return;
    const float* inp = inb.silent ? nullptr : inb.d[0];
    float* o = out.d[0];
    const double k = res.vals[0], dr = drive.vals[0];
    const int md = (int)std::lround(mode.vals[0]);
    for (int n = 0; n < Q; n++) {
      double c = cutoff.vals[n], d = detune.vals[n];
      if ((n & 7) == 0 && (c != lc || d != ld)) {
        lc = c; ld = d;
        fc = c * std::exp(d * 0.0005776226504666211);
        fc = fc < 10 ? 10 : fc > maxFc ? maxFc : fc;
        g = std::tan(M_PI * fc / fs);
        G = g / (1 + g);
      }
      const double G2 = G * G, G3 = G2 * G, G4 = G2 * G2, den = 1 / (1 + k * G4), x = inp ? inp[n] : 0;
      double acc = 0;
      for (int os = 0; os < 2; os++) {
        const double xi = os == 0 ? (prev + x) * 0.5 : x;
        const double S = (G3 * s0 + G2 * s1 + G * s2 + s3) * (1 - G);
        const double u = std::tanh((xi * dr - k * (S - fbl)) * den);
        double v = (u - s0) * G; const double y1 = v + s0; s0 = y1 + v;
        v = (y1 - s1) * G; const double y2 = v + s1; s1 = y2 + v;
        v = (y2 - s2) * G; const double y3 = v + s2; s2 = y3 + v;
        v = (y3 - s3) * G; const double y4 = v + s3; s3 = y4 + v;
        fbl += (y4 - fbl) * hpA;
        acc += md == 0 ? y4 : md == 1 ? 4 * (y2 - 2 * y3 + y4) : (u - 2 * y1 + y2);
      }
      prev = x;
      o[n] = (float)(acc * 0.5);
    }
    if (!(std::fabs(s0) + std::fabs(s1) + std::fabs(s2) + std::fabs(s3) < 1e6)) s0 = s1 = s2 = s3 = fbl = 0;
    if (std::fabs(s3) < 1e-20) s3 = 0; if (std::fabs(s2) < 1e-20) s2 = 0; if (std::fabs(s1) < 1e-20) s1 = 0; if (std::fabs(s0) < 1e-20) s0 = 0;
    if (out.ch > 1) std::memcpy(out.d[1], out.d[0], Q * 4);
    if (report && ++blocks >= 12) { blocks = 0; char b[32]; std::snprintf(b, 32, "%.3f", fc); post(b); }
  }
};

// ------------------------------------------------------------------ acid-crusher-v3
struct CrusherProc : WorkletNode {
  Param bits;
  CrusherProc() { kind = "crusher"; bits.init("bits", 16, 2, 16, false); params = {&bits}; }
  void process(int64_t, double) override {
    int ch = outChannels(inb.ch);
    out.clear(ch);
    const float scale = std::pow(2.f, bits.vals[0] - 1);
    for (int c = 0; c < ch; c++) {
      const float* x = inb.d[c < inb.ch ? c : 0];
      for (int k = 0; k < Q; k++) out.d[c][k] = std::round(x[k] * scale) / scale;
    }
  }
};

// ------------------------------------------------------------------ acid-vocal-lofi-v1
struct LofiProc : WorkletNode {
  Param amount;
  float h = 0; int c = 0;
  LofiProc() { kind = "lofi"; amount.init("amount", 0, 0, 1, false); params = {&amount}; }
  void process(int64_t, double) override {
    int ch = outChannels(inb.ch);
    out.clear(ch);
    if (inb.silent) return;
    const float* x = inb.d[0];
    float* y = out.d[0];
    float a = amount.vals[0];
    if (a <= 0.001f) std::memcpy(y, x, Q * 4);
    else {
      float qv = std::pow(2.f, 15 - a * 12);
      int step = 1 + (int)std::floor(a * a * 9);
      for (int i = 0; i < Q; i++) { if (c <= 0) { h = std::round(x[i] * qv) / qv; c = step; } c--; y[i] = h; }
    }
    if (ch > 1) std::memcpy(out.d[1], y, Q * 4);
  }
};

// ------------------------------------------------------------------ acid-master-crush-v1
// TRACE QFX-PUNCH-01: CRUSH STUTTER's master crusher: bit depth + sample-and-hold on both channels (amount 0 = a copy)
struct MasterCrushProc : WorkletNode {
  Param amount;
  float h[2] = {0, 0}; int c = 0;
  MasterCrushProc() { kind = "mcrush"; amount.init("amount", 0, 0, 1, false); params = {&amount}; }
  void process(int64_t, double) override {
    int ch = outChannels(inb.ch);
    out.clear(ch);
    if (inb.silent) return;
    float a = amount.vals[0];
    if (a <= 0.001f) { for (int k = 0; k < ch; k++) std::memcpy(out.d[k], inb.d[k < inb.ch ? k : 0], Q * 4); return; }
    float qv = std::pow(2.f, 15 - a * 11.5f);
    int step = 1 + (int)std::floor(a * a * 7);
    for (int i = 0; i < Q; i++) {
      if (c <= 0) { for (int k = 0; k < ch && k < 2; k++) h[k] = std::round(inb.d[k < inb.ch ? k : 0][i] * qv) / qv; c = step; }
      c--;
      for (int k = 0; k < ch && k < 2; k++) out.d[k][i] = h[k];
    }
  }
};

// ------------------------------------------------------------------ compressor DSP (browser design; look-ahead optional)
struct CompDSP {
  float sr;
  int pre = 0;
  float aS = 1;
  bool inst = false;
  float buf[2][1024] = {{0}};
  int w = 0, div = 0;
  double det = 1, gain = 1, maxAtt = -1, rate = 1, sdg = 1;
  double cT = NAN, cK = NAN, cR = NAN, k = 1, lt = 0, slope = 1, kt = 0, ktDb = 0, yktDb = 0;
  static double db(double x) { return 20 * std::log10(x); }
  static double lin(double d) { return std::pow(10.0, d / 20); }
  double kneeCurve(double x, double kk) { if (x < lt) return x; return lt + (1 - std::exp(-kk * (x - lt))) / kk; }
  double sat(double x, double kk) { if (x < kt) return kneeCurve(x, kk); double xDb = db(x); return lin(yktDb + slope * (xDb - ktDb)); }
  double slopeAt(double x, double kk) { if (x < lt) return 1; double x2 = x * 1.001, xDb = db(x), x2Db = db(x2), yDb = db(kneeCurve(x, kk)), y2Db = db(kneeCurve(x2, kk)); return (y2Db - yDb) / (x2Db - xDb); }
  double kAtSlope(double s) { double x = lin(cT + cK), minK = .1, maxK = 10000, kk = 5; for (int i = 0; i < 15; i++) { double sl = slopeAt(x, kk); if (sl < s) maxK = kk; else minK = kk; kk = std::sqrt(minK * maxK); } return kk; }
  double curve(double t, double kn, double r) {
    if (t == cT && kn == cK && r == cR) return k;
    cT = t; cK = kn; cR = r; lt = lin(t); slope = 1 / r;
    double kk = kAtSlope(1 / r);
    ktDb = t + kn; kt = lin(ktDb); yktDb = db(kneeCurve(kt, kk)); k = kk;
    return kk;
  }
  void run(const Bus& in, Bus& out, float thr, float knee, float ratio, float attack, float release) {
    out.clear(2);
    const double kk = curve(thr, knee, ratio), makeup = std::pow(1 / sat(1, kk), .6);
    const double attF = std::max(.0005, (double)attack * aS) * sr, relF = std::max(.001, (double)release) * sr, satRelF = .0025 * sr;
    const double y1 = relF * .09, y2 = relF * .16, y3 = relF * .42, y4 = relF * .98;
    const double kA = .9999999999999998 * y1 + 1.8432219684323923e-16 * y2 - 1.9373394351676423e-16 * y3 + 8.824516011816245e-18 * y4;
    const double kB = -1.5788320352845888 * y1 + 2.3305837032074286 * y2 - .9141194204840429 * y3 + .1623677525612032 * y4;
    const double kC = .5334142869106424 * y1 - 1.272736789213631 * y2 + .9258856042207512 * y3 - .18656310191776226 * y4;
    const double kD = .08783463138207234 * y1 - .1694162967925622 * y2 + .08588057951595272 * y3 - .00429891410546283 * y4;
    const double kE = -.042416883008123074 * y1 + .1115693827987602 * y2 - .09764676325265872 * y3 + .028494263462021576 * y4;
    const float* L = in.d[0];
    const float* R = in.ch > 1 ? in.d[1] : in.d[0];
    for (int i = 0; i < Q; i++) {
      if (div == 0) {
        double s = std::asin(std::min(1.0, det)) / (.5 * M_PI);
        double diff = db(gain / s);
        if (s > gain) {
          maxAtt = -1;
          if (!std::isfinite(diff)) diff = -1;
          double x = std::min(0.0, std::max(-12.0, diff));
          x = .25 * (x + 12);
          double x2 = x * x, x3 = x2 * x, x4 = x2 * x2, rf = kA + kB * x + kC * x2 + kD * x3 + kE * x4;
          rate = lin(5 / rf);
        } else {
          if (!std::isfinite(diff)) diff = 1;
          if (maxAtt == -1 || maxAtt < diff) maxAtt = diff;
          double eff = std::max(.5, maxAtt);
          rate = 1 - std::pow(.25 / eff, 1 / attF);
        }
        sdg = s;
      }
      div = (div + 1) & 31;
      float a = in.silent ? 0.f : L[i], b = in.silent ? 0.f : R[i];
      buf[0][w] = a; buf[1][w] = b;
      double ab = std::max(std::fabs(a), std::fabs(b));
      double sh = sat(ab, kk), att = ab <= .0001 ? 1 : sh / ab;
      double attDb = std::max(2.0, -db(att));
      double srr = lin(attDb / satRelF) - 1, rr = att > det ? srr : 1;
      det += (att - det) * rr;
      det = std::min(1.0, det);
      if (!std::isfinite(det)) det = 1;
      if (rate < 1) gain += (sdg - gain) * rate;
      else { gain *= rate; gain = std::min(1.0, gain); }
      double tg = makeup * std::sin(.5 * M_PI * gain);
      if (inst && ab * tg > .97) tg = .97 / ab;
      int r = (w - pre) & 1023;
      out.d[0][i] = (float)(buf[0][r] * tg);
      out.d[1][i] = (float)(buf[1][r] * tg);
      w = (w + 1) & 1023;
    }
  }
};

struct CompNode : WorkletNode {
  Param threshold, knee, ratio, attack, release;
  CompDSP dsp;
  CompNode(Engine& E, int preDelay, float attackScale, bool instant, const char* k_) {
    kind = k_;
    threshold.init("threshold", -24, -100, 0, false);
    knee.init("knee", 30, 0, 40, false);
    ratio.init("ratio", 12, 1, 20, false);
    attack.init("attack", .003f, 0, 1, false);
    release.init("release", .25f, 0, 1, false);
    params = {&threshold, &knee, &ratio, &attack, &release};
    dsp.sr = E.sr; dsp.pre = std::max(0, std::min(1023, preDelay)); dsp.aS = attackScale > 0 ? attackScale : 1; dsp.inst = instant;
    chMode = CLAMPED; chCount = 2; outCh = 2;
  }
  void process(int64_t, double) override {
    dsp.run(inb, out, threshold.vals[0], knee.vals[0], ratio.vals[0], attack.vals[0], release.vals[0]);
  }
};

Node* makeCompressor(Engine& E, const Json&) { return new CompNode(E, (int)std::lround(0.006 * E.sr), 1, false, "comp"); }

// ------------------------------------------------------------------ acid-grid-v3 (Beat Grid)
struct GridProc : WorkletNode {
  struct Cmd { std::string type; int64_t at = 0; int length = 1; std::vector<double> map, rates, gains; bool hasRates = false, hasGains = false;
               double phase = 0, back = 0, captureEnd = NAN, duration = NAN; bool hasBack = false; };
  float rate;
  int capacity;
  std::vector<float> ring[2], snap[2];
  int64_t write = 0, filled = 0, frame = 0;
  std::vector<Cmd> cmds;
  bool activeF = false;
  double mix = 0, target = 0, position = 0, end = INFINITY, g = 1, gk, lastRate = 1, oldRate = 1, oldAddress = 0, lastAddress = -1;
  int length = 0, fade, jumpRemaining = 0, captureCount = 0;
  std::vector<double> map, rates, gains; bool hasRates = false, hasGains = false;
  GridProc(Engine& E) {
    kind = "grid";
    rate = E.sr;
    capacity = (int)std::ceil(rate * 16);
    for (int c = 0; c < 2; c++) { ring[c].assign(capacity, 0.f); snap[c].assign((size_t)std::ceil(rate * 5), 0.f); }
    for (int i = 0; i < 16; i++) map.push_back(i / 16.0);
    fade = std::max(1, (int)std::lround(rate * .001));
    gk = 1 - std::exp(-1 / std::max(1.0, rate * .002));
    outCh = 2;
  }
  std::vector<double> cleanMap(const Json& m) {
    std::vector<double> r;
    if (m.t == Json::ARR && m.size()) { for (size_t i = 0; i < std::min<size_t>(64, m.size()); i++) { double v = m[i].isNum() ? m[i].n : 0; r.push_back(std::max(0.0, std::min(.999999, v))); } }
    else for (int i = 0; i < 16; i++) r.push_back(i / 16.0);
    return r;
  }
  bool cleanSlots(const Json& v, size_t n, double def, double lo, double hi, std::vector<double>& out) {
    out.clear();
    if (!(v.t == Json::ARR && v.size())) return false;
    for (size_t i = 0; i < n; i++) { double x = i < v.size() && v[i].isNum() ? v[i].n : NAN; out.push_back(std::isfinite(x) ? std::max(lo, std::min(hi, x)) : def); }
    return true;
  }
  void message(const Json& c) override {
    double atv = c.get("at").isNum() ? c.get("at").n : (double)frame;
    int64_t at = std::max<int64_t>(frame, (int64_t)std::llround(atv));
    const std::string& type = c.get("type").s;
    if (type == "start") {
      Cmd k; k.type = "start"; k.at = at;
      double len = c.get("length").isNum() ? c.get("length").n : 1;
      k.length = (int)std::max(1.0, std::min(std::ceil(rate * 4.8), (double)std::llround(len)));
      cmds.erase(std::remove_if(cmds.begin(), cmds.end(), [](const Cmd& x) { return x.type == "start"; }), cmds.end());
      k.map = cleanMap(c.get("map"));
      k.hasRates = cleanSlots(c.get("rates"), k.map.size(), 1, -4, 4, k.rates);
      k.hasGains = cleanSlots(c.get("gains"), k.map.size(), 1, 0, 1.5, k.gains);
      k.phase = c.get("phase").num(0);
      if (c.has("back")) { k.back = c.get("back").num(0); k.hasBack = true; }
      if (c.get("captureEnd").isNum()) k.captureEnd = c.get("captureEnd").n;
      if (c.get("duration").isNum()) k.duration = c.get("duration").n;
      cmds.push_back(k);
    } else if (type == "stop") {
      cmds.erase(std::remove_if(cmds.begin(), cmds.end(), [&](const Cmd& x) { return x.type == "start" && x.at >= at; }), cmds.end());
      Cmd k; k.type = "stop"; k.at = at; cmds.push_back(k);
    } else if (type == "map") {
      Cmd k; k.type = "map"; k.at = at; k.map = cleanMap(c.get("map"));
      k.hasRates = cleanSlots(c.get("rates"), k.map.size(), 1, -4, 4, k.rates);
      k.hasGains = cleanSlots(c.get("gains"), k.map.size(), 1, 0, 1.5, k.gains);
      cmds.push_back(k);
    } else if (type == "sustain") {
      for (auto& x : cmds) if (x.type == "start") x.duration = NAN;
      end = INFINITY;
    }
    std::stable_sort(cmds.begin(), cmds.end(), [](const Cmd& a, const Cmd& b) { return a.at < b.at; });
  }
  void apply(const Cmd& c) {
    char b[160];
    if (c.type == "stop") { target = 0; activeF = false; std::snprintf(b, sizeof b, "{\"type\":\"stopped\",\"frame\":%lld}", (long long)frame); post(b); return; }
    if (c.type == "map") { map = c.map; rates = c.rates; gains = c.gains; hasRates = c.hasRates; hasGains = c.hasGains; return; }
    double back = std::isfinite(c.captureEnd) ? frame - std::llround(c.captureEnd) : std::llround(c.hasBack && c.back ? c.back : c.length) - c.length;
    int64_t age = (int64_t)std::max(0.0, back) + c.length;
    if (age > filled) { std::snprintf(b, sizeof b, "{\"type\":\"warming\",\"framesNeeded\":%lld}", (long long)(age - filled)); post(b); return; }
    length = c.length; map = c.map; rates = c.rates; gains = c.gains; hasRates = c.hasRates; hasGains = c.hasGains; g = 1;
    position = std::fmod(std::fmod((double)std::llround(c.phase) + frame - c.at, length) + length, length);
    captureCount++;
    for (int ch = 0; ch < 2; ch++) for (int i = 0; i < c.length; i++) snap[ch][i] = ring[ch][(size_t)((write - age + i + capacity) % capacity)];
    lastAddress = -1; jumpRemaining = 0; activeF = true; target = 1;
    end = std::isfinite(c.duration) ? frame + std::max<int64_t>(1, std::llround(c.duration)) : INFINITY;
    std::snprintf(b, sizeof b, "{\"type\":\"started\",\"frame\":%lld,\"length\":%d,\"phase\":%.3f,\"sourceStart\":%lld}", (long long)frame, length, position, (long long)(frame - age));
    post(b);
  }
  double sample(int ch, double address) {
    double p = std::fmod(std::fmod(address, length) + length, length);
    int j = (int)p; double f = p - j;
    return snap[ch][j] * (1 - f) + snap[ch][(j + 1) % length] * f;
  }
  void process(int64_t, double) override {
    out.clear(2);
    frame = E->frame;
    const double fadeStep = 1 / std::max(1.0, rate * .004);
    for (int i = 0; i < Q; i++) {
      while (!cmds.empty() && cmds.front().at <= frame) { Cmd c = cmds.front(); cmds.erase(cmds.begin()); apply(c); }
      if (activeF && frame >= end) { activeF = false; target = 0; char b[80]; std::snprintf(b, sizeof b, "{\"type\":\"stopped\",\"frame\":%lld}", (long long)frame); post(b); }
      mix += std::max(-fadeStep, std::min(fadeStep, target - mix));
      if (std::fabs(mix - target) < 1e-9) mix = target;
      double address = 0, rr = 1, gt = 1;
      if (length) {
        double part = (double)length / map.size();
        int slot = (int)std::floor(position / part) % (int)map.size();
        if (hasRates) rr = rates[slot];
        if (hasGains) gt = gains[slot];
        address = std::fmod(map[slot] * length + (position - slot * part) * rr, length);
        if (address < 0) address += length;
        if (lastAddress >= 0) {
          double expected = std::fmod(lastAddress + lastRate, length);
          if (expected < 0) expected += length;
          double delta = std::fabs(address - expected);
          if (std::min(delta, length - delta) > .05) { oldAddress = expected; oldRate = lastRate; jumpRemaining = fade; }
        }
      }
      g += (gt - g) * gk;
      for (int ch = 0; ch < 2; ch++) {
        float raw = inb.silent ? 0.f : (inb.ch > ch ? inb.d[ch][i] : inb.d[0][i]);
        float dry = std::isfinite(raw) ? raw : 0.f;
        ring[ch][(size_t)write] = dry;
        double wet = length ? sample(ch, address) : 0;
        if (jumpRemaining && length) { double old = sample(ch, oldAddress); double wgt = (double)jumpRemaining / fade; wet = wet * (1 - wgt) + old * wgt; }
        wet *= g;
        out.d[ch][i] = (float)(dry * (1 - mix) + wet * mix);
      }
      if (jumpRemaining) { jumpRemaining--; double o = std::fmod(oldAddress + oldRate, std::max(1, length)); if (o < 0) o += length; oldAddress = o; }
      lastAddress = address; lastRate = rr;
      write = (write + 1) % capacity;
      filled = std::min<int64_t>(filled + 1, capacity);
      frame++;
      if (activeF || mix > 0) position = std::fmod(position + 1, std::max(1, length));
    }
  }
};

Node* makeWorklet(Engine& E, const std::string& name, const Json& opts) {
  WorkletNode* n = nullptr;
  const Json& po = opts.get("processorOptions");
  if (name == "acid-ladder-v1") n = new LadderProc(E);
  else if (name == "acid-crusher-v3") n = new CrusherProc();
  else if (name == "acid-vocal-lofi-v1") n = new LofiProc();
  else if (name == "acid-master-crush-v1") n = new MasterCrushProc();
  else if (name == "acid-grid-v3") n = new GridProc(E);
  else if (name == "acid-zldyn-v1") n = new CompNode(E, (int)po.get("preDelay").num(0), (float)po.get("attackScale").num(1), po.get("instant").truthy(), "zldyn");
  if (!n) return nullptr;
  n->E = &E;
  n->configure(opts);
  return n;
}

}  // namespace wan
