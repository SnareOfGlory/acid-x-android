// TRACE TP-EXPORT-01: a true-peak limiter for recordings (offline, so it can look ahead without adding latency to live play).
// The live master ends in a zero-latency limiter and a 0.98 safety clip; their sharp edges reconstruct above full scale
// between samples (a 7.5 min recording measured +2.53 dBTP at a -0.78 dBFS sample peak). An encoder or a DAC then clips
// those overs. The master recording is limited to a ceiling measured at 4x (the sample and three points between samples).
#pragma once
#include <algorithm>
#include <cmath>
#include <deque>
#include <vector>

namespace tplimit {

// 4x reconstruction of the points between samples: windowed-sinc, 32 taps per phase
struct Interp {
  static constexpr int TAPS = 32;
  float k[3][TAPS];
  Interp() {
    for (int p = 1; p <= 3; p++) {
      double frac = p / 4.0, sum = 0;
      for (int i = 0; i < TAPS; i++) {
        double x = (i - (TAPS / 2 - 1)) - frac;   // taps at n-7 .. n+8 around the point n + frac
        double s = std::fabs(x) < 1e-9 ? 1.0 : std::sin(M_PI * x) / (M_PI * x);
        double w = 0.5 + 0.5 * std::cos(M_PI * x / (TAPS / 2.0));   // Hann over the span
        k[p - 1][i] = (float)(s * w);
        sum += s * w;
      }
      for (int i = 0; i < TAPS; i++) k[p - 1][i] = (float)(k[p - 1][i] / sum);
    }
  }
};

// 2nd-order Butterworth high-pass at fc on interleaved stereo (removes a DC offset; -0.01 dB at 40 Hz for fc = 8 Hz)
inline void dcBlock(std::vector<float>& x, int sr, double fc) {
  const double w = 2 * M_PI * fc / sr, cw = std::cos(w), al = std::sin(w) / (2 * 0.70710678);
  const double a0 = 1 + al, b0 = (1 + cw) / 2 / a0, b1 = -(1 + cw) / a0, b2 = b0, a1 = -2 * cw / a0, a2 = (1 - al) / a0;
  for (int ch = 0; ch < 2; ch++) {
    double x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (size_t n = ch; n < x.size(); n += 2) {
      double v = x[n], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = v; y2 = y1; y1 = y; x[n] = (float)y;
    }
  }
}

// x: interleaved stereo; returns the gain reduction applied at most (dB, >= 0)
inline double limit(std::vector<float>& x, int sr, double ceilingDb = -1.0, double lookaheadMs = 2.0, double releaseMs = 80.0) {
  const size_t frames = x.size() / 2;
  if (frames < 64) return 0;
  static const Interp I;
  const float ceil = (float)std::pow(10.0, ceilingDb / 20.0);
  // 1. the gain each frame needs: ceiling / (largest true peak of either channel around it)
  std::vector<float> need(frames, 1.f);
  const int H = Interp::TAPS / 2 - 1;
  for (size_t n = 0; n < frames; n++) {
    float pk = 0;
    for (int ch = 0; ch < 2; ch++) {
      pk = std::max(pk, std::fabs(x[2 * n + ch]));
      for (int p = 0; p < 3; p++) {
        float acc = 0;
        for (int i = 0; i < Interp::TAPS; i++) {
          long j = (long)n - H + i;
          if (j < 0 || j >= (long)frames) continue;
          acc += I.k[p][i] * x[2 * j + ch];
        }
        pk = std::max(pk, std::fabs(acc));
      }
    }
    if (pk > ceil) need[n] = ceil / pk;
  }
  // 2. sliding minimum over +-L, then a moving average of L+1: the gain reaches each peak's need by the time it arrives
  const int L = std::max(2, (int)std::lround(sr * lookaheadMs / 1000.0)) & ~1;
  std::vector<float> w(frames);
  std::deque<size_t> dq;
  for (size_t n = 0, j = 0; n < frames; n++) {
    size_t hi = std::min(frames - 1, n + L);
    for (; j <= hi; j++) { while (!dq.empty() && need[dq.back()] >= need[j]) dq.pop_back(); dq.push_back(j); }
    while (dq.front() + L < n) dq.pop_front();
    w[n] = need[dq.front()];
  }
  std::vector<double> pre(frames + 1, 0.0);
  for (size_t n = 0; n < frames; n++) pre[n + 1] = pre[n] + w[n];
  std::vector<float> s(frames);
  const long half = L / 2;
  for (long n = 0; n < (long)frames; n++) {   // every frame in the window is within +-L of a peak at n, so its w <= that peak's need
    long a = std::max(0L, n - half), b = std::min((long)frames - 1, n + half);
    s[n] = (float)((pre[b + 1] - pre[a]) / (double)(b - a + 1));
  }
  // 3. release: the gain comes back up slowly, never above what step 2 allows
  const double rel = 1.0 - std::exp(-1.0 / (sr * releaseMs / 1000.0));
  double g = 1.0, maxRed = 1.0;
  for (size_t n = 0; n < frames; n++) {
    g = std::min((double)s[n], g + (1.0 - g) * rel);
    maxRed = std::min(maxRed, g);
    x[2 * n] *= (float)g; x[2 * n + 1] *= (float)g;
  }
  return -20.0 * std::log10(maxRed);
}

}  // namespace tplimit
