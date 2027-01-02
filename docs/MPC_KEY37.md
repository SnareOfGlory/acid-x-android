# MPC-KEY37-01 — AKAI MPC Key 37 as ACID-X N's controller (MF-uX build 16)

Source: `tools/mpc_key37.js` (inserted into `web/acidx.html` by `tools/patch_mpc.py`, re-runnable),
`android-next/.../Midi.java` (clock + filtering), `web/midi_android.js`, `web/panels_more.js` (MIDI sheet).

## What was wrong in build 15
- Pads and keys went through one channel-blind map: a learned knob on one channel also fired on the other,
  and the pad notes didn't match any MPC Pad Perform preset.
- AUTO learn grabbed CC 7/10/64/RPN/mode messages the MPC sends on its own.
- Polyphonic/channel aftertouch from the pads and keys was posted to JS one message at a time (hundreds a second).
- Program changes switched ACID-X loops whenever an MPC track changed.
- MIDI clock (F8) was dropped, so ACID-X never followed the MPC tempo or downbeat.
- No way to program the 303 from the keys.

## Build 16
- Profile `mpck37` auto-loads when the port name matches "MPC Key 37". Program change ignored. Mod wheel (CC 1) → 303 cutoff.
  LEARN/AUTO are per channel (`ch:cc`); CC 0/32/6/38/7/10/64/96-101/120+ are never learned.
- Keys (channel 1): play the selected line (303 or TB 2). Pads (channel 10, Pad Perform Chromatic C1 or C-2; C-2 auto-detected):
  - Bank A: 1 kick, 2 snare, 3 clap, 4 hat, 5 open hat, 6 PLAY/STOP, 7 REC, 8 REST, 9 BUILD, 10 BREAK, 11 DROP, 12 STRIP,
    13 FILL, 14 STUTTER, 15 SQUELCH, 16 WASH.
  - Bank B: 1-8 loop P1-P8, 9 keys→303, 10 keys→TB 2, 11 AUTO MOVES, 12 BACK, 13-16 mute kick/snare/hats/clap. Banks C/D repeat A/B.
- Step programming: loop stopped + REC (pad 7) → each key writes the next step (note, accent at velocity ≥ 100, slide when the
  previous key is still held), pad 8 = rest, B12 = back one step.
- Clock: Java averages up to 96 F8 ticks per input port (first port to send owns the clock), posts tempo 4×/s while stopped and a
  beat on every quarter while running; FA restarts, FB continues from Song Position, FC stops. JS PLL: jump on a whole-beat or
  repeated >12 ms error, otherwise pulls ≤6 ms per beat. NUDGE ±60 ms per device (stored).

## Headless checks (desktop runner, simulated port "MPC Key 37 Port 1")
- Step write: keys C/D#/G (G with D# held = slide), REST, C (vel 127 = accent), BACK, C → `[[12,1,0],[15,0,1],[19,0,0],-,[24,1,0]]`.
- Clock 140 BPM and 150 BPM with 0-8 ms arrival jitter: BPM exact, lock from beat 1, |err| ≤ 4 ms over 24 beats.
- FB with SPP 16 starts at tick 16; FC stops; SYNC OFF → FA starts on ACID-X's own tempo.
- Not verifiable here: real USB-MIDI timing on the phone. If ACID-X sits early/late against the MPC, use NUDGE.

# Build 17 — DIRECTOR and TB STEP mode in N

- DIRECTOR-03: the web strip's logic is now shared (`dirInfo`, `dirSetMode`, `dirCycleLen` in web/acidx.html). N draws it on
  LOOPS (DIRECTOR OFF / HINT / AUTO, BARS, a line with "INTRO 5/8 → BUILD in 4") and on TB under the moment buttons.
  HINT flashes the moment to tap next (sub "NEXT" on LOOPS). N has no animation-frame playhead, so the heard 16th is the
  scheduler's tick minus what is queued ahead. Song arranger stays out of N (his call).
- TB-STEP-01: STEP mode on the TB screen (first mode chip; N opens TB in the last of STEP / PITCH / TIME used, STEP at first).
  Tap a step, tap a key: that step gets the note and the cursor moves on. ACCENT / SLIDE / UP / DOWN change the note just
  written, TIE holds the previous note one more step, REST empties a step, BACK, CLEAR (tap twice). Writes go straight into the
  line and rebuild the PITCH / TIME view, so the three modes always agree (round trip checked). MPC keys in step programming
  share the same cursor when the TB screen shows the same line.

# Build 18 — splash screen and build number

