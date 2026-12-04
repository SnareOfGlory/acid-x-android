"""KICK-FORGE-02: syncs tools/kick_forge.js into web/acidx.html (re-runnable) and adds the kicks measured from his
reference samples: HARD TECHNO, RUMBLE, HARDER, whose length follows the tempo (the hit gets the step length)."""
import os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'web', 'acidx.html')
s = open(P, encoding='utf-8').read()
assert 'TRACE KICK-FORGE-01' in s, 'run tools/patch_kicks.py first'
forge = open(os.path.join(ROOT, 'tools', 'kick_forge.js'), encoding='utf-8').read()
def rep(old, new):
    global s
    n = s.count(old); assert n == 1, (n, old[:90]); s = s.replace(old, new)
# 1. the engine block, replaced whole
i = s.index('/* TRACE KICK-FORGE-01: the kicks, rebuilt')
j = s.index('\nglobalThis.acidDrumModelHit=function(X){', i)
s = s[:i] + forge.rstrip('\n') + s[j:]
# 2. the hit knows the step length (the sustained kicks hold for most of a beat)
if 'acidKickHit({ctx,eng:this,id:MD,time,step,p,patch,out,get,PR,HV,rnd,keep,track,stepDur})' not in s:
    rep('acidKickHit({ctx,eng:this,id:MD,time,step,p,patch,out,get,PR,HV,rnd,keep,track})',
        'acidKickHit({ctx,eng:this,id:MD,time,step,p,patch,out,get,PR,HV,rnd,keep,track,stepDur})')
# 3. the list
if "{id:'hardtechno'" not in s:
    rep("    {id:'hardstyle',name:'HARDSTYLE',grp:'HARD',desc:'Distorted, tuned tail'},",
        "    {id:'hardtechno',name:'HARD TECHNO',grp:'HARD',desc:'Held square-driven tone for the beat, hard techno'},\n"
        "    {id:'rumble',name:'RUMBLE',grp:'HARD',desc:'Kick fused with its dark, driven rumble for the beat'},\n"
        "    {id:'harder',name:'HARDER',grp:'HARD',desc:'Bright punch into a driven tail, cut at the beat'},\n"
        "    {id:'hardstyle',name:'HARDSTYLE',grp:'HARD',desc:'Distorted, tuned tail'},")
open(P, 'w', encoding='utf-8').write(s)
print('synced', P)
