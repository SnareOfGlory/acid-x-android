"""Adds the drum models (tools/drum_models.js) to web/acidx.html: engine hook, saved setting, lane chip, strip row."""
import os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'web', 'acidx.html')
s = open(P, encoding='utf-8').read()
if 'TRACE DRUM-MODELS-01' in s: sys.exit('already patched')
models = open(os.path.join(ROOT, 'tools', 'drum_models.js'), encoding='utf-8').read()

def rep(old, new, count=1):
    global s
    n = s.count(old)
    assert n == count, (n, old[:90])
    s = s.replace(old, new)

# 1. the models, first thing in the script
rep('<script>', '<script>\n' + models, 1)
# 2. engine: non-CLASSIC models synthesize through their own recipe
rep("const bus=ctx.createGain();keep.push(bus);\n        if(type==='kick'){",
    "const bus=ctx.createGain();keep.push(bus);\n        const MD=acidDrumModel(type,p);\n"
    "        if(MD!=='classic'){end=acidDrumModelHit({ctx,type,MD,time,step,p,patch,out,bus,get,accent,PR,HV,rnd,shp,nz,track,keep,curves});}\n"
    "        else if(type==='kick'){")
# 3. saved setting: drm.<lane>.model, kept through load/clean
rep("drm:{kick:{tune:30,decay:50,tone:70,punch:60,trans:50},snare:{snap:70,tone:70},hat:{decay:20,tone:70},clap:{decay:40,tone:70}},",
    "drm:{kick:{tune:30,decay:50,tone:70,punch:60,trans:50,model:'classic'},snare:{snap:70,tone:70,model:'classic'},hat:{decay:20,tone:70,model:'classic'},clap:{decay:40,tone:70,model:'classic'}},")
rep("for(const t of ['kick','snare','hat','clap'])for(const [k,v] of Object.entries(d.drm[t])) d.drm[t][k]=clamp(finite(p.drm?.[t]?.[k],v),0,100);",
    "for(const t of ['kick','snare','hat','clap']){for(const [k,v] of Object.entries(d.drm[t]))if(typeof v==='number')d.drm[t][k]=clamp(finite(p.drm?.[t]?.[k],v),0,100);d.drm[t].model=acidDrumModel(t,p.drm);}")
# 4. lane header: the sound's name replaces "synth"; tap = next sound (and you hear it)
rep("const loaded=APP.state.sampleRefs[t.id];head.append(textNode('span',isAcidT(t.id)?'303 synth':loaded?'sample':'synth','th-sub'));",
    "const loaded=APP.state.sampleRefs[t.id];if(!isAcidT(t.id)&&!loaded&&ACID_DRUM_MODELS[t.id]){const mb=button(drumModelName(t.id)+' ›',()=>drumModelStep(t.id,1),'th-model');mb.dataset.dmodel=t.id;mb.style.setProperty('--trk',TRACK_HUE[t.id]||'#3fd0e6');mb.title='Tap for the next '+t.id+' sound';head.append(mb);}else head.append(textNode('span',isAcidT(t.id)?'303 synth':loaded?'sample':'synth','th-sub'));")
# 5. track strip: every sound of the lane, one tap each
rep("  box.append(head,row,row2);setTimeout(()=>{syncMuteButtons();},0);return box;\n}",
    "  const mrow=ACID_DRUM_MODELS[t]&&!APP.state.sampleRefs[t]?drumModelRow(t):null;\n"
    "  if(mrow)box.append(head,mrow,row,row2);else box.append(head,row,row2);setTimeout(()=>{syncMuteButtons();},0);return box;\n}")
# 6. the helpers
helpers = r"""
/* TRACE DRUM-MODELS-02: picking a lane's sound. Tap the name under the lane (KICK › 909 ›) for the next one, or tap any
 * sound in the lane's knob strip. With the transport stopped you hear the new sound at once. */
function drumModelName(t){const id=acidDrumModel(t,APP.state.params.drm);return (ACID_DRUM_MODELS[t].find(m=>m.id===id)||ACID_DRUM_MODELS[t][0]).name;}
function drumModelSet(t,id){
  const L=ACID_DRUM_MODELS[t],m=L.find(x=>x.id===id)||L[0];APP.state.params.drm[t].model=m.id;commit(false);
  document.querySelectorAll('[data-dmodel="'+t+'"]').forEach(b=>b.textContent=m.name+' ›');
  document.querySelectorAll('[data-dmrow="'+t+'"] button').forEach(b=>b.classList.toggle('active',b.dataset.mid===m.id));
  toast((DOCK_NAMES[t]||t).toUpperCase()+': '+m.name+' · '+m.desc,1800);
  if(!APP.runtime.isPlaying)run(async()=>{await ensureAudio();const st={...C.createEmptyStep(),on:true,l:{vel:100}};engine.triggerDrum(t,st,engine.ctx.currentTime+.01,APP.state.params.drm,secondsPer16th(),APP.state.kickBank.active);})();
}
function drumModelStep(t,dir){const L=ACID_DRUM_MODELS[t],i=L.findIndex(m=>m.id===acidDrumModel(t,APP.state.params.drm));drumModelSet(t,L[(i+dir+L.length)%L.length].id);}
function drumModelRow(t){const row=document.createElement('div');row.className='trk-models';row.dataset.dmrow=t;row.setAttribute('role','group');row.setAttribute('aria-label',(DOCK_NAMES[t]||t)+' sound');
  const cur=acidDrumModel(t,APP.state.params.drm);
  for(const m of ACID_DRUM_MODELS[t]){const b=button(m.name,()=>drumModelSet(t,m.id),'mini'+(m.id===cur?' active':''));b.dataset.mid=m.id;b.title=m.desc;row.append(b);}
  return row;}
"""
rep("function trkSync(){", helpers + "function trkSync(){")
# 7. styles for the chip and the row
rep("</style>", ".track-header .btn.th-model{display:block!important;width:auto!important;background:transparent!important;border:0!important;box-shadow:none!important;min-height:0!important;padding:2px 0!important;cursor:pointer;font:800 8px var(--font-ui,system-ui)!important;letter-spacing:.06em!important;color:var(--trk,#3fd0e6)!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;text-align:left;justify-content:flex-start}"
    ".track-header .btn.th-model:active{opacity:.6}"
    ".trk-models{display:flex;flex-wrap:wrap;gap:6px;padding:6px 2px 2px}.trk-models .btn{min-height:30px;padding:6px 10px;font-weight:800;letter-spacing:.06em}"
    ".trk-models .btn.active{background:var(--trk,#3fd0e6);color:#000;border-color:transparent}\n</style>", s.count('</style>') and 1)
s = s.replace('<title>ACID-X 7.9 — Perform</title>', '<title>ACID-X 8.0 — Perform</title>', 1)
open(P, 'w', encoding='utf-8').write(s)
print('patched', P)
