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

# TRACE DJM-MIX-01 / BEAT-FX-01 / CLEAR-ALL-01 (build 39): migration, the DJM mixer, the BEAT FX unit, the SOUND sheet, CLEAR ALL + UNDO
# TRACE COLOR-FX-01 / ONE-SPOT-01 / KICK-PUNCH-01 (build 40): migration, the DJM mixer with COLOR FX, kicks, lane knobs, CLEAR ALL + UNDO
# TRACE COLOR-FX-01 ... TABS-41 / ROOM-01 / MS-SYNC-01 (build 41)
panel_check = r"""(()=>{
 const assert=(x,msg)=>{if(!x)throw Error(msg)};const out={};
 const initial=APP.state;
 try{
 // 1. migration: build 39 file (bfx) and older file (sends)
 const b39=JSON.parse(JSON.stringify(C.defaultState()));delete b39.cfx;b39.bfx={sel:'rave',echo:{to:'bass',beat:'3/4',depth:60,on:true},space:{to:'clap',beat:'1',depth:30,on:true},rave:{to:'bass',beat:'1',depth:70,on:true},glue:{to:'master',beat:'1',depth:20,on:true}};
 b39.mixer.snare.filter=-40;
 const d=C.validateState(b39);assert(d.cfx.type==='filter'&&d.params.fx.glue===20&&d.params.fx.rave===70&&d.mixer.snare.filter===-40&&!('bfx' in d),'b39 migrated '+JSON.stringify(d.cfx));
 const old=JSON.parse(JSON.stringify(C.defaultState()));delete old.cfx;old.mixer.bass.echo=30;old.params.fx.glue=0;const d2=C.validateState(old);
 assert(d2.mixer.bass.echo===0&&d2.params.fx.glue===0&&d2.cfx.type==='filter','old migrated');
 const bad=C.validateState({...JSON.parse(JSON.stringify(C.defaultState())),cfx:{type:'nope',beat:'9',len:'x'}});assert(JSON.stringify(bad.cfx)===JSON.stringify(C.CFX_DEF),'cleaned');
 out.migration='ok';
 // 2. mixer panel
 APP.state=C.validateState(C.defaultState());
 const P=()=>NATIVE.panel('mix'),it=id=>P().items.find(i=>i.id===id);
 const p=P();assert(p.full&&p.cols===14,'14 cols');
 for(const t of TRACK_ORDER){for(const b of ['hi','mid','lo']){const k=it('eq.'+t+'.'+b);assert(k&&k.mid===0&&k.min===-26&&k.max===6,'eq '+t+b);}const c=it('color.'+t);assert(c&&c.mid===0&&c.label==='FILTER','color '+t);assert(it('mix.'+t+'.level'),'fader');}
 assert(p.items.filter(i=>i.label==='M').length===6&&p.items.filter(i=>i.label==='S').length===6,'M/S');
 assert(!p.items.some(i=>/^(FX|ALL|ON|OFF)$/.test(i.label||'')||/bfx/.test(i.tap||'')),'no BEAT FX controls');
 assert(it('mix.glue')&&it('mix.glue').value===35&&it('mix.master'),'master glue + fader');
 NATIVE.mixEq('kick','lo',-26);assert(APP.state.mixer.kick.lo===-26&&it('eq.kick.lo').text==='KILL','kill');
 // 3. COLOR FX: the knob stays, the effect changes
 (0,eval)(it('color.kick').set.replace('{v}','80'));assert(APP.state.mixer.kick.filter===80&&it('color.kick').text==='HP 80','filter 80');
 assert(cfxAmt(APP.state.mixer.kick,'filter')===80&&cfxAmt(APP.state.mixer.kick,'space')===0,'filter active');
 NATIVE.cfxType('space');assert(APP.state.cfx.type==='space'&&APP.state.mixer.kick.filter===80&&it('color.kick').label==='SPACE'&&it('color.kick').text==='HIGH 80','space 80');
 assert(cfxAmt(APP.state.mixer.kick,'filter')===0&&cfxAmt(APP.state.mixer.kick,'space')===80,'filter off, space on');
 NATIVE.cfxLen('long');assert(APP.state.cfx.len==='long','len');NATIVE.cfxType('echo');NATIVE.cfxBeat('1/2');assert(APP.state.cfx.beat==='1/2'&&P().items.filter(i=>/cfxBeat/.test(i.tap||'')).length===4,'echo beats');
 NATIVE.cfxType('rave');assert(it('color.kick').text==='CRUSH 80'&&!P().items.some(i=>/cfxBeat|cfxLen/.test(i.tap||'')),'rave');
 NATIVE.cfxType('bogus');assert(APP.state.cfx.type==='rave','bad type ignored');
 out.cfx='ok';
 // 4. kicks: hidden near-duplicates, one BUILD / one DROP
 const kp=NATIVE.panel('kicks');const names=kp.items.map(i=>i.label);
 assert(!names.includes('GABBER')&&!names.includes('RAW SCREECH')&&names.includes('CLASSIC')&&names.includes('HARDER'),'kick list');
 assert(kp.items.filter(i=>/^NATIVE.kickSet/.test(i.tap||'')).length===12,'12 kicks '+kp.items.filter(i=>/^NATIVE.kickSet/.test(i.tap||'')).length);
 assert(kp.items.filter(i=>/^NATIVE.kickTap/.test(i.tap||'')).length===3,'ORIGINAL BUILD DROP');
 out.kicks='ok';
 // 5. JAM lane knobs without FILTER / LEVEL
 const kn=NATIVE.knobs('kick').map(k=>k.label);assert(!kn.includes('FILTER')&&!kn.includes('LEVEL')&&kn.includes('TONE')&&kn.includes('PAN'),'lane knobs '+kn);
 const tb=NATIVE.knobs('bass').map(k=>k.label);assert(!tb.includes('FILTER')&&tb.includes('CUTOFF')&&tb.includes('RESO'),'tb knobs '+tb);
 NATIVE.setKnob('kick',kn.indexOf('PAN'),40);assert(APP.state.mixer.kick.pan===40,'index mapping');
 out.lane='ok';
 // 6. CLEAR ALL + UNDO
 APP.runtime.history.undo=[];APP.runtime.history.redo=[];pushHistory();APP.state.bpm=171;APP.state.patterns[0].kick[0].on=true;commit(false);
 const before=JSON.stringify(C.validateState(JSON.parse(JSON.stringify(APP.state))));
 NATIVE.clearAll();assert(APP.state.bpm===140&&APP.state.cfx.type==='filter'&&APP.state.mixer.kick.filter===0,'cleared');
 undo();assert(JSON.stringify(APP.state)===before,'undo');out.clear='ok';
 // 7. build 41: tabs, FX / PADS, ROOM, M/S agree, TB modes
 APP.state=C.validateState(C.defaultState());
 assert(NATIVE.panel('tabs').items.map(i=>i.label).join()==='JAM,TB,MIXER,FX,PADS,VOX','tabs '+NATIVE.panel('tabs').items.map(i=>i.label).join());
 const fxp=NATIVE.panel('fx');assert(fxp.items.some(i=>i.t==='xy')&&fxp.items.filter(i=>/^toggleMacro/.test(i.tap||'')).length===8&&fxp.items.filter(i=>/qfxDown/.test(i.down||'')).length===4,'fx page');
 const pp=NATIVE.panel('pads');assert(pp.items.filter(i=>i.t==='pad').length>=5&&!pp.items.some(i=>/toggleMacro|qfxDown/.test((i.tap||'')+(i.down||''))),'pads page');
 const room=NATIVE.panel('mix').items.find(i=>i.id==='mix.room');assert(room&&room.value===50,'room knob');NATIVE.setFx('amb',0);assert(APP.state.params.fx.amb===0&&NATIVE.panel('mix').items.find(i=>i.id==='mix.room').text==='DRY','room dry');
 APP.runtime.isPlaying=false;NATIVE.solo('kick');const mx=NATIVE.panel('mix').items,ms=mx.filter(i=>i.label==='M'),jm=NATIVE.jam();
 assert(ms.every(i=>!i.on)&&TRACK_ORDER.every(t=>!jm.muteSet[t]),'M stays off for lanes a solo silences, on both pages');
 assert(mx.find(i=>i.label==='303').dim&&!mx.find(i=>i.label==='KICK').dim,'silenced strips dim');
 NATIVE.mute('hat');const ms2=NATIVE.panel('mix').items.filter(i=>i.label==='M');assert(ms2[TRACK_ORDER.indexOf('hat')].on===!!NATIVE.jam().muteSet.hat,'same M state');
 NATIVE.tab('tb');assert(!NATIVE.panel('tb').items.some(i=>i.label==='PITCH'||i.label==='TIME'),'no PITCH / TIME');NATIVE.tbMode('pitch');NATIVE.tab('jam');
 out.b41='ok';
 return out;
 }finally{APP.state=initial;}
})()"""

