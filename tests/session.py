"""Run the real ACID-X page through the shim + mock bridge (as on the phone), record the bridge traffic,
replay it in the native engine, and write the result as a WAV.
usage: session.py <html> <out.wav> [seconds] [solo] [throttle]"""
import asyncio, json, os, subprocess, sys
from playwright.async_api import async_playwright

ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOLO = {
  'all': [], 'drums': ['bass', 'acid2'], 'bass': ['acid2', 'kick', 'snare', 'hat', 'clap'], 'hat': ['bass','acid2','kick','snare','clap'], 'kick': ['bass','acid2','snare','hat','clap'], 'snare': ['bass','acid2','kick','hat','clap'], 'clap': ['bass','acid2','kick','snare','hat'],
}

async def main():
    html, out = sys.argv[1], sys.argv[2]
    secs = float(sys.argv[3]) if len(sys.argv) > 3 else 13.7
    solo = sys.argv[4] if len(sys.argv) > 4 else 'all'
    thr = float(sys.argv[5]) if len(sys.argv) > 5 else 1
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await b.new_context(viewport={'width': 1440, 'height': 900})
        page = await ctx.new_page(); errs = []; cons = []
        page.on('pageerror', lambda e: errs.append(str(e)[:300]))
        page.on('console', lambda m: cons.append(m.text[:200]) if m.type in ('error', 'warning') else None)
        SRm = int(os.environ.get('SR', '48000'))
        await page.add_init_script(script=f'window.__mockSR={SRm};')
        if os.environ.get('RANDCONST'): await page.add_init_script(script='Math.random=()=>0.5;')
        await page.add_init_script(path=ROOT + '/tests/mock_bridge.js')
        await page.add_init_script(path=ROOT + '/web/shim.js')
        await page.goto('file://' + html); await page.wait_for_timeout(900)
        await page.evaluate("document.querySelectorAll('.coach').forEach(c=>c.remove())")
        if thr > 1:
            cdp = await ctx.new_cdp_session(page); await cdp.send('Emulation.setCPUThrottlingRate', {'rate': thr})
        await page.evaluate("(m)=>{for(const k of m){if(APP.state.mutes&&k in APP.state.mutes)APP.state.mutes[k]=true;}}", SOLO.get(solo, []))
        await page.evaluate("ensureAudio()")
        await page.wait_for_timeout(300)
        t0 = await page.evaluate("engine.ctx.currentTime")
        await page.click('#btn-play')
        await page.wait_for_timeout(int(secs * 1000) + 600)
        await page.click('#btn-play')
        await page.wait_for_timeout(300)
        info = await page.evaluate("""()=>({batches:window.__mock.log.length,bytes:window.__mock.log.reduce((a,e)=>a+e.b.length,0),saved:window.__mock.saved||[],
            backend:engine.backend,zl:engine.zeroLatency,ladder:engine.ladder})""")
        log = await page.evaluate("window.__mock.log")
        await b.close()
    lp = out.replace('.wav', '.jsonl')
    with open(lp, 'w') as f:
        for e in log:
            f.write(json.dumps({'t': e['t'], 'b': json.loads(e['b'])}) + '\n')
    r = subprocess.run([ROOT + '/desktop/build/replay', lp, out, os.environ.get('SR', '48000'), '0.5'], capture_output=True, text=True)
    info['replay'] = r.stdout.strip() or r.stderr[:300]
    info['errors'] = errs
    info['console'] = cons[:10]
    info['t_play'] = t0
    print(json.dumps(info))

asyncio.run(main())
