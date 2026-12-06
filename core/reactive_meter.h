#pragma once

#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include "third_party/pffft/pffft.h"

namespace acid {
// TRACE MF-uX/P1.1: audio captures packed stereo PCM only; all spectral analysis
// runs on the polling thread, never the real-time audio callback.
// SRC https://developer.android.com/games/sdk/oboe/low-latency-audio#avoid-blocking
// IMPL: one preallocated ring of lock-free 32-bit samples, two cached FFTs,
// coherent nonblocking snapshots; no mutation of the audio buffers.
class ReactiveMeter final {
 public:
  static constexpr int Bands = 10, N = 2048, Ring = 8192;
  static_assert(std::atomic<uint32_t>::is_always_lock_free, "32-bit atomics required");
  ReactiveMeter() : setup_(pffft_new_setup(N, PFFFT_REAL)) {
    for (int i = 0; i < N; ++i) {
      window_[i] = .5f - .5f * std::cos(6.28318530718f * i / N);
      norm_ += window_[i] * window_[i] * N;
    }
  }
  ~ReactiveMeter() { if (setup_) pffft_destroy_setup(setup_); }
  ReactiveMeter(const ReactiveMeter&) = delete;
  ReactiveMeter& operator=(const ReactiveMeter&) = delete;

  // Polling/UI thread only. A generation invalidates data across enable cycles.
  void setEnabled(bool enabled) noexcept {
    const uint32_t old = request_.load(std::memory_order_relaxed);
    if (bool(old & 1u) != enabled) {
      request_.store(((old + 2u) & ~1u) | uint32_t(enabled), std::memory_order_release);
      cached_ = 0;
    }
  }

  // Audio thread only. Each quantum publishes one contiguous block. A reader
  // racing the writer discards its snapshot instead of waiting on the callback.
  void process(const float* left, const float* right, int frames, int rate) noexcept {
    const uint32_t req = request_.load(std::memory_order_acquire);
    if (!(req & 1u) || frames <= 0 || rate <= 0) return;
    epoch_.fetch_add(1, std::memory_order_acq_rel);
    if (req != writerRequest_ || rate != writerRate_) {
      writerRequest_ = req;
      writerRate_ = rate;
      writerCount_ = 0;
    }
    for (int i = 0; i < frames; ++i) {
      const uint32_t l = uint16_t(quantize(left[i])), r = uint16_t(quantize(right[i]));
      ring_[writerHead_++ & (Ring - 1)].store(l | (r << 16), std::memory_order_relaxed);
    }
    writerCount_ = std::min(N, writerCount_ + frames);
    head_.store(writerHead_, std::memory_order_relaxed);
    count_.store(uint32_t(writerCount_), std::memory_order_relaxed);
    rate_.store(uint32_t(rate), std::memory_order_relaxed);
    generation_.store(req, std::memory_order_relaxed);
    epoch_.fetch_add(1, std::memory_order_release);
  }

  // Polling/UI thread only. [sequence:13][10 bands:5 bits each], zero = unavailable.
  // An unchanged packet is intentional: the UI fades stale data on stream stop.
  uint64_t snapshot() noexcept {
    const uint32_t req = request_.load(std::memory_order_acquire);
    if (!(req & 1u) || !setup_) return 0;
    const uint32_t epoch = epoch_.load(std::memory_order_acquire);
    if (epoch & 1u) return 0;
    const uint32_t head = head_.load(std::memory_order_relaxed), rate = rate_.load(std::memory_order_relaxed);
    if (generation_.load(std::memory_order_relaxed) != req || count_.load(std::memory_order_relaxed) < N || rate == 0) return 0;
    if (cached_ && head == lastHead_ && req == lastRequest_ && rate == lastRate_) return cached_;
    for (int i = 0; i < N; ++i) {
      const uint32_t p = ring_[(head - N + uint32_t(i)) & (Ring - 1)].load(std::memory_order_relaxed);
      left_[i] = unpack(p) * window_[i];
      right_[i] = unpack(p >> 16) * window_[i];
    }
    std::atomic_thread_fence(std::memory_order_acquire);
    if (epoch_.load(std::memory_order_relaxed) != epoch || request_.load(std::memory_order_acquire) != req) return 0;
    std::array<float, Bands> power{};
    accumulate(left_.data(), rate, power);
    accumulate(right_.data(), rate, power);
    sequence_ = sequence_ % 8191u + 1u;
    uint64_t packet = uint64_t(sequence_) << 50;
    for (int b = 0; b < Bands; ++b) {
      // Fixed -60 to -6 dBFS scale, shared by every band. No automatic gain
      // normalization: quiet passages remain quiet even after sustained silence.
      const float db = 10.f * std::log10(std::max(1e-20f, power[b] / norm_));
      const float v = std::clamp((db + 60.f) / 54.f, 0.f, 1.f);
      packet |= uint64_t(v * 31.f + .5f) << (5 * b);
    }
    lastHead_ = head; lastRequest_ = req; lastRate_ = rate;
    cached_ = packet;
    return packet;
  }

 private:
  std::array<std::atomic<uint32_t>, Ring> ring_{};
  std::atomic<uint32_t> request_{0}, epoch_{0}, head_{0}, count_{0}, rate_{0}, generation_{0};
  uint32_t writerHead_ = 0, writerRequest_ = 0;
  int writerCount_ = 0, writerRate_ = 0;
  PFFFT_Setup* setup_;
  alignas(64) std::array<float, N> left_{}, right_{}, fft_{}, work_{}, window_{};
  float norm_ = 0;
  uint32_t lastHead_ = 0, lastRequest_ = 0, lastRate_ = 0, sequence_ = 0;
  uint64_t cached_ = 0;
  static int quantize(float v) noexcept {
    if (!std::isfinite(v)) return 0;
    return static_cast<int>(std::clamp(v, -1.f, 1.f) * 32767.f);
  }
  static float unpack(uint32_t v) noexcept {
    const int s = int(v & 65535u);
    return (s >= 32768 ? s - 65536 : s) * (1.f / 32767.f);
  }
  void accumulate(float* samples, uint32_t rate, std::array<float, Bands>& power) noexcept {
    static constexpr float edges[Bands + 1] = {0, 80, 150, 300, 600, 1200, 2400, 4800, 8000, 12000, 20000};
    pffft_transform_ordered(setup_, samples, fft_.data(), work_.data(), PFFFT_FORWARD);
    int band = 0;
    for (int k = 1; k < N / 2; ++k) {
      const float hz = float(k) * rate / N;
      while (band < Bands && hz >= edges[band + 1]) ++band;
      if (band == Bands) break;
      const float re = fft_[2 * k], im = fft_[2 * k + 1];
      power[band] += re * re + im * im;
    }
  }
};
}  // namespace acid
