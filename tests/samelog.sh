#!/bin/bash
# usage: samelog.sh <log.jsonl> <sr>  -> native and Chrome render the same log; print residual
L=$1; SR=${2:-44100}; B=$(basename $L .jsonl)
$(cd "$(dirname "$0")/.." && pwd)/desktop/build/replay $L /tmp/sl_${B}_n.wav $SR 0.5 > /tmp/sl_${B}_n.json
python3 $(cd "$(dirname "$0")/.." && pwd)/tests/chrome_replay.py $L /tmp/sl_${B}_c.wav $SR 0.5 > /dev/null 2>&1
python3 - <<PY
import wave,numpy as np,json
def load(f):
    w=wave.open(f);return np.frombuffer(w.readframes(w.getnframes()),dtype=np.int16).reshape(-1,2).astype(np.float32)/32767
c,x=load('/tmp/sl_${B}_c.wav'),load('/tmp/sl_${B}_n.wav');m=min(len(c),len(x));c,x=c[:m],x[:m]
sr=$SR
per=[round(float(10*np.log10(((x[s*sr:(s+1)*sr]-c[s*sr:(s+1)*sr])**2).sum()/((c[s*sr:(s+1)*sr]**2).sum()+1e-20))),1) for s in range(int(m/sr))]
print('$B residual %.1f dB'%(10*np.log10(((x-c)**2).sum()/(c**2).sum())),'rms c %.2f n %.2f'%(20*np.log10(np.sqrt((c**2).mean())),20*np.log10(np.sqrt((x**2).mean()))),'per-s',per, json.load(open('/tmp/sl_${B}_n.json'))['cpu_pct'])
PY
