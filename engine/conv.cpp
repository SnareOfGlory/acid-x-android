// ConvolverNode: non-uniform partitioned FFT convolution, no added latency.
// Stage 0: 128-sample partitions, computed every quantum (covers the first 2048 samples).
// Stage 1: 1024-sample partitions starting at 2048; stage 2: 8192-sample partitions starting at 16384.
// The larger stages spread their work over the quanta that follow each completed block, so no single
// audio callback carries a big FFT. Normalization follows the Web Audio spec.
#include <algorithm>
#include <climits>

#include "json.h"
#include "third_party/pffft/pffft.h"
#include "wan.h"

namespace wan {

struct FBuf {  // pffft-aligned float buffer
  float* p = nullptr; int n = 0;
  explicit FBuf(int n_ = 0) { alloc(n_); }
  void alloc(int n_) { free(); n = n_; if (n) { p = (float*)pffft_aligned_malloc(sizeof(float) * n); std::memset(p, 0, sizeof(float) * n); } }
  void free() { if (p) pffft_aligned_free(p); p = nullptr; }
  ~FBuf() { free(); }
  FBuf(const FBuf&) = delete;
  FBuf& operator=(const FBuf&) = delete;
};

struct Stage {
  int B = 128, S = 0, P = 0, N = 256;
  PFFFT_Setup* setup = nullptr;
  std::vector<std::unique_ptr<FBuf>> H;    // partition spectra
  std::vector<std::unique_ptr<FBuf>> FDL;  // past input spectra (circular)
  int fdlPos = 0;
  FBuf inPrev, inCur, tmp, acc, work, timeBuf;
  int fill = 0;                 // samples collected in inCur
  // spread work state
  bool busy = false; int step = 0, steps = 1; int64_t blockStart = 0; int macDone = 0;
  ~Stage() { if (setup) pffft_destroy_setup(setup); }
};

struct ConvKernel {
  int irCh = 1, len = 0;
  std::vector<std::unique_ptr<Stage>> st[2];  // per output channel
};

static void buildStage(Stage& s, const float* ir, int len, int B, int S, int P) {
  s.B = B; s.S = S; s.P = P; s.N = 2 * B;
  s.setup = pffft_new_setup(s.N, PFFFT_REAL);
  s.inPrev.alloc(B); s.inCur.alloc(B); s.tmp.alloc(s.N); s.acc.alloc(s.N); s.work.alloc(s.N); s.timeBuf.alloc(s.N);
  s.steps = std::max(1, B / Q);
  for (int p = 0; p < P; p++) {
    auto h = std::make_unique<FBuf>(s.N);
    int off = S + p * B;
    for (int i = 0; i < B && off + i < len; i++) s.tmp.p[i] = ir[off + i];
    for (int i = B; i < s.N; i++) s.tmp.p[i] = 0;
    for (int i = std::max(0, std::min(B, len - off)); i < B; i++) s.tmp.p[i] = 0;
    pffft_transform(s.setup, s.tmp.p, h->p, s.work.p, PFFFT_FORWARD);
    s.H.push_back(std::move(h));
    s.FDL.push_back(std::make_unique<FBuf>(s.N));
  }
}

std::shared_ptr<void> prepareConv(std::shared_ptr<Buffer> b, bool normalize, float ctxSr) {
  if (!b || b->len == 0) return nullptr;
  auto K = std::make_shared<ConvKernel>();
  K->irCh = b->ch;
  K->len = b->len;
  double scale = 1;
  if (normalize) {
    double power = 0;
    for (int c = 0; c < b->ch; c++) for (float v : b->data[c]) power += (double)v * v;
    power = std::sqrt(power / (b->ch * (double)b->len));
    power = std::max(power, 0.000125);
    scale = 1 / power * 0.00125;
    scale *= 44100.0 / b->sr;
    if (b->ch == 4) scale *= 0.5;
  }
  for (int oc = 0; oc < 2; oc++) {
    int ic = b->ch > 1 ? oc : 0;
    std::vector<float> ir(b->data[ic].begin(), b->data[ic].end());
    for (auto& v : ir) v = (float)(v * scale);
    int len = (int)ir.size();
    const int P0 = 16, B1 = 1024, S1 = Q * P0, B2 = 8192, S2 = 16384;
    auto s0 = std::make_unique<Stage>();
    buildStage(*s0, ir.data(), len, Q, 0, std::min(P0, (len + Q - 1) / Q));
    K->st[oc].push_back(std::move(s0));
    if (len > S1) {
      int P1 = std::min((S2 - S1) / B1, (len - S1 + B1 - 1) / B1);
      auto s1 = std::make_unique<Stage>();
      buildStage(*s1, ir.data(), len, B1, S1, P1);
      K->st[oc].push_back(std::move(s1));
    }
    if (len > S2) {
      int P2 = (len - S2 + B2 - 1) / B2;
      auto s2 = std::make_unique<Stage>();
      buildStage(*s2, ir.data(), len, B2, S2, P2);
      K->st[oc].push_back(std::move(s2));
    }
  }
  (void)ctxSr;
  return K;
}

struct ConvNode : Node {
  std::shared_ptr<ConvKernel> K;
  bool normalize = true;
  static constexpr int RING = 65536;
  std::vector<float> ring[2];
  int64_t fr = 0;
  ConvNode() { kind = "conv"; chMode = CLAMPED; chCount = 2; ring[0].assign(RING, 0.f); ring[1].assign(RING, 0.f); }
  int outChannels(int inCh) override { return K ? ((K->irCh > 1 || inCh > 1) ? 2 : 1) : inCh; }
  int tailQ() override { return K ? K->len / Q + 2 : 0; }
  void set(const std::string& p, const Json& v) override { if (p == "normalize") normalize = v.truthy(); }

