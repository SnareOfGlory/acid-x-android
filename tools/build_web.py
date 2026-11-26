"""Builds the page the Android app loads: the ACID-X page with the native-audio shim at the top of <head>
and the engine hook (native recording, file saving) after the app's own script.
usage: python3 tools/build_web.py [source.html]   (default web/acidx.html)"""
import os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'web', 'acidx.html')
out = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'assets', 'acidx', 'index.html')

page = open(src, encoding='utf-8').read()
shim = open(os.path.join(ROOT, 'web', 'shim.js'), encoding='utf-8').read()
midi = open(os.path.join(ROOT, 'web', 'midi_android.js'), encoding='utf-8').read()
assert '<head>' in page and '</body>' in page, 'unexpected page structure'
assert 'const engine=new AcidAudioEngine' in page, 'engine global not found'

page = page.replace('<head>', '<head>\n<script>/* ACID-X Android: native audio */\n' + shim + '\n' + midi + '\n</script>', 1)
hook = '<script>try{window.__acidNative&&window.__acidNative.patchEngine(engine);}catch(e){console.error(e);}</script>\n'
i = page.rfind('</body>')
page = page[:i] + hook + page[i:]

os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w', encoding='utf-8').write(page)
print('wrote', out, len(page), 'bytes')
