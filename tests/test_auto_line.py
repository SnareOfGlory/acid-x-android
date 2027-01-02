"""AUTO-LINE-01 (build 42): the acid line finishes itself while he writes on TB STEP.
Runs the real app (QuickJS bundle) and drives the STEP screen the way the phone does."""
import json, os, subprocess, sys, tempfile
from pathlib import Path

headless, bundle = sys.argv[1:3]
check = r"""(()=>{
 const assert=(x,msg)=>{if(!x)throw Error(msg)};const out={};
 try{
 NATIVE.tab('tb');NATIVE.tbMode('step');
 const lane=()=>tbEnsure()[tbL()];const P=()=>NATIVE.panel('tb');
 const cells=()=>P().items.find(i=>i.t==='cells').cells;const line=()=>P().items.find(i=>i.t==='line');
 const show=()=>cells().slice(0,16).map(c=>(c.ghost?'~':'')+(c.text||'.')).join(' ');
 const clear=()=>{NATIVE.stepClear();NATIVE.stepClear();};
 clear();
 const auto=P().items.find(i=>i.label==='AUTO');assert(auto&&auto.on,'AUTO chip on by default');
 assert(P().items.some(i=>i.label==='NEW IDEA'),'NEW IDEA shown');
 NATIVE.stepCur(0);NATIVE.stepWrite(0,false,false);out.a1=show();
 const lane1=lane();
 const g1=cells().slice(1,16).filter(c=>c.ghost).length;assert(g1>=3,'suggestion after 1 note: '+g1);assert(!cells()[0].ghost,'his note not ghost');
 assert(line().pts.some(p=>p&&p[4]===1),'line ghost flag');
 assert(lane().slice(0,16).filter(s=>s.on).length>=4,'suggestion is in the line (plays)');
 // same notes -> same idea
 const snap=show();clear();NATIVE.stepCur(0);NATIVE.stepWrite(0,false,false);assert(show()===snap,'same notes same idea');
 // lane identity survives commits
 NATIVE.stepWrite(7,false,false);out.a2=show();
 assert(!cells()[1].ghost&&cells().slice(2,16).some(c=>c.ghost),'second note his, rest ghost');
 // play the suggested note -> idea carries on unchanged
 let k=2;while(k<16&&!(lane()[k].on&&!lane()[k].t&&cells()[k].ghost))k++;
 assert(k<16,'found a suggested note');
 NATIVE.stepCur(k);const rest=JSON.stringify(lane().slice(k+1,16));const gn=lane()[k].n,ga=lane()[k].a;
 NATIVE.stepWrite(gn,false,false);assert(JSON.stringify(lane().slice(k+1,16))===rest,'played the suggestion: rest unchanged');
 assert(lane()[k].a===ga&&!cells()[k].ghost,'took its accent, now his');out.a3=show();
 // a different note changes what comes after, never his notes
 const mine=[0,1,k].map(i=>JSON.stringify(lane()[i]));
 NATIVE.stepCur(k+1);NATIVE.stepWrite(gn+5,false,false);out.a4=show();
 assert([0,1,k].every((i,j)=>JSON.stringify(lane()[i])===mine[j]),'his notes untouched');
 // NEW IDEA rerolls only the ghost part
 const keep=JSON.stringify(lane().slice(0,k+2));const g0=JSON.stringify(lane().slice(k+2,16));
 let changed=false;for(let t=0;t<4&&!changed;t++){NATIVE.helpIdea();changed=JSON.stringify(lane().slice(k+2,16))!==g0;}
 assert(changed,'new idea changes suggestion');assert(JSON.stringify(lane().slice(0,k+2))===keep,'new idea keeps his');out.a5=show();
 // AUTO off: line stays, no ghosts, FINISH IT back
 const before=JSON.stringify(lane());NATIVE.helpAuto();assert(JSON.stringify(lane())===before,'off keeps line');
 assert(!cells().some(c=>c.ghost),'off no ghosts');assert(P().items.some(i=>i.label==='FINISH IT'),'finish it back');
 // existing line: AUTO never rewrites notes already there
 NATIVE.helpAuto();NATIVE.stepCur(3);const ex=JSON.stringify(lane().slice(4,16));
 // simulate a fresh session: lane identity reset
 APP.state=C.validateState(JSON.parse(JSON.stringify(APP.state)));NATIVE.stepCur(3);const ex2=JSON.stringify(lane().slice(4,16));
 NATIVE.stepWrite(2,false,false);assert(JSON.stringify(lane().slice(4,16).map(s=>[s.on,s.n,s.t,s.a,s.s]))===JSON.stringify(JSON.parse(ex2).map(s=>[s.on,s.n,s.t,s.a,s.s])),'existing line left alone');
 // rest / tie re-suggest in an open bar
 clear();NATIVE.stepCur(0);NATIVE.stepWrite(0,true,false);NATIVE.stepRest();out.a6=show();assert(cells()[2].ghost||cells().slice(2,16).some(c=>c.ghost),'rest re-suggests');
 NATIVE.stepCur(2);NATIVE.stepWrite(3,false,false);NATIVE.stepTie();assert(lane()[3].t&&!cells()[3].ghost,'tie his');
 // TB2 separate
 tbSetTarget(2);clear();NATIVE.stepCur(0);NATIVE.stepWrite(12,false,false);assert(cells().some(c=>c.ghost),'tb2 ghosts');
 tbSetTarget(1);
 // timing
 clear();const t0=Date.now();for(let i=0;i<16;i++){NATIVE.stepCur(i);NATIVE.stepWrite([0,12,0,3,7,0,12,10][i%8],false,false);}out.ms16=Date.now()-t0;
 out.final=show();
 // SC-RESYNTH-01: the TKNVLT-resynthesized snares and claps are the defaults; the old voices are hidden but still play
 const d=C.defaultState();assert(d.params.drm.snare.model==='punch'&&d.params.drm.clap.model==='tight','default snare/clap');
 assert(ACID_DRUM_MODELS.snare.filter(m=>!m.hide).map(m=>m.id).join()==='punch,slam,hard,thud,rim','snare list');
 assert(ACID_DRUM_MODELS.clap.filter(m=>!m.hide).map(m=>m.id).join()==='tight,rave,hands,slap,snap','clap list');
 const old=JSON.parse(JSON.stringify(C.defaultState()));delete old.sc42;old.params.drm.snare.model='classic';old.params.drm.clap.model='909';
 const mo=C.validateState(old);assert(mo.params.drm.snare.model==='punch'&&mo.params.drm.clap.model==='909'&&mo.sc42===1,'pre-42 project: CLASSIC moves to PUNCH, other choices stay');
 const kept=C.validateState(JSON.parse(JSON.stringify({...mo,params:{...mo.params,drm:{...mo.params.drm,snare:{...mo.params.drm.snare,model:'classic'}}}})));assert(kept.params.drm.snare.model==='classic','a 42 project keeps CLASSIC');
 APP.state.params.drm.snare.model='rim';drumModelStep('snare',1);assert(APP.state.params.drm.snare.model==='punch','stepping skips hidden');
 return JSON.stringify(out);
 }catch(e){return JSON.stringify({err:String(e.stack||e),out});}
})()
"""
with tempfile.TemporaryDirectory() as d:
    dump = Path(d) / "auto.json"
    env = {k: v for k, v in os.environ.items() if k not in ("EXPRS", "DUMP", "AT", "STOPAT", "RANDCONST")}
    env.update(SEED="12345", DUMP=str(dump) + "=" + check)
    r = subprocess.run([headless, bundle, str(Path(d) / "a.wav"), "0.1"], env=env, capture_output=True, text=True, timeout=180)
    assert r.returncode == 0 and "[js:error]" not in r.stderr, r.stderr[-4000:]
    out = json.loads(json.loads(dump.read_text()))
    assert "err" not in out, out
    print("PASS: AUTO finishes the bar after one note, same notes give the same idea, the suggestion plays and shows dim")
    print("PASS: playing the suggested note keeps the idea; another note re-suggests only what comes after; his notes never change")
    print("PASS: NEW IDEA rerolls only the suggestion; AUTO off keeps the line; an existing line is never rewritten; TB 1 and TB 2 apart")
    print("PASS: snares/claps: PUNCH and TIGHT by default, a pre-42 project on CLASSIC moves to them, other older voices keep playing")
    print("PASS: 16 notes written with AUTO in %d ms" % out["ms16"])
