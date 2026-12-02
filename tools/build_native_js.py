"""Writes the JavaScript the native app runs (see `order` below) into one folder.
usage: python3 tools/build_native_js.py [out-dir]   (default android-next/app/src/main/assets/js)"""
import os, sys, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'android-next', 'app', 'src', 'main', 'assets', 'js')
page = open(os.path.join(ROOT, 'web', 'acidx.html'), encoding='utf-8').read()
scripts = re.findall(r'<script>(.*?)</script>', page, re.S)
assert scripts, 'no inline script'
app = max(scripts, key=len)
assert 'class AcidAudioEngine' in app and 'async function boot()' in app
os.makedirs(out, exist_ok=True)
web = lambda n: open(os.path.join(ROOT, 'web', n), encoding='utf-8').read()
# load order: stand-in browser, engine bridge, audio files, USB MIDI, the app, the native API, the play screens
order = [('prelude.js', web('prelude.js')), ('shim.js', web('shim.js')), ('media.js', web('native_media.js')), ('midi.js', web('midi_android.js')),
         ('app.js', app), ('headless.js', web('headless.js')), ('panels.js', web('panels.js')), ('panels_more.js', web('panels_more.js'))]
for name, src in order:
    open(os.path.join(out, name), 'w', encoding='utf-8').write(src)
open(os.path.join(out, 'scripts.txt'), 'w').write('\n'.join(n for n, _ in order) + '\n')
print('wrote', out, len(app), 'bytes of app script')
