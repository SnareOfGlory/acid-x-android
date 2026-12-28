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
panel_check = r"""(()=>{
 const assert=(x,msg)=>{if(!x)throw Error(msg)};const out={};
 const initial=APP.state;
 try{
 // 1. migration of a pre-BEAT-FX project
 const legacy=JSON.parse(JSON.stringify(C.defaultState()));delete legacy.bfx;
 legacy.mixer.bass.echo=30;legacy.mixer.clap.space=60;legacy.mixer.snare.space=20;legacy.params.fx.rave=50;legacy.params.fx.glue=0;legacy.params.fx.size=90;
 const d=C.validateState(legacy);
 assert(d.bfx.echo.on&&d.bfx.echo.to==='bass'&&d.bfx.echo.depth===30,'echo migrated '+JSON.stringify(d.bfx.echo));
 assert(d.bfx.space.on&&d.bfx.space.to==='clap'&&d.bfx.space.depth===60&&d.bfx.space.beat==='2','space migrated '+JSON.stringify(d.bfx.space));
 assert(d.bfx.rave.on&&d.bfx.rave.depth===50&&!d.bfx.glue.on,'rave/glue migrated');
 assert(TRACKS.every(t=>d.mixer[t].echo===0&&d.mixer[t].space===0),'old sends zeroed');
 const d2=C.validateState(JSON.parse(JSON.stringify(d)));assert(JSON.stringify(d2.bfx)===JSON.stringify(d.bfx),'second load leaves bfx alone');
 const many=JSON.parse(JSON.stringify(legacy));many.mixer.kick.echo=10;many.mixer.hat.echo=50;const d3=C.validateState(many);
 assert(d3.bfx.echo.to==='master'&&d3.bfx.echo.depth===50,'3+ echo sends -> ALL');
 const fresh=C.validateState(JSON.parse(JSON.stringify(C.defaultState())));assert(!fresh.bfx.echo.on&&!fresh.bfx.space.on&&fresh.bfx.rave.on&&fresh.bfx.glue.on,'defaults');
 const bad=C.validateState({...JSON.parse(JSON.stringify(C.defaultState())),bfx:{sel:'x',echo:{to:'nope',beat:'7',depth:999,on:'yes'},glue:{to:'kick'}}});
 assert(bad.bfx.sel==='echo'&&bad.bfx.echo.to==='bass'&&bad.bfx.echo.beat==='3/4'&&bad.bfx.echo.depth===100&&bad.bfx.echo.on===false&&bad.bfx.glue.to==='master','cleaned');
 out.migration='ok';
 // 2. mixer panel
 APP.state=C.defaultState();
 const P=()=>NATIVE.panel('mix'),it=id=>P().items.find(i=>i.id===id);
 const p=P();assert(p.full&&p.cols===14,'full 14 cols');
 for(const t of TRACK_ORDER){for(const b of ['hi','mid','lo'])assert(it('eq.'+t+'.'+b),'eq '+t+b);assert(it('color.'+t)&&it('mix.'+t+'.level'),'color/fader '+t);}
 assert(p.items.filter(i=>i.label==='M').length===6&&p.items.filter(i=>i.label==='S').length===6,'6 M + 6 S');
 assert(p.items.filter(i=>i.label==='FX').length===6&&p.items.some(i=>i.label==='ALL'),'FX targets');
 assert(!p.items.some(i=>/ECHO THROW|SPACE THROW|DRY/.test(i.label||'')),'no old send controls');
 NATIVE.mixEq('kick','lo',-26);assert(APP.state.mixer.kick.lo===-26&&it('eq.kick.lo').text==='KILL','kill');
 NATIVE.mixEq('kick','lo',-999);assert(APP.state.mixer.kick.lo===-26,'clamp low');NATIVE.mixEq('kick','hi',99);assert(APP.state.mixer.kick.hi===6,'clamp hi');
 NATIVE.mixEq('kick','hi',NaN);NATIVE.mixEq('kick','bad',3);NATIVE.mixEq('bad','hi',3);assert(APP.state.mixer.kick.hi===6,'ignored bad');
 (0,eval)(it('eq.hat.mid').set.replace('{v}','-7'));assert(APP.state.mixer.hat.mid===-7,'knob setter');
 (0,eval)(it('color.snare').set.replace('{v}','-40'));assert(APP.state.mixer.snare.filter===-40&&it('color.snare').text==='LP 40','color');
 (0,eval)(it('mix.clap.level').set.replace('{v}','55'));assert(APP.state.mixer.clap.level===55,'fader');
 out.mixer='ok';
 // 3. BEAT FX
 NATIVE.bfxSel('space');NATIVE.bfxTo('clap');NATIVE.bfxBeat('2');NATIVE.bfxDepth(77);bfxSet(b=>{b.space.on=true;});
 let b=APP.state.bfx;assert(b.sel==='space'&&b.space.to==='clap'&&b.space.beat==='2'&&b.space.depth===77&&b.space.on,'space set');
 assert(bfxSend('clap','space')===77&&bfxSend('kick','space')===0&&bfxSend('clap','echo')===0,'sends');
 NATIVE.bfxTo('master');assert(bfxSend('kick','space')===77,'master = all');
 NATIVE.bfxSel('glue');NATIVE.bfxTo('kick');assert(APP.state.bfx.glue.to==='master','glue stays master');
 NATIVE.bfxSel('rave');NATIVE.bfxTo('kick');assert(bfxRave('kick')===35&&bfxRave('bass')===0,'rave to kick');
 NATIVE.bfxTo('master');assert(bfxRave('bass')===35&&bfxRave('acid2')===35&&bfxRave('hat')===17.5,'rave all');
 NATIVE.bfxSel('echo');const on=P().items.find(i=>i.tap==='NATIVE.bfxOn()');assert(on&&on.label==='OFF','on button');
 assert(P().items.filter(i=>/^NATIVE\.bfxBeat/.test(i.tap||'')).length===5,'5 beats for echo');
 NATIVE.bfxSel('rave');assert(P().items.filter(i=>/^NATIVE\.bfxBeat/.test(i.tap||'')).length===0,'no beats for rave');
 out.bfx='ok';
 // 4. sound sheet
 NATIVE.soundOpen('hat');assert(NATIVE.ui.soundFor==='hat','soundFor');const sp=NATIVE.panel('sound');assert(sp.items.some(i=>i.label==='SHAKER'),'hat list');
 NATIVE.drumSet('hat','shaker');assert(APP.state.params.drm.hat.model==='shaker','model set');
 NATIVE.soundOpen('acid2');assert(NATIVE.panel('sound').items.some(i=>i.label==='BAND-PASS'),'tb2 sheet');NATIVE.synFilter('syn2','bandpass');assert(APP.state.params.syn2.filterType==='bandpass','filter');
 NATIVE.synFilter('syn2','bogus');assert(APP.state.params.syn2.filterType==='bandpass','bad filter ignored');
 out.sound='ok';
 // 5. CLEAR ALL + UNDO
 APP.runtime.history.undo=[];APP.runtime.history.redo=[];pushHistory();
 const pat=APP.state.patterns[0];pat.kick[0].on=true;pat.bass[3].on=true;APP.state.bpm=171;APP.state.midiMap={'74':{cat:'syn',param:'cutoff'}};commit(false);
 const before=JSON.stringify(C.validateState(JSON.parse(JSON.stringify(APP.state))));
 NATIVE.clearAll();
 const S=APP.state;assert(S.bpm===140&&!S.patterns[0].kick[0].on&&S.mixer.kick.lo===0&&S.mixer.clap.level===80&&!S.bfx.space.on&&S.params.drm.hat.model!=='shaker','cleared');
 assert(S.midiMap&&S.midiMap['74'],'midi map kept');
 undo();assert(JSON.stringify(APP.state)===before,'undo restores everything');
 redo();assert(APP.state.bpm===140,'redo clears again');
 out.clear='ok';
 // 6. jamseg + tabs + TB
 const js=NATIVE.panel('jamseg');const ca=js.items.find(i=>i.label==='CLEAR ALL');assert(ca&&ca.hold==='NATIVE.clearAll()'&&!ca.tap,'jamseg clear all is hold-only');
 assert(!js.items.some(i=>i.label==='DRY'),'no DRY chip');
 assert(NATIVE.panel('tabs').items.map(i=>i.label).join()==='JAM,TB,MIXER,PERFORM,XY,VOX','tabs');
 NATIVE.tab('tb');const tbp=NATIVE.panel('tb');assert(!tbp.items.some(i=>i.label==='ECHO'||/momGo|dirSetMode/.test(i.tap||'')),'tb clean');NATIVE.tab('jam');
 assert(!('wet' in NATIVE.jam()),'no wet');
 out.ui='ok';
 return out;
 }finally{APP.state=initial;}
})()"""

