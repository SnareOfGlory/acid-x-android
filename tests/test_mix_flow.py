"""MF-uX mix regression against the actual QuickJS application and C++ DSP.
No external dependencies. Called with the existing host executable and JS bundle.
"""
import array
import json
import math
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import wave

headless, bundle = sys.argv[1:3]

def run(folder, name, seconds, **kwargs):
    env = os.environ.copy()
    for key in ("EXPRS", "DUMP", "AT", "STATEDIR", "STOPAT", "WAITDECODE", "RANDCONST", "SR", "REACTIVE_TRACE"):
        env.pop(key, None)
    env.update(SEED="12345", **kwargs)
    out = folder / (name + ".wav")
    result = subprocess.run([headless, bundle, str(out), str(seconds)], env=env, capture_output=True, text=True, timeout=180)
    if result.returncode or "[js:error]" in result.stderr or "ready=true" not in result.stderr:
        raise RuntimeError(result.stderr[-6000:])
    return out

def rms(path, start, end):
    with wave.open(str(path), "rb") as wav:
        rate = wav.getframerate()
        wav.setpos(round(rate * start))
        a = array.array("h", wav.readframes(round(rate * (end - start))))
    assert a and max(map(abs, a)) < 32767
    return math.sqrt(sum(x*x for x in a) / len(a))

panel_check = """(()=>{
 const assert=(x,msg)=>{if(!x)throw Error(msg)};
 const initial=APP.state;
 APP.state=C.defaultState();
 try {
 const cells=()=>NATIVE.panel('mixoverview').items.filter(i=>i.style==='mixcell');
 const cell=(t,k)=>cells().find(i=>i.id==='mixcell.'+t+'.'+k);
 const check=(id,k,v)=>assert(cell(id,k).value===v,id+' '+k+' should be '+v);
 assert(cells().length===55,'54 channel cells plus master');
 assert(cells().every(i=>i.value===i.def),'factory state must not be flagged');
 check('hat','pan',20);check('clap','pan',-15);check('bass','decay',40);check('acid2','decay',30);
 NATIVE.mixCellSet('bass','drive',42);NATIVE.mixCellSet('hat','pan',-35);NATIVE.mixCellSet('acid2','decay',65);
 NATIVE.mixSel('bass');assert(NATIVE.panel('mix').items.find(i=>i.id==='mix.bass.drive').value===42,'overview and channel fader share state');
 assert(NATIVE.panel('mix').items.filter(i=>i.ghost).length===6,'the other instruments shown faded');
 NATIVE.mixSel('kick');assert(NATIVE.panel('mix').items.some(i=>i.id==='mix.kick.pan'),'a faded instrument switches the channel');
 NATIVE.mixSel('kick');assert(NATIVE.panel('mix').items.some(i=>i.id==='mix.snare.level')&&!NATIVE.panel('mix').items.some(i=>i.ghost),'tapping the open one returns to every instrument');
 NATIVE.conPage('drive');
 NATIVE.conSet('kick',37);check('kick','drive',37);NATIVE.conPage('pan');
 const setter=cell('bass','drive').set.replace('{v}','56');(0,eval)(setter);
 check('bass','drive',56);check('hat','pan',-35);
 NATIVE.mixCellSet('hat','pan',-999);check('hat','pan',-100);
 NATIVE.mixCellSet('hat','pan',NaN);check('hat','pan',-100);
 NATIVE.mixResetCh('hat');check('hat','pan',20);check('bass','drive',56);
 NATIVE.mixCellSet('bad','pan',5);NATIVE.mixCellSet('hat','bad',5);
 NATIVE.mixFilter();assert(cells().every(i=>i.id==='mixcell.master'||i.hideDefault),'modified-only retains stable grid');
 NATIVE.mixFilter();APP.state.params.fx.vol=53;APP.state.mutes.kick=true;APP.state.solos.bass=true;
 const patterns=JSON.stringify(APP.state.patterns);
 NATIVE.mixReset();assert(cells().filter(i=>i.id!=='mixcell.master').every(i=>i.value===i.def),'reset all channel cells');
 assert(APP.state.params.fx.vol===53&&APP.state.mutes.kick&&APP.state.solos.bass,'reset preserves master/mute/solo');
 assert(patterns===JSON.stringify(APP.state.patterns),'reset preserves patterns');
 assert(NATIVE.ui.mixLevelMode==='steady','steady default');
 NATIVE.mixLevelToggle();assert(NATIVE.ui.mixLevelMode==='classic'&&localStorage.getItem('acidx.mfuxLevelMode')==='classic','classic persisted');
 NATIVE.mixLevelToggle();assert(NATIVE.ui.mixLevelMode==='steady','steady restored');
 return {ok:true, cells:cells().length};
 } finally {APP.state=initial;}
})()"""

