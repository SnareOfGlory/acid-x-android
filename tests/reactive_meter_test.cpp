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
struct Reading {
  int pulse, body, density;
};
Reading read(const acid::ReactiveMeter& m) {
  const auto p = m.snapshot();
  return {int(p & 255), int((p >> 8) & 255), int((p >> 16) & 255)};
}
void require(bool ok, const char* label) {
  if (!ok) { std::fprintf(stderr, "FAIL: %s\n", label); std::exit(1); }
  std::printf("PASS: %s\n", label);
}
template<class Wave>
void feed(acid::ReactiveMeter& m, int rate, double secs, Wave wave, bool invert = false) {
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
void silence(acid::ReactiveMeter& m, int rate, double seconds) {
  feed(m, rate, seconds, [](double) { return 0.; });
}
Reading tone(double amplitude, double frequency, bool inverted = false) {
  acid::ReactiveMeter m;
  m.setEnabled(true);
  feed(m, sr, 8, [=](double t) { return amplitude * std::sin(2*pi*frequency*t); }, inverted);
  return read(m);
}
}

int main() {
  acid::ReactiveMeter m;
  const auto low = [](double t) { return .22 * std::sin(2*pi*60*t); };
  feed(m, sr, .1, low);
  require(m.snapshot() == 0, "disabled meter publishes nothing");
  m.setEnabled(true);
  require(m.snapshot() == 0, "enable starts without stale telemetry");
  std::array<float, 1600> z{};
  m.process(z.data(), z.data(), 1599, sr);
  require(m.snapshot() == 0, "no publication before a complete 30 Hz window");
  m.process(z.data(), z.data(), 1, sr);
  require(m.snapshot() != 0 && (m.snapshot() & 0xFFFFFFu) == 0, "silence has zero illumination");
  feed(m, sr, .1, low);
  require(read(m).pulse > 120 && read(m).body > 120, "bass onset produces pulse and body");
  feed(m, sr, 3, low);
  require(read(m).pulse < 12 && read(m).density > 90, "steady tone does not continuously retrigger");
  silence(m, sr, 6);
  require((m.snapshot() & 0xFFFFFFu) == 0, "all envelopes return to zero during silence");
  m.setEnabled(false);
  require(m.snapshot() == 0, "disable hides previous packet immediately");
  m.setEnabled(true);
  require(m.snapshot() == 0, "generation prevents reuse of disabled snapshot");
  feed(m, 44100, 1.0, low);
  require(m.snapshot() != 0, "44.1 kHz rate supported");
  feed(m, 96000, 1.0, low);
  require(m.snapshot() != 0 && read(m).body > 120, "96 kHz rate change supported");
  const auto dense = tone(.10, 1100.0);
  acid::ReactiveMeter sparse;
  sparse.setEnabled(true);
  // Same long-run RMS as the dense tone (25% duty, twice the amplitude).
  feed(sparse, sr, 8., [](double t) { return std::fmod(t, .4) < .1 ? .20 * std::sin(2*pi*60*t) : 0.; });
  const auto thin = read(sparse);
  std::printf("equal-RMS sparse density=%d, dense density=%d\n", thin.density, dense.density);
  require(dense.density > thin.density + 50, "sustained dense spectrum brighter than sparse groove at equal RMS");
  const auto loud = tone(.25, 1100.0), quiet = tone(.035, 1100.0), inverted = tone(.25, 1100.0, true);
  require(std::abs(loud.density - quiet.density) <= 5 && std::abs(loud.body - quiet.body) <= 5, "relative energy reduces master gain dependence");
  require(loud.density == inverted.density && loud.body == inverted.body, "stereo antiphase does not cancel energy");
  acid::ReactiveMeter invalid;
  invalid.setEnabled(true);
  feed(invalid, sr, .1, [](double) { return std::numeric_limits<float>::quiet_NaN(); });
  require((invalid.snapshot() & 0xFFFFFFu) == 0, "nonfinite samples cannot poison envelopes");
  feed(invalid, sr, 1., low);
  require(read(invalid).body > 120, "meter recovers after nonfinite samples");

  // Host microbenchmark (not an Android performance measurement). The buffers
  // contain nonzero, unequal stereo samples; snapshot consumed to prevent elision.
  std::array<float, chunk> l{}, r{};
  for (int i = 0; i < chunk; ++i) { l[i] = .2f * std::sin(.1f*i); r[i] = .3f * std::cos(.11f*i); }
  constexpr int iterations = 150000;
  acid::ReactiveMeter bench;
  bench.setEnabled(true);
  uint32_t checksum = 0;
  const auto start = std::chrono::steady_clock::now();
  for (int i = 0; i < iterations; ++i) { bench.process(l.data(), r.data(), chunk, sr); checksum ^= bench.snapshot(); }
  const double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start).count();
  std::printf("host meter microbenchmark: %.3f us/128-frame quantum, checksum=%u\n", ms*1000/iterations, checksum);
}
