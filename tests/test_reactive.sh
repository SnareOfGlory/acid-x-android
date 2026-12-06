#!/usr/bin/env bash
# TRACE MF-uX/P1: dependency-free host unit tests and real engine audio parity.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$root"
mkdir -p "$work/java"
"${CXX:-c++}" -std=c++17 -O2 -Wall -Wextra -Werror tests/reactive_meter_test.cpp -o "$work/meter"
"$work/meter"
java_dir=android-next/app/src/main/java/com/snareofglory/acidx/next
javac --release 17 -Xlint:all -Werror -d "$work/java" "$java_dir/ReactiveEnvelope.java" "$java_dir/ReactiveFrameBudget.java" tests/ReactiveEnvelopeTest.java
java -cp "$work/java" com.snareofglory.acidx.next.ReactiveEnvelopeTest

# Build the project's real QuickJS + native audio engine, regenerate its bundle.
python3 tools/build_native_js.py "$work/js"
cmake -S desktop -B "$work/build"
cmake --build "$work/build" --parallel "${TEST_JOBS:-2}"
headless="$work/build/headless"
unset STATEDIR EXPRS DUMP STOPAT AT WAITDECODE RANDCONST SR REACTIVE_TRACE SEED || true
SEED=12345 "$headless" "$work/js" "$work/off.wav" 12
SEED=12345 REACTIVE_TRACE="$work/trace.csv" "$headless" "$work/js" "$work/on.wav" 12
cmp "$work/off.wav" "$work/on.wav"

# Exercise both acid voices, all drums, live mute changes and FX changes.
configuration='(()=>{const S=APP.state,p=S.patterns[0];for(const t of ["bass","acid2","kick","snare","hat","clap"]){S.mutes[t]=false;S.solos[t]=false;for(let i=0;i<p.stepCount;i++){const s=p[t][i];s.on=t==="kick"?i%4===0:t==="snare"?i%4===2:t==="clap"?i%8===4:t==="hat"?i%2===1:t==="bass"?i%4!==3:i%4!==0;s.rest=false;}}S.params.fx.delay=35;S.params.fx.verb=30;S.params.fx.rave=65;commit(false);return NATIVE.jam().mutes})()'
actions='3:NATIVE.mute("kick")|5:NATIVE.mute("kick")|7:NATIVE.setFx("delay",65)|9:NATIVE.setFx("rave",35)'
SEED=12345 EXPRS="$configuration" AT="$actions" "$headless" "$work/js" "$work/dense-off.wav" 12
SEED=12345 EXPRS="$configuration" AT="$actions" REACTIVE_TRACE="$work/dense-trace.csv" "$headless" "$work/js" "$work/dense-on.wav" 12
cmp "$work/dense-off.wav" "$work/dense-on.wav"
python3 - "$work" <<'PY'
import array
import csv
import hashlib
import pathlib
import sys
import wave

p = pathlib.Path(sys.argv[1])
with (p / 'trace.csv').open() as f:
    rows = list(csv.reader(f))
assert len(rows) == 360, f'expected 360 telemetry windows, got {len(rows)}'
values = [tuple(map(int, row[1:])) for row in rows]
assert all(0 <= value <= 255 for row in values for value in row)
assert max(r[0] for r in values) > 100, 'expected percussive transients'
assert max(r[1] for r in values) > 100, 'expected body envelope'
assert max(r[2] for r in values) > 50, 'expected sustained energy'
with wave.open(str(p / 'on.wav'), 'rb') as w:
    assert w.getnchannels() == 2 and w.getframerate() == 48000
    samples = array.array('h', w.readframes(w.getnframes()))
    assert max(map(abs, samples)) > 5000, 'parity check must exercise non-silent audio'
print('PASS: 12 seconds of non-silent real-engine output are byte-identical with visuals off/on')
print('PASS: 360 bounded, responsive native telemetry packets')
print('WAV SHA-256:', hashlib.sha256((p / 'on.wav').read_bytes()).hexdigest())
with (p / 'dense-trace.csv').open() as f:
    dense = list(csv.reader(f))
assert len(dense) == 360
assert max(int(row[1]) for row in dense) > 100
with wave.open(str(p / 'dense-on.wav'), 'rb') as w:
    samples = array.array('h', w.readframes(w.getnframes()))
    assert max(map(abs, samples)) > 5000
print('PASS: 12 seconds of six-lane audio with live mutes and FX are byte-identical off/on')
print('Dense WAV SHA-256:', hashlib.sha256((p / 'dense-on.wav').read_bytes()).hexdigest())

PY
