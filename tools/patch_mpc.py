"""MPC-KEY37-01: the AKAI MPC Key 37 as ACID-X's controller (tools/mpc_key37.js) wired into web/acidx.html: its profile,
pad and key routing, step programming, MIDI clock follow, channel-aware LEARN and the MIDI screen. Re-runnable: the
chunk is replaced whole on a second run."""
import os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'web', 'acidx.html')
s = open(P, encoding='utf-8').read()
chunk = open(os.path.join(ROOT, 'tools', 'mpc_key37.js'), encoding='utf-8').read().rstrip('\n')
def rep(old, new):
    global s
    n = s.count(old); assert n == 1, (n, old[:100]); s = s.replace(old, new)
START = '/* TRACE MPC-KEY37-01: the AKAI MPC Key 37'
if START in s:                                   # re-run: swap the chunk
    i = s.index(START); j = s.index('\n/* END MPC-KEY37-01 */', i)
    s = s[:i] + chunk + s[j:]
    open(P, 'w', encoding='utf-8').write(s); print('re-synced', P); sys.exit()
# 1. the chunk, right after the profiles
anchor = re.search(r"\nfunction midiAutoProfile\(\)\{[^\n]*\n", s).group(0)
rep(anchor, anchor + chunk + '\n/* END MPC-KEY37-01 */\n')
# 2. a profile's own load message
rep("function midiUseProfile(pr,auto){MX.map={...pr.map};MX.auto=false;MX.profile=pr.id;MX.learn=null;midiSave();midiSheetSync();\n  toast(",
    "function midiUseProfile(pr,auto){MX.map={...pr.map};MX.auto=false;MX.profile=pr.id;MX.learn=null;midiSave();midiSheetSync();\n  if(pr.toast){toast('MIDI: '+pr.name.toUpperCase()+(auto?' FOUND':' MAP ON')+' · '+pr.toast,5000);return;}\n  toast(")
# 3. midiIn: monitor, transport + clock, channel-aware learn, MPC routing
rep("  const d=message.data||[],st=d[0]??0,cmd=st&0xF0,ch=st&15,d1=d[1]??0,d2=d[2]??0;MX.last=performance.now();",
    "  const d=message.data||[],st=d[0]??0,cmd=st&0xF0,ch=st&15,d1=d[1]??0,d2=d[2]??0;MX.last=performance.now();{const m=midiMon(d);if(m)MX.mon=m;}")
rep("  if(st===0xFA||st===0xFB){if(!APP.runtime.isPlaying)run(()=>startTransport('jam'))();return;}\n  if(st===0xFC){if(APP.runtime.isPlaying)stopTransport();return;}\n  if(st>=0xF0)return;",
    "  if(st===0xFA||st===0xFB||st===0xFC){midiTransport(st);return;}\n  if(st===0xF2){MSYNC.spp=(d2<<7)|d1;return;}\n  if(st>=0xF0)return;")
rep("    if(MX.learn){if(d1===0||d1===32||d1===6||d1>=120)return;for(const k of Object.keys(MX.map))if(MX.map[k]===MX.learn)delete MX.map[k];MX.map[cc]=MX.learn;const t=MIDI_TARGETS.find(x=>x.id===MX.learn);toast('MIDI: CC '+d1+' → '+(t?.label||MX.learn),2200);",
    "    const key=(ch+1)+':'+d1;\n    if(MX.learn){if(MIDI_NOLEARN(d1))return;for(const k of Object.keys(MX.map))if(MX.map[k]===MX.learn||k===key||k===cc)delete MX.map[k];MX.map[key]=MX.learn;const t=MIDI_TARGETS.find(x=>x.id===MX.learn);toast('MIDI: CC '+d1+' (CH '+(ch+1)+') → '+(t?.label||MX.learn),2200);")
rep("    let id=MX.map[cc];\n    if(!id&&MX.auto&&midiSheetOpen()&&d1!==0&&d1!==32&&d1<120){const used=new Set(Object.values(MX.map));const nt=MIDI_TARGETS.find(x=>!used.has(x.id));if(nt){MX.map[cc]=nt.id;",
    "    let id=MX.map[key]??MX.map[cc];\n    if(!id&&MX.auto&&midiSheetOpen()&&!MIDI_NOLEARN(d1)){const used=new Set(Object.values(MX.map));const nt=MIDI_TARGETS.find(x=>!used.has(x.id));if(nt){MX.map[key]=nt.id;")
