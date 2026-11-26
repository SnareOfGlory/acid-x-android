"""Render every drum model through the app's synthDrum in Chrome (OfflineAudioContext) and natively (shim + replay),
and report loudness, pitch, length, brightness and Chrome-vs-native residual. usage: models.py [type ...]"""
import asyncio, base64, json, subprocess, wave, sys, os
import numpy as np
from playwright.async_api import async_playwright
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); APP=ROOT+'/web/acidx.html'; SR=48000
SEED="window.__seed=(s)=>{let x=s>>>0||1;Math.random=()=>{x^=x<<13;x>>>=0;x^=x>>>17;x^=x<<5;x>>>=0;return x/4294967296;};};"
HIT = r"""async ([type, model, ctxKind, len])=>{
  const p=JSON.parse(JSON.stringify(APP.state.params.drm));p[type].model=model;
  const step={...C.createEmptyStep(),on:true,len:len,l:{vel:100}};
  let ctx; if(ctxKind==='offline') ctx=new OfflineAudioContext(1,Math.round(48000*1.6),48000); else { window.__mock.log=[]; ctx=new AudioContext(); }
  window.__seed(12345);
  const fe=Object.create(engine);fe.ctx=ctx;fe._noCache=true;fe.noiseBuf=null;fe.sources=new Set();fe.chokes={};fe.liveNz=null;fe.dsCurves=null;
  const o=ctx.createGain();o.connect(ctx.destination);
  fe.synthDrum(type,step,.004,p,null,o,secondsPer16th());
  if(ctxKind==='offline'){const r=await ctx.startRendering();const u=new Uint8Array(r.getChannelData(0).buffer);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s);}
  window.__acidNative.flush();return window.__mock.log;}"""
def stats(c,type):
    a=np.abs(c);pk=a.max();env=np.sqrt(np.convolve(c**2,np.ones(240)/240,'same'));
    W={'kick':.3,'snare':.15,'hat':.08,'clap':.15}[type];rms=20*np.log10(np.sqrt((c[:int(W*SR)]**2).mean())+1e-12)
    above=np.where(env>pk*10**(-50/20))[0];dur=(above[-1]/SR if len(above) else 0)
    F=np.abs(np.fft.rfft(c[:int(.5*SR)]))**2;f=np.fft.rfftfreq(int(.5*SR),1/SR);cen=(F*f).sum()/F.sum()
    seg=c[int(.06*SR):int(.25*SR)];G=np.abs(np.fft.rfft(seg*np.hanning(len(seg)),8*len(seg)));gf=np.fft.rfftfreq(8*len(seg),1/SR);m=(gf>25)&(gf<400);f0=gf[m][np.argmax(G[m])]
    return pk,rms,dur,cen,f0
async def main(types):
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg=await b.new_page();await pg.goto('file://'+APP);await pg.wait_for_timeout(600);await pg.add_script_tag(content=SEED)
        pg2=await b.new_page();await pg2.add_init_script(path=ROOT+'/tests/mock_bridge.js');await pg2.add_init_script(script="window.__mock.fixedTime=0;window.__mock.running=false;");await pg2.add_init_script(path=ROOT+'/web/shim.js')
        await pg2.goto('file://'+APP);await pg2.wait_for_timeout(600);await pg2.add_script_tag(content=SEED)
        models=await pg.evaluate("ACID_DRUM_MODELS")
        os.makedirs('/tmp/models',exist_ok=True)
        for t in types:
            for m in models[t]:
                for ln in ([1,2] if t=='hat' else [1]):
                    c=np.frombuffer(base64.b64decode(await pg.evaluate(HIT,[t,m['id'],'offline',ln])),dtype=np.float32).astype(np.float64)
                    log=await pg2.evaluate(HIT,[t,m['id'],'native',ln])
                    open('/tmp/hit.jsonl','w').write('\n'.join(json.dumps({'t':0,'b':json.loads(e['b'])}) for e in log)+'\n')
                    subprocess.run([ROOT+'/desktop/build/replay','/tmp/hit.jsonl','/tmp/hit.wav',str(SR),'1.6'],capture_output=True)
                    w=wave.open('/tmp/hit.wav');x=np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).reshape(-1,2)[:,0]/32767
                    n=min(len(c),len(x));res=10*np.log10(((x[:n]-c[:n])**2).sum()/((c[:n]**2).sum()+1e-20)+1e-20)
                    pk,rms,dur,cen,f0=stats(c,t);np.save(f"/tmp/models/{t}_{m['id']}_{ln}.npy",c);np.save(f"/tmp/models/{t}_{m['id']}_{ln}_n.npy",x);open(f"/tmp/models/{t}_{m['id']}_{ln}.jsonl",'w').write(open('/tmp/hit.jsonl').read())
                    nan=not np.isfinite(c).all()
                    print(f"{t:5s} {m['name']:8s} len{ln} peak {20*np.log10(pk+1e-12):6.1f} dB  rms {rms:6.1f}  dur {dur:5.2f}s  bright {cen:6.0f} Hz  f0 {f0:5.0f} Hz  native resid {res:6.1f} dB{'  NaN!' if nan else ''}",flush=True)
        await b.close()
asyncio.run(main(sys.argv[1:] or ['kick','snare','hat','clap']))
