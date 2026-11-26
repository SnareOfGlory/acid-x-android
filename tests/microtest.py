"""Graph-by-graph check of the native engine against Chrome's own Web Audio.
Each test builds the same graph twice inside the ACID-X page: once in a real OfflineAudioContext (Chrome renders it),
once through the shim + mock bridge (the recorded commands are replayed by the native engine). Outputs are compared.
usage: microtest.py [test ...]"""
import asyncio, base64, json, os, re, subprocess, sys, wave
import numpy as np
from playwright.async_api import async_playwright

ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = '/home/claude/android/acidx79.html'
SR = 48000
REPLAY = ROOT + '/desktop/build/replay'

html = open(APP).read()
i = html.index('async buildProcessors(){')
j = html.index('const source=`', i) + len('const source=`')
k = html.index('`;', j)
TEMPLATE = html[j:k]

TESTS = r"""
window.__tests = {
 osc_saw_sweep(ctx){const o=ctx.createOscillator(),g=ctx.createGain();o.type='sawtooth';o.frequency.setValueAtTime(55,0);o.frequency.exponentialRampToValueAtTime(3520,1.5);g.gain.value=.3;o.connect(g).connect(ctx.destination);o.start(0.01);o.stop(1.6);},
 osc_start_mid(ctx){const o=ctx.createOscillator();o.frequency.value=3000;o.start(.0041234);o.stop(.3);o.connect(ctx.destination);},
 bq_detune_in(ctx){const s=ctx.createBufferSource();s.buffer=noise(ctx,1.2,9);const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=300;f.Q.value=8;const env=ctx.createConstantSource(),eg=ctx.createGain();env.offset.value=0;env.offset.setValueAtTime(1,.1);env.offset.setTargetAtTime(0,.11,.08);eg.gain.value=3600;env.connect(eg).connect(f.detune);env.start(0);const g=ctx.createGain();g.gain.value=.3;s.connect(f).connect(g).connect(ctx.destination);s.start(0);},
 bq_freq_in(ctx){const s=ctx.createBufferSource();s.buffer=noise(ctx,1.2,9);const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=300;f.Q.value=8;const env=ctx.createConstantSource(),eg=ctx.createGain();env.offset.value=0;env.offset.setValueAtTime(1,.1);env.offset.setTargetAtTime(0,.11,.08);eg.gain.value=2000;env.connect(eg).connect(f.frequency);env.start(0);const g=ctx.createGain();g.gain.value=.3;s.connect(f).connect(g).connect(ctx.destination);s.start(0);},
 bq_detune_auto(ctx){const s=ctx.createBufferSource();s.buffer=noise(ctx,1.2,9);const f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=300;f.Q.value=8;f.detune.setValueAtTime(0,0);f.detune.setValueAtTime(3600,.1);f.detune.setTargetAtTime(0,.11,.08);const g=ctx.createGain();g.gain.value=.3;s.connect(f).connect(g).connect(ctx.destination);s.start(0);},
 nz_offset(ctx){const b=noise(ctx,1,5);const s=ctx.createBufferSource();s.buffer=b;s.start(.004,.1234567);s.stop(.3);s.connect(ctx.destination);},
 nz_start_mid(ctx){const b=noise(ctx,1,5);const s=ctx.createBufferSource();s.buffer=b;s.start(.0041234);s.stop(.3);s.connect(ctx.destination);},
 k_sub_frac(ctx){const t=.0041234;const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.setValueAtTime(103.16,t);o.frequency.exponentialRampToValueAtTime(66.56,t+.028);o.frequency.exponentialRampToValueAtTime(64.56,t+.35);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.92,t+.002);o.connect(g).connect(ctx.destination);o.start(t);o.stop(t+.5);},
 k_freq_frac(ctx){const t=.0041234;const o=ctx.createOscillator();o.frequency.setValueAtTime(103.16,t);o.frequency.exponentialRampToValueAtTime(66.56,t+.028);o.connect(ctx.destination);o.start(t);o.stop(t+.5);},
 k_click(ctx){const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.setValueAtTime(2160,.004);o.frequency.exponentialRampToValueAtTime(220,.01);g.gain.setValueAtTime(0,.004);g.gain.linearRampToValueAtTime(.175,.0043);g.gain.setTargetAtTime(0,.0046,.0018);o.connect(g).connect(ctx.destination);o.start(.004);o.stop(.024);},
 k_sub(ctx){const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.setValueAtTime(72.87,.004);o.frequency.exponentialRampToValueAtTime(47.01,.032);o.frequency.exponentialRampToValueAtTime(45.6,.554);g.gain.setValueAtTime(0,.004);g.gain.linearRampToValueAtTime(.92,.006);g.gain.setValueAtTime(.92,.022);g.gain.setTargetAtTime(0,.022,.1238);o.connect(g).connect(ctx.destination);o.start(.004);o.stop(.866);},
 k_env(ctx){const c=ctx.createConstantSource(),g=ctx.createGain();g.gain.setValueAtTime(0,.004);g.gain.linearRampToValueAtTime(.92,.006);g.gain.setValueAtTime(.92,.022);g.gain.setTargetAtTime(0,.022,.1238);c.connect(g).connect(ctx.destination);c.start(0);c.stop(.866);},
 k_freq(ctx){const o=ctx.createOscillator();o.frequency.setValueAtTime(72.87,.004);o.frequency.exponentialRampToValueAtTime(47.01,.032);o.frequency.exponentialRampToValueAtTime(45.6,.554);o.connect(ctx.destination);o.start(.004);o.stop(.866);},
 osc_saw_detune(ctx){const o=ctx.createOscillator(),g=ctx.createGain();o.type='sawtooth';o.frequency.value=220;o.detune.setValueAtTime(-1200,0);o.detune.linearRampToValueAtTime(1200,1.2);g.gain.value=.3;o.connect(g);g.connect(ctx.destination);o.start(0);o.stop(1.3);},
 osc_sq_exp(ctx){const o=ctx.createOscillator(),g=ctx.createGain();o.type='square';o.frequency.setValueAtTime(55,0);o.frequency.exponentialRampToValueAtTime(3520,1.5);g.gain.value=.3;o.connect(g).connect(ctx.destination);o.start(0.01);o.stop(1.6);},
 osc_saw_short(ctx){const o=ctx.createOscillator(),g=ctx.createGain();o.type='sawtooth';o.frequency.setValueAtTime(55,0);o.frequency.exponentialRampToValueAtTime(3520,1.5);g.gain.value=.3;o.connect(g).connect(ctx.destination);o.start(0.01);o.stop(.2);},
 osc_square_detune(ctx){const o=ctx.createOscillator(),g=ctx.createGain();o.type='square';o.frequency.value=220;o.detune.setValueAtTime(-1200,0);o.detune.linearRampToValueAtTime(1200,1.2);g.gain.value=.3;o.connect(g);g.connect(ctx.destination);o.start(0);o.stop(1.3);},
 osc_tri_sine(ctx){const a=ctx.createOscillator(),b=ctx.createOscillator(),g=ctx.createGain();a.type='triangle';a.frequency.value=440;b.frequency.value=1000;g.gain.value=.3;a.connect(g);b.connect(g);g.connect(ctx.destination);a.start(0);b.start(0.2);a.stop(1);b.stop(0.9);},
 env_gain(ctx){const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=300;o.connect(g).connect(ctx.destination);const p=g.gain;p.value=0;p.setValueAtTime(0,.1);p.linearRampToValueAtTime(1,.2);p.setTargetAtTime(.2,.3,.05);p.setValueAtTime(.5,.6);p.exponentialRampToValueAtTime(.01,.9);p.setTargetAtTime(.8,1.0,.02);p.linearRampToValueAtTime(.1,1.3);o.start(0);o.stop(1.5);},
 env_cancel(ctx){const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=500;o.connect(g).connect(ctx.destination);const p=g.gain;p.setValueAtTime(0,0);p.linearRampToValueAtTime(1,1);p.cancelAndHoldAtTime(.4);p.setTargetAtTime(0,.6,.1);p.setValueAtTime(.7,1.0);p.linearRampToValueAtTime(0,1.4);p.cancelScheduledValues(1.2);o.start(0);o.stop(1.5);},
 biquad_lp_sweep(ctx){const b=noise(ctx,1.5),s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();s.buffer=b;f.type='lowpass';f.Q.value=12;f.frequency.setValueAtTime(100,0);f.frequency.exponentialRampToValueAtTime(8000,1.4);g.gain.value=.3;s.connect(f).connect(g).connect(ctx.destination);s.start(0);},
 biquad_types(ctx){const types=['highpass','bandpass','lowshelf','highshelf','peaking','notch','allpass','lowpass'];types.forEach((ty,i)=>{const s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();s.buffer=noise(ctx,.18,i+3);f.type=ty;f.frequency.value=900+i*300;f.Q.value=ty==='lowpass'||ty==='highpass'?6:4;f.gain.value=9;g.gain.value=.25;s.connect(f).connect(g).connect(ctx.destination);s.start(i*.2);});},
 shaper_none(ctx){const curve=new Float32Array(1025);for(let i=0;i<1025;i++){const x=i/512-1;curve[i]=Math.tanh(4*x);}const o=ctx.createOscillator(),w=ctx.createWaveShaper(),g=ctx.createGain();o.type='sawtooth';o.frequency.value=1760;w.curve=curve;g.gain.value=.3;o.connect(w).connect(g).connect(ctx.destination);o.start(0);o.stop(.35);},
 shaper_2x(ctx){const curve=new Float32Array(1025);for(let i=0;i<1025;i++){const x=i/512-1;curve[i]=Math.tanh(4*x);}const o=ctx.createOscillator(),w=ctx.createWaveShaper(),g=ctx.createGain();o.type='sawtooth';o.frequency.value=1760;w.curve=curve;w.oversample='2x';g.gain.value=.3;o.connect(w).connect(g).connect(ctx.destination);o.start(0);o.stop(.35);},
 shaper_os(ctx){const curve=new Float32Array(1025);for(let i=0;i<1025;i++){const x=i/512-1;curve[i]=Math.tanh(4*x);}['none','2x','4x'].forEach((os,i)=>{const o=ctx.createOscillator(),w=ctx.createWaveShaper(),g=ctx.createGain();o.type='sawtooth';o.frequency.value=1760;w.curve=curve;w.oversample=os;g.gain.value=.3;o.connect(w).connect(g).connect(ctx.destination);o.start(i*.4);o.stop(i*.4+.35);});},
 delay_fb(ctx){const o=ctx.createOscillator(),e=ctx.createGain(),d=ctx.createDelay(2),fb=ctx.createGain(),out=ctx.createGain();o.frequency.value=660;e.gain.value=0;for(let k=0;k<3;k++){e.gain.setValueAtTime(.5,k*.5+.05);e.gain.setValueAtTime(0,k*.5+.08);}d.delayTime.value=.15;fb.gain.value=.6;out.gain.value=.5;o.connect(e);e.connect(out);e.connect(d);d.connect(fb);fb.connect(d);d.connect(out);out.connect(ctx.destination);o.start(0);o.stop(1.6);},
 conv(ctx){const len=Math.floor(ctx.sampleRate*2),ir=ctx.createBuffer(2,len,ctx.sampleRate);let s=87912;const rng=()=>{s=(s*16807)%2147483647;return s/2147483647};for(let c=0;c<2;c++){const a=ir.getChannelData(c);for(let i=Math.floor(ctx.sampleRate*.003);i<len;i++)a[i]=(rng()*2-1)*Math.pow(1-i/len,3.5)*.6;}
   const cv=ctx.createConvolver();cv.buffer=ir;const o=ctx.createOscillator(),e=ctx.createGain();o.frequency.value=330;e.gain.value=0;e.gain.setValueAtTime(.6,.05);e.gain.setValueAtTime(0,.12);e.gain.setValueAtTime(.6,.7);e.gain.setValueAtTime(0,.75);o.connect(e).connect(cv).connect(ctx.destination);o.start(0);o.stop(2.4);},
 pan(ctx){const o=ctx.createOscillator(),p=ctx.createStereoPanner(),g=ctx.createGain();o.frequency.value=400;p.pan.setValueAtTime(-1,0);p.pan.linearRampToValueAtTime(1,1);g.gain.value=.4;o.connect(g).connect(p).connect(ctx.destination);o.start(0);o.stop(1.1);},
 bufsrc(ctx){const b=ctx.createBuffer(2,ctx.sampleRate*.5,ctx.sampleRate);for(let c=0;c<2;c++){const a=b.getChannelData(c);for(let i=0;i<a.length;i++)a[i]=.4*Math.sin(2*Math.PI*(220+c*110)*i/ctx.sampleRate)*Math.exp(-i/(ctx.sampleRate*.2));}
   const s1=ctx.createBufferSource();s1.buffer=b;s1.playbackRate.value=1.5;s1.connect(ctx.destination);s1.start(0);
   const s2=ctx.createBufferSource();s2.buffer=b;s2.loop=true;s2.loopStart=.05;s2.loopEnd=.12;s2.connect(ctx.destination);s2.start(.4);s2.stop(.9);
   const s3=ctx.createBufferSource();s3.buffer=b;s3.playbackRate.value=.5;s3.connect(ctx.destination);s3.start(1.0,.1,.2);},
 const_fm(ctx){const c=ctx.createConstantSource(),m=ctx.createOscillator(),mg=ctx.createGain(),o=ctx.createOscillator(),g=ctx.createGain();c.offset.value=300;m.frequency.value=7;mg.gain.value=80;o.frequency.value=0;c.connect(o.frequency);m.connect(mg).connect(o.frequency);g.gain.value=.3;o.connect(g).connect(ctx.destination);c.start(0);m.start(0);o.start(0);o.stop(1.2);},
 comp(ctx){const c=ctx.createDynamicsCompressor();c.threshold.value=-20;c.knee.value=6;c.ratio.value=8;c.attack.value=.005;c.release.value=.12;burst(ctx,c);c.connect(ctx.destination);},
 ladder(ctx){const o=ctx.createOscillator();o.type='sawtooth';o.frequency.value=55;const L=new AudioWorkletNode(ctx,'acid-ladder-v1',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,channelCountMode:'explicit'});
   L.parameters.get('resonance').value=3;L.parameters.get('cutoff').setValueAtTime(200,0);L.parameters.get('cutoff').exponentialRampToValueAtTime(5000,1.0);L.parameters.get('mode').setValueAtTime(1,1.1);const g=ctx.createGain();g.gain.value=.5;o.connect(L).connect(g).connect(ctx.destination);o.start(0);o.stop(1.4);},
 zldyn(ctx){const z=new AudioWorkletNode(ctx,'acid-zldyn-v1',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit',processorOptions:{preDelay:0,instant:true,attackScale:.1}});z.parameters.get('threshold').value=-4;z.parameters.get('knee').value=1;z.parameters.get('ratio').value=20;z.parameters.get('attack').value=.006;z.parameters.get('release').value=.14;burst(ctx,z,1.6);z.connect(ctx.destination);},
 crusher(ctx){const o=ctx.createOscillator(),c=new AudioWorkletNode(ctx,'acid-crusher-v3',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2]});c.parameters.get('bits').value=5;o.frequency.value=220;o.connect(c).connect(ctx.destination);o.start(0);o.stop(.8);},
};
function noise(ctx,sec,seed=1){const b=ctx.createBuffer(1,Math.floor(ctx.sampleRate*sec),ctx.sampleRate),a=b.getChannelData(0);let s=seed*7919+1;for(let i=0;i<a.length;i++){s=(s*16807)%2147483647;a[i]=s/2147483647*2-1;}return b;}
function burst(ctx,dest,amp=.9){for(let h=0;h<8;h++){const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=h%2?55:180;g.gain.setValueAtTime(0,0);const t=.05+h*.15;g.gain.setValueAtTime(amp*(.3+.7*((h*7)%5)/4),t);g.gain.setTargetAtTime(0,t+.01,.05);o.connect(g).connect(dest);o.start(t);o.stop(t+.4);}}
"""

