"""KICK-FORGE-01: the DRUM-FORGE X kicks (tools/kick_forge.js) replace the kick voices of web/acidx.html, and the
kick / open-hat choke stops jumping (its fade used to start from the previous hit, ~110 ms before the next one)."""
import os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'web', 'acidx.html')
s = open(P, encoding='utf-8').read()
if 'TRACE KICK-FORGE-01' in s: sys.exit('already patched')
forge = open(os.path.join(ROOT, 'tools', 'kick_forge.js'), encoding='utf-8').read()

def rep(old, new, count=1):
    global s
    n = s.count(old)
    assert n == count, (n, old[:90])
    s = s.replace(old, new)
def cut(a, b, new):
    """replace from the start of `a` to the end of `b` (b searched after a)"""
    global s
    i = s.index(a); assert s.count(a) == 1, a[:80]
    j = s.index(b, i) + len(b)
    s = s[:i] + new + s[j:]

# 1. the kick list: DRUM-FORGE X types, by family
i = s.index("globalThis.ACID_DRUM_MODELS={\n  kick:[")
j = s.index("  snare:[", i)
s = s[:i] + """globalThis.ACID_DRUM_MODELS={
  kick:[
    {id:'classic',name:'CLASSIC',grp:'ACID-X',desc:'Sub and punch, the ACID-X kick'},
    {id:'dnbpunch',name:'DNB PUNCH',grp:'DNB',desc:'Tight, dry, hard-clipped knock'},
    {id:'dnbheavy',name:'DNB HEAVY',grp:'DNB',desc:'Heavy, dry, thick body'},
    {id:'roller',name:'ROLLER',grp:'DNB',desc:'Deep, long roller weight'},
    {id:'neuro',name:'NEURO',grp:'DNB',desc:'Folded, metallic knock'},
    {id:'909',name:'909',grp:'CLUB',desc:'Round and punchy'},
    {id:'808',name:'808',grp:'CLUB',desc:'Long deep boom'},
    {id:'deep',name:'DEEP',grp:'CLUB',desc:'Soft and deep, small room'},
    {id:'house',name:'HOUSE',grp:'CLUB',desc:'Round house kick, small room'},
    {id:'techno',name:'TECHNO',grp:'CLUB',desc:'Tight kick with a rumble tail'},
    {id:'industrial',name:'INDUSTRIAL',grp:'CLUB',desc:'Driven kick, dark rumble'},
    {id:'hardpunch',name:'HARD PUNCH',grp:'CLUB',desc:'Hard driven knock over a heavy sub'},
    {id:'hardstyle',name:'HARDSTYLE',grp:'HARD',desc:'Distorted, tuned tail'},
    {id:'rawstyle',name:'RAWSTYLE',grp:'HARD',desc:'Raw, screaming tail'},
    {id:'gabber',name:'GABBER',grp:'HARD',desc:'Overdriven 909'},
    {id:'hardcore',name:'HARDCORE',grp:'HARD',desc:'Fast, hard distorted kick'}],
""" + s[j:]
# 2. old kick ids still load (DIST / HARD -> HARD PUNCH, RUMBLE -> TECHNO)
rep("globalThis.acidDrumModel=(type,p)=>{const L=globalThis.ACID_DRUM_MODELS[type],id=p?.[type]?.model;",
    "globalThis.acidDrumModel=(type,p)=>{const L=globalThis.ACID_DRUM_MODELS[type];let id=p?.[type]?.model;if(type==='kick'&&globalThis.ACID_KICK_FORGE?.OLD[id])id=ACID_KICK_FORGE.OLD[id];")
# 3. the engine
rep("globalThis.acidDrumModelHit=function(X){", forge + "\nglobalThis.acidDrumModelHit=function(X){")
cut("  if(type==='kick'){\n    const k=patch||p.kick,tune=get('tune',k.tune),dec=get('decay',k.decay),punch=get('punch',k.punch),trans=get('trans',k.trans),tone=get('tone',k.tone),drv=patch?patch.drive:40;\n    const base=28*2**(tune*.025)*PR*rnd(.002)*(step.a?1.03:1),len=step.len>1?Math.min(step.len,4):1,H=.4+.6*HV;",
    "  }else if(type==='snare'){", "  if(type==='snare'){")
