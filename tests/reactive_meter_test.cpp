#include "../core/reactive_meter.h"
#include <array>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <limits>
namespace {
constexpr double pi = 3.14159265358979323846;
constexpr int sr = 48000, chunk = 128;
using Meter = acid::ReactiveMeter;
int band(uint64_t p, int b) { return int((p >> (5 * b)) & 31u); }
int strongest(uint64_t p) {
  int b = 0;
  for (int i = 1; i < Meter::Bands; ++i) if (band(p, i) > band(p, b)) b = i;
  return b;
}
uint64_t values(uint64_t p) { return p & ((uint64_t(1) << 50) - 1); }
void require(bool ok, const char* label) {
  if (!ok) { std::fprintf(stderr, "FAIL: %s\n", label); std::exit(1); }
  std::printf("PASS: %s\n", label);
}
template<class Wave>
void feed(Meter& m, int rate, double secs, Wave wave, bool invert = false) {
  std::array<float, chunk> l{}, r{};
  const int total = static_cast<int>(rate * secs);
  for (int i = 0; i < total;) {
    const int n = std::min(chunk, total - i);
    for (int k = 0; k < n; ++k) {
      l[k] = static_cast<float>(wave(double(i + k) / rate));
      r[k] = invert ? -l[k] : l[k];
    }
    m.process(l.data(), r.data(), n, rate);
    i += n;
  }
}
uint64_t tone(Meter& m, int rate, double amplitude, double hz, bool inverted = false) {
  feed(m, rate, .25, [=](double t) { return amplitude * std::sin(2*pi*hz*t); }, inverted);
  return m.snapshot();
}
}
int main() {
  Meter m;
  require(tone(m, sr, .2, 50) == 0, "OFF publishes no spectrum");
  m.setEnabled(true);
  require(m.snapshot() == 0, "new generation starts without old spectrum");
  std::array<float, Meter::N> z{};
  m.process(z.data(), z.data(), Meter::N - 1, sr);
  require(m.snapshot() == 0, "wait for complete analysis window");
  m.process(z.data(), z.data(), 1, sr);
  require(m.snapshot() != 0 && values(m.snapshot()) == 0, "silence is zero on all bars");
  const std::array<double, Meter::Bands> hz = {50, 110, 220, 440, 900, 1800, 3400, 6200, 10000, 16000};
  for (int b = 0; b < Meter::Bands; ++b) {
    const uint64_t p = tone(m, sr, .18, hz[b]);
    require(strongest(p) == b && band(p, b) >= 20, "frequency selects its actual spectrum band");
    if (b > 0) require(band(p, b - 1) < band(p, b), "adjacent lower band is weaker");
    if (b < Meter::Bands - 1) require(band(p, b + 1) < band(p, b), "adjacent higher band is weaker");
  }
  const auto loud = tone(m, sr, .3, 900), quiet = tone(m, sr, .03, 900);
  require(band(loud, 4) >= band(quiet, 4) + 8, "fixed dB scale preserves loudness differences");
  feed(m, sr, 3, [](double) { return 0.; });
  require(values(m.snapshot()) == 0, "silence cannot boost sensitivity");
  require(values(quiet) == values(tone(m, sr, .03, 900)), "same signal has same height after silence");
  require(values(quiet) == values(tone(m, sr, .03, 900, true)), "opposite stereo phase retains both-channel energy");
  require(m.snapshot() == m.snapshot(), "no new audio means no artificial new sequence");
  m.setEnabled(false);
  require(m.snapshot() == 0, "OFF immediately clears published spectrum");
  m.setEnabled(true);
  require(m.snapshot() == 0, "re-enable rejects earlier capture");
  require(strongest(tone(m, 44100, .2, 1800)) == 5, "44.1 kHz selects correct band");
  m.process(z.data(), z.data(), 1, 96000);
  require(m.snapshot() == 0, "rate change rejects mixed-rate window");
  require(strongest(tone(m, 96000, .2, 1800)) == 5, "96 kHz selects correct band");
  feed(m, sr, .25, [](double) { return std::numeric_limits<float>::quiet_NaN(); });
  require(values(m.snapshot()) == 0, "nonfinite samples cannot poison spectrum");
  require(strongest(tone(m, sr, .2, 440)) == 3, "meter recovers from invalid data");
  std::array<float, chunk> l{}, r{};
  for (int i = 0; i < chunk; ++i) { l[i] = .2f * std::sin(.1f*i); r[i] = .3f * std::cos(.11f*i); }
  constexpr int n = 150000;
  const auto start = std::chrono::steady_clock::now();
  for (int i = 0; i < n; ++i) m.process(l.data(), r.data(), chunk, sr);
  const auto capture = std::chrono::duration<double, std::micro>(std::chrono::steady_clock::now()-start).count()/n;
  uint64_t checksum = 0;
  const auto poll = std::chrono::steady_clock::now();
  for (int i = 0; i < 1000; ++i) { m.process(l.data(), r.data(), chunk, sr); checksum ^= m.snapshot(); }
  const auto analysis = std::chrono::duration<double, std::micro>(std::chrono::steady_clock::now()-poll).count()/1000;
  std::printf("host capture %.3f us/128 frames; host spectrum poll %.3f us; checksum=%llu\n", capture, analysis, (unsigned long long)checksum);
}
