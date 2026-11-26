"""Render single drum hits through the app's own synthDrum, in Chrome (OfflineAudioContext) and natively (shim+mock+replay),
with Math.random seeded the same way, and compare."""
import os
import asyncio, base64, json, subprocess, wave, sys
import numpy as np
from playwright.async_api import async_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); APP=ROOT+'/web/acidx.html'; SR=48000
SEED="window.__seed=(s)=>{let x=s>>>0||1;Math.random=()=>{x^=x<<13;x>>>=0;x^=x>>>17;x^=x<<5;x>>>=0;return x/4294967296;};};"
HIT = r"""async ([type, ctxKind])=>{
  const p=JSON.parse(JSON.stringify(APP.state.params.drm));
  const step={...C.createEmptyStep(),on:true,l:{vel:100}};
  let ctx; if(ctxKind==='offline') ctx=new OfflineAudioContext(1,Math.round(48000*1.2),48000); else { window.__mock.log=[]; ctx=new AudioContext(); }
  window.__seed(12345);
  const fe=Object.create(engine);fe.ctx=ctx;fe._noCache=true;fe.noiseBuf=null;fe.sources=new Set();fe.chokes={};fe.liveNz=null;fe.dsCurves=null;
  const o=ctx.createGain();o.connect(ctx.destination);
  fe.synthDrum(type,step,.004,p,null,o,secondsPer16th());
  if(ctxKind==='offline'){const r=await ctx.startRendering();const u=new Uint8Array(r.getChannelData(0).buffer);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s);}
  window.__acidNative.flush();return window.__mock.log;}"""
async def main(types):
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg=await b.new_page();await pg.goto('file://'+APP);await pg.wait_for_timeout(500);await pg.add_script_tag(content=SEED)
        cs={t:np.frombuffer(base64.b64decode(await pg.evaluate(HIT,[t,'offline'])),dtype=np.float32) for t in types}
        pg2=await b.new_page();await pg2.add_init_script(path=ROOT+'/tests/mock_bridge.js');await pg2.add_init_script(script="window.__mock.fixedTime=0;window.__mock.running=false;");await pg2.add_init_script(path=ROOT+'/web/shim.js')
        await pg2.goto('file://'+APP);await pg2.wait_for_timeout(500);await pg2.add_script_tag(content=SEED)
        for t in types:
            log=await pg2.evaluate(HIT,[t,'native'])
            open('/tmp/hit.jsonl','w').write('\n'.join(json.dumps({'t':0,'b':json.loads(e['b'])}) for e in log)+'\n')
            subprocess.run([ROOT+'/desktop/build/replay','/tmp/hit.jsonl','/tmp/hit.wav',str(SR),'1.2'],capture_output=True)
            w=wave.open('/tmp/hit.wav');x=np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).reshape(-1,2)[:,0]/32767
            c=cs[t];m=min(len(c),len(x));c,x=c[:m],x[:m]
            e=x-c;r=10*np.log10((e**2).sum()/(c**2).sum())
            def band(a,lo,hi):
                F=np.abs(np.fft.rfft(a))**2;f=np.fft.rfftfreq(len(a),1/SR);return 10*np.log10(F[(f>=lo)&(f<hi)].sum()+1e-20)
            np.save(f'/tmp/hit_{t}_c.npy',c);np.save(f'/tmp/hit_{t}_x.npy',x);open(f'/tmp/hit_{t}.jsonl','w').write(open('/tmp/hit.jsonl').read())
            print(f"{t:6s} resid {r:6.1f} dB | rms chrome {20*np.log10(np.sqrt((c**2).mean())):6.2f} native {20*np.log10(np.sqrt((x**2).mean())):6.2f} | 6-20k chrome {band(c,6000,20000):6.1f} native {band(x,6000,20000):6.1f} | 2-6k {band(c,2000,6000):6.1f} {band(x,2000,6000):6.1f}")
        await b.close()
asyncio.run(main(sys.argv[1:] or ['kick','snare','hat','clap']))
