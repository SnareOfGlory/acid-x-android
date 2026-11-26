"""Writes the JavaScript the native app runs (prelude, shim, the app's own script, headless boot) into one folder.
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
for name, src in [('prelude.js', open(os.path.join(ROOT, 'web', 'prelude.js'), encoding='utf-8').read()),
                  ('shim.js', open(os.path.join(ROOT, 'web', 'shim.js'), encoding='utf-8').read()),
                  ('app.js', app),
                  ('headless.js', open(os.path.join(ROOT, 'web', 'headless.js'), encoding='utf-8').read())]:
    open(os.path.join(out, name), 'w', encoding='utf-8').write(src)
print('wrote', out, len(app), 'bytes of app script')