DUR = {'k_sub_frac': .6, 'k_freq_frac': .6, 'osc_start_mid': .4, 'nz_offset': .4, 'nz_start_mid': .4, 'conv': 2.6, 'k_click': .1, 'k_sub': .9, 'k_env': .9, 'k_freq': .9}

async def run(names):
    res = {}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        # real chrome
        page = await b.new_page()
        await page.goto('file://' + APP); await page.wait_for_timeout(600)
        await page.add_script_tag(content=TESTS)
        chrome = {}
        for n in names:
            T = DUR.get(n, 1.7)
            d = await page.evaluate("""async ([n,T,SR,tpl])=>{const oc=new OfflineAudioContext(2,Math.round(T*SR),SR);
                const src=new Function('root','return `'+tpl+'`')(globalThis);await oc.audioWorklet.addModule('data:text/javascript,'+encodeURIComponent(src));
                window.__tests[n](oc);const r=await oc.startRendering();const enc=a=>{const u=new Uint8Array(a.buffer);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)};
                return [enc(r.getChannelData(0)),enc(r.getChannelData(1))];}""", [n, T, SR, TEMPLATE])
            chrome[n] = [np.frombuffer(base64.b64decode(x), dtype=np.float32) for x in d]
        await page.close()
        # shim + mock bridge
        logs = {}
        for n in names:
            ctxp = await b.new_context()
            pg = await ctxp.new_page()
            await pg.add_init_script(path=ROOT + '/tests/mock_bridge.js')
            await pg.add_init_script(script="window.__mock&&(window.__mock.fixedTime=0,window.__mock.running=false);")
            await pg.add_init_script(path=ROOT + '/web/shim.js')
            await pg.goto('file://' + APP); await pg.wait_for_timeout(400)
            await pg.add_script_tag(content=TESTS)
            log = await pg.evaluate("""async (n)=>{window.__mock.log=[];const ctx=new AudioContext();window.__tests[n](ctx);window.__acidNative.flush();await new Promise(r=>setTimeout(r,10));return window.__mock.log;}""", n)
            logs[n] = log
            await ctxp.close()
        await b.close()
    os.makedirs('/tmp/mt', exist_ok=True)
    for n in names:
        T = DUR.get(n, 1.7)
        lp = f'/tmp/mt/{n}.jsonl'
        with open(lp, 'w') as f:
            for e in logs[n]:
                f.write(json.dumps({'t': 0, 'b': json.loads(e['b'])}) + '\n')
        wp = f'/tmp/mt/{n}.wav'
        out = subprocess.run([REPLAY, lp, wp, str(SR), str(T)], capture_output=True, text=True)
        w = wave.open(wp); x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32).reshape(-1, 2) / 32767
        c = np.stack(chrome[n], 1)
        m = min(len(x), len(c))
        x, c = x[:m], c[:m]
        err = x - np.clip(c, -1, 1)
        p = (c ** 2).sum()
        resid = 10 * np.log10((err ** 2).sum() / p) if p > 0 else float('nan')
        # best lag (shapers with different resampling filters)
        best = resid
        for lag in range(-96, 97, 1):
            if lag == 0: continue
            if lag > 0: e2 = x[lag:, 0] - c[:-lag, 0]; pp = (c[:-lag, 0] ** 2).sum()
            else: e2 = x[:lag, 0] - c[-lag:, 0]; pp = (c[-lag:, 0] ** 2).sum()
            r2 = 10 * np.log10((e2 ** 2).sum() / pp)
            if r2 < best: best = r2; bl = lag
        rms_c = 20 * np.log10(np.sqrt((c ** 2).mean()) + 1e-12); rms_x = 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-12)
        res[n] = {'resid_db': round(float(resid), 1), 'best_lag_resid_db': round(float(best), 1), 'rms_chrome': round(float(rms_c), 2), 'rms_native': round(float(rms_x), 2), 'replay': out.stdout.strip()[:120] or out.stderr[:200]}
    return res

names = sys.argv[1:] or ['osc_saw_sweep', 'osc_square_detune', 'osc_tri_sine', 'env_gain', 'env_cancel', 'biquad_lp_sweep', 'biquad_types', 'shaper_os', 'delay_fb', 'conv', 'pan', 'bufsrc', 'const_fm', 'comp', 'ladder', 'zldyn', 'crusher']
r = asyncio.run(run(names))
for k, v in r.items():
    print(f"{k:18s} resid {v['resid_db']:7.1f} dB  best-lag {v['best_lag_resid_db']:7.1f} dB  rms chrome {v['rms_chrome']:7.2f} native {v['rms_native']:7.2f}")