quiet = """(()=>{const S=APP.state;for(const t of TRACKS){S.mutes[t]=true;S.solos[t]=false;for(const p of S.patterns)for(const s of p[t])s.on=false;}S.params.fx.glue=0;S.params.fx.vol=70;return true})()"""
tone = """(()=>{const n=engine.nodes,c=engine.ctx;const o=c.createOscillator(),g=c.createGain();o.frequency.value=440;g.gain.value=.025;o.connect(g);g.connect(n.master);o.start();globalThis.mfuxTestTone=o;return true})()"""
actions = "0.4:" + tone + "|1.5:NATIVE.setFx('glue',35)|2.7:NATIVE.setFx('glue',100)"
with tempfile.TemporaryDirectory() as td:
    folder = Path(td)
    dump = folder / "panel.json"
    run(folder, "panel", .1, DUMP=str(dump) + "=" + panel_check)
    assert json.loads(dump.read_text()) == {"migration": "ok", "cfx": "ok", "kicks": "ok", "lane": "ok", "clear": "ok", "b41": "ok"}, dump.read_text()
    print("PASS: old projects load onto COLOR FX; DJM strips (centred EQ, COLOR knob stays when the effect changes); 12 kicks; lane knobs without FILTER / LEVEL; CLEAR ALL + UNDO")
    # TRACE GLUE-02: STEADY keeps the real groove's level as GLUE moves (it used to hold only a quiet tone, so the groove fell 4 dB at 100).
    groove_actions = "3:NATIVE.setFx('glue',35)|6:NATIVE.setFx('glue',100)"
    steady = run(folder, "steady", 9, EXPRS="APP.state.params.fx.glue=0", AT=groove_actions)
    classic = run(folder, "classic", 9, EXPRS="APP.state.params.fx.glue=0;;NATIVE.ui.mixLevelMode='classic'", AT=groove_actions)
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
    b = run(folder, "ref-classic", 3, EXPRS=default+";;NATIVE.ui.mixLevelMode='classic'")
    assert a.read_bytes() == b.read_bytes(), "reference GLUE=35 changed audio"
    assert rms(a, 1, 2.5) > 100
    print("PASS: GLUE=35 original vs steady real-groove WAV byte parity")