  void runStage(Stage& s, const float* x, int oc) {
    // collect input
    std::memcpy(s.inCur.p + s.fill, x, Q * 4);
    s.fill += Q;
    int64_t qStart = E->frame;  // frame of this quantum's first sample
    if (s.B == Q) {
      // immediate: overlap-save on [prev | cur]
      std::memcpy(s.tmp.p, s.inPrev.p, Q * 4);
      std::memcpy(s.tmp.p + Q, s.inCur.p, Q * 4);
      std::memcpy(s.inPrev.p, s.inCur.p, Q * 4);
      s.fill = 0;
      s.fdlPos = (s.fdlPos + 1) % s.P;
      pffft_transform(s.setup, s.tmp.p, s.FDL[s.fdlPos]->p, s.work.p, PFFFT_FORWARD);
      std::memset(s.acc.p, 0, sizeof(float) * s.N);
      for (int p = 0; p < s.P; p++) {
        int idx = (s.fdlPos - p + s.P) % s.P;
        pffft_zconvolve_accumulate(s.setup, s.FDL[idx]->p, s.H[p]->p, s.acc.p, 1.0f / s.N);
      }
      pffft_transform(s.setup, s.acc.p, s.timeBuf.p, s.work.p, PFFFT_BACKWARD);
      int64_t at = qStart + s.S;
      for (int i = 0; i < Q; i++) ring[oc][(at + i) & (RING - 1)] += s.timeBuf.p[Q + i];
      return;
    }
    // spread stages: continue pending work for the previous block first
    if (s.busy) stepStage(s, oc);
    if (s.fill == s.B) {
      if (s.busy) { while (s.busy) stepStage(s, oc); }  // should not happen (S >= 2B gives the time)
      std::memcpy(s.tmp.p, s.inPrev.p, s.B * 4);
      std::memcpy(s.tmp.p + s.B, s.inCur.p, s.B * 4);
      std::memcpy(s.inPrev.p, s.inCur.p, s.B * 4);
      s.fill = 0;
      s.blockStart = qStart + Q - s.B;
      s.busy = true; s.step = 0; s.macDone = 0;
      stepStage(s, oc);
    }
  }
  void stepStage(Stage& s, int oc) {
    // step 0: forward FFT; steps 1..steps-2: partition MACs; last step: inverse FFT + write
    int last = s.steps - 1;
    if (s.step == 0) {
      s.fdlPos = (s.fdlPos + 1) % s.P;
      pffft_transform(s.setup, s.tmp.p, s.FDL[s.fdlPos]->p, s.work.p, PFFFT_FORWARD);
      std::memset(s.acc.p, 0, sizeof(float) * s.N);
    } else if (s.step < last) {
      int perStep = (s.P + (last - 1) - 1) / std::max(1, last - 1);
      for (int k = 0; k < perStep && s.macDone < s.P; k++, s.macDone++) {
        int idx = (s.fdlPos - s.macDone + s.P) % s.P;
        pffft_zconvolve_accumulate(s.setup, s.FDL[idx]->p, s.H[s.macDone]->p, s.acc.p, 1.0f / s.N);
      }
    } else {
      for (; s.macDone < s.P; s.macDone++) {
        int idx = (s.fdlPos - s.macDone + s.P) % s.P;
        pffft_zconvolve_accumulate(s.setup, s.FDL[idx]->p, s.H[s.macDone]->p, s.acc.p, 1.0f / s.N);
      }
      pffft_transform(s.setup, s.acc.p, s.timeBuf.p, s.work.p, PFFFT_BACKWARD);
      int64_t at = s.blockStart + s.S;
      for (int i = 0; i < s.B; i++) ring[oc][(at + i) & (RING - 1)] += s.timeBuf.p[s.B + i];
      s.busy = false;
    }
    s.step++;
  }
  void process(int64_t, double) override {
    if (!K) { out.clear(inb.ch); return; }
    int oc = outChannels(inb.ch);
    out.clear(oc);
    for (int c = 0; c < oc; c++) {
      const float* x = inb.silent ? zeros() : inb.d[inb.ch > 1 ? c : 0];
      for (auto& s : K->st[c]) runStage(*s, x, c);
      int64_t f0 = E->frame;
      for (int i = 0; i < Q; i++) { float& r = ring[c][(f0 + i) & (RING - 1)]; out.d[c][i] = r; r = 0; }
    }
  }
  static const float* zeros() { static float z[Q] = {0}; return z; }
};

void setConvolverKernel(Node* n, std::shared_ptr<void> k) {
  auto* c = dynamic_cast<ConvNode*>(n);
  if (!c) return;
  c->K = std::static_pointer_cast<ConvKernel>(k);
  for (auto& r : c->ring) std::fill(r.begin(), r.end(), 0.f);
}

bool convNormalize(Node* n) { auto* c = dynamic_cast<ConvNode*>(n); return c ? c->normalize : true; }
void setConvNormalizeCtl(Node* n, bool v) { if (auto* c = dynamic_cast<ConvNode*>(n)) c->normalize = v; }

void setConvolverBuffer(Node*, std::shared_ptr<Buffer>) {}  // convolvers take prepared kernels (see Engine::handle)

Node* makeConvolver(Engine&, const Json&) { return new ConvNode(); }

}  // namespace wan
