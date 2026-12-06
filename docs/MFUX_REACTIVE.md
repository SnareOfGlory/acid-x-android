# Build 15 — MIX flow and steady master glue

MIX retains its eight live fader pages; each chip displays the number of modified channels. The OVERVIEW button opens a fixed six-channel matrix (including the existing TONE parameter) with modified values highlighted. Drag a cell vertically, double-tap it to reset, or toggle MODIFIED ONLY to dim default values without moving cells. HOLD RESET CHANNELS resets displayed channel parameters including the two synth decays, but preserves master volume, mutes, solos and patterns. The synth decay reset baselines now use the project's factory parameters (303=40, TB2=30), rather than the old shared 44.

LEVELING: STEADY is the default app preference. It corrects the master GLUE compressor's threshold-dependent static make-up gain at its existing gain stage, using the original GLUE=35 gain as reference. CLASSIC restores the former gain behavior. This is a below-knee gain correction, not dynamic RMS normalization. It intentionally preserves breakdowns, master volume, drum-bus compression, limiter, sound synthesis, and channel drive/pan behavior. The original native parameter scheduler and 50 ms smoothing are reused. No new audio nodes or audio-thread computations.

The build's tests check mixer state/reset/defaults and measure the original versus corrected gain through the actual native compressor using a low-level test tone at GLUE 0, 35 and 100. They also compare original/steady groove output at the reference setting. Physical-device listening and touch/layout acceptance remain necessary. Build 14 spectrum visualization is unchanged.

# MF-uX reactive spectrum (build 14)

Build 14 replaces the build-13 foreground glow with ten colored bars behind the performance controls. All previous modes are retained. SUBTLE limits height to 36% of the performance surface; REACTIVE limits it to 72%. Menus, sheets and navigation remain opaque; inactive grid cells are partially transparent so the background is visible.

The audio callback only writes packed stereo PCM to a fixed lock-free ring; the UI polling thread uses two preallocated 2048-point PFFFT transforms to measure stereo band power. The display uses a fixed -60 to -6 dBFS mapping without adaptive peak normalization, with smoothed attack and release. Silence and stale packets fade to zero. The existing frame/xrun budget remains active. No synthesis, mixer, limiter, master-volume or transport behavior is changed.

Run `bash tests/test_reactive.sh` for host unit tests, real-engine audio parity and spectrum validation. Use `bash tools/build_mfux_release.sh 14` with the existing Android toolchain to produce a verified signed APK. The dedicated Actions workflow exports build 14 without publishing to main.

Physical-device acceptance: upgrade directly over build 13, try SUBTLE and REACTIVE with sparse and dense grooves, ensure every control remains legible and responsive, check that silence removes bars, and confirm menus, sheets, project loading and recording work. Test OFF against build 13 to distinguish audible compressor/mixer behavior from visual calibration. The application does not implement the proposed MIX overview in this build.

## Historical build-13 implementation

The following describes the superseded foreground glow, retained for reference.

# ACID N × MF-uX — Phase 1: Reactive Interface

Source baseline: `acid-x-android-main.zip`, original archive commit
`46ee45eb96958a4848a3c8909ea3aae2876ea524`. All nine files in the APK's
`assets/js/` (eight scripts plus the script manifest) matched the uploaded
source's generated assets byte-for-byte.

## Use

Open the existing ⋮ SOUND & PROJECT menu and find VISUALS. SUBTLE is the
initial setting; choose REACTIVE for a stronger effect or OFF to bypass it.
The setting persists locally. The effect is present on the main performance
surface and suspends under the project menu, secondary sheets, loss of window
focus, backgrounding, and system-disabled animations.

Bass/broadband onsets pulse the perimeter. Medium-term energy changes the
edge glow. Sustained spectral activity changes the slowly evolving green wash
and the complementary pink bottom glow. Silence returns the screen to its
original colors. Nothing changes control geometry or intercepts touch. A
slowly decaying energy reference reduces dependence on master volume; the
meter sees post-master output and cannot identify individual drums, extract
pre-limiter dynamics or count actual musical notes. Its density signal is an
acoustic activity/bandwidth proxy rather than a sequencer-event counter.

## Implementation

- `core/reactive_meter.h`: bounded C++17 stereo telemetry; three 8-bit
  envelopes and an 8-bit sequence in a lock-free 32-bit publication. Read-only
  analysis of each already rendered 128-frame quantum. No extra FFT, heap
  allocation, blocking operations, graph changes, or buffer-size changes.
  At the sample rate of the engine, one packet is published per approximately
  33.3 ms window. OFF bypasses analysis. Generation checks reject stale data
  when the effect is disabled and enabled again.
- `android-next/app/src/main/cpp/acidn_jni.cpp` and `Core.java`: direct scalar
  JNI access; reuses the existing Oboe xrun query on the control thread and
  packs its most recent value alongside the visual telemetry. No additional
  control-thread query, QuickJS/JSON traffic, or base64 data transfer.
- `ReactiveEnvelope.java`: elapsed-time interpolation, bounded opacities,
  stale-packet fade and independent transient/body/density envelopes.
- `ReactiveFrameBudget.java`: repeated frame gaps >40 ms reduce draw and poll
  cadence to at most 15 Hz and suppress fast illumination; severe/repeated
  gaps and increases in supported xrun counts suspend the effect for at least
  three seconds. These are conservative safeguards, not a measured guarantee
  of real-time performance.