quiet = """(()=>{const S=APP.state;for(const t of TRACKS){S.mutes[t]=true;S.solos[t]=false;for(const p of S.patterns)for(const s of p[t])s.on=false;}S.params.fx.glue=0;S.params.fx.vol=70;return true})()"""
tone = """(()=>{const n=engine.nodes,c=engine.ctx;const o=c.createOscillator(),g=c.createGain();o.frequency.value=440;g.gain.value=.025;o.connect(g);g.connect(n.master);o.start();globalThis.mfuxTestTone=o;return true})()"""
actions = "0.4:" + tone + "|1.5:NATIVE.setFx('glue',35)|2.7:NATIVE.setFx('glue',100)"
with tempfile.TemporaryDirectory() as td:
    folder = Path(td)
    dump = folder / "panel.json"
    run(folder, "panel", .1, DUMP=str(dump) + "=" + panel_check)
    assert json.loads(dump.read_text()) == {"ok": True, "cells": 55}
    print("PASS: shared mixer state, real defaults, fixed grid, explicit routing, range checks, reset and mode persistence")
    # TRACE GLUE-02: STEADY keeps the real groove's level as GLUE moves (it used to hold only a quiet tone, so the groove fell 4 dB at 100).
    groove_actions = "3:NATIVE.setFx('glue',35)|6:NATIVE.setFx('glue',100)"
    steady = run(folder, "steady", 9, EXPRS="APP.state.params.fx.glue=0", AT=groove_actions)
    classic = run(folder, "classic", 9, EXPRS="APP.state.params.fx.glue=0;;NATIVE.mixLevelToggle()", AT=groove_actions)
    windows = [(1.2,3.0),(4.2,6.0),(7.2,9.0)]
    sv, cv = ([rms(p, a, b) for a,b in windows] for p in (steady, classic))
    assert min(sv + cv) > 100, (sv, cv)
    steady_spread = 20*math.log10(max(sv)/min(sv))
    classic_spread = 20*math.log10(max(cv)/min(cv))
    d100 = lambda v: abs(20*math.log10(v[2]/v[1]))
    assert steady_spread < 1.0 and d100(sv) < d100(cv), (steady_spread, classic_spread, sv, cv)   # GLUE 35 -> 100 moves the level less in STEADY
    assert abs(20*math.log10(sv[1]/cv[1])) < .05, (sv, cv)
    print(f"PASS: real-groove level across GLUE 0/35/100: steady {steady_spread:.3f} dB; classic {classic_spread:.3f} dB")
    default = "APP.state.params.fx.glue=35"
    a = run(folder, "ref-steady", 3, EXPRS=default)
    b = run(folder, "ref-classic", 3, EXPRS=default+";;NATIVE.mixLevelToggle()")
    assert a.read_bytes() == b.read_bytes(), "reference GLUE=35 changed audio"
    assert rms(a, 1, 2.5) > 100
    print("PASS: GLUE=35 original vs steady real-groove WAV byte parity")
