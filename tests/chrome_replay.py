"""Render a recorded bridge log with Chrome's own Web Audio (OfflineAudioContext + suspend at each batch time),
so Chrome and the native engine can be compared on exactly the same commands.
usage: chrome_replay.py <log.jsonl> <out.wav> [sampleRate] [tailSeconds]"""
import asyncio, base64, json, sys, wave
import numpy as np
from playwright.async_api import async_playwright

APP = '/home/claude/android/acidx79.html'
html = open(APP).read()
i = html.index('async buildProcessors(){')
j = html.index('const source=`', i) + len('const source=`')
k = html.index('`;', j)
TEMPLATE = html[j:k]

JS = r"""
async ([log, sr, tail, tpl]) => {
  const end = (log.length ? log[log.length-1].t : 0) + tail;
  const oc = new OfflineAudioContext(2, Math.ceil(end*sr), sr);
  const src = new Function('root','return `'+tpl+'`')(globalThis);
  await oc.audioWorklet.addModule('data:text/javascript,'+encodeURIComponent(src));
  const N = new Map([[0, oc.destination]]), BUF = new Map();
  const unb64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i=0;i<b.length;i++) u[i]=b.charCodeAt(i); return new Float32Array(u.buffer); };
  const make = (type, o) => {
    switch (type) {
      case 'gain': return oc.createGain(); case 'osc': return oc.createOscillator(); case 'const': return oc.createConstantSource();
      case 'buffer': return oc.createBufferSource(); case 'biquad': return oc.createBiquadFilter(); case 'shaper': return oc.createWaveShaper();
      case 'delay': return oc.createDelay(o.maxDelayTime||1); case 'conv': return oc.createConvolver(); case 'comp': return oc.createDynamicsCompressor();
      case 'pan': return oc.createStereoPanner(); case 'analyser': return oc.createAnalyser(); case 'script': return oc.createGain(); case 'msd': return oc.createGain();
    }
    if (type.startsWith('worklet:')) return new AudioWorkletNode(oc, type.slice(8), o);
    throw new Error('type '+type);
  };
  const P = (n, name) => n.parameters ? n.parameters.get(name) : n[name];
  const MODES = ['max','clamped-max','explicit'];
  function apply(b) {
    for (const c of b) {
      const [op] = c;
      try {
        switch (op) {
          case 'n': N.set(c[1], make(c[2], c[3]||{})); break;
          case 'c': N.get(c[1]).connect(N.get(c[2])); break;
          case 'cp': N.get(c[1]).connect(P(N.get(c[2]), c[3])); break;
          case 'd': N.get(c[1]).disconnect(); break;
          case 'dn': N.get(c[1]).disconnect(N.get(c[2])); break;
          case 'dp': N.get(c[1]).disconnect(P(N.get(c[2]), c[3])); break;
          case 'v': P(N.get(c[1]), c[2]).value = c[3]; break;
          case 'a': { const p = P(N.get(c[1]), c[2]), k = c[3];
            if (k===0) p.setValueAtTime(c[5], c[4]); else if (k===1) p.linearRampToValueAtTime(c[5], c[4]); else if (k===2) p.exponentialRampToValueAtTime(c[5], c[4]);
            else if (k===3) p.setTargetAtTime(c[5], c[4], c[6]); else if (k===4) p.cancelScheduledValues(c[4]); else if (k===5) p.cancelAndHoldAtTime(c[4]);
            else if (k===6) p.setValueCurveAtTime(unb64(c[7]), c[4], c[6]); break; }
          case 's': { const n = N.get(c[1]); n[c[2]] = c[3]; break; }
          case 'b': { const n = N.get(c[1]); n.buffer = c[2]==null ? null : BUF.get(c[2]); break; }
          case 'w': N.get(c[1]).curve = c[2] ? unb64(c[2]) : null; break;
          case 'B': { const bb = oc.createBuffer(c[2], c[3], c[4]); for (let ch=0; ch<c[2]; ch++) bb.getChannelData(ch).set(unb64(c[5][ch]).subarray(0, c[3])); BUF.set(c[1], bb); break; }
          case 'st': { const n = N.get(c[1]); if (c[4] >= 0) n.start(c[2], c[3], c[4]); else if (c[3]) n.start(c[2], c[3]); else n.start(c[2]); break; }
          case 'sp': N.get(c[1]).stop(c[2]); break;
          case 'm': N.get(c[1]).port.postMessage(c[2]); break;
          case 'cc': { const n = N.get(c[1]); if (c[2] > 0) n.channelCount = c[2]; if (c[3] >= 0) n.channelCountMode = MODES[c[3]]; break; }
        }
      } catch (e) { window.__errs = (window.__errs||0) + 1; }
    }
  }
  // batches with the same quantum go together; suspend at each quantum boundary that has commands
  const Q = 128, byQ = new Map();
  for (const e of log) { const q = Math.ceil(e.t*sr/Q - 1e-9); if (!byQ.has(q)) byQ.set(q, []); byQ.get(q).push(e.b); }
  const qs = [...byQ.keys()].sort((a,b)=>a-b);
  for (const q of qs) {
    if (q === 0) { for (const b of byQ.get(q)) apply(b); continue; }
    oc.suspend(q*Q/sr).then(() => { for (const b of byQ.get(q)) apply(b); oc.resume(); });
  }
  const r = await oc.startRendering();
  const enc = a => { const u = new Uint8Array(a.buffer); let s=''; for (let i=0;i<u.length;i+=32768) s+=String.fromCharCode.apply(null,u.subarray(i,i+32768)); return btoa(s); };
  return { L: enc(r.getChannelData(0)), R: enc(r.getChannelData(1)), errs: window.__errs||0 };
}
"""

async def main():
    lp, out = sys.argv[1], sys.argv[2]
    sr = int(sys.argv[3]) if len(sys.argv) > 3 else 48000
    tail = float(sys.argv[4]) if len(sys.argv) > 4 else 0.5
    log = [json.loads(l) for l in open(lp)]
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome')
        pg = await b.new_page()
        await pg.goto('file://' + APP); await pg.wait_for_timeout(400)
        r = await pg.evaluate(JS, [log, sr, tail, TEMPLATE])
        await b.close()
    L = np.frombuffer(base64.b64decode(r['L']), dtype=np.float32); R = np.frombuffer(base64.b64decode(r['R']), dtype=np.float32)
    pcm = (np.clip(np.stack([L, R], 1), -1, 1) * 32767).round().astype(np.int16)
    with wave.open(out, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes(pcm.tobytes())
    print(json.dumps({'errors': r['errs'], 'seconds': len(L) / sr}))

asyncio.run(main())