rep("        if(MD!=='classic'){end=acidDrumModelHit({ctx,type,MD,time,step,p,patch,out,bus,get,accent,PR,HV,rnd,shp,nz,track,keep,curves});}\n        else if(type==='kick'){",
    "        if(type==='kick'){end=acidKickHit({ctx,eng:this,id:MD,time,step,p,patch,out,get,PR,HV,rnd,keep,track});}\n"
    "        else if(MD!=='classic'){end=acidDrumModelHit({ctx,type,MD,time,step,p,patch,out,bus,get,accent,PR,HV,rnd,shp,nz,track,keep,curves});}\n"
    "        else if(false){")
cut("        else if(false){\n          const k=patch||p.kick", "          end=time+.05+subL*1.6;\n        }else if(type==='snare'){", "        else if(type==='snare'){")
# 4. the choke: an anchored fade (a ramp after cancelAndHold starts from the previous event: the old one jumped ~-11 dB
#    when the next kick was scheduled, ~110 ms before it, in Chrome and in the native engine alike)
rep("choke(type,time){const prev=this.chokes[type];if(prev){try{hold(prev.gain,time);prev.gain.linearRampToValueAtTime(EPS,time+.004);}catch{}if(prev._srcs){for(const s of prev._srcs){try{s.stop(time+.006);}catch{}}prev._srcs=null;}}}",
    "choke(type,time){const prev=this.chokes[type];if(prev){const K=type==='kick';try{prev.gain.cancelScheduledValues(time);prev.gain.setValueAtTime(prev._g??1,time);prev.gain.setTargetAtTime(0,time,K?.004:.0012);}catch{}if(prev._srcs){for(const s of prev._srcs){try{s.stop(time+(K?.045:.012));}catch{}}prev._srcs=null;}}}")
rep("const output=this.ctx.createGain();output.gain.setValueAtTime(Math.pow(vel,1.3),time);",
    "const output=this.ctx.createGain();output._g=Math.pow(vel,1.3);output.gain.setValueAtTime(output._g,time);")
# 5. the kick's duck of the TB lines and the reverb: a 1.5-2 ms glide instead of a jump
rep("if(this.soundFlags().acid){g.setValueAtTime(.56,time);g.setTargetAtTime(1,time+.01,.03);}else{g.setValueAtTime(.22,time);g.setTargetAtTime(1,time+.025,.035);}",
    "if(this.soundFlags().acid){g.setTargetAtTime(.56,time,.0015);g.setTargetAtTime(1,time+.01,.03);}else{g.setTargetAtTime(.22,time,.0015);g.setTargetAtTime(1,time+.025,.035);}")
rep("v.setValueAtTime(.42,time);v.setTargetAtTime(1,time+.02,.12);", "v.setTargetAtTime(.42,time,.002);v.setTargetAtTime(1,time+.02,.12);")
# 6. kick bank text: no clicks promised
rep("desc:'Fast sweep, hard click, driven body that cuts through on any speaker.'", "desc:'Fast drop, hard knock, driven body that cuts through on any speaker.'")
# 7. the lane's sound row: the kicks by family
rep("  for(const m of ACID_DRUM_MODELS[t]){const b=button(m.name,()=>drumModelSet(t,m.id),'mini'+(m.id===cur?' active':''));b.dataset.mid=m.id;b.title=m.desc;row.append(b);}",
    "  let grp=null;for(const m of ACID_DRUM_MODELS[t]){if(m.grp&&m.grp!==grp){grp=m.grp;row.append(textNode('span',grp,'trk-grp'));}const b=button(m.name,()=>drumModelSet(t,m.id),'mini'+(m.id===cur?' active':''));b.dataset.mid=m.id;b.title=m.desc;row.append(b);}")
rep(".trk-models{display:flex;flex-wrap:wrap;gap:6px;padding:6px 2px 2px}",
    ".trk-models{display:flex;flex-wrap:wrap;gap:6px;padding:6px 2px 2px}.trk-models .trk-grp{flex-basis:100%;font-size:10px;font-weight:800;letter-spacing:.16em;color:var(--trk,#3fd0e6);opacity:.7;margin:4px 0 -2px}", 2 if s.count(".trk-models{display:flex;flex-wrap:wrap;gap:6px;padding:6px 2px 2px}")==2 else 1)
assert 'TRACE KICK-FORGE-01' in s
open(P, 'w', encoding='utf-8').write(s)
print('patched', P)
