"""SC-FORGE-01: syncs tools/sc_forge.js (the snares and claps) into web/acidx.html (re-runnable), routes every snare and
clap model it knows to it (RIM and SNAP keep their own voices), and lists the four snares and four claps measured from
his references."""
import os
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'web', 'acidx.html')
s = open(P, encoding='utf-8').read()
forge = open(os.path.join(ROOT, 'tools', 'sc_forge.js'), encoding='utf-8').read().rstrip('\n') + '\n'
def rep(old, new):
    global s
    n = s.count(old); assert n == 1, (n, old[:90]); s = s.replace(old, new)
# 1. the engine block, inserted once before the core (or replaced whole)
MARK = '/* ACID-X — song edition.'
if '/* TRACE SC-FORGE-01' in s:
    i = s.index('/* TRACE SC-FORGE-01'); j = s.index(MARK, i); s = s[:i] + forge + '\n' + s[j:]
else:
    rep(MARK, forge + '\n' + MARK)
# 2. dispatch: the new engine first for snares and claps
OLD = "else if(MD!=='classic'){end=acidDrumModelHit({ctx,type,MD,time,step,p,patch,out,bus,get,accent,PR,HV,rnd,shp,nz,track,keep,curves});}"
NEW = ("else if((type==='snare'||type==='clap')&&globalThis.acidSCHit&&ACID_SC_FORGE[type==='snare'?'SN':'CP'][MD]){end=acidSCHit({ctx,type,MD,time,step,p,out,get,accent,PR,HV,rnd,nz,track,keep});}\n"
       "        " + OLD)
if 'acidSCHit({ctx,type,MD' not in s:
    rep(OLD, NEW)
# 3. the lists
SN_OLD = "    {id:'crush',name:'CRUSH',desc:'Lo-fi crushed snare'}],"
SN_NEW = ("    {id:'crush',name:'CRUSH',desc:'Lo-fi crushed snare'},\n"
          "    {id:'slam',name:'SLAM',grp:'HARD',desc:'Clipped, thick body, noise held then cut'},\n"
          "    {id:'hard',name:'HARD',grp:'HARD',desc:'Crack, short body, bright held noise'},\n"
          "    {id:'punch',name:'PUNCH',grp:'HARD',desc:'Dark, low thump, short'},\n"
          "    {id:'thud',name:'THUD',grp:'HARD',desc:'Low knock, dark and short'}],")
if "{id:'slam'" not in s:
    rep(SN_OLD, SN_NEW)
CP_OLD = "    {id:'big',name:'BIG',desc:'Layered rave clap'}]"
CP_NEW = ("    {id:'big',name:'BIG',desc:'Layered rave clap'},\n"
          "    {id:'rave',name:'RAVE',grp:'HARD',desc:'Dense buzzing mids, cut short'},\n"
          "    {id:'hands',name:'HANDS',grp:'HARD',desc:'Four clear hands, natural tail'},\n"
          "    {id:'tight',name:'TIGHT',grp:'HARD',desc:'Quick hands, short'},\n"
          "    {id:'slap',name:'SLAP',grp:'HARD',desc:'Wide, dense, cut short'}]")
if "{id:'rave'" not in s:
    rep(CP_OLD, CP_NEW)
open(P, 'w', encoding='utf-8').write(s)
print('synced', P)
