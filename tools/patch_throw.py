"""web/acidx.html: a hold-to-THROW button on the 303 / TB 2 knob strips (the line goes into the echo and the reverb
while held), and recorded stems saved with the right extension (the native recorder makes WAV)."""
import os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'web', 'acidx.html')
s = open(P, encoding='utf-8').read()
if 'TRACE THROW-01' in s: sys.exit('already patched')
def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:80])
    s = s.replace(old, new)
rep("const ext=blob.type.includes('ogg')?'ogg':blob.type.includes('mp4')?'m4a':'webm';",
    "const ext=blob.type.includes('wav')?'wav':blob.type.includes('ogg')?'ogg':blob.type.includes('mp4')?'m4a':'webm';")
rep("head.append(textNode('span',(DOCK_NAMES[t]||t).toUpperCase(),'trk-name'),m,s,keys,clr,x);",
    "head.append(textNode('span',(DOCK_NAMES[t]||t).toUpperCase(),'trk-name'),m,s,keys,clr,x);"
    "/* TRACE THROW-01: hold THROW and this TB line goes into the echo and the reverb; let go and the tail rings out. */"
    "if(isAcidT(t)){const th=button('THROW',null,'mini trk-throw');th.title='Hold: send this line into the echo and the reverb';"
    "const on=v=>{if(!engine.ctx)return;engine.throwSend(t,'echo',v);engine.throwSend(t,'space',v);th.classList.toggle('active',v);};"
    "th.addEventListener('pointerdown',e=>{e.preventDefault();th.setPointerCapture?.(e.pointerId);on(true);});"
    "for(const ev of ['pointerup','pointercancel','lostpointercapture'])th.addEventListener(ev,()=>on(false));x.before(th);}")
open(P, 'w', encoding='utf-8').write(s)
print('patched')
