# ACID-X Native (phase 2): plan and parity checklist

The phase-1 app (WebView screens + native engine) keeps shipping until the native app does everything it does.
The native app installs next to it under its own id (`com.snareofglory.acidx.next`, label "ACID-X N"), imports the
phase-1 app's saved state, and replaces it only when every box below is ticked.

## Architecture (as built)
The app's own logic is not rewritten: its whole script runs in an embedded JavaScript engine (QuickJS-ng,
`third_party/quickjs`) on a native control thread, with `web/prelude.js` standing in for the browser (inert DOM,
timers, storage) and `web/headless.js` giving the screens one object (NATIVE) to read state from and call the app's
own functions through. The shim sends its engine commands straight to the native engine; Oboe plays it. The screens
are native Java views (`android-next/`). Checked on desktop with `desktop/headless`: the core produces the same
engine commands as the page does in Chrome (same events, values and relative times).

## Architecture (original plan, kept for reference)
- **C++ core** (`core/`), on top of the existing engine (`engine/`):
  - State model: patterns (6 lanes × 32 steps: on, note, accent, slide, tie, length, ratchet, condition, micro-offset,
    locks), params, mixer, kick bank, moments, song. JSON identical to the phase-1 state, so import is a copy.
  - Sequencer on its own high-priority thread with a short look-ahead, issuing engine commands directly (no JSON):
    same scheduling rules as the JS scheduler (swing, reso, poly lengths, euclid, arp, conditions, ratchets, chains).
  - Voices ported line for line from the JS engine (303 voice + ladder, TB 2, drum models, mixer strips, FX,
    sidechain, limiter) through a small Web-Audio-shaped builder API over `wan::Engine`, so the sound is the same graph.
    Parity is checked by rendering both (Chrome running the JS, desktop replay running the C++) and comparing.
  - MIDI in (android.media.midi) straight into the core: notes, CC map, profiles, start/stop, clock follow.
- **Kotlin + Jetpack Compose UI**: same layout, colours and controls as phase 1; Canvas-drawn grid and knobs;
  touch goes to the core through JNI with no page in between.
- CI: the same workflow builds both APKs; Compose screenshot tests render every screen on the runner.

## Status
- Pass 1 (build 5): JAM screen. Build 6: ⋮ SOUND & PROJECT menu (echo/space/rave chain/master knobs, 303 + TB 2 wave,
  project save/load — LOAD imports an ACID-X project file, samples stay behind for now —, master recording), THROW on the TB knob strips.
- Build 7 (pass 2): tab bar JAM · TB · MIX · PADS · FX · XY · LOOPS. TB = TB-03 programming (pitch/time/trans, dice,
  big knobs, last step, moments); MIX = console (8 fader pages, M/S on bar, echo/space throws, dry all); PADS = drums
  (velocity, repeat rolls) and 303 / TB 2 keys (accent, slide) with REC / undo take / clear; FX = 8 macros + 4 quick
  effects (hold / latch, type per slot); XY = 4 modes with snap back; LOOPS = moments (tap, hold = save/reset/clear,
  bar / 4 bars, rise, gap) + kick bank. USB MIDI controllers play and control the core (same mapping as ACID-X).
  The screens are panels described by web/panels.js and drawn by PanelView.java.
- Build 8 (both apps): phrase moves replace the macros (tools/patch_moves.py, TRACE MOVES-01): BUILD, BREAK, DROP,
  STRIP, FILL, STUTTER, SQUELCH with 4-7 versions each picked at random, phrase-aware timing (builds land on 4-bar
  lines, BREAK resolves into a DROP), impacts, AUTO at phrase ends; WASH stays a toggle. Euclid, arp, poly, scale lock
  and the A/B crossfader are not coming to N.
- Build 9 (pass 3, N): VOX tab (mic recording, import, ElevenLabs VOICE AI; auto trim + 4 slices with draggable marks;
  phrase/slice pads, loop on bars, throw, vocal FX), PADS › VOX (slices up and down the keys, REC into the loop),
  SAMPLES / DECK / MIDI LEARN sheets from ⋮, ENHANCE and MOTION recording under the JAM grid, projects save and load
  with their audio. Audio files: core/media.cpp (dr_wav/dr_mp3/dr_flac, Android MediaCodec for M4A/OGG; decoded on a
  worker thread straight into the engine), web/native_media.js (indexedDB on blob files, decodeAudioData, https fetch).
  The stab voice stays retired (ACID-X retired it too: TRACE NO-STAB-01). Song arranger and director are not in N yet.
