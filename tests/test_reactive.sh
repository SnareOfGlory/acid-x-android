#!/usr/bin/env bash
# TRACE MF-uX/P1: dependency-free host unit tests and real engine audio parity.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cd "$root"
mkdir -p "$work/java"
for name in pffft pffft_common; do
    "${CC:-cc}" -std=c99 -O2 -w -Iengine/third_party/pffft -c "engine/third_party/pffft/$name.c" -o "$work/$name.o"
done
"${CXX:-c++}" -std=c++17 -O2 -Wall -Wextra -Werror -Iengine tests/reactive_meter_test.cpp "$work/pffft.o" "$work/pffft_common.o" -o "$work/meter"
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
configuration='(()=>{const S=APP.state,p=S.patterns[0];for(const t of ["bass","acid2","kick","snare","hat","clap"]){S.mutes[t]=false;S.solos[t]=false;for(let i=0;i<p.stepCount;i++){const s=p[t][i];s.on=t==="kick"?i%4===0:t==="snare"?i%4===2:t==="clap"?i%8===4:t==="hat"?i%2===1:t==="bass"?i%4!==3:i%4!==0;s.rest=false;}}S.params.fx.rave=65;cfxSet(c=>{c.type="echo";},false);for(const t of ["bass","acid2","kick","snare","hat","clap"])S.mixer[t].filter=-35;engine.applyCfx?.();commit(false);return NATIVE.jam().mutes})()'
actions='3:NATIVE.mute("kick")|5:NATIVE.mute("kick")|7:NATIVE.mixCellSet("bass","filter",-65)|9:NATIVE.cfxType("space")'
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
assert 350 <= len(rows) <= 360, f'expected approximately 30 Hz after warmup, got {len(rows)}'
values = [tuple(map(int, row[1:])) for row in rows]
assert all(len(row) == 10 and all(0 <= v <= 31 for v in row) for row in values)
assert max(v for row in values for v in row) >= 15, 'expected audible spectrum'
assert len(set(values)) > 20, 'expected changing spectrum'
with wave.open(str(p / 'on.wav'), 'rb') as w:
    assert w.getnchannels() == 2 and w.getframerate() == 48000
    samples = array.array('h', w.readframes(w.getnframes()))
    assert max(map(abs, samples)) > 5000, 'parity check must exercise non-silent audio'
print('PASS: 12 seconds of non-silent real-engine output are byte-identical with visuals off/on')
print('PASS: bounded, responsive ten-band spectrum telemetry')
print('WAV SHA-256:', hashlib.sha256((p / 'on.wav').read_bytes()).hexdigest())
with (p / 'dense-trace.csv').open() as f:
    dense = list(csv.reader(f))
assert 350 <= len(dense) <= 360
assert max(int(v) for row in dense for v in row[1:]) >= 15
with wave.open(str(p / 'dense-on.wav'), 'rb') as w:
    samples = array.array('h', w.readframes(w.getnframes()))
    assert max(map(abs, samples)) > 5000
print('PASS: 12 seconds of six-lane audio with live mutes and FX are byte-identical off/on')
print('Dense WAV SHA-256:', hashlib.sha256((p / 'dense-on.wav').read_bytes()).hexdigest())

PY

# TRACE MIX-FLOW: reuse the built engine and bundle for mixer and gain regressions.
python3 tests/test_mix_flow.py "$headless" "$work/js"
python3 tests/test_auto_line.py "$headless" "$work/js"