- `ReactiveView.java`: one non-interactive overlay, at most five rectangular
  draw operations, prebuilt gradient shaders (recreated only on size changes),
  no new animation thread or loop. Normal JNI polling up to 30 Hz and redraws
  up to 60 Hz; no invalidation if the quantized opacities are unchanged.
  At zero illumination it draws nothing. Fast changes affect the edges only;
  full-screen wash alpha is bounded to 8/255, driven by the slow envelope.
- `MainActivity.java`: preference, menu controls, existing frame loop hookup,
  and lifecycle cleanup. Also removed an existing incorrect row-index mutation
  that replaced the SAMPLES button with REC when refreshing the menu; the REC
  button already belongs to its own row.
- `desktop/headless_main.cpp`: optional `REACTIVE_TRACE` instrumentation using
  the same meter. Used for regression tests, not included in the Android APK.
- `tests/`: native and pure Java unit tests; real-engine WAV parity regression.
  `.github/workflows/android.yml` runs the gate before the existing APK builds.

There are no new third-party dependencies, permissions, changes to the
application ID, JavaScript behavior, synthesis engine, or signing configuration.

## Build

The existing GitHub Actions workflow uses JDK 17, Gradle 8.10.2, Android SDK 35,
CMake 3.22.1, Android Gradle Plugin 8.7.3 and the Android NDK. The original
repository has no Gradle wrapper. Keep the existing working release-signing
files in `android/keystore/` privately; the source archive contains the same
files supplied in the input ZIP. Never publish the signing files or passwords
in a new public repository.

For a local build over the uploaded build 12, with the Android toolchain
installed and the original signing files in place, run from the repository
root (choose a build number higher than your actually installed version):

```sh
bash tests/test_reactive.sh
python3 tools/build_native_js.py
(cd android-next && GITHUB_RUN_NUMBER=13 gradle --no-daemon --stacktrace assembleRelease)
```

Expected release output: `android-next/app/build/outputs/apk/release/app-release.apk`.
The existing GitHub Actions release flow can also build and publish both app
variants; it uses its own run number as the version code. Do not overwrite the
original repository's signing configuration or push this private archive to a
new public repository. The accompanying patch contains no signing material.

## Verified in the host environment

- C++17 meter compiled with warnings treated as errors; native unit tests passed.
- AddressSanitizer and UndefinedBehaviorSanitizer run of the meter tests passed.
- Pure Java envelope and frame budget compiled with `--release 17 -Xlint:all
  -Werror`; unit tests passed.
- Original desktop QuickJS/C++ engine compiled and booted successfully.
- Default groove: 12 seconds, 48 kHz stereo, 360 telemetry publications, nonzero
  PCM; exact WAV equality with meter OFF and ON. SHA-256:
  `d8cd071a70cf3f93be766cbd431892533ebb8b5dc715794dee11f1010b3803b0`.
- Six-lane groove including dual acid, drums, FX, kick mute/unmute and FX
  changes: 12 seconds, 360 publications, exact WAV equality. SHA-256:
  `a2f65da2573370aa08f6c32aba107710f4f56ef355bcc610fd8e0dc51d4fffed`.
- Synthetic equal-long-run-RMS sparse and dense signals produced different
  density readings (23/255 vs 252/255 in this test). Sustained signals at
  different master gains yielded similar relative-envelope readings.
- Initial optimized x86-64 host microbenchmark: about 1.3 microseconds per
  128-frame quantum, for the meter only. This does not measure Android
  rendering, scheduling, or device-specific audio callback performance.

## Outstanding Android verification / acceptance gate

The release build was attempted locally and failed before compilation because
`gradle` was not installed. Android SDK/NDK were also unavailable, and
`dl.google.com` could not resolve in the environment. The source changes have
not been compiled against Android SDK 35 or installed on a device here.
No upgraded APK is included and no physical device performance is asserted.

On the target Android phone, install the signed release over build 12, verify
all eight performance tabs and the secondary sheets, compare OFF/SUBTLE/REACTIVE
at the same volume, confirm that the controls remain touch-transparent, and
perform repeated sustained sessions of dense dual-acid playback with effects,
MIDI input and recording. Compare xrun counts, frame timing, CPU load, memory,
touch latency and thermal behavior using Android Studio/Perfetto and the
existing audio statistics. Compare the original APK, the new APK with OFF, and
the new APK with REACTIVE. Include leaving/resuming the app, screen focus,
reopening menus, switching modes and disabling system animations. Treat
reproducible new audio dropouts or degraded touch responsiveness as release
blockers; choose lower rendering complexity or OFF until resolved. The later
MF-uX phases (branch/keep/return, expressive moves, retrospective capture,
lane borrowing, dual-acid interaction) are unchanged in this Phase 1 patch.

## References

- Android low-latency audio callback guidance: https://developer.android.com/games/sdk/oboe/low-latency-audio
- Custom View drawing performance: https://developer.android.com/develop/ui/views/layout/custom-views/optimizing-view
- Animator settings: https://developer.android.com/reference/android/animation/ValueAnimator#areAnimatorsEnabled()
- Frame callbacks: https://developer.android.com/reference/android/view/Choreographer.FrameCallback
- Android command-line builds: https://developer.android.com/build/building-cmdline