- SPLASH-01 (`SplashView.java`): ACID-X N never had a splash (the kawaii one is PAN Ultima X's). Now: sixteen steps run round
  a ring at 140 BPM (accents pink), a resonant 303 line rings inside, "ACID ULTIMA X" drops in with "by Snare ♡" and the build.
  Shown on a fresh start only, at least 1.9 s, leaves with a 280 ms fade once the core is ready (gives up waiting at 8 s);
  a tap or Back skips it. Drawn in code; frames checked with an AWT-backed render of the same onDraw.
- BUILD-LABEL-01: the ⋮ menu header shows "BUILD n · v1.0.n", read from the installed package (CI build number = version code).

# Build 19 — your own splash GIF, simpler MPC keys

- SPLASH-02: ⋮ › SPLASH › MY GIF picks a GIF / WebP / PNG / JPEG (40 MB max). It is copied into the app (files/splash_custom),
  checked that it decodes, and previewed at once. Animated pictures play through at least once (replayed while the app
  starts; 12 s cap), still pictures show for the usual 1.9 s; the name and build sit under it. ORIGINAL goes back to the
  drawn splash, PREVIEW shows whichever is set. API 28+ decodes with ImageDecoder (animated); older Android shows it still.
- MPC-KEY37-02: the keys no longer fight the running line. Found in the runner: a key held while the loop played sounded
  for one 16th, then the 303 line's own notes took over (`[31, 12, -5, 0, 0]`). Now, by situation:
  TB screen in STEP → each key writes the next step (100+ velocity = accent, legato = slide);
  loop playing → hold a key and the acid lines follow it (transpose, MIDI 60 = as written, ±24), let go = back to what it was;
  loop stopped → the key plays the 303 (REC recording / step programming unchanged).
  Checked: held G3 turned the line `[0,12,-5,0,0,0]` into `[7,19,2,7,7,7]`, release restored it.
- The MPC setup is three settings and one MIDI track (output USB MIDI Port 1 Track + Sync, Sync Send MIDI Clock; one MIDI
  track to USB MIDI Port 1; its monitor set to IN). Pads on channel 10 are optional and folded away on the MIDI screen.

# Build 20 — MPC AUTO SETUP, sound out of the MPC, kicks that don't sound alike

- MPC-SETUP-01: a setup screen (opens by itself the first time an MPC is plugged in; also ⋮ › MPC KEY 37 › AUTO SETUP and
  the MIDI screen). Akai gives no remote access to the MPC's settings, so the screen shows one step at a time and turns
  each green when it sees it work: PLUG IN (MPC port seen), KEYS (a note arrives), SOUND (where the sound goes + TEST
  SOUND / I HEAR IT), SAME TEMPO (MPC clock arrives), KEEP IT (save as the MPC's template, DONE). START OVER resets it.
- AUDIO-ROUTE-01 (AudioRoute.java + Core.setOutputDevice → Oboe setDeviceId, stream reopened): the sound follows the
  gear: an MPC offering USB audio (Key 37 G2 standalone) > other USB audio > wired/line > Android's choice. The first
  Key 37 has no USB audio in standalone (USB audio only in controller mode with a computer), so its route is a cable
  into the MPC's inputs; the setup screen says so.
- KICK-FORGE-03: 13 kicks re-voiced (DNB PUNCH, DNB HEAVY, ROLLER, NEURO, 909, DEEP, HOUSE, TECHNO, INDUSTRIAL, HARDSTYLE,
  RAWSTYLE, GABBER, HARDCORE): note, length, pitch sweep, knock and drive spread apart. Measured on one hit each at 140
  BPM (log-mel spectrogram + level envelope + pitch path): closest pair before 1.20 (TECHNO/INDUSTRIAL), 7 pairs under
  2.2; after, closest 2.35 (ROLLER/DEEP). Each re-levelled to its old loudness (RMS of the first 100 ms).
  CLASSIC, 808, HARD PUNCH and the three from his references (HARD TECHNO, RUMBLE, HARDER) unchanged.

# Build 21 — acid octave, HARDSTYLE reverse bass

- Checked "the acid sounds off": the 303 alone (default pattern and knobs, drums muted) renders bit-for-bit the same in
  builds from pass 3 (9b02784), the kick builds (46ee45e), MF-uX 15 (9ca31fc) and 20. The voice didn't change; the notes
  going into it did: the TB keys (PITCH and STEP) started at C1, an octave under the built-in lines (median C2, range
  C1–C3, 60 % accents, 60 % slides), and the MPC keys played an octave above their names (MIDI 60 "C3" → C4).
- ACID-OCT-01: TB keys now start at C2 (DOWN = C1, UP = C3); on the MPC, MIDI 48 = C2 (names match the MPC's, its keys
  sit where acid lines live). Other MIDI keyboards keep MIDI 36 = C2.
- KICK-FORGE-04: HARDSTYLE = short distorted hit + reverse-bass tail (the body's note driven, swelling up after the drive
  from about -37 dB to the hit's level, low-pass opening 260 Hz → 5.2 kHz, pitch rising 3 semitones, cut on the next beat).

# Build 22 — acid-line helpers, snares and claps from his references, HARDSTYLE with weight

- ACID-HELP-01 (TB screen, STEP): GROOVE (rhythm first: 8 grooves taken from the app's own lines; keys fill the groove's
  steps with its accents and slides, its rests stay rests), LIVE (the first key starts the loop, every note goes straight
  into it), FINISH IT (from the first notes: 3 takes LOOP / ROLL / SPACE written the way acid lines are built: the motif
  repeated, the main note on the downbeats, octave jumps that slide, accents off the beat, a turnaround in the last 4
  steps; follows the GROOVE when one is on), ACID-IFY (keeps the notes, adds accents, slides, octave jumps and rests:
  3 takes LIGHT / MORE / HEAVY), TAKE 1-3 / KEEP / BACK, the LINE view (PanelView "line" item: pitch bars, slides as
  ramps, accents bold, rests empty, playhead, cursor; tap = that step), and learning: every kept take and every line
  written by hand (6+ notes, when leaving the TB screen) moves the defaults (the app's 5 acid lines: busy 0.72, accents
  0.51, slides 0.55, octave jumps 0.27) toward his own lines (up to 70 % his), and the take he keeps most comes first.
- SC-FORGE-01 (tools/sc_forge.js, synced by tools/patch_sc.py): every snare and clap rebuilt from layers measured on his
  TKNVLT HT SNARE 1-4 and CLAP 1-4: a body that drops onto its note (and is driven), an octave-under thump, noise that
  holds and is then cut by a gate, claps centred on 0.8-2 kHz, one saturator over all of it. New: SLAM, HARD, PUNCH, THUD
  (snares), RAVE, HANDS, TIGHT, SLAP (claps), each within 2-5 dB (band envelopes, first 0.33 s) of the one it was
  measured from. The old ones (CLASSIC, 909, 808, BREAK, CRUSH; CLASSIC, 909, 808, BIG) re-voiced the same way; RIM
  and SNAP keep their voices. Note: the headless runner's RANDCONST makes every noise buffer silent (Math.random = 0.5);
  render drums with SEED instead.
- KICK-FORGE-05: HARDSTYLE drives much harder (two stages, ~3x the gain), adds the rawstyle "screech" (a tone falling
  3.6 kHz -> 680 Hz through the hit, driven with the body and on top of it), a presence shelf, and a reverse-bass tail
  driven square (tanh 60) with no gap after the hit; level matched to RAWSTYLE.

# Build 23 — HARDSTYLE: kick, reverse bass, kick, reverse bass

- KICK-FORGE-06: the reverse bass is its own event. The kick ends before the offbeat (its length follows DECAY but is
  held to end ~25 ms before the bass), then a gap, then the reverse bass from the offbeat (half a beat) to 0.96 of the
  beat: it comes in at about -23 dB, swells to full (about 12 dB louder by the end), its pitch zips up in the last 35 ms
  (a kick's attack played backwards) and it is cut right before the next kick. Measured at 150 BPM: kick 0-140 ms,
  below -39 dB from 160-200 ms, bass 200-385 ms.

# Build 24 — kicks keep their sound when pitched, the kick bank explained, samples can be cleared

- KICK-FORGE-08 (the main cause): an oversampled waveshaper delays what goes through it (measured in the phone's engine:
  128 samples = 2.7 ms per '2x' stage, 4 ms for '4x'). Each kick's clean sub skipped the shapers its driven body went
  through, so sub and body lined up at one pitch and cancelled at another: on the lane PITCH knob HARDER lost 7.8 dB at
  +12 (body alone and sub alone each kept their level; together -1.4 dB instead of +5.7), RAWSTYLE 3.5, GABBER 3.9.
  Every layer that skips shapers now goes through as many straight-line ones (sub, punch, screech, reverse-bass sub;
  sustained and layered kicks too), so the layers stay lined up at any pitch, in any engine. Kick levels at their own
  pitch re-matched to build 23 within 0.7 dB.
- KICK-FORGE-07: the filters that shape a kick follow its pitch (body filters with the note, brightness filters half as
  far, the low cut only downward). Pitched down an octave the kicks lost 5 dB on average (up to 10) and their shape moved
  9.3 dB on average from the same kick moved down; now -0.4 dB and 5.2 dB. All 19 kicks x 7 pitches measured.
- KICK-BANK-02: BUILD A-D / DROP A-D are the KICK screen's kick played lighter / heavier. Their TUNE values were from the
  kick before the kick types (50 = normal), so they played every kick 2.5-10 semitones high (HARDSTYLE on DROP A: 62 Hz
  instead of 49 Hz). They keep the kick's own note now (TICK +1, SUBSTORM -1 semitone); unedited saved banks move to
  the new values. Their DRIVE now reaches every kick type (it only reached the layered kicks). build-B is named WOOD
  (was "0.6"). The LOOPS screen says what ORIGINAL / BUILD / DROP are; tapping one shows its name and what it does.
- SAMPLE-CLEAR-01: a drum lane playing a loaded sample shows "♪ name" on JAM (tap: SAMPLES); the SAMPLES sheet's clear
  is CLEAR (it was labelled SYNTH); the KICK sheet says when a kick sample is playing instead and has CLEAR SAMPLE.

# Build 25 — RAWSTYLE from his references, the kick starts on ORIGINAL

- KICK-FORGE-09: RAWSTYLE rebuilt, RAW SCREECH and FAKEDROP added, measured from his three rawstyle kicks (Raptor F,
  Mosquito F, Raw Fake G, 155 BPM). All three: a punch of 0.37-0.40 beat where a screech (falls in 15-50 ms from
  1.7-2.8 kHz onto 0.76-1.14 kHz, then held) and noise grit drive the body in one shaper and hold its low end down (it
  swells back ~20 dB by the end of the punch), cut at the end; then the tail: the note (F#1 46.25 Hz / G1 49 Hz),
  saturated (3rd ~-16 dB, not a square) for 1.1 beats, with a comb of highs (the note clipped square, highpassed,
  shelf-lifted) from the end of the punch. Tail bands within ~3 dB of the references (80 Hz-16 kHz) except 4-16 kHz
  (2-5 dB low on RAWSTYLE); levels with the other hard kicks; pitch-safe (±1 dB at ±12).
- KICK-BANK-03: the first start put the kick on BUILD A (shorter, quieter, low end cut at 60 Hz, and until build 24 five
  semitones up), so the kick picked on the KICK screen was never heard as itself. A fresh start is ORIGINAL; a saved
  bank still on BUILD A moves to ORIGINAL once (kickBank.v = 2); moments keep their own kick.
  Note for measurements: headless renders before this also played BUILD A unless the bank was set to ORIGINAL.

# Build 26 — INDUSTRIAL and RUMBLE from his references, app name

- KICK-FORGE-10: INDUSTRIAL rebuilt from his TKNVLT industrial kicks (155 BPM): for the first ~150 ms driven noise is
  the sound (the low end 15-25 dB down) while a long pitch drop falls into the sub; then the noise drops ~15 dB under a
  sub-heavy body, cut at ~1 beat (~400 ms at 155). Band envelopes within ~2-5 dB of the references through the note;
  the noise has its own drive beside the body (noise.post/out/dip on hard kicks).
  RUMBLE rebuilt from his BOS rumble one-shots: a bright noise click (~60-100 ms), a dark held body for one beat, then
  its rumble carries on driven and dark (tail after the gate, longer reverb), ~5-25 dB down to ~1.1 s like the
  references. Both pitch-safe (±1 dB at ±12) and levelled with the other kicks.
  Note: the BOS files are 24-bit; the first look read them as 16-bit and saw full-band noise. Measured again from
  16-bit copies.
- KICK-FORGE-10 also removed a duplicate INDUSTRIAL level entry (the later one won).
- APP-NAME-01: the launcher label is "Acid Ultima X" (was "ACID-X N"); the package id is unchanged, so it updates in place.

# Build 27 — the kicks sound as they did through build 23

- KICK-VOICE-01: through build 23 every kick was heard through BUILD A (the bank's default): 5 semitones up, DECAY 22,
  TONE 40, PUNCH 45, TRANS 55, low cut 60 Hz, gain 0.6 (DRIVE 25 on the layered kicks only). Build 24 re-centred BUILD A
  5 semitones down and build 25 made ORIGINAL the default, so every kick came out 4-8 semitones lower (fundamentals
  41-61 Hz instead of 55-82 Hz), 1.2-1.9x longer, 2-4 dB hotter into the drum bus, with its weight moved from 60-120 Hz
  (the loudest band on 16 of 19 kicks) to below 60 Hz. He reported that a lot of the kicks no longer sounded good.
  That voicing is now each kick's own (HOME): the KICK screen at its defaults plays the kick as heard through build 23.
  The pitch is part of the note on every bank kick (BUILD A = its build-23 pitch exactly; the filters that followed TUNE
  in build 23 follow it, the build-24 pitch-following filters stay where designed); the rest applies to ORIGINAL (BUILD /
  DROP carry their own settings, so BUILD A now sounds nearly the same as ORIGINAL and DROP is the fuller, longer kick).
  Measured against build 23 as heard (16 kicks): same notes, same lengths, band balance within ~1-3 dB, 20 ms envelope
  within 0.1-2.5 dB (build 26: 5-27 dB), level within ~1 dB. RAWSTYLE, RAW SCREECH, FAKEDROP, INDUSTRIAL and RUMBLE,
  built from his reference files in ORIGINAL, keep their own sound (levels brought ~2 dB toward the others). Pitch-safe
  as in build 24 (mean ±0.5 dB at ±12).

# Build 28 — channel DRIVE, XY pad, MIX screen

- DRIVE-02 (channel DRIVE, every channel): the drive curve covered only +-1, so a kick over 1.0 was clipped flat
  (RUMBLE hits its channel at 1.35, RAWSTYLE 1.29, INDUSTRIAL 1.07, HARDER 2.0): RUMBLE's held 49 Hz sub was squared
  into a buzz (the creak, striped 200-800 Hz in the spectrogram) and the level fell up to 4.7 dB as DRIVE rose. The
  curve now covers +-4 (input scaled first); the clean signal it blends with is delayed like the 2x-oversampled drive
  (2.7 ms; they combed); on the KICK channel the sub under 70 Hz stays clean (LR4 split; a lowpass/highpass Q is in dB
  in Web Audio, -3.01 = Butterworth), the body above it is driven with a harder curve, its edge rounded at 9 kHz, and
  35% of the clean body always stays under it so the click survives. Measured: level steady within 0.4 dB from DRIVE 0
  to 80; harmonics 500 Hz-2 kHz +10 dB at 80 on RUMBLE and CLASSIC; attack within 1-3 dB. DRIVE 0 is the old path.
  The drum-bus saturator likewise carries on smoothly past 1.0 (RUMBLE reached it at 1.24 with DRIVE 0).
- XY-02: corner to corner the pad moved no band of the full groove more than 3 dB: KAOSS and FILTER only moved the
  303's cutoff (whose change sits above 2 kHz, under the hats) and the 303's own sends. KAOSS: the bottom half closes the
  whole mix into a low-pass (X = its resonance), X = echo with more repeats + 303 reso, the top half = 303 brighter +
  space. FILTER: a DJ filter on the whole mix (down low-pass, up high-pass), X = resonance. ACID: Y = 303 cutoff + env
  mod, X = drive + reso + accent, and the 303 comes forward (the other channels dip ~7 dB) while it's held. BREAK as it
  was. Measured on the default groove: KAOSS bottom -26..-68 dB above 500 Hz, gaps filled -13 -> -7 dB at top-right;
  FILTER both ways -17..-71 dB; ACID's own 303 change 20-50 dB in its mids/highs.
- MIX-UX-02: the MIX screen shows the instruments (level, mute, solo each; tap a name to open it). An open instrument
  shows all of its controls (LEVEL PAN TONE FILTER DRIVE / ECHO SPACE DECAY PITCH, mute, solo, echo and space throws,
  reset that channel); the other instruments stay along the top, faded ("ghost", PanelView), tap one to switch; ALL or
  tapping the open one goes back. MASTER opens the master fader, leveling, dry all, mute timing, reset all. The
  all-values table is still there (ALL VALUES).

# Build 29 — the SOUND knobs (⋮ menu)

What each reaches: 303 ECHO, 303 SPACE and 303 RAVE work on the 303 and TB 2 only (drums have their own ECHO and SPACE
in MIX); ECHO FDBK and SPACE SIZE shape the shared echo and reverb (everything sent to them); MIX GLUE and MASTER act
on the whole mix. The sheet now says so under the knobs, and the labels carry it (FX-LABEL-01).
- ECHO-02: FDBK 100 was a feedback of exactly 1.0: the echo never died (-16 dB, still -23.5 dB 10 s after the music
  stopped). Up to 50 it is as before, then it rises to 0.85 (FDBK 100 now fades ~4.6 dB/s). Each repeat now loses some
  top (4.8 kHz) and bottom (140 Hz), like tape, so the repeats darken and thin as they fade (they went round unfiltered).
- SPACE-02: SPACE at 100 was ~-10 dB under the dry 303. Now on a curve: 50 = -10.5 dB, 70 = -7, 100 = -3.5 (wet).
- RAVE-02: RAVE was barely audible (0 to 100 moved the 303's tone and level under 2 dB) and its curve covered only +-1.
  The 1 kHz squelch is now pushed into the shaper (+9 dB at 100, taken back out after it), the curve covers +-4 and gets
  much harder above ~40, the fizz is rounded off at 9 kHz, level held within 0.6 dB. RAVE 35 (the default) is about as
  before; 70: 2-6 kHz +4 dB, over 6 kHz +9 dB; 100: +6 / +14. RAVE 0 passes through untouched.
- GLUE-02: in STEADY leveling GLUE held only a quiet signal's gain, so it turned the groove down (-4 dB at 100, crest
  10 -> 14 dB as the limiter let go): it sounded like a volume knob. STEADY now also gives back what the compression takes
  from a typical groove: the default groove stays within 0.4 dB from GLUE 0 to 100 while its short-term loudness swing
  narrows 12.9 -> 11.4 dB (denser). GLUE 35 is unchanged (byte parity test).
- SIZE (reverb 1.6-6 s) and MASTER measured fine; unchanged.

# Build 30 — kick selector holds BUILD / DROP; per-track groove; step hold; key + dice

- KICK-FORGE-UNIFY-01: the kick bank (ORIGINAL, BUILD A-D, DROP A-D) and its pad samples (PAD SAMPLE, RESET PAD) are
  a group in the kick selector: the KICK sheet on the phone (tap the kick lane's sound name), the kick strip's model row on
  the web. The bank block on LOOPS and the web #mod-kick-bank panel (markup, wiring, 53 CSS selectors) are gone.
- GROOVE-TRACK-01: the global swing is gone (state, scheduler, jam-bar SWING, sound-panel fader, TB SHUFFLE, MIDI
  target). Every lane has SHIFT (-50..+50 ms; early shifts are scheduled further ahead so they are never late) and
  LENGTH (1-32 steps; shorter than the pattern = polymeter) in its knobs; TB's SHUFFLE knob is that line's SHIFT and
  LAST STEP goes down to 1. Measured: kick SHIFT -30 / +30 moves it -30.4 / +29.6 ms.
- PLOCK-02: hold a JAM step 0.35 s (phone) or press a web grid step: the lane knobs become that step's knobs, amber:
  PROB 0-100 %, RATCHET 1-4, then every lockable knob (303: cutoff, decay, reso, env, accent, drive; drums: tone, decay,
  pitch, velocity, punch / snap). Turning one locks it to the step (step.l) and switches the step on; a double-tap clears
  that lock; tapping the held step finishes. Steps show locks / probability (amber dot), probability as a dimmer step,
  ratchets as ticks. Holding a step and turning a knob with another finger works (separate views get separate touches).
- SCALE-DICE-01: a split pill [KEY | dice] replaces SWING in the web jam bar and sits top right of the JAM grid on the
  phone. KEY opens the root / mode picker (picking one locks the key and moves off-key notes into it). The dice changes
  15-25 % of the TB line's sounding notes, slides and accents, every note in key (with no key: the pitches the line
  already uses); holding it rolls a fresh line in key and keeps the sound. Both through UNDO.
- MOTION-03: motion per lane. JAM's CLEAR clears the selected lane's moves (CLEAR 303 / TB 2 / KICK ...); hold it for
  every lane. The web lane strip has REC MOVES and CLEAR MOVES. Recording itself was working (tested: 12 cutoff steps
  recorded from the lane knob while playing).
- KNOB-COALESCE-01: a knob drag sends at most one value per frame (touch delivers 120+ moves a second; each ran a full
  parameter update, ~0.16 ms on a desktop core); the last value always lands before done(). Live 303 changes were
  already smoothed (setTarget ramps), so there was no zipper path. Correction (build 32): the JSON bridge does exist —
  web/shim.js batches every Web Audio call once per JS task as `B.cmd(JSON.stringify(batch))`. See BRIDGE-CURVES-01.
- Drum cache: drumKey() / drumLearn() were never called (not in any commit of this repo), so every hit is synthesized
  live and pitch motion cannot miss a cache. Left as live synthesis (resampling a cached hit would also shorten it);
  the dead code goes in the cleanup.

## Build 31 — live section

- **TEMP-01 · SNAP / BACK.** SNAP keeps the pattern, the sound settings, the mix and the kick. BACK puts them back on the next bar line while playing, or straight away when stopped.
- **QFX-PUNCH-01 · punch-in pads.** The four FX pads default to BEAT REPEAT, TAPE STOP, HP WASHOUT and CRUSH STUTTER. Older setups with roll/filter/reverb/delay move to the new four. All four snap back on release.
  - TAPE STOP plays on through the grid player with falling speed (1 → 0 over about 14 thirty-seconds), then a silent map keeps the stop held until release.
  - HP WASHOUT sweeps the master high-pass to 1.6 kHz and throws every track into SPACE (and ECHO, kick excepted). The tails ring out after release.
  - CRUSH STUTTER routes the master through `acid-master-crush-v1` (bit depth plus sample-and-hold, amount .72; native: `MasterCrushProc`), gated at the pad's division.
  - Master glue, sidechain and the tanh limiter are unchanged.
- **AUDIO-GUARD-01 · length caps.** Imports are checked before decoding: WAV and FLAC lengths exact, MP3 from the first frame's bitrate, anything else assumed at 96 kbps. Caps: drum and pad samples 30 s, vocals 3 min, deck tracks 12 min. `engine.addAsset` re-checks after decoding.
- **MIC-TIDY-01 · mic takes.** Silence before the first 5 ms window above −45 dBFS is cut, keeping 10 ms of lead-in. The peak is normalized to −1 dBFS, with gain capped at +24 dB so a near-silent take is not blown up to noise.
- **BT-LATENCY-01 · Bluetooth.** AudioRoute reports Bluetooth outputs. The app warns once (non-blocking), and the PADS SNAP chip blinks with "BLUETOOTH" until input quantize is on.

## Build 32 — bridge and cleanup

- **BRIDGE-CURVES-01.** Measured over 10 s of the default groove: 435 batches, 15,580 commands, 1.80 MB of JSON. 71% of
  the bytes (1.28 MB) were WaveShaper curves, re-sent as base64 every time a voice made a shaper. A curve now crosses
  once (`["W", id, base64]`) and is named by number (`["w", node, id]`); the table resets past 512. The traffic is now
  0.52 MB per 10 s, and the rendered WAV is byte-identical. The native parse/apply cost was about 27 ms per 10 s
  (≈0.3% of a core here) before and after, so a full binary protocol was not built: the measured cost does not
  justify rewriting every command type.
- **CLEANUP-32 · web page.** Removed the hidden modules and their code: SONG (builder, arrangement cards, loop library and the
  unreachable song transport mode — `startTransport` and `setView` already forced JAM), SCENES, DIRECTOR (old meter
  version; the DIRECTOR-03 strip the phone draws stays), AUTO-COMPOSER, the page REMIX DECK (the engine deck and the
  phone's DECK screen stay), and the old stab shapes/pads/octave/record rows (PLAY replaced them). SIMPLE mode is retired:
  the page always shows the full layout. 245 dead CSS selectors pruned (16.5 KB, `tools/css_prune.py`).
  Saved projects still load: the state validator keeps reading `song`, `clips` and `scenes`.
- **CSS folding.** `tools/css_merge.py` folds repeated rules for one selector into its last occurrence when no rule in
  between touches the same property family, so the cascade cannot change. Only 6 such folds exist; the other TRACE
  override blocks re-set properties that rules in between also set, so folding them would change what wins. Verified:
  computed styles of every element identical before/after at 3 widths × 4 states (2,862–3,034 elements each).
- **Build.** arm64-v8a only (armeabi-v7a dropped; 32-bit-only phones can no longer install). Native `ScriptNode` and the
  shim's `createScriptProcessor` removed (the native engine always has worklets; the stub produced no sound).
  Dead `drumKey`/`drumLearn` removed. Phone audio byte-identical before/after (default groove; dice + beat repeat).

## Build 34 — audit of Gemini's drum findings

Each claim was checked against the code and measured; only the ones the evidence backed were changed.
- **KICK-FORGE-10 · real crash (browser).** Every kick was run through Chrome's automation rules (1,714,608 hits: 21 kicks ×
  DECAY 0–100 × length × 50–300 BPM × ratchet 1/2/3/4 × TUNE × PITCH × BUILD/DROP drive). Before: 31,104 failing hits —
  HARDER (zero/negative curve length; punch ramp inside the tail curve) and INDUSTRIAL (punch ramp inside the tail curve),
  at low DECAY with ratchets or fast tempos. Not HARDSTYLE/RAWSTYLE/GABBER/HARDCORE, which never failed. In real Chrome,
  HARDER at DECAY 0 with a 4× ratchet threw a RangeError and the sequencer froze with PLAY lit. After: 0 failures.
  The phone's native engine never threw on these (it ends such a curve at its last value).
- **SCHED-SAFE-01.** An error in any hit or step is skipped and reported once instead of stopping the sequencer
  (schedulerTick re-arms its timer whatever happens). Injected-failure test: old build froze (tick stuck, −54 dB), new keeps playing.
- **HAT-909-02.** The 909 hat's three squares were 3400/5100/6800 Hz, an exact 2:3:4 (a 1.7 kHz chord, peaks +11 to +14 dB
  over the noise). Now 3420/4970/7310 Hz (no simple ratios; Gemini's suggested set had an octave pair, 3180/6370). Level unchanged.
- **Not changed, with the evidence:** snare "inverted velocity" — the lane output already rises with velocity^1.3, so the
  body still grows ~9 dB from velocity 35 to 100 while the click grows more (deliberate: DRUM-VEL-01). The 909/808/BREAK/CRUSH
  snare and 909/808/BIG clap recipes it audited never played: those models run through acidSCHit (renders byte-identical
  after deleting them, so they are gone now). HARDER's 2 ms fade: no click measured at the cut (3–8 kHz is 52 dB under the body
  there vs 35 dB during the held tail), and his reference ends hard at the beat. RING hat near-fifth: intended clang.
  TICK at 9 kHz: phone speakers lose lows, not 9–11 kHz. SHAKER open steps: longer by design.
- tools/drum_models.js now mirrors what ships (it still carried pre-forge kick code).

## Build 35 — audit of Gemini's 18-point mix checklist

Checked against the code and against renders from the engine itself (the analysed WAV was not available).
- **FX-MIGRATE-02 · the ECHO/SPACE creep (real).** The state validator moved `fx.delay`/`fx.verb` into the track sends on
  every load, undo, redo and import, but those are the live 303 ECHO / 303 SPACE knobs: each pass added the knob value to the
  303 and drum ECHO/SPACE and reset the knob. Reproduced: 303 ECHO 40 + 303 SPACE 40, four reloads → 303 ECHO 58→98→100,
  303 SPACE →100, snare SPACE →100, knob 0. Now runs only for projects saved before per-track sends existed.
- **MS-EXCL-01.** Mute and solo on one track are exclusive (solo used to win silently, so M on a soloed track did nothing);
  same in ON BAR mode. Phone MIX: M and S are full 2-column buttons on 46 dp rows (were 1 column, ~24 dp wide); channel view 48 dp.
- **DRY-ALL-02.** DRY ALL also zeroes 303 ECHO / 303 SPACE and releases held or latched throws.
- **REC-FADE-01.** Phone mix recordings fade in over 5 ms and out over 20 ms.
- **Not changed, with the evidence:** kick timing measured 400.0000 ms ±0.0000 at 150 BPM (the scheduler already runs on the
  audio clock; a reverse-bass kick fooled the same onset method into ±7.6 ms). Oscillators are band-limited tables (as Blink).
  Echo/space returns are high-passed (140/280/320 Hz); every send at 100 lowered <180 Hz by ~2 dB. Master has a 20 Hz HPF.
  Flat tops and big sample jumps are the kicks' own clipped waveforms (same counts with the master clipper removed; the plain
  groove has 70 jumps >0.8 in 5 s, 0 isolated clicks); the ±0.91367 ceiling is the 0.98 safety clip × MASTER 100. TAPE STOP's
  held silence and CRUSH STUTTER's quantized quiet parts are exact zeros by design (Gemini's own data: 0 hard-edge dropouts).
  Sidechain and offbeat hats explain the sub/high anti-correlation. Mix near-mono (L/R 0.996): instruments and echo are mono,
  reverb is stereo — a design choice, not a fault.

## Build 36 — #2 / #3 finished, true-peak safe recordings

- **FX-BADGE-01.** JAM lanes show E (echo) and S (space) badges while the lane sends anything (its own sends, the 303 ECHO /
  SPACE knobs for both TB lines, 100 while a throw is held); amber over 50. Double-tap a lane's badge corner = that lane dry
  (`NATIVE.dryTrack`). A DRY chip on the JAM row (one tap = DRY ALL) is lit while anything is wet: "n WET", amber over 50.
- **MS-EXCL-01 (cont.).** Mute / solo fire on press-down everywhere on the phone (PanelView `fast` buttons; JamView acts on
  ACTION_DOWN), so a drag or a scroll can't swallow the tap. MIX: M / S 52 dp rows (48 dp buttons). JAM lane headers: M and S
  each take half the header's lower part (36 dp wide, 26–44 dp tall, was 28 x 20 dp); the lanes are 45–70 dp tall depending
  on the phone, so two 48 x 48 buttons per lane do not fit without narrowing the steps.
- **TP-EXPORT-01 / DC-BLOCK-01.** The master recording (REC) is DC-blocked (8 Hz) and true-peak limited (4x, 32-tap
  windowed-sinc detection, 2 ms look-ahead, 80 ms release, ceiling -1.2 dB). His 7.5 min recording: +2.53 → −1.01 dBTP,
  DC −0.00047 → −0.00006, RMS −0.7 dB, 1.7 s of processing on a desktop core. Live play is unchanged (no added latency).
  A live DC blocker was tried and dropped: after the safety clip it pushed peaks to 1.0; before the limiter it removed only
  ~40% (the limiter and clip make most of the offset).
- desktop/headless: SAVEDIR=dir writes the files the app saves (recordings), for tests.

## Build 37 — ping-pong echo

- **ECHO-PP-01.** The echo alternates repeats left / right. A second delay line takes every other hop through its own copy
  of the repeat chain (tape LP/HP, dub path, feedback), so timing, feedback and tone per repeat are unchanged; both lines
  follow ECHO FDBK, the beat-synced time and the dub switch. Each side is summed to mono (x sqrt 2) and panned +-0.5
  (equal power): repeats 2-5 measured the same energy as before (near side +2.3 dB, far side -5.3 dB), 0.6-0.7 dB lower
  summed to mono, no comb filtering. Every track's ECHO at 60: L/R correlation 0.997 → 0.978, side/mid 2-16 kHz
  −19.3 → −15.5 dB, below 120 Hz still −40 dB (mono). The default groove (small sends) is unchanged within 0.05 dB.

## Build 38 — queued mute/solo visible on the JAM grid

- **MS-PEND-01.** With ON BAR on (the default), a mute / solo tap while playing waits for the next bar line. The JAM grid
  showed nothing until then, so the tap looked missed and a second tap cancelled it. Queued taps now blink amber on the
  JAM grid showing what they will become, and the top bar has an "M/S ON BAR" / "M/S NOW" pill (one tap switches).

## Build 39 — DJM-style MIXER, one BEAT FX unit, CLEAR ALL, fewer tabs

- **BEAT-FX-01.** One master effect unit, like the DJM-2000's BEAT FX, replaces every per-channel ECHO / SPACE knob (MIX,
  TB, the E / S badges and their double-tap, the DRY chip) and the SOUND & PROJECT knobs (303 ECHO / SPACE / RAVE, ECHO FDBK,
  SPACE SIZE, MIX GLUE). State `bfx = {sel, echo|space|rave|glue: {to, beat, depth, on}}` (top level, not in params, so
  loops / sections / clips never swap it). Each effect keeps its own channel, BEAT, DEPTH and ON, so several can run.
  ECHO: time = BEAT (1/4, 1/2, 3/4, 1, 2 beats, measured exact at 120 BPM), feedback .35-.65 with DEPTH, send as before
  (.7 x DEPTH). SPACE: send .9 x DEPTH, BEAT = reverb length (IR size 15 / 35 / 50 / 70 / 95; 1/4 vs 2 = 14 dB less tail).
  RAVE: the 303 and TB 2 each have their own RAVE chain amount now (it was one knob for both); on a drum it adds DEPTH to
  DRIVE with a curve up to 3x harder (kick 2-8 kHz +7.4 dB at 100; snare / clap / hat level-matched). ALL (MASTER): every
  channel (RAVE: the 303s full, the drums half). GLUE: the master compressor, always the whole mix. Turning ECHO / SPACE
  off lets the tail ring out. Throws (XY, HP WASHOUT, held lane knobs) still go to 100 and return to the unit's value.
  Old projects move in once (no `bfx` in the file): the busiest send picks the channel (3+ channels = ALL), its amount the
  DEPTH, ON; RAVE / GLUE / SIZE carry over; the old sends are zeroed. New songs start with ECHO and SPACE off, RAVE 35 on
  the 303, GLUE 35 (the default groove renders within 1 LSB of build 38 with its 303 echo / space at 0).
  MIDI: the minilogue xd DELAY / REVERB knobs drive BEAT FX ECHO / SPACE DEPTH (all the way down = off).
- **DJM-MIX-01 / DJM-EQ-01.** MIXER (was MIX): one strip per instrument: its sound (tap = full-size picker: drum types by
  group, USE A SAMPLE / CLEAR SAMPLE; 303 / TB 2 wave and filter type), HI / MID / LOW (−26 to +6 dB; all the way left =
  KILL, −48 dB; a 110 dp drag), COLOR (left = low-pass, right = high-pass: the channel filter), the fader, M and S (a
  row each, full strip width, press-down), FX (send this channel to the BEAT FX). MASTER fader, ON BAR / NOW, ALL. The EQ
  is three biquads after TONE (low shelf 220 Hz, peak 1.1 kHz Q .9, high shelf 3.6 kHz), transparent when flat. Measured
  KILL: kick lows −42 dB, hat highs −38 dB, snare mids −29 dB. Pan, tone, drive, decay and pitch stay on the JAM knobs.
- **PERFORM-01.** Tabs: JAM · TB · MIXER · PERFORM · XY · VOX. PERFORM = the pads (drums / 303 / TB 2 / vox, REC, REPEAT)
  and the FX pads (punch-in FX, MOVES) on one screen. LOOPS (moments + director) is gone from the phone, the moments row and
  director row left TB too, and the director stays off.
- **CLEAR-ALL-01.** The whole song back to a fresh start (patterns, sounds, mix, EQ, BEAT FX, song, moments, kick bank);
  the MIDI map and the stored samples / vocals stay; the transport keeps running; UNDO brings it all back (tested
  byte-for-byte). JAM row: CLEAR ALL (hold). SOUND & PROJECT: CLEAR ALL (tap, then TAP AGAIN within 3 s).
- Undo / redo now re-apply the mixer and BEAT FX to the audio (the phone's refreshUI is a stub, so they didn't before).
- Web: the FX module is BEAT FX + MASTER (the same unit: effect, TO, BEAT / LENGTH, DEPTH, ON); per-channel ECHO / SPACE
  knobs, the ECHO / SPACE console pages and the TB ECHO knob are gone; DRY ALL is FX OFF.

## Build 40 — COLOR FX (one knob per channel), centred knobs, one place per control, kicks with punch

- **COLOR-FX-01.** Build 39's BEAT FX unit (FX target buttons, effect select, DEPTH, ON) is gone: he found it confusing.
  Now it works like a DJM's SOUND COLOR FX: one effect is picked for the whole mixer (FILTER, ECHO, SPACE, RAVE) and each
  channel's COLOR knob (`mixer[t].filter`, 0 = off) sets how much that channel gets and which way. A knob stays where it is
  when the effect changes: at 80 on FILTER, switching to SPACE gives SPACE 80 and the filter is off. State `cfx = {type,
  beat, len}` (top level). FILTER: as before. ECHO / SPACE: the channel's send through its own tone filter (left = low-pass
  1.1 / 1.4 kHz, so a kick's body echoes and rings; right = high-pass 900 / 700 Hz), send 1.1 x the knob; the shared returns'
  low cuts went 280 / 320 Hz → 60 Hz and the repeat loop 140 → 80 Hz (the 303-only echo send keeps a 280 Hz cut, and an
  idle channel's send filter sits at 250 Hz for throws). ECHO time = BEAT (1/4, 1/2, 3/4, 1), feedback .5; SPACE LENGTH =
  SHORT / MID / LONG (IR size 20 / 55 / 90). RAVE: a stage after the EQ: left = DIRT (tanh drive up to x17 into a low-pass
  7 → 2.5 kHz), right = CRUSH (12-step quantize into a high-pass 60 → 600 Hz); the effect takes over fast (dry (1-a)², wet
  √a); no oversampling on it, so it lines up with the dry path (an oversampled shaper is 2.7 ms late and combed when mixed).
  Measured on the kick: ECHO LOW tail −17 dB under the dry hit (build 39: mostly the click), SPACE LOW −16 dB, DIRT 100
  +3.2 dB and correlation .80 with the dry kick, CRUSH 50 correlation .31. GLUE is a knob on the MIXER's master column
  (`params.fx.glue`) and the 303 lines' RAVE is back to one `params.fx.rave` (build 39 files carry their GLUE / 303 RAVE
  over). The default groove with COLOR at 0 renders identical to build 39 (kick muted: −116 dB difference).
- **KNOB-CENTER-01.** Panel knobs take `mid` (the value at 12 o'clock, each half of the turn covering its side) and draw
  their arc from the centre when centred (`mid` or min < 0), like the JAM knobs already did. HI / MID / LOW: 0 dB straight
  up, +6 full right, KILL full left (140 dp for the whole turn); COLOR: OFF straight up.
- **ONE-SPOT-01.** The JAM lane knobs drop FILTER and LEVEL (the MIXER's COLOR knob and fader are their one place; holding
  a step still shows them for its locks) and the TB lanes' THROW pill.
- **KICK-PUNCH-01.** The ORIGINAL kicks went through a softened home voicing (punch x.75, knock 30 darker, a 60 Hz cut on a
  55-70 Hz note, gain .6, layered drive 25): it keeps its pitch (the 55-82 Hz weight he liked after build 24) at full
  punch, a 35 Hz cut, gain .8, drive 40 (+1.5-2 dB). CLASSIC, 909 and 808 were nearly pure sines (90-400 Hz, the band
  small speakers play, 15-18 dB under the sub): more 2nd harmonic, saturation, knock and pitch drop. CLASSIC knock −21 →
  −15 dB, harmonics −18 → −11 dB, attack −47 → −25 dB; 808 attack −67 → −33 dB. Nine near-duplicates are hidden from the
  pickers (DNB HEAVY, ROLLER, NEURO, DEEP, HOUSE, GABBER, RAW SCREECH, FAKEDROP, HARDCORE; songs using them still play
  them): 12 kicks in CLUB and HARD; the closest pair went from 3.9 / 0.6 (spectrum / envelope dB) to 9.0 / 1.4. The kick
  sheet's BUILD / DROP is one BUILD and one DROP beside ORIGINAL (was four of each).

## Build 41 — echo and reverb back on every instrument (ROOM), a wider acid range, mute/solo agree, FX + PADS tabs

- **ROOM-01.** Builds 39-40 left every song bone dry (the per-channel sends were zeroed and COLOR FX is off at the middle),
  which is most of why everything sounded flat and dead. Each instrument now has its own echo / reverb as part of its
  sound (`AMB_SENDS`, [echo, reverb] in the old send units: 303 .34 / .2, TB 2 .25 / .25, kick 0 / .03, snare .06 / .36,
  hats .1 / .16, clap .14 / .48), through a 260 Hz cut, scaled by one ROOM knob on the MIXER's master column
  (`params.fx.amb`, 50 = as designed, 0 = dry, 100 = double; the web has it as a fader). COLOR FX ECHO / SPACE still add
  on top. Measured at ROOM 50: the wet sound sits 13.7 dB under the 303, 17.9 under the snare, 22.8 under the hats, 18 dB
  under the whole groove. ROOM 0 renders the default groove as build 40 did (max difference 0.00006).
- **ACID-RANGE-01.** The 303 tapers spend the knob travel where it squelches: CUTOFF 80 Hz-1.4 kHz (was 40 Hz-5.1 kHz),
  RESO 10-18.1 dB up to 82 then 24 dB at 100 (was -3 to 24 dB, squelchy only near the top), ENV MOD at least an octave of
  sweep (was none at 0), DECAY 60-526 ms (was 35 ms-1.05 s). The default knobs (35 / 82 / 64 / 44) land on the old values
  exactly. In a model of the squelch zone (resonance ≥ 12 dB, the sweep closing under 900 Hz and opening to 600 Hz-8 kHz
  over ≥ 1.3 octaves, decay 70-700 ms) the share of the CUTOFF / RESO / ENV / DECAY space went 8.4% → 51%; with the
  others at default, RESO squelches over 81% of its turn (was 38%), CUTOFF 75% (was 53%).
- **MS-SYNC-01.** JAM's M lit for every lane a solo silenced (the effective mute) while the MIXER lit only real mutes, so
  the two pages disagreed. Both now light M for the lane's own mute; a lane or strip a solo silences shows dimmed.
- **TABS-41.** Tabs: JAM · TB · MIXER · FX · PADS · VOX. FX = punch-in FX, MOVES and the XY pad (smaller) on one screen;
  PADS = the playing pads. The XY tab is gone.
- **TB-MODES-41.** TB's PITCH and TIME modes (the TB-303's two-pass way of writing: the notes in order, then which steps
  play them) are gone; STEP writes the same line one step at a time, and TRANS stays.

## Build 42 — snares and claps rebuilt from his TKNVLT hard-techno samples, AUTO: the acid line finishes itself as he writes

- **SC-RESYNTH-01.** The HARD snares (SLAM, HARD, PUNCH, THUD) and claps (RAVE, HANDS, TIGHT, SLAP) are resynthesized from
  the eight TKNVLT FREE HT samples he sent: each sample was measured in 26 third-octave bands (their loudness over time,
  1 ms apart for the first 20 ms, then 2.5 ms, then 6 ms), plus the pitch and level of its tonal body and how hard it is
  driven; the app rebuilds the hit from band-filtered noise shaped by those envelopes, a swept tone and the same drive
  (tools/sc_forge.js, RS_DATA, ~1 KB a model). Distance to the reference (band-envelope dB): the build 41 voices were
  2.3-7.2 dB away, the rebuilt ones 1.4-3.2 dB (two renders of the same model with different noise differ by 1.7-3.9).
  TONE tilts and pitches it, DECAY picks a shorter or longer envelope, SNAP lifts the crack, velocity darkens soft hits;
  hits rotate through three noise takes (no machine-gun repeats). Levels matched to build 41 within 1 dB (THUD −1.8 at the limiter).
- PUNCH and TIGHT are the default snare and clap. CLASSIC, 909, 808, BREAK and CRUSH snares and CLASSIC, 909, 808 and BIG
  claps are hidden from the pickers (RIM and SNAP stay, under OTHER). A project from before build 42 still on the old
  default CLASSIC moves to PUNCH / TIGHT; any other older voice keeps playing and the SOUND sheet says it is an older one.
- **AUTO-LINE-01.** TB STEP has AUTO (on by default, beside LIVE). After every note, TIE or REST he writes, the rest of the
  bar is re-written the way FINISH IT would from the notes so far (8-step motifs, the main note on the downbeats, octave
  jumps that slide, a turnaround at the end) and the loop plays the whole line, so the first note already gives a finished
  acid line and each note steers it. Suggested steps show dim in the step grid and the line view. Playing the dim note that
  is there keeps the idea (with its accent and slide); a different note changes only what comes after; notes he wrote are
  never rewritten; what he plays past counts as his. NEW IDEA (where FINISH IT was) gives another suggestion for the same
  notes (LOOP / ROLL / SPACE, in the order he keeps them most); the same notes always give the same suggestion, so BACK and
  re-playing a note brings an idea back. It only fills an open bar (after CLEAR, or past the last note): editing a line that
  is already there never rewrites it. AUTO off leaves the line as it is. Works from the MPC keys the same way.
- tests/test_auto_line.py (in tests/test_reactive.sh) drives the real app: the suggestion after one note, same notes same
  idea, accepting a suggestion, his notes untouched, NEW IDEA, AUTO off, existing lines left alone, TB 1 / TB 2 apart, the
  snare/clap defaults and the pre-42 migration.
