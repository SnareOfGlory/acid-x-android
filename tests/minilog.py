"""Build a mini log from chosen batches of a session log: external targets become plain gains to the output.
usage: minilog.py <log.jsonl> <out.jsonl> <batch idx>..."""
import json, sys
L = [json.loads(l) for l in open(sys.argv[1])]
idx = [int(a) for a in sys.argv[3:]]
made = set(); ext = set(); bufs = set()
for i in idx:
    for c in L[i]['b']:
        if c[0] == 'n': made.add(c[1])
for i in idx:
    for c in L[i]['b']:
        if c[0] in ('c', 'cp') and c[2] not in made and c[2] != 0: ext.add(c[2])
        if c[0] == 'b': bufs.add(c[2])
defs = [c for e in L[:max(idx)] for c in e['b'] if c[0] == 'B' and c[1] in bufs]
pre = [['n', t, 'gain', {}] for t in sorted(ext)] + [['c', t, 0] for t in sorted(ext)]
out = [{'t': 0, 'b': pre + defs}] + [{'t': L[i]['t'], 'b': [c for c in L[i]['b'] if c[0] != 'B']} for i in idx]
open(sys.argv[2], 'w').write('\n'.join(json.dumps(e) for e in out) + '\n')
print('ext', sorted(ext), 'bufs', sorted(bufs))