quiet = """(()=>{const S=APP.state;for(const t of TRACKS){S.mutes[t]=true;S.solos[t]=false;for(const p of S.patterns)for(const s of p[t])s.on=false;}bfxSet(b=>{b.glue.on=false;},false);S.params.fx.vol=70;return true})()"""
tone = """(()=>{const n=engine.nodes,c=engine.ctx;const o=c.createOscillator(),g=c.createGain();o.frequency.value=440;g.gain.value=.025;o.connect(g);g.connect(n.master);o.start();globalThis.mfuxTestTone=o;return true})()"""
actions = "0.4:" + tone + "|1.5:bfxSet(b=>{b.glue.on=true;b.glue.depth=35;})|2.7:bfxSet(b=>{b.glue.depth=100;})"
with tempfile.TemporaryDirectory() as td:
    folder = Path(td)
    dump = folder / "panel.json"
    run(folder, "panel", .1, DUMP=str(dump) + "=" + panel_check)
    assert json.loads(dump.read_text()) == {"migration": "ok", "mixer": "ok", "bfx": "ok", "sound": "ok", "clear": "ok", "ui": "ok"}, dump.read_text()
    print("PASS: old projects move into BEAT FX once; DJM strips (EQ kill, COLOR, fader, M/S, FX); BEAT FX targets; SOUND sheet; CLEAR ALL + UNDO; tabs")
    # TRACE GLUE-02: STEADY keeps the real groove's level as GLUE moves (it used to hold only a quiet tone, so the groove fell 4 dB at 100).
    groove_actions = "3:bfxSet(b=>{b.glue.on=true;b.glue.depth=35;})|6:bfxSet(b=>{b.glue.depth=100;})"
    steady = run(folder, "steady", 9, EXPRS="bfxSet(b=>{b.glue.on=false;},false)", AT=groove_actions)
    classic = run(folder, "classic", 9, EXPRS="bfxSet(b=>{b.glue.on=false;},false);;NATIVE.ui.mixLevelMode='classic'", AT=groove_actions)
    windows = [(1.2,3.0),(4.2,6.0),(7.2,9.0)]
    sv, cv = ([rms(p, a, b) for a,b in windows] for p in (steady, classic))
    assert min(sv + cv) > 100, (sv, cv)
    steady_spread = 20*math.log10(max(sv)/min(sv))
    classic_spread = 20*math.log10(max(cv)/min(cv))
    d100 = lambda v: abs(20*math.log10(v[2]/v[1]))
    assert steady_spread < 1.0 and d100(sv) < d100(cv), (steady_spread, classic_spread, sv, cv)   # GLUE 35 -> 100 moves the level less in STEADY
    assert abs(20*math.log10(sv[1]/cv[1])) < .05, (sv, cv)
    print(f"PASS: real-groove level across GLUE 0/35/100: steady {steady_spread:.3f} dB; classic {classic_spread:.3f} dB")
    default = "bfxSet(b=>{b.glue.on=true;b.glue.depth=35;},false)"
    a = run(folder, "ref-steady", 3, EXPRS=default)
    b = run(folder, "ref-classic", 3, EXPRS=default+";;NATIVE.ui.mixLevelMode='classic'")
    assert a.read_bytes() == b.read_bytes(), "reference GLUE=35 changed audio"
    assert rms(a, 1, 2.5) > 100
    print("PASS: GLUE=35 original vs steady real-groove WAV byte parity")
