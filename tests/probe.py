"""Compare Chrome and native at one node of a recorded session: the node is routed to the output in both.
usage: probe.py <log.jsonl> <nodeId> [sr]"""
import os
import json, subprocess, sys, wave
import numpy as np
lp, node = sys.argv[1], int(sys.argv[2]); sr = sys.argv[3] if len(sys.argv) > 3 else '44100'
L = [json.loads(l) for l in open(lp)]
out = []
done = False
for e in L:
    if any(c[0] == 'n' and c[1] == node for c in e['b']):
        e = {'t': e['t'], 'b': e['b'] + [['c', node, 0]]}
    out.append(e)
    if not done and any(c[0] == 'c' and len(c) > 2 and c[2] == 0 for c in e['b']):
        src = [c[1] for c in e['b'] if c[0] == 'c' and c[2] == 0][0]
        out.append({'t': e['t'], 'b': [['dn', src, 0]] + ([['c', node, 0]] if node < src or node == src else [])})
        done = True
p = f'/tmp/probe_{node}.jsonl'
open(p, 'w').write('\n'.join(json.dumps(e) for e in out) + '\n')
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
subprocess.run([R + '/desktop/build/replay', p, f'/tmp/probe_{node}_n.wav', sr, '0.3'], capture_output=True)
subprocess.run(['python3', R + '/tests/chrome_replay.py', p, f'/tmp/probe_{node}_c.wav', sr, '0.3'], capture_output=True)
def load(f):
    w = wave.open(f); return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).reshape(-1, 2).astype(np.float32)[:, 0] / 32767
c, x = load(f'/tmp/probe_{node}_c.wav'), load(f'/tmp/probe_{node}_n.wav')
m = min(len(c), len(x)); c, x = c[:m], x[:m]
pc = (c ** 2).sum()
print(f'node {node}: resid {10*np.log10(((x-c)**2).sum()/pc) if pc>0 else float("nan"):.1f} dB  rms chrome {20*np.log10(np.sqrt((c**2).mean())+1e-12):.2f} native {20*np.log10(np.sqrt((x**2).mean())+1e-12):.2f}')
