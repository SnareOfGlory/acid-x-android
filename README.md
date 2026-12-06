# ACID-X — Android edition

The ACID-X screens running on a native audio engine. The page is the same app; its Web Audio calls go over a
bridge to a C++ engine on Android's low-latency audio path (Oboe → AAudio), instead of through the WebView's
audio stack.

## Layout
- `engine/` — the native audio engine (Web Audio–compatible graph: oscillators, buffers, biquads, shapers with
  Chrome's oversampling filters, delays, convolver, compressor, panner, analyser, recorder, and native ports of
  the app's worklets: acid ladder, crusher, lo-fi, zero-latency dynamics, beat grid).
- `web/shim.js` — replaces `AudioContext`/`AudioWorkletNode` in the page with proxies that batch every call to
  the native engine once per JavaScript task.
- `web/acidx.html` — the ACID-X page. `tools/build_web.py` injects the shim and writes
  `android/app/src/main/assets/acidx/index.html`.
- `android/` — the app: a fullscreen WebView, the JavaScript bridge, and the Oboe stream (`app/src/main/cpp`).
- `third_party/oboe` — Oboe 1.11.0 source.
- `desktop/` + `tests/` — offline renderer and the Chrome-vs-native comparison tests.

## Builds
Every push to `main` builds a signed APK in GitHub Actions and publishes it as a release (`build-N`). The
version code is the run number and all builds share one signing key, so each APK installs over the last.

## ACID N × MF-uX — reactive interface

See [Phase 1 implementation, verification, and build instructions](docs/MFUX_REACTIVE.md).
The new dependency-free regression gate is `bash tests/test_reactive.sh`.
