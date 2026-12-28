// Node types: Gain, Oscillator, AudioBufferSource, ConstantSource, BiquadFilter, WaveShaper, Delay,
// StereoPanner, Analyser, DynamicsCompressor, MediaStreamDestination (recorder).
#include "tplimit.h"
#include <algorithm>
#include <climits>
#include <cstdio>

#include "json.h"
#include "third_party/pffft/pffft.h"
#include "wan.h"

namespace wan {

Node* makeWorklet(Engine& E, const std::string& name, const Json& opts);  // procs.cpp
Node* makeConvolver(Engine& E, const Json& opts);                         // conv.cpp
Node* makeCompressor(Engine& E, const Json& opts);                        // procs.cpp

static inline float nyq(Engine& E) { return E.sr * 0.5f; }

// ----------------------------------------------------------------- Destination
struct DestNode : Node {
  DestNode() { kind = "destination"; chCount = 2; chMode = EXPLICIT; numOutputs = 0; }
  int outChannels(int) override { return 2; }
  void process(int64_t, double) override {
    out.clear(2);
    out.silent = inb.silent;
    if (inb.ch == 2) std::memcpy(out.d, inb.d, sizeof(out.d));
    else { std::memcpy(out.d[0], inb.d[0], Q * 4); std::memcpy(out.d[1], inb.d[0], Q * 4); }
  }
};

// ----------------------------------------------------------------- Gain
struct GainNode : Node {
  Param gain;
  GainNode() { kind = "gain"; gain.init("gain", 1, -3.4e38f, 3.4e38f, true); params = {&gain}; }
  void process(int64_t, double) override {
    out.clear(inb.ch);
    out.silent = inb.silent;
    if (inb.silent) return;
    for (int c = 0; c < inb.ch; c++) {
      const float* x = inb.d[c]; float* y = out.d[c];
      if (!gain.varies) { float g = gain.vals[0]; for (int k = 0; k < Q; k++) y[k] = x[k] * g; }
      else for (int k = 0; k < Q; k++) y[k] = x[k] * gain.vals[k];
    }
  }
};

// ----------------------------------------------------------------- scheduled sources
struct SourceNode : Node {
  int64_t startF = -1, stopF = LLONG_MAX;
  double startExact = 0;  // start time in frames, unrounded
  bool ended = false, notified = false;
  SourceNode() { numInputs = 0; }
  bool isSource() override { return true; }
  bool active() override { return startF >= 0 && !ended; }
  bool finished() override { return ended || (startF < 0 && released); }
  // the slice of this quantum the source plays in: [a, b) relative to the quantum
  bool range(int& a, int& b) {
    int64_t f0 = E->frame;
    if (startF < 0 || ended) return false;
    if (f0 >= stopF) { finish(); return false; }
    a = (int)std::max<int64_t>(0, startF - f0);
    b = (int)std::min<int64_t>(Q, stopF - f0);
    return a < Q && b > a;
  }
  void finish() {
    if (ended) return;
    ended = true;
    if (!notified) { notified = true; E->postEnded(id); }
  }
  virtual void onStart(double offset, double duration) {}
};

void startSource(Node* n, double when, double offset, double duration) {
  auto* s = dynamic_cast<SourceNode*>(n);
  if (!s || s->startF >= 0) return;
  double now = s->E->frame / (double)s->E->sr;
  s->startExact = std::max(when, now) * s->E->sr;
  s->startF = (int64_t)std::ceil(s->startExact - 1e-6);
  s->onStart(offset, duration);
}

void stopSource(Node* n, double when) {
  auto* s = dynamic_cast<SourceNode*>(n);
  if (!s) return;
  double now = s->E->frame / (double)s->E->sr;
  int64_t f = (int64_t)std::ceil(std::max(when, now) * s->E->sr - 1e-6);
  if (s->startF >= 0 && f < s->startF) f = s->startF;
  s->stopF = f;
}

// ----------------------------------------------------------------- Oscillator (band-limited tables, as Blink does)
struct WaveTables {
  int N = 4096, ranges = 36;
  float lowest = 0;
  std::vector<std::vector<float>> t;
};

static std::map<std::pair<int, int>, std::shared_ptr<WaveTables>> gTables;
static std::mutex gTablesMu;

static std::shared_ptr<WaveTables> tablesFor(float sr, int type) {
  std::lock_guard<std::mutex> g(gTablesMu);
  auto key = std::make_pair((int)sr, type);
  auto it = gTables.find(key);
  if (it != gTables.end()) return it->second;
  auto W = std::make_shared<WaveTables>();
  W->N = sr <= 24000 ? 2048 : sr <= 88200 ? 4096 : 16384;
  W->ranges = (int)(3.0f * std::log2((float)W->N));
  W->lowest = sr / W->N;
  int N = W->N, half = N / 2;
  PFFFT_Setup* setup = pffft_new_setup(N, PFFFT_REAL);
  std::vector<float> spec(N), outv(N), work(N);
  float norm = 1;
  int nr = (type == 0) ? 1 : W->ranges;  // sine: one table is enough
  for (int r = 0; r < nr; r++) {
    float cull = std::pow(2.0f, -(r * 400.0f) / 1200.0f);
    int partials = (int)(cull * half);
    std::fill(spec.begin(), spec.end(), 0.f);
    for (int n = 1; n < half && n <= partials; n++) {
      double b = 0;
      switch (type) {
        case 0: b = n == 1 ? 1 : 0; break;                                    // sine
        case 1: b = (n & 1) ? 4.0 / (n * M_PI) : 0; break;                     // square
        case 2: b = 2.0 / (n * M_PI) * ((n & 1) ? 1 : -1); break;              // sawtooth
        case 3: b = (n & 1) ? 8.0 / ((n * M_PI) * (n * M_PI)) * (((n - 1) & 2) ? -1 : 1) : 0; break;  // triangle
      }
      spec[2 * n] = 0;            // real part
      spec[2 * n + 1] = (float)(-b / 2);  // imaginary part
    }
    pffft_transform_ordered(setup, spec.data(), outv.data(), work.data(), PFFFT_BACKWARD);
    if (r == 0) { float m = 0; for (float v : outv) m = std::max(m, std::fabs(v)); norm = m > 0 ? 1.f / m : 1.f; }
    for (auto& v : outv) v *= norm;
    W->t.push_back(outv);
  }
  pffft_destroy_setup(setup);
  gTables[key] = W;
  return W;
}

struct OscNode : SourceNode {
  Param freq, detune;
  int type = 0;  // 0 sine 1 square 2 saw 3 triangle
  double phase = 0;
  bool begun = false;
  std::shared_ptr<WaveTables> W;
  OscNode(Engine& E) {
    kind = "osc";
    freq.init("frequency", 440, -nyq(E), nyq(E), true);
    detune.init("detune", 0, -153600, 153600, true);
    params = {&freq, &detune};
  }
  int outChannels(int) override { return 1; }
  void set(const std::string& p, const Json& v) override {
    if (p == "type") {
      const std::string& s = v.s;
      type = s == "square" ? 1 : s == "sawtooth" ? 2 : s == "triangle" ? 3 : 0;
      W.reset();
    }
  }
  void process(int64_t, double) override {
    out.clear(1);
    int a, b;
    if (!range(a, b)) return;
    if (!W) W = tablesFor(E->sr, type);
    const int N = W->N;
    const double scale = N / (double)E->sr;
    const int nr = (int)W->t.size();
    float* y = out.d[0];
    const bool fixed = !freq.varies && !detune.varies;
    float f0 = freq.vals[0] * std::pow(2.f, detune.vals[0] / 1200.f);
    int i1 = 0, i2 = 0; float tf = 0;
    auto pick = [&](float f) {
      f = std::fabs(f);
      if (nr == 1) { i1 = i2 = 0; tf = 0; return; }
      float ratio = f > 0 ? f / W->lowest : 0.5f;
      float pr = 1 + std::log2(ratio) * 1200.f / 400.f;
      pr = std::max(0.f, std::min(pr, (float)(nr - 1)));
      i1 = (int)pr; i2 = i1 < nr - 1 ? i1 + 1 : i1; tf = pr - i1;
    };
    if (fixed) pick(f0);
    // Chrome quirk, kept for an identical sound: in the quantum where an oscillator starts mid-way (at offset a),
    // it reads its frequency/detune values from the start of that quantum (index k - a), not from frame k. With an
    // envelope that begins at the start time, the first up to 128 samples play the param's earlier value (often 440 Hz).
    const int shift = (startF > E->frame && startF < E->frame + Q) ? a : 0;
    for (int k = a; k < b; k++) {
      float f = fixed ? f0 : freq.vals[k - shift] * std::pow(2.f, detune.vals[k - shift] / 1200.f);
      float nyquist = E->sr * 0.5f;
      if (f > nyquist) f = nyquist; else if (f < -nyquist) f = -nyquist;
      // sub-sample start, as Chrome: the phase is advanced by the fraction only when the frequency is not automated
      // in this quantum (Chrome's sample-accurate path skips it)
      if (!begun) { begun = true; phase = fixed ? std::max(0.0, startF - startExact) * f * scale : 0.0; }
      if (!fixed) pick(f);
      int ri = (int)phase;
      float fr = (float)(phase - ri);
      int ri2 = (ri + 1) & (N - 1);
      const float* hi = W->t[i1].data();
      const float* lo = W->t[i2].data();
      float sh = hi[ri] + (hi[ri2] - hi[ri]) * fr;
      float sl = lo[ri] + (lo[ri2] - lo[ri]) * fr;
      y[k] = sh + (sl - sh) * tf;
      phase += f * scale;
      if (phase >= N) phase -= N * std::floor(phase / N);
      else if (phase < 0) phase += N * std::ceil(-phase / N);
    }
    if (E->frame + Q >= stopF) finish();
  }
};

// ----------------------------------------------------------------- ConstantSource
struct ConstNode : SourceNode {
  Param offset;
  ConstNode() { kind = "const"; offset.init("offset", 1, -3.4e38f, 3.4e38f, true); params = {&offset}; }
  int outChannels(int) override { return 1; }
  void process(int64_t, double) override {
    out.clear(1);
    int a, b;
    if (!range(a, b)) return;
    for (int k = a; k < b; k++) out.d[0][k] = offset.vals[k];
    if (E->frame + Q >= stopF) finish();
  }
};

// ----------------------------------------------------------------- AudioBufferSource
struct BufSrcNode : SourceNode {
  Param rate, detune;
  std::shared_ptr<Buffer> buf;
  bool loop = false;
  double loopStart = 0, loopEnd = 0;
  double pos = 0;          // read position in buffer frames
  double startOffset = 0;  // seconds
  double durFrames = -1;   // buffer frames to play (duration argument)
  double played = 0;
  bool begun = false;
  BufSrcNode() {
    kind = "buffer";
    rate.init("playbackRate", 1, -3.4e38f, 3.4e38f, false);
    detune.init("detune", 0, -3.4e38f, 3.4e38f, false);
    params = {&rate, &detune};
  }
  int outChannels(int) override { return buf ? buf->ch : 1; }
  void set(const std::string& p, const Json& v) override {
    if (p == "loop") loop = v.truthy();
    else if (p == "loopStart") loopStart = v.num(0);
    else if (p == "loopEnd") loopEnd = v.num(0);
  }
  void onStart(double offset, double duration) override {
    startOffset = std::max(0.0, offset);
    if (duration >= 0) durFrames = duration;  // seconds of buffer time, converted when the buffer is known
    else durFrames = -1;
  }
  void process(int64_t, double) override {
    int ch = buf ? buf->ch : 1;
    out.clear(ch);
    int a, b;
    if (!range(a, b)) return;
    if (!buf || buf->len == 0) { if (!loop) finish(); return; }
    const double bsr = buf->sr, len = buf->len;
    double r = rate.vals[0] * std::pow(2.0, detune.vals[0] / 1200.0) * bsr / E->sr;
    if (!begun) {
      // as Chrome: the offset is rounded to a whole buffer frame; a start time between two frames moves the
      // read position by that fraction (sub-sample accurate start)
      begun = true;
      pos = std::floor(startOffset * bsr + 0.5) + std::max(0.0, startF - startExact) * r;
      if (durFrames >= 0) durFrames *= bsr;
    }
    double ls = 0, le = len;
    if (loop && (loopStart > 0 || loopEnd > 0) && loopStart >= 0 && loopEnd > 0 && loopStart < loopEnd) {
      ls = loopStart * bsr; le = std::min(len, loopEnd * bsr);
    }
    const float* d0 = buf->data[0].data();
    const float* d1 = ch > 1 ? buf->data[1].data() : d0;
    for (int k = a; k < b; k++) {
      if (loop) {
        if (r >= 0 && pos >= le) pos = ls + std::fmod(pos - ls, std::max(1e-9, le - ls));
        else if (r < 0 && pos < ls) pos = le - std::fmod(ls - pos, std::max(1e-9, le - ls));
      } else if (pos >= len || pos < 0) { finish(); break; }
      if (durFrames >= 0 && played >= durFrames) { finish(); break; }
      int i0 = (int)pos;
      double fr = pos - i0;
      int i1 = i0 + 1;
      if (i1 >= len) i1 = loop ? (int)ls : i0;
      out.d[0][k] = (float)(d0[i0] + (d0[i1] - d0[i0]) * fr);
      if (ch > 1) out.d[1][k] = (float)(d1[i0] + (d1[i1] - d1[i0]) * fr);
      pos += r;
      played += std::fabs(r);
    }
    if (!ended && E->frame + Q >= stopF) finish();
  }
};

void setSourceBuffer(Node* n, std::shared_ptr<Buffer> b) {
  if (auto* s = dynamic_cast<BufSrcNode*>(n)) { s->buf = b; return; }
  extern void setConvolverBuffer(Node*, std::shared_ptr<Buffer>);
  setConvolverBuffer(n, b);
}

// ----------------------------------------------------------------- BiquadFilter
struct BiquadNode : Node {
  Param freq, detune, Qp, gain;
  int type = 0;  // 0 lowpass 1 highpass 2 bandpass 3 lowshelf 4 highshelf 5 peaking 6 notch 7 allpass
  double z[2][4] = {{0}};  // x1 x2 y1 y2 per channel
  double b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  float cf = -1, cq = -1, cg = -1, cd = -1; int ct = -1;
  BiquadNode(Engine& E) {
    kind = "biquad";
    freq.init("frequency", 350, 0, nyq(E), true);
    detune.init("detune", 0, -153600, 153600, true);
    Qp.init("Q", 1, -3.4e38f, 3.4e38f, true);
    gain.init("gain", 0, -3.4e38f, 1541, true);
    params = {&freq, &detune, &Qp, &gain};
  }
  int tailQ() override { return 64; }
  void set(const std::string& p, const Json& v) override {
    if (p == "type") {
      static const char* names[] = {"lowpass", "highpass", "bandpass", "lowshelf", "highshelf", "peaking", "notch", "allpass"};
      for (int i = 0; i < 8; i++) if (v.s == names[i]) type = i;
    }
  }
  void coeffs(double f, double Qv, double G) {
    double nf = f / (E->sr * 0.5);
    double B0 = 1, B1 = 0, B2 = 0, A0 = 1, A1 = 0, A2 = 0;
    switch (type) {
      case 0: {  // lowpass
        nf = std::max(0.0, std::min(1.0, nf));
        if (nf >= 1) { B0 = 1; }
        else if (nf > 0) {
          double res = std::pow(10.0, Qv / 20), th = M_PI * nf, al = std::sin(th) / (2 * res), cw = std::cos(th), be = (1 - cw) / 2;
          B0 = be; B1 = 2 * be; B2 = be; A0 = 1 + al; A1 = -2 * cw; A2 = 1 - al;
        } else { B0 = 0; }
        break;
      }
      case 1: {  // highpass
        nf = std::max(0.0, std::min(1.0, nf));
        if (nf >= 1) { B0 = 0; }
        else if (nf > 0) {
          double res = std::pow(10.0, Qv / 20), th = M_PI * nf, al = std::sin(th) / (2 * res), cw = std::cos(th), be = (1 + cw) / 2;
          B0 = be; B1 = -2 * be; B2 = be; A0 = 1 + al; A1 = -2 * cw; A2 = 1 - al;
        } else { B0 = 1; }
        break;
      }
      case 2: {  // bandpass
        nf = std::max(0.0, nf);
        if (nf > 0 && nf < 1) {
          double w0 = M_PI * nf;
          if (Qv > 0) { double al = std::sin(w0) / (2 * Qv), k = std::cos(w0); B0 = al; B1 = 0; B2 = -al; A0 = 1 + al; A1 = -2 * k; A2 = 1 - al; }
          else { B0 = 1; }
        } else { B0 = 0; }
        break;
      }
      case 3: {  // lowshelf
        nf = std::max(0.0, std::min(1.0, nf));
        double A = std::pow(10.0, G / 40);
        if (nf >= 1) { B0 = A * A; }
        else if (nf > 0) {
          double w0 = M_PI * nf, al = 0.5 * std::sin(w0) * std::sqrt((A + 1 / A) * (1 / 1.0 - 1) + 2), k = std::cos(w0), k2 = 2 * std::sqrt(A) * al;
          double ap = A + 1, am = A - 1;
          B0 = A * (ap - am * k + k2); B1 = 2 * A * (am - ap * k); B2 = A * (ap - am * k - k2);
          A0 = ap + am * k + k2; A1 = -2 * (am + ap * k); A2 = ap + am * k - k2;
        } else { B0 = 1; }
        break;
      }
      case 4: {  // highshelf
        nf = std::max(0.0, std::min(1.0, nf));
        double A = std::pow(10.0, G / 40);
        if (nf >= 1) { B0 = 1; }
        else if (nf > 0) {
          double w0 = M_PI * nf, al = 0.5 * std::sin(w0) * std::sqrt((A + 1 / A) * (1 / 1.0 - 1) + 2), k = std::cos(w0), k2 = 2 * std::sqrt(A) * al;
          double ap = A + 1, am = A - 1;
          B0 = A * (ap + am * k + k2); B1 = -2 * A * (am + ap * k); B2 = A * (ap + am * k - k2);
          A0 = ap - am * k + k2; A1 = 2 * (am - ap * k); A2 = ap - am * k - k2;
        } else { B0 = A * A; }
        break;
      }
      case 5: {  // peaking
        nf = std::max(0.0, nf);
        double A = std::pow(10.0, G / 40);
        if (nf > 0 && nf < 1) {
          if (Qv > 0) { double w0 = M_PI * nf, al = std::sin(w0) / (2 * Qv), k = std::cos(w0); B0 = 1 + al * A; B1 = -2 * k; B2 = 1 - al * A; A0 = 1 + al / A; A1 = -2 * k; A2 = 1 - al / A; }
          else { B0 = A * A; }
        } else { B0 = 1; }
        break;
      }
      case 6: {  // notch
        nf = std::max(0.0, nf);
        if (nf > 0 && nf < 1) {
          if (Qv > 0) { double w0 = M_PI * nf, al = std::sin(w0) / (2 * Qv), k = std::cos(w0); B0 = 1; B1 = -2 * k; B2 = 1; A0 = 1 + al; A1 = -2 * k; A2 = 1 - al; }
          else { B0 = 0; }
        } else { B0 = 1; }
        break;
      }
      case 7: {  // allpass
        nf = std::max(0.0, nf);
        if (nf > 0 && nf < 1) {
          if (Qv > 0) { double w0 = M_PI * nf, al = std::sin(w0) / (2 * Qv), k = std::cos(w0); B0 = 1 - al; B1 = -2 * k; B2 = 1 + al; A0 = 1 + al; A1 = -2 * k; A2 = 1 - al; }
          else { B0 = -1; }
        } else { B0 = 1; }
        break;
      }
    }
    double ia = 1 / A0;
    b0 = B0 * ia; b1 = B1 * ia; b2 = B2 * ia; a1 = A1 * ia; a2 = A2 * ia;
  }
  void process(int64_t, double) override {
    out.clear(inb.ch);
    const bool per = freq.varies || detune.varies || Qp.varies || gain.varies;
    if (!per) {
      float f = freq.vals[0], d = detune.vals[0], qv = Qp.vals[0], g = gain.vals[0];
      if (f != cf || d != cd || qv != cq || g != cg || type != ct) {
        cf = f; cd = d; cq = qv; cg = g; ct = type;
        double ff = f * std::pow(2.0, d / 1200.0);
        coeffs(std::min<double>(std::max(0.0, ff), E->sr * 0.5), qv, g);
      }
    } else cf = -1;
    for (int c = 0; c < inb.ch; c++) {
      double x1 = z[c][0], x2 = z[c][1], y1 = z[c][2], y2 = z[c][3];
      const float* x = inb.d[c];
      float* y = out.d[c];
      for (int k = 0; k < Q; k++) {
        if (per && (c == 0 || inb.ch == 1)) {
          double ff = freq.vals[k] * std::pow(2.0, detune.vals[k] / 1200.0);
          coeffs(std::min<double>(std::max(0.0, ff), E->sr * 0.5), Qp.vals[k], gain.vals[k]);
          if (inb.ch > 1) { coefK[0][k] = b0; coefK[1][k] = b1; coefK[2][k] = b2; coefK[3][k] = a1; coefK[4][k] = a2; }
        } else if (per) { b0 = coefK[0][k]; b1 = coefK[1][k]; b2 = coefK[2][k]; a1 = coefK[3][k]; a2 = coefK[4][k]; }
        double xv = x[k];
        double yv = b0 * xv + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = xv; y2 = y1; y1 = yv;
        y[k] = (float)yv;
      }
      if (std::fabs(y1) < 1e-30) y1 = 0;
      if (std::fabs(y2) < 1e-30) y2 = 0;
      z[c][0] = x1; z[c][1] = x2; z[c][2] = y1; z[c][3] = y2;
    }
  }
  double coefK[5][Q];
};

// ----------------------------------------------------------------- WaveShaper with 2x/4x oversampling
// 2x resamplers with the same kernels as Chrome's WaveShaper oversampling (Blackman-windowed sinc, 128 taps),
// so the tone and the 128-frame latency of '2x' match the browser.
struct Kernels {
  float up[128];     // half-sample interpolator
  float upRev[128];  // the same, reversed
  float down[128];   // odd taps of the half-band low-pass (centre tap is 0.5)
  Kernels() {
    const double alpha = 0.16, a0 = 0.5 * (1 - alpha), a1 = 0.5, a2 = 0.5 * alpha;
    double su = 0;
    for (int i = 0; i < 128; i++) {
      double s = M_PI * (i - 64 + 0.5);
      double sinc = s == 0 ? 1.0 : std::sin(s) / s;
      double x = (i + 0.5) / 128.0;
      double w = a0 - a1 * std::cos(2 * M_PI * x) + a2 * std::cos(4 * M_PI * x);
      up[i] = (float)(sinc * w);
      su += up[i];
    }
    for (auto& v : up) v = (float)(v / su);
    for (int i = 0; i < 128; i++) upRev[i] = up[127 - i];
    // half-band: taps at odd offsets d = 2i-127 (i = 0..127) around the centre, window over 255 taps
    double sd = 0;
    for (int i = 0; i < 128; i++) {
      int d = 2 * i - 127;
      double s = M_PI * d * 0.5;
      double sinc = std::sin(s) / s;
      double x = (d + 128.0) / 256.0;
      double w = a0 - a1 * std::cos(2 * M_PI * x) + a2 * std::cos(4 * M_PI * x);
      down[i] = (float)(0.5 * sinc * w);
      sd += down[i];
    }
    for (auto& v : down) v = (float)(v * 0.5 / sd);
  }
};
static const Kernels& kern() { static Kernels k; return k; }

// Causal FIR of up to 129 taps over blocks of 128, by overlap-save with a 256-point real FFT (pffft):
// about four times cheaper than the direct form, same result to float rounding.
struct ABuf {
  float* p;
  explicit ABuf(int n) : p((float*)pffft_aligned_malloc(sizeof(float) * n)) { std::memset(p, 0, sizeof(float) * n); }
  ~ABuf() { pffft_aligned_free(p); }
  ABuf(const ABuf&) = delete;
  ABuf& operator=(const ABuf&) = delete;
};
static PFFFT_Setup* fft256() { static PFFFT_Setup* s = pffft_new_setup(256, PFFFT_REAL); return s; }
static const float* firSpectrum(const float* h, int L) {  // kept for the life of the process
  ABuf t(256), w(256);
  float* H = (float*)pffft_aligned_malloc(sizeof(float) * 256);
  for (int i = 0; i < L; i++) t.p[i] = h[i];
  pffft_transform(fft256(), t.p, H, w.p, PFFFT_FORWARD);
  return H;
}
struct Fir128 {
  const float* H = nullptr;
  ABuf x{256}, X{256}, Y{256}, y{256}, w{256};
  void block(const float* in, float* out) {  // 128 in, 128 out; x keeps the previous block in its first half
    std::memcpy(x.p + 128, in, 128 * sizeof(float));
    pffft_transform(fft256(), x.p, X.p, w.p, PFFFT_FORWARD);
    pffft_zconvolve_scale(fft256(), X.p, H, Y.p, 1.0f / 256);
    pffft_transform(fft256(), Y.p, y.p, w.p, PFFFT_BACKWARD);
    std::memcpy(out, y.p + 128, 128 * sizeof(float));
    std::memcpy(x.p, x.p + 128, 128 * sizeof(float));
  }
};
static const float* upSpectrum() { static const float* H = firSpectrum(kern().up, 128); return H; }
static const float* downSpectrum() {
  static const float* H = [] { float h[129]; h[0] = 0; for (int j = 1; j <= 128; j++) h[j] = kern().down[128 - j]; return firSpectrum(h, 129); }();
  return H;
}

struct Up2 {
  Fir128 f;
  float prev[128] = {0};  // previous input block, for the delayed even outputs
  Up2() { f.H = upSpectrum(); }
  void run(const float* x, float* y, int n) {  // y has 2n samples; n is a multiple of 128
    for (int b = 0; b < n; b += 128) {
      float odd[128];
      f.block(x + b, odd);
      for (int i = 0; i < 128; i++) {
        y[2 * (b + i)] = i >= 64 ? x[b + i - 64] : prev[64 + i];  // x[i - 64]
        y[2 * (b + i) + 1] = odd[i];
      }
      std::memcpy(prev, x + b, sizeof(prev));
    }
  }
};

struct Down2 {
  Fir128 f;
  float evPrev[64] = {0};  // last 64 even samples of the previous block
  Down2() { f.H = downSpectrum(); }
  void run(const float* x, float* y, int n) {  // x has 2n samples; n is a multiple of 128
    for (int b = 0; b < n; b += 128) {
      float od[128], ev[128], z[128];
      for (int i = 0; i < 128; i++) { ev[i] = x[2 * (b + i)]; od[i] = x[2 * (b + i) + 1]; }
      f.block(od, z);
      for (int i = 0; i < 128; i++) y[b + i] = 0.5f * (i >= 64 ? ev[i - 64] : evPrev[i]) + z[i];
      std::memcpy(evPrev, ev + 64, sizeof(evPrev));
    }
  }
};

struct ShaperNode : Node {
  std::shared_ptr<std::vector<float>> curve;
  int os = 1;
  Up2 u1[2], u2[2];
  Down2 d1[2], d2[2];
  ShaperNode() { kind = "shaper"; }
  std::string profTag() override { return os == 1 ? "" : os == 2 ? "2x" : "4x"; }
  int tailQ() override { return 2; }
  void set(const std::string& p, const Json& v) override {
    if (p == "oversample") os = v.s == "4x" ? 4 : v.s == "2x" ? 2 : 1;
  }
  static inline float shape(const std::vector<float>& c, float x) {
    const int N = (int)c.size();
    float v = (N - 1) * 0.5f * (x + 1);
    if (v <= 0) return c[0];
    if (v >= N - 1) return c[N - 1];
    int k = (int)v;
    float f = v - k;
    return c[k] + (c[k + 1] - c[k]) * f;
  }
  void process(int64_t, double) override {
    out.clear(inb.ch);
    out.silent = inb.silent;
    if (!curve || curve->empty()) { std::memcpy(out.d, inb.d, sizeof(out.d)); return; }
    const auto& c = *curve;
    for (int ch = 0; ch < inb.ch; ch++) {
      if (os == 1) { for (int k = 0; k < Q; k++) out.d[ch][k] = shape(c, inb.d[ch][k]); continue; }
      float a[Q * 2], b[Q * 4];
      u1[ch].run(inb.d[ch], a, Q);
      if (os == 2) {
        for (int k = 0; k < Q * 2; k++) a[k] = shape(c, a[k]);
        d1[ch].run(a, out.d[ch], Q);
      } else {
        u2[ch].run(a, b, Q * 2);
        for (int k = 0; k < Q * 4; k++) b[k] = shape(c, b[k]);
        d2[ch].run(b, a, Q * 2);
        d1[ch].run(a, out.d[ch], Q);
      }
    }
  }
};

void setShaperCurve(Node* n, std::shared_ptr<std::vector<float>> c) {
  if (auto* s = dynamic_cast<ShaperNode*>(n)) s->curve = (c && !c->empty()) ? c : nullptr;
}

// ----------------------------------------------------------------- Delay (feedback loops supported, >= 1 quantum)
struct DelayNode : Node {
  Param time;
  double maxDelay = 1;
  std::vector<float> buf[2];
  int size = 0, w = 0, ringCh = 1;
  int tailFrames = 0;
  DelayNode(Engine& E, double maxD) {
    kind = "delay";
    maxDelay = std::max(0.001, std::min(180.0, maxD));
    time.init("delayTime", 0, 0, (float)maxDelay, true);
    params = {&time};
    size = (int)std::ceil(maxDelay * E.sr) + Q * 2 + 4;
    buf[0].assign(size, 0.f);
    buf[1].assign(size, 0.f);
  }
  int tailQ() override { return (int)(maxDelay * E->sr / Q) + 2; }
  float read(int c, double d) {
    double rp = w - d;
    while (rp < 0) rp += size;
    int i0 = (int)rp;
    double f = rp - i0;
    int i1 = (i0 + 1) % size;
    return (float)(buf[c][i0] + (buf[c][i1] - buf[c][i0]) * f);
  }
  // Output first (from what is already in the ring), then take this quantum's input: a delay inside a
  // feedback loop reads its own past, exactly like the browser's split delay reader/writer.
  Bus& pull(int64_t q) override {
    if (lastQ == q || visiting) return out;
    double t0 = E->frame / (double)E->sr;
    time.compute(*E, q, t0);
    float minD = time.vals[0];
    for (int k = 1; k < Q; k++) minD = std::min(minD, time.vals[k]);
    // Chrome breaks a feedback cycle by handing the loop the previous quantum's output, so every pass around a
    // delay loop takes delayTime + 128 frames. Input first, then read, gives exactly that.
    bool longEnough = false;
    (void)minD;
    visiting = true;
    if (longEnough) {
      int ch = ringCh;
      out.clear(ch);
      int w0 = w;
      for (int k = 0; k < Q; k++) {
        double d = time.vals[k] * E->sr;
        for (int c = 0; c < ch; c++) out.d[c][k] = readAt(c, w0 + k, d);
      }
      { float m = 0; for (int c = 0; c < out.ch; c++) for (int k = 0; k < Q; k++) m = std::max(m, std::fabs(out.d[c][k])); out.silent = !(m > 1e-10f); }
      lastQ = q;  // re-entry from the loop sees this quantum's output
      mixInputs(q);
      write(inb);
    } else {
      mixInputs(q);
      write(inb);
      int ch = ringCh;
      out.clear(ch);
      for (int k = 0; k < Q; k++) {
        double d = std::max(0.0, (double)time.vals[k] * E->sr);
        for (int c = 0; c < ch; c++) out.d[c][k] = readAt(c, w - Q + k, d);
      }
    }
    float m = 0;
    for (int c = 0; c < out.ch; c++) for (int k = 0; k < Q; k++) m = std::max(m, std::fabs(out.d[c][k]));
    out.silent = !(m > 1e-10f);
    if (inb.silent && out.silent) quietQ++; else quietQ = 0;
    visiting = false;
    lastQ = q;
    return out;
  }
  float readAt(int c, int pos, double d) {
    double rp = pos - d;
    while (rp < 0) rp += size;
    while (rp >= size) rp -= size;
    int i0 = (int)rp;
    double f = rp - i0;
    int i1 = i0 + 1 == size ? 0 : i0 + 1;
    return (float)(buf[c][i0] + (buf[c][i1] - buf[c][i0]) * f);
  }
  void write(const Bus& in) {
    if (!in.silent && in.ch > ringCh) ringCh = in.ch;
    for (int k = 0; k < Q; k++) {
      for (int c = 0; c < ringCh; c++) {
        float v = in.silent ? 0.f : (in.ch == 1 ? in.d[0][k] : in.d[c][k]);
        buf[c][w] = v;
      }
      w = w + 1 == size ? 0 : w + 1;
    }
  }
};

// ----------------------------------------------------------------- StereoPanner
struct PanNode : Node {
  Param pan;
  PanNode() { kind = "pan"; chMode = CLAMPED; chCount = 2; pan.init("pan", 0, -1, 1, true); params = {&pan}; }
  int outChannels(int) override { return 2; }
  void process(int64_t, double) override {
    out.clear(2);
    out.silent = inb.silent;
    if (inb.silent) return;
    for (int k = 0; k < Q; k++) {
      float p = pan.vals[k];
      if (inb.ch == 1) {
        float x = (p + 1) * 0.5f;
        out.d[0][k] = inb.d[0][k] * std::cos(x * (float)M_PI_2);
        out.d[1][k] = inb.d[0][k] * std::sin(x * (float)M_PI_2);
      } else if (p <= 0) {
        float x = p + 1;
        out.d[0][k] = inb.d[0][k] + inb.d[1][k] * std::cos(x * (float)M_PI_2);
        out.d[1][k] = inb.d[1][k] * std::sin(x * (float)M_PI_2);
      } else {
        float x = p;
        out.d[0][k] = inb.d[0][k] * std::cos(x * (float)M_PI_2);
        out.d[1][k] = inb.d[1][k] + inb.d[0][k] * std::sin(x * (float)M_PI_2);
      }
    }
  }
};

// ----------------------------------------------------------------- Analyser
struct AnalyserNode : Node {
  static constexpr int RING = 32768;
  std::vector<float> ring = std::vector<float>(RING, 0.f);
  std::atomic<int> wpos{0};
  int fftSize = 2048;
  double smoothing = 0.8, minDb = -100, maxDb = -30;
  std::vector<float> prevMag;
  AnalyserNode() { kind = "analyser"; autoPull = true; }
  void set(const std::string& p, const Json& v) override {
    if (p == "fftSize") { int n = (int)v.num(2048); if (n >= 32 && n <= 32768 && (n & (n - 1)) == 0) fftSize = n; }
    else if (p == "smoothingTimeConstant") smoothing = std::max(0.0, std::min(1.0, v.num(0.8)));
    else if (p == "minDecibels") minDb = v.num(-100);
    else if (p == "maxDecibels") maxDb = v.num(-30);
  }
  void process(int64_t, double) override {
    out.clear(inb.ch);
    out.silent = inb.silent;
    std::memcpy(out.d, inb.d, sizeof(out.d));
    int w = wpos.load(std::memory_order_relaxed);
    for (int k = 0; k < Q; k++) {
      float v = inb.ch == 1 ? inb.d[0][k] : 0.5f * (inb.d[0][k] + inb.d[1][k]);
      ring[(w + k) & (RING - 1)] = v;
    }
    wpos.store((w + Q) & (RING - 1), std::memory_order_release);
  }
  int tailQ() override { return INT_MAX / 2; }
  std::vector<float> timeData(int n) {
    std::vector<float> r(n);
    int w = wpos.load(std::memory_order_acquire);
    for (int i = 0; i < n; i++) r[i] = ring[(w - n + i + RING) & (RING - 1)];
    return r;
  }
  std::vector<float> freqData() {  // dB, smoothed (per spec)
    int n = fftSize;
    auto x = timeData(n);
    for (int i = 0; i < n; i++) {
      double a = 0.16, a0 = (1 - a) / 2, a1 = 0.5, a2 = a / 2;
      double wv = a0 - a1 * std::cos(2 * M_PI * i / n) + a2 * std::cos(4 * M_PI * i / n);
      x[i] *= (float)wv;
    }
    PFFFT_Setup* s = pffft_new_setup(n, PFFFT_REAL);
    std::vector<float> o(n), work(n);
    pffft_transform_ordered(s, x.data(), o.data(), work.data(), PFFFT_FORWARD);
    pffft_destroy_setup(s);
    int bins = n / 2;
    if ((int)prevMag.size() != bins) prevMag.assign(bins, 0.f);
    std::vector<float> db(bins);
    for (int k = 0; k < bins; k++) {
      double re = k == 0 ? o[0] : o[2 * k], im = k == 0 ? 0 : o[2 * k + 1];
      double mag = std::sqrt(re * re + im * im) / n;
      double sm = smoothing * prevMag[k] + (1 - smoothing) * mag;
      if (!std::isfinite(sm)) sm = 0;
      prevMag[k] = (float)sm;
      db[k] = sm > 0 ? (float)(20 * std::log10(sm)) : -1000.f;
    }
    return db;
  }
};

std::string analyserData(Node* n, int kind) {
  auto* a = dynamic_cast<AnalyserNode*>(n);
  if (!a) return "";
  std::vector<float> v;
  if (kind == 0) v = a->timeData(a->fftSize);     // float time domain
  else if (kind == 1) v = a->freqData();          // float frequency (dB)
  else if (kind == 2) {                            // byte frequency
    v = a->freqData();
    std::vector<unsigned char> b(v.size());
    double range = a->maxDb - a->minDb;
    for (size_t i = 0; i < v.size(); i++) {
      double s = 255.0 / range * (v[i] - a->minDb);
      b[i] = (unsigned char)std::max(0.0, std::min(255.0, std::floor(s)));
    }
    return b64encode(b.data(), b.size());
  } else if (kind == 3) {                          // byte time domain
    v = a->timeData(a->fftSize);
    std::vector<unsigned char> b(v.size());
    for (size_t i = 0; i < v.size(); i++) b[i] = (unsigned char)std::max(0.0, std::min(255.0, std::floor(128.0 * (1 + v[i]))));
    return b64encode(b.data(), b.size());
  }
  return b64encode((const unsigned char*)v.data(), v.size() * 4);
}

// ----------------------------------------------------------------- MediaStreamDestination: records while recording is on
struct RecNode : Node {
  static constexpr int CH = 8192;
  std::vector<std::vector<float>> chunks;  // interleaved stereo
  size_t used = 0;                          // samples used in the last chunk
  bool wasRec = false;
  RecNode() { kind = "msd"; autoPull = true; numOutputs = 0; }
  void process(int64_t, double) override {
    out.clear(inb.ch);
    bool rec = E->recording.load(std::memory_order_relaxed);
    if (rec && !wasRec) { chunks.clear(); used = 0; }
    wasRec = rec;
    if (!rec) return;
    for (int k = 0; k < Q; k++) {
      if (chunks.empty() || used + 2 > (size_t)CH) { chunks.emplace_back(CH); used = 0; }
      float l = inb.silent ? 0.f : inb.d[0][k];
      float r = inb.silent ? 0.f : (inb.ch > 1 ? inb.d[1][k] : inb.d[0][k]);
      chunks.back()[used++] = l;
      chunks.back()[used++] = r;
    }
  }
  int tailQ() override { return INT_MAX / 2; }
};

std::string Engine::recordingWav(int id, bool limit) {
  auto it = nodes.find(id);
  if (it == nodes.end()) return "";
  auto* r = dynamic_cast<RecNode*>(it->second);
  if (!r) return "";
  std::vector<float> x;
  for (size_t i = 0; i < r->chunks.size(); i++) {
    size_t n = (i + 1 == r->chunks.size()) ? r->used : RecNode::CH;
    x.insert(x.end(), r->chunks[i].begin(), r->chunks[i].begin() + n);
  }
  const size_t total = x.size(), frames = total / 2;
  // TRACE TP-EXPORT-01: the master recording is limited to -1 dBTP (ceiling -1.2 dB: margin for 16-bit rounding)
  if (limit) {
    // TRACE DC-BLOCK-01: the live limiter and safety clip leave a tiny offset on lopsided (distorted) waveforms (a recording:
    // -0.00047, -67 dBFS). Removing it live, after the clip, would push peaks past the clip; here the limiter runs after.
    tplimit::dcBlock(x, (int)sr, 8.0);
    tplimit::limit(x, (int)sr, -1.2);
  }
  // TRACE REC-FADE-01: a recording starts and stops wherever the music is, so its first and last samples could be loud
  // (a pop when the file is played). It fades in over 5 ms and out over 20 ms.
  const size_t fin = std::min(frames / 2, (size_t)(sr * 0.005)), fout = std::min(frames / 2, (size_t)(sr * 0.020));
  for (size_t fr = 0; fr < frames; fr++) {
    float g = 1.f;
    if (fr < fin) g = (float)fr / (float)fin;
    if (frames - 1 - fr < fout) g = std::min(g, (float)(frames - 1 - fr) / (float)fout);
    if (g < 1.f) { x[2 * fr] *= g; x[2 * fr + 1] *= g; }
  }
  std::vector<unsigned char> wav(44 + total * 2);
  auto put32 = [&](size_t o, uint32_t v) { for (int i = 0; i < 4; i++) wav[o + i] = (v >> (8 * i)) & 255; };
  auto put16 = [&](size_t o, uint16_t v) { wav[o] = v & 255; wav[o + 1] = v >> 8; };
  std::memcpy(&wav[0], "RIFF", 4); put32(4, (uint32_t)(36 + total * 2)); std::memcpy(&wav[8], "WAVEfmt ", 8);
  put32(16, 16); put16(20, 1); put16(22, 2); put32(24, (uint32_t)sr); put32(28, (uint32_t)sr * 4); put16(32, 4); put16(34, 16);
  std::memcpy(&wav[36], "data", 4); put32(40, (uint32_t)(total * 2));
  size_t o = 44;
  for (size_t k = 0; k < total; k++) {
    float v = std::max(-1.f, std::min(1.f, x[k]));
    int16_t q = (int16_t)std::lrint(v * 32767);
    wav[o++] = q & 255; wav[o++] = (q >> 8) & 255;
  }
  return b64encode(wav.data(), wav.size());
}

// ----------------------------------------------------------------- factory
Node* makeNode(Engine& E, const std::string& type, const Json& opts) {
  Node* n = nullptr;
  if (type == "destination") n = new DestNode();
  else if (type == "gain") n = new GainNode();
  else if (type == "osc") n = new OscNode(E);
  else if (type == "const") n = new ConstNode();
  else if (type == "buffer") n = new BufSrcNode();
  else if (type == "biquad") n = new BiquadNode(E);
  else if (type == "shaper") n = new ShaperNode();
  else if (type == "delay") n = new DelayNode(E, opts.get("maxDelayTime").num(1));
  else if (type == "pan") n = new PanNode();
  else if (type == "analyser") n = new AnalyserNode();
  else if (type == "msd") n = new RecNode();
  else if (type == "conv") n = makeConvolver(E, opts);
  else if (type == "comp") n = makeCompressor(E, opts);
  else if (type.rfind("worklet:", 0) == 0) n = makeWorklet(E, type.substr(8), opts);
  if (n) n->E = &E;
  return n;
}

}  // namespace wan