rep("  if(cmd===0x90&&d2>0)return midiNoteOn(ch,d1,d2);\n  if(cmd===0x80||(cmd===0x90&&d2===0))return midiNoteOff(ch,d1);",
    "  if((cmd===0x90||cmd===0x80)&&midiIsMpc(prof))return mpcNote(cmd===0x90&&d2>0,ch,d1,d2);\n  if(cmd===0x90&&d2>0)return midiNoteOn(ch,d1,d2);\n  if(cmd===0x80||(cmd===0x90&&d2===0))return midiNoteOff(ch,d1);")
# 4. step programming from any MIDI keyboard (stopped + REC)
rep("function midiNoteOn(ch,note,vel){\n  run(async()=>{await ensureAudio();\n    const drums=ch===9||KEYS.voice==='drums';",
    "function midiNoteOn(ch,note,vel){\n  run(async()=>{await ensureAudio();\n    const drums=ch===9||KEYS.voice==='drums';\n    if(!drums&&midiStepWriteOn())return midiStepNote(note,vel);")
rep("function midiNoteOff(ch,note){if(ch===9||KEYS.voice==='drums')return;keyUp({pointerId:'midi'+note});}",
    "function midiNoteOff(ch,note){if(ch===9||KEYS.voice==='drums')return;MSTEP.held.delete(note);keyUp({pointerId:'midi'+note});}")
# 5. the page's MIDI screen: the MPC map, sync, nudge, pad notes, the last message, the pad layout and the MPC setup
rep("  row.append(xd,au,rs);",
    "  const mk=button(MX.profile==='mpck37'?'MPC KEY 37 MAP ✓':'USE MPC KEY 37 MAP',()=>midiUseProfile(MIDI_PROFILES.find(x=>x.id==='mpck37')),'mini'+(MX.profile==='mpck37'?' active':''));mk.title='Keys = 303, pads = drums / transport / moves, follows the MPC clock';\n"
    "  row.append(xd,mk,au,rs);")
rep("  box.append(head,stat,row,note,list,info);m.append(box);",
    "  const mon=textNode('p','LAST MESSAGE: '+(MX.mon||'— (play a key, a pad or move a knob)'),'midi-note');box.append(head,stat,row);\n"
    "  if(MX.profile==='mpck37'){const r2=document.createElement('div');r2.className='midi-row';\n"
    "    r2.append(button(MSYNC.on?'SYNC ON':'SYNC OFF',midiSyncToggle,'mini'+(MSYNC.on?' active':'')),button('NUDGE −',()=>midiNudge(-2),'mini'),button((MSYNC.nudge>0?'+':'')+MSYNC.nudge+' ms',()=>{MSYNC.nudge=0;midiNudge(0);},'mini'),button('NUDGE +',()=>midiNudge(2),'mini'),\n"
    "      button('PAD NOTES: '+(MX.padNotes==='c-2'?'CHROMATIC C-2':'CHROMATIC C1'),midiPadNotes,'mini'));\n"
    "    const lay=[12,8,4,0].map(r=>[0,1,2,3].map(c=>mpcLabel(MPC_A[r+c])).join(' · ')).join('  /  ');\n"
    "    box.append(r2,textNode('p',midiSyncState(),'midi-stat'),textNode('p','PADS (bank A, top row first): '+lay+'. Bank B: P1-P8 · KEYS→303 · KEYS→TB 2 · AUTO MOVES · BACK · MUTE KICK / SNARE / HATS / CLAP.','midi-note'),textNode('p',MPC_SETUP.join(' '),'midi-note'));}\n"
    "  box.append(mon,note,list,info);m.append(box);")
rep("    r.append(textNode('span',t.label,'midi-tl'),textNode('span',cc===null?'—':'CC '+cc,'midi-cc'+(cc===null?' none':'')),",
    "    r.append(textNode('span',t.label,'midi-tl'),textNode('span',midiCcLabel(cc),'midi-cc'+(cc===null?' none':'')),")
assert 'TRACE MPC-KEY37-01' in s
open(P, 'w', encoding='utf-8').write(s)
print('patched', P)
