#pragma once

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdint>

namespace acid {
// TRACE MF-uX/P1: one-way, read-only meter of the already rendered stereo output.
// SRC https://developer.android.com/games/sdk/oboe/low-latency-audio#avoid-blocking
// IMPL: fixed storage, no locks, allocations, engine calls, FFTs or audio mutation.
// Control and snapshot use only lock-free 32-bit atomics (including ARMv7).
class ReactiveMeter final {
 public:
  static_assert(std::atomic<uint32_t>::is_always_lock_free, "Reactive meter requires lock-free 32-bit atomics");

  // UI thread only. Generation distinguishes disable/re-enable even if no audio
  // callback ran between them. All filter and envelope state belongs to audio.
  void setEnabled(bool enabled) noexcept {
    const uint32_t old = request_.load(std::memory_order_relaxed);
    if (bool(old & 1u) != enabled)
      request_.store(((old + 2u) & ~1u) | uint32_t(enabled), std::memory_order_release);
  }

  // UI thread: [sequence:8][density:8][body:8][pulse:8]. Zero means unavailable.
  uint32_t snapshot() const noexcept {
    const uint32_t req = request_.load(std::memory_order_acquire);
    if (!(req & 1u) || publishedRequest_.load(std::memory_order_acquire) != req) return 0;
    return packet_.load(std::memory_order_relaxed);
  }

  // Audio callback only. Rate is the sample rate of L/R, not the display rate.
  void process(const float* left, const float* right, int frames, int rate) noexcept {
    const uint32_t req = request_.load(std::memory_order_acquire);
    if (!(req & 1u) || frames <= 0 || rate <= 0) return;
    if (req != seenRequest_ || rate != rate_) reset(req, rate);
    for (int i = 0; i < frames; ++i) {
      const float l = std::isfinite(left[i]) ? left[i] : 0.f;
      const float r = std::isfinite(right[i]) ? right[i] : 0.f;
      lowL_ += filter_ * (l - lowL_);
      lowR_ += filter_ * (r - lowR_);
      const float hiL = l - lowL_, hiR = r - lowR_;
      energy_ += (l*l + r*r) * .5f;
      lowEnergy_ += (lowL_*lowL_ + lowR_*lowR_) * .5f;
      highEnergy_ += (hiL*hiL + hiR*hiR) * .5f;
      if (++count_ == window_) publish(req);
    }
  }

 private:
  std::atomic<uint32_t> request_{0}, publishedRequest_{0}, packet_{0};
  uint32_t seenRequest_ = 0, sequence_ = 0;
  int rate_ = 0, window_ = 0, count_ = 0;
  float filter_ = 0.f, lowL_ = 0.f, lowR_ = 0.f;
  float energy_ = 0.f, lowEnergy_ = 0.f, highEnergy_ = 0.f;
  float reference_ = .004f, bassAverage_ = 0.f, broadAverage_ = 0.f;
  float pulse_ = 0.f, body_ = 0.f, density_ = 0.f;

  static float unit(float v) noexcept { return std::max(0.f, std::min(1.f, v)); }
  static uint32_t byte(float v) noexcept { return static_cast<uint32_t>(unit(v) * 255.f + .5f); }

  void reset(uint32_t req, int rate) noexcept {
    seenRequest_ = req;
    rate_ = rate;
    window_ = std::max(1, (rate + 15) / 30);
    // First-order 150 Hz low-pass, computed only on enable/rate changes.
    filter_ = 1.f - std::exp(-6.28318530718f * 150.f / rate);
    lowL_ = lowR_ = energy_ = lowEnergy_ = highEnergy_ = 0.f;
    count_ = 0;
    reference_ = .004f;
    bassAverage_ = broadAverage_ = pulse_ = body_ = density_ = 0.f;
  }

  void publish(uint32_t req) noexcept {
    const float rms = std::sqrt(energy_ / count_);
    const float bass = std::sqrt(lowEnergy_ / count_);
    const float high = std::sqrt(highEnergy_ / count_);
    energy_ = lowEnergy_ = highEnergy_ = 0.f;
    count_ = 0;
    // Avoid subnormal filter tails during long silence.
    if (std::fabs(lowL_) < 1e-15f) lowL_ = 0.f;
    if (std::fabs(lowR_) < 1e-15f) lowR_ = 0.f;
    // The output is post-master and post-limiter. A slowly decaying reference
    // reduces volume dependence; a real silence floor prevents amplifying noise.
    reference_ = std::max(rms, std::max(.004f, reference_ * .992f));
    const float gate = unit((rms - .0003f) / .0037f);
    const float relative = unit(rms / reference_) * gate;
    const float brightness = unit(high / std::max(rms, .0003f));
    // Bass and broadband attacks, not a synthesized beat or an inferred kick ID.
    const float attack = gate * unit((2.2f * std::max(0.f, bass - 1.10f*bassAverage_)
                                    + 1.3f * std::max(0.f, rms - 1.08f*broadAverage_)) / reference_);
    bassAverage_ += .17f * (bass - bassAverage_);
    broadAverage_ += .17f * (rms - broadAverage_);
    pulse_ = std::max(attack, pulse_ * .76f);
    body_ += (relative > body_ ? .32f : .21f) * (relative - body_);
    // Sustained activity and spectral breadth distinguish sparse and dense
    // arrangements at comparable output levels. This is an acoustic proxy, not
    // a count of sequencer notes; it also works for decks, vocals and live pads.
    const float intensity = relative * (.55f + .45f * brightness);
    density_ += (intensity > density_ ? .025f : .045f) * (intensity - density_);
    if (rms <= .0003f && pulse_ < .002f) pulse_ = 0.f;
    if (body_ < .002f) body_ = 0.f;
    if (density_ < .002f) density_ = 0.f;
    sequence_ = sequence_ % 255u + 1u;
    const uint32_t packed = (sequence_ << 24) | (byte(density_) << 16) | (byte(body_) << 8) | byte(pulse_);
    packet_.store(packed, std::memory_order_relaxed);
    publishedRequest_.store(req, std::memory_order_release);
  }
};
}  // namespace acid