- Build 10 (both apps): the kicks (tools/patch_kicks.py + tools/kick_forge.js, TRACE KICK-FORGE-01). The DRUM-FORGE X
  kick types replace the six kick voices: CLASSIC (rebuilt), DNB PUNCH / DNB HEAVY / ROLLER / NEURO, 909 / 808 / DEEP /
  HOUSE / TECHNO / INDUSTRIAL / HARD PUNCH, HARDSTYLE / RAWSTYLE / GABBER / HARDCORE (old ids load as HARD PUNCH and
  TECHNO). No noise or click layer, every envelope lands on 0 before its oscillator stops, levels matched to the old
  kick. The click he heard "no matter what": choke() faded the previous kick with a ramp after a cancelAndHold that is a
  no-op when nothing is scheduled later, so the ramp started from the previous hit and the tail dropped ~11 dB the moment
  the next kick was scheduled (~110 ms before it), in Chrome and in the native engine alike; it is now an anchored
  setTarget fade (open hats had the same early cut). N: tapping the kick's sound name opens a KICK sheet by family.
- Build 11 (both apps): KICK-FORGE-02 (tools/patch_kicks2.py re-syncs tools/kick_forge.js into the page). HARD TECHNO,
  RUMBLE and HARDER, measured from his reference samples (8 hardcore techno kicks, 9 rumble kicks at 140, a harder kick
  at 160): a tone held at full level for most of a beat (length follows the tempo), the pitch drop copied from the
  references, distortion fitted to their harmonics (HARD TECHNO: hard clip + 300 Hz shelf; RUMBLE: its own ducked
  reverb into a tanh drive + 240 Hz low-pass + clean sub; HARDER: the EQ -> drive x2 recipe with a bright punch and
  asymmetric drive). Old RUMBLE projects now load the new RUMBLE.

## Passes (each ends with an APK to test)
1. **Core + JAM**: engine core, sequencer, 303/TB 2/drums/mixer sound, transport (play, tempo, tap, swing),
   JAM grid (6 lanes, steps, accent/slide/tie/length, bars, LEN), drum sounds + lane knobs, 303 knob strip,
   pattern bank P1–P8 (copy/paste/clear), undo/redo, save/load, import from the phase-1 app.
2. **Play surfaces**: TB mode (PITCH / TIME / TRANS programming, dice), PERF mode, PADS (drum pads, keys, repeat, rec),
   MIX view (levels, tone, pan, drive, sends, mute/solo), FX + XY pad + quick FX, kick bank, MIDI sheet.
3. **Arrangement and the rest**: moments + director, loops/song view (sections, chain, capture, morph), vocal recorder
   and slices, deck/sample bin/sample lanes, recording + stem export + JSON import/export, enhance, euclid/poly/arp,
   scale lock, conditions, help/tips, settings.

## Parity checklist (phase-1 controls)
Transport: btn-play, btn-tap, tempo ±, swing, LEN, KEY, undo, redo, wipe, save
Views: btn-jam-view (JAM / TB / PERF), btn-song-view, btn-mixer, LOOPS / MIX / PADS / FX tabs, "more" menu
Pattern: bank P1–P8, btn-copy-pat, btn-paste-pat, btn-clear-chain, btn-capture-pattern, btn-capture-chain, btn-morph
303: wave, filter type, unison, knobs (cutoff, reso, env, decay, accent, drive, echo, shuffle, last step), model
TB edit: btn-pitch-down/up, btn-oct-down/up, btn-stepmode, dice rhythm, dice acc/slide, RUN
Drums: lane sounds (DRUM-MODELS), kick bank (btn-kick-original/follow/preview/sample/reset), sample load per lane
Stabs/keys: btn-stab-snap/rec/oct-down/oct-up/clear, note repeat
Engine: btn-scale-lock, btn-arp-toggle, btn-poly-toggle, euclid, btn-cond-apply, btn-enh-go/revert
Moments/director: INTRO/BUILD/DROP/BREAK/OUTRO, btn-director-toggle, btn-composer-start, btn-macro-sync
Song: btn-song-add/play/template/demo/preview, section left/right/duplicate/remove, fill, remove block, add loop
Vocal: btn-voc-rec/file/del/loop/key/forget/voices/gen, slices
Deck/samples: btn-deck-load/play/bpm/rewind, btn-sample-bin/add/stop
FX: btn-xy-open/tilt/close, btn-qfx-open/close/clear, crossfade A/B
Record/export: btn-rec, btn-rec2, btn-dl-master/bass/drum/fx, btn-json-export/import, btn-scene-save/clear
MIDI: btn-midi-connect/add/learn, profiles, sniffer
Help: btn-help, tips
