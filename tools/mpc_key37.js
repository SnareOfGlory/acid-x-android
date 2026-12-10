/* TRACE MPC-KEY37-01: the AKAI MPC Key 37 as ACID-X's controller (its Direct USB-MIDI, the MPC staying in standalone).
 * Set up on the MPC the way Akai's own guide does it (two MIDI tracks out to USB MIDI Port 1: keys on channel 1, pads on
 * channel 10 with the pad notes on the Chromatic C1 preset, Sync on for MIDI clock) and nothing needs learning:
 *   KEYS (any channel but 10): the selected TB line (303 or TB 2) at the pitch played (MIDI 36 = C2 as everywhere in ACID-X),
 *     velocity 100+ = accent, a key pressed while the previous one is held = slide. Loop playing + REC: they record into
 *     it. Loop stopped + REC: they PROGRAM it step by step like a TB-03 (each key writes the next step; pad REST leaves one
 *     empty, pad BACK goes back a step). Step programming works from any MIDI keyboard, not only the MPC.
 *   PADS (channel 10), by position, pad 1 = bottom left:      bank B (the MPC's PAD BANK B):
 *     13 FILL      14 STUTTER  15 SQUELCH  16 WASH                13-16 MUTE KICK / SNARE / HATS / CLAP
 *      9 BUILD     10 BREAK    11 DROP     12 STRIP               9 KEYS → 303   10 KEYS → TB 2   11 AUTO MOVES   12 BACK
 *      5 OPEN HAT   6 PLAY/STOP 7 REC       8 REST                1-8 LOOP P1-P8
 *      1 KICK       2 SNARE     3 CLAP      4 HAT
 *     Banks C and D repeat A and B. Chromatic C-2 pad notes work too (found by themselves from the notes that arrive).
 *   MIDI CLOCK (the MPC sends it with Sync on): ACID-X takes the MPC's tempo, starts (PLAY START = from the top, PLAY =
 *     from the MPC's song position) and stops with it, and every beat locks its grid to the MPC's beat. NUDGE moves
 *     ACID-X earlier or later in ms if it sits off on the speakers you use. SYNC OFF ignores the clock.
 *   MOD WHEEL = CUTOFF of the selected line; PITCH WHEEL = master filter sweep (as before); Q-Links and the touch strip:
 *     LEARN (channel-aware now, so the same CC number on the keys' and the pads' channel can do two different jobs).
 *   The MPC's aftertouch never reaches the app (Java drops it), its program changes never switch loops, and CC 7, 10 and 64
 *   (volume, pan, sustain, which MIDI tracks send by themselves) never get learned or auto-assigned. */
MIDI_PROFILES.push({id:'mpck37',name:'AKAI MPC Key 37',match:/mpc\s*-?\s*key\s*-?\s*37/i,noPC:true,mpc:true,
  map:{'1':'syn.cutoff'},
  toast:'MPC KEY 37 · KEYS PLAY THE ACID LINE · PLAY ON THE MPC STARTS ACID-X IN TIME',
  help:'Keys: write steps on the TB STEP screen, move the acid line while the loop plays, play the 303 when stopped. The MPC clock sets the tempo and starts/stops ACID-X. Mod wheel = CUTOFF. LEARN maps Q-Links and the touch strip. Pads on channel 10 are optional.'});
const MIDI_NOLEARN=cc=>cc===0||cc===32||cc===6||cc===38||cc===7||cc===10||cc===64||(cc>=96&&cc<=101)||cc>=120;
function midiCcLabel(k){if(k==null)return '—';const s=String(k),i=s.indexOf(':');return i<0?'CC '+s:'CC '+s.slice(i+1)+' · CH '+s.slice(0,i);}
function midiIsMpc(prof){return prof?prof.id==='mpck37':MX.profile==='mpck37';}
function lget(k,d){try{const v=localStorage.getItem(k);return v===null?d:v;}catch{return d;}}
function lput(k,v){try{localStorage.setItem(k,String(v));}catch{}}
MX.padNotes=lget('acidx.mpcPads','c1');MX.mon='';
const MSYNC={on:lget('acidx.midiSync','1')!=='0',nudge:Number(lget('acidx.midiNudge','0'))||0,spp:0,bpm:0,at:0,err:null,locked:false,fresh:false,prevBig:0};
const MPC_A=[{d:0},{d:1},{d:2},{d:3},{d:4},{fn:'play',l:'PLAY/STOP'},{fn:'rec',l:'REC'},{fn:'rest',l:'REST'},
  {mv:'BUILD'},{mv:'BREAK'},{mv:'DROP'},{mv:'STRIP'},{mv:'FILL'},{mv:'STUTTER'},{mv:'SQUELCH'},{mv:'WASH'}];
const MPC_B=[0,1,2,3,4,5,6,7].map(i=>({loop:i})).concat([{fn:'k303',l:'KEYS→303'},{fn:'ktb2',l:'KEYS→TB 2'},{fn:'auto',l:'AUTO MOVES'},{fn:'back',l:'BACK'},
  {mute:'kick'},{mute:'snare'},{mute:'hat'},{mute:'clap'}]);
function mpcLabel(a){return a.d!==undefined?DRUM_PADS[a.d].label:a.mv||a.l||(a.loop!==undefined?'LOOP P'+(a.loop+1):a.mute?'MUTE '+(DOCK_NAMES[a.mute]||a.mute).toUpperCase():'');}
function mpcPadOf(note){
  // Chromatic C1: banks A-D = notes 36-51 / 52-67 / 68-83 / 84-99. Chromatic C-2: 0-15 / 16-31 / 32-47 / 48-63.
  if(note<36&&MX.padNotes!=='c-2'){MX.padNotes='c-2';lput('acidx.mpcPads','c-2');}
  else if(note>=64&&MX.padNotes!=='c1'){MX.padNotes='c1';lput('acidx.mpcPads','c1');}
  const k=MX.padNotes==='c-2'?note:note-36;if(k<0||k>63)return null;
  const bank=Math.floor(k/16),pad=k%16;return {bank,pad,a:(bank%2?MPC_B:MPC_A)[pad]};
}
/* TRACE MPC-KEY37-02: what the MPC keys do, by situation (no pads or REC needed):
 *  - TB screen in STEP mode: each key writes the next step (velocity 100+ = accent, played legato = slide);
 *  - loop playing: hold a key and the acid lines follow it (transpose, C3 = MIDI 60 = as written); let go = back;
 *  - loop stopped: the key plays the 303 (or TB 2), as before. With REC on, recording / step programming as before. */
const MKEY={held:[],prev:null,stepHeld:new Set()};
/* TRACE ACID-OCT-01: which MIDI note is ACID-X's C2 (n 0, 65.4 Hz). The MPC names MIDI 60 "C3"; ACID-X's C3 is n 12, so
 * on the MPC MIDI 48 = C2: the note pressed has the same name in ACID-X and the Key 37's keys sit where acid lines live
 * (before: MIDI 36, which put every MPC key an octave above its name). Other keyboards keep MIDI 36. */
function midiKeyBase(){const pr=MIDI_PROFILES.find(x=>x.id===MX.profile);return midiIsMpc(pr)?48:36;}
function mpcKeyName(n){return ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][((n%12)+12)%12]+(Math.floor(n/12)-2);}
function mpcTranspose(){
  const r=APP.runtime,last=MKEY.held[MKEY.held.length-1];
  if(last==null){r.tbTr=MKEY.prev??0;MKEY.prev=null;MX.mon='KEYS RELEASED → ACID LINE AS WRITTEN'+(r.tbTr?' ('+(r.tbTr>0?'+':'')+r.tbTr+')':'');}
  else{if(MKEY.prev==null)MKEY.prev=r.tbTr||0;r.tbTr=clamp(last-60,-24,24);MX.mon='KEY '+mpcKeyName(last)+' → ACID LINE '+(r.tbTr>0?'+':'')+r.tbTr;}
  r.tbTrPending=null;if(typeof tbSync==='function')tbSync();midiUiSync();
}
function mpcKey(on,ch,note,vel){
  const r=APP.runtime;
  if(on&&KEYS.voice==='drums'){KEYS.voice='bass';keysSave();playSync();}
  if(!on){
    if(MKEY.stepHeld.delete(note))return;
    if(MKEY.held.includes(note)){MKEY.held=MKEY.held.filter(x=>x!==note);return mpcTranspose();}
    return midiNoteOff(ch,note);
  }
  if(TB.open&&TB.mode==='step'&&typeof NATIVE!=='undefined'&&NATIVE.stepWrite){
    const n=clamp(note-midiKeyBase(),-36,36),i=NATIVE.stepWrite(n,vel>=100,MKEY.stepHeld.size>0);MKEY.stepHeld.add(note);
    MX.mon='STEP '+(i+1)+' ← '+noteName(n)+(vel>=100?' ACCENT':'')+(MKEY.stepHeld.size>1?' · SLIDE INTO IT':'');midiUiSync();return;
  }
  if(r.isPlaying&&!KEYS.rec){MKEY.held=MKEY.held.filter(x=>x!==note);MKEY.held.push(note);return mpcTranspose();}
  return midiNoteOn(ch,note,vel);
}
function mpcNote(on,ch,note,vel){
  if(on){WIZ.keyAt=performance.now();WIZ.keyCh=ch+1;}
  if(ch!==9)return mpcKey(on,ch,note,vel);
  if(!on)return;const P=mpcPadOf(note);if(!P)return;
  MX.mon='PAD '+(P.bank?'ABCD'[P.bank]:'A')+(P.pad+1)+' (note '+note+') → '+mpcLabel(P.a);
  run(async()=>{await ensureAudio();mpcAct(P.a,vel);midiUiSync();})();
}
function mpcAct(a,vel){
  const r=APP.runtime;
  if(a.d!==undefined){const d=DRUM_PADS[a.d],v=Math.round(35+vel/127*65),rec=KEYS.rec&&r.isPlaying&&r.mode==='jam';KEYS.drumLane=d.t;drumHit(d,v,stabStartTime(),rec,APP.state.stab.snap&&r.isPlaying,false);playSync();return;}
  if(a.mv){moveTap(a.mv);return;}
  if(a.loop!==undefined){const i=a.loop;if(r.isPlaying&&r.mode==='jam'){r.pendingPattern=i;toast('P'+(i+1)+' ON THE NEXT BAR',1400);}else{APP.state.currentPattern=i;APP.state.chain=[i];APP.state.chainIndex=0;MSTEP.idx=0;toast('LOOP P'+(i+1),1200);}commit(false);updateGridUI?.();return;}
  if(a.mute){dockMS('mutes',a.mute);toast((DOCK_NAMES[a.mute]||a.mute).toUpperCase()+(r.isPlaying&&MOM.sync?' MUTE ON THE NEXT BAR':APP.state.mutes[a.mute]?' MUTED':' UNMUTED'),1400);return;}
  switch(a.fn){
    case 'play':if(r.isPlaying)stopTransport();else run(()=>startTransport('jam'))();return;
    case 'rec':KEYS.rec=!KEYS.rec;KEYS.lastIdx=null;MSTEP.idx=0;MSTEP.held.clear();if(KEYS.rec){playTakeStart();toast(r.isPlaying?'REC: PLAY KEYS AND PADS INTO THE LOOP':'STEP PROGRAMMING: EACH KEY WRITES THE NEXT STEP OF THE '+(KEYS.voice==='tb2'?'TB 2':'303')+' FROM STEP 1',3200);}else toast('REC OFF',1000);playSync();return;
    case 'rest':if(midiStepWriteOn())midiStepRest();else toast('REST: FOR STEP PROGRAMMING (STOPPED + REC)',1800);return;
    case 'back':if(midiStepWriteOn()){const len=midiStepLen();midiStepGo((midiStepCur()-1+len)%len);toast('STEP '+(MSTEP.idx+1)+'/'+len,1000);}return;
    case 'k303':case 'ktb2':KEYS.voice=a.fn==='k303'?'bass':'tb2';keysSave();playSync();MSTEP.idx=0;toast('KEYS PLAY THE '+(a.fn==='k303'?'303':'TB 2'),1400);return;
    case 'auto':moveAutoToggle();return;
  }
}
/* step programming: loop stopped + REC, keys write the selected TB line one step at a time */
const MSTEP={idx:0,held:new Map(),last:null};
function midiStepWriteOn(){return KEYS.rec&&!APP.runtime.isPlaying&&(KEYS.voice==='bass'||KEYS.voice==='tb2');}
function midiStepLen(){const p=APP.state.patterns[APP.state.currentPattern];return Math.max(1,(typeof patStepCount==='function'?patStepCount(p):p.stepCount)||16);}
function midiStepLane(){return KEYS.voice==='tb2'?'acid2':'bass';}
// one step cursor with N's TB STEP mode when it shows the same line (TRACE TB-STEP-01)
function midiStepCur(){return TB.open&&TB.mode==='step'&&tbL()===midiStepLane()?(TB.scur||0):MSTEP.idx;}
function midiStepGo(i,wrote){MSTEP.idx=i;if(tbL()===midiStepLane()){TB.scur=i;if(wrote!==undefined)TB.slast=wrote;}}
function midiStepNote(note,vel){
  const p=APP.state.patterns[APP.state.currentPattern],lane=midiStepLane(),len=midiStepLen(),i=midiStepCur()%len,n=clamp(note-midiKeyBase(),-36,36),a=vel>=100;
  const slide=MSTEP.held.size>0&&MSTEP.last!==null&&p[lane][MSTEP.last]?.on;if(slide)p[lane][MSTEP.last].s=true;   // legato = slide into this step
  p[lane][i]={...C.createEmptyStep(),on:true,n,a,gate:60};if(lane==='acid2')delete p.tbSig2;else delete p.tbSig;
  MSTEP.held.set(note,i);MSTEP.last=i;midiStepGo((i+1)%len,i);
  keyDown(0,{pointerId:'midi'+note,clientX:0,clientY:0,midiNote:note-midiKeyBase(),midiVel:vel},document.querySelector('.play-pad')||document.body);
  MX.mon='STEP '+(i+1)+' ← '+noteName(n)+(a?' ACCENT':'')+(slide?' · SLIDE INTO IT':'');
  toast('STEP '+(i+1)+'/'+len+' · '+noteName(n)+(a?' · ACCENT':'')+(slide?' · SLIDE FROM THE STEP BEFORE':''),1100);
  commit(false);updateGridUI?.();midiUiSync();
}
function midiStepRest(){
  const p=APP.state.patterns[APP.state.currentPattern],lane=midiStepLane(),len=midiStepLen(),i=midiStepCur()%len;
  p[lane][i]={...C.createEmptyStep()};if(lane==='acid2')delete p.tbSig2;else delete p.tbSig;MSTEP.last=null;midiStepGo((i+1)%len,null);
  toast('STEP '+(i+1)+'/'+len+' · REST',900);commit(false);updateGridUI?.();midiUiSync();
}
/* MIDI clock: tempo, start/stop, and the grid locked to the sender's beat */
function midiClockBpm(b){if(!(b>=30&&b<=400))return;b=Math.abs(b-Math.round(b))<.08?Math.round(b):Math.round(b*10)/10;MSYNC.bpm=b;
  if(Math.abs(b-APP.state.bpm)<.05)return;APP.state.bpm=clamp(b,50,300);const l=$('lcd-bpm');if(l)l.value=APP.state.bpm;engine.updateParams?.();midiUiSync();}
function midiClockTempo(periodMs){MSYNC.at=performance.now();if(MSYNC.on)midiClockBpm(60000/periodMs);}
function midiClockBeat(n,periodMs,ageMs){
  MSYNC.at=performance.now();if(!MSYNC.on)return;midiClockBpm(60000/periodMs);
  const r=APP.runtime,s=r.sched,ctx=engine.ctx;if(!r.isPlaying||!ctx||s.endAt!==null||r.starting)return;
  // the sender's beat n sounds now - age (+ ~4 ms of its own output); ours sounds output-latency after its schedule time
  const sp=secondsPer16th(),target=ctx.currentTime-ageMs/1000+.004-stabOutputDelay()+MSYNC.nudge/1000,ours=s.nextNoteTime+(n*4-s.tick)*sp;
  const err=ours-target,big=Math.abs(err)>.012;MSYNC.err=Math.round(err*1000);MSYNC.locked=Math.abs(err)<.006;
  // the phone's audio clock is only read in buffer-sized steps: one stray reading never jumps the grid. Right after a start,
  // two big errors in a row the same way, or a whole beat off: jump. Otherwise pull a third of the way, at most 6 ms a beat.
  if(Math.abs(err)>2*sp||(big&&(MSYNC.fresh||MSYNC.prevBig===Math.sign(err)))){s.nextNoteTime-=err;MSYNC.prevBig=0;}
  else{MSYNC.prevBig=big?Math.sign(err):0;if(Math.abs(err)>=.0015)s.nextNoteTime-=clamp(err,-.006,.006)*.35;}
  MSYNC.fresh=false;
  // pulled earlier than now: skip the steps that would only burst out late
  let guard=0;while(s.nextNoteTime<ctx.currentTime+.004&&guard++<64)advanceStep();
}
function midiTransport(st){
  const r=APP.runtime;
  if(st===0xFC){if(r.isPlaying)stopTransport();return;}
  if(!MSYNC.on){if(!r.isPlaying)run(()=>startTransport('jam'))();return;}
  const from=st===0xFB?MSYNC.spp:0;
  run(async()=>{if(r.isPlaying)stopTransport();await startTransport('jam');const s=r.sched,p=APP.state.patterns[APP.state.currentPattern];
    if(from){s.tick=from;s.patternTick=from%patternTicks(p);s.barCount=Math.floor(from/16);}MSYNC.fresh=true;MSYNC.prevBig=0;})();
}
function midiSyncState(){const live=performance.now()-MSYNC.at<1500;return !MSYNC.on?'SYNC OFF: ACID-X keeps its own tempo':!live?'SYNC ON · no MIDI clock yet (MPC: Sync on USB MIDI Port 1)':
  'CLOCK '+MSYNC.bpm+' BPM'+(APP.runtime.isPlaying&&MSYNC.err!==null?(MSYNC.locked?' · LOCKED':' · locking')+' ('+(MSYNC.err>0?'+':'')+MSYNC.err+' ms)':' · press PLAY on the MPC');}
function midiSyncToggle(){MSYNC.on=!MSYNC.on;lput('acidx.midiSync',MSYNC.on?'1':'0');toast(MSYNC.on?'MIDI SYNC ON: ACID-X FOLLOWS THE MPC CLOCK':'MIDI SYNC OFF',1800);midiSheetSync();}
function midiNudge(d){MSYNC.nudge=clamp(Math.round(MSYNC.nudge+d),-60,60);lput('acidx.midiNudge',MSYNC.nudge);toast('NUDGE '+(MSYNC.nudge>0?'+':'')+MSYNC.nudge+' MS'+(MSYNC.nudge?MSYNC.nudge>0?' (ACID-X LATER)':' (ACID-X EARLIER)':''),1200);midiSheetSync();}
function midiPadNotes(){MX.padNotes=MX.padNotes==='c-2'?'c1':'c-2';lput('acidx.mpcPads',MX.padNotes);midiSheetSync();}
const MPC_SETUP=['MPC SETUP (once, three settings)',
  '1. Menu › Preferences › MIDI / Sync › Output Ports: USB MIDI Port 1, Sync and Track on. Sync Send: MIDI Clock.',
  '2. Main › + New Track › MIDI. Set its MIDI Output Port to USB MIDI Port 1 (channel 1).',
  '3. Menu › Track View: set that track\'s monitor button to IN, so the keys always come through. Keep that track selected.',
  'Plug the MPC\'s USB into the phone. That\'s it: PLAY START on the MPC starts ACID-X in time.'];
const MPC_KEYS_HELP=['YOUR MPC KEYS',
  'TB screen in STEP: each key writes the next step. Hit hard = accent, play legato = slide.',
  'Loop playing: hold a key and the acid line follows it (C3 = as written). Let go = back.',
  'Loop stopped: the keys play the 303.'];
const MPC_PADS_SETUP='Optional drum pads: a second MIDI track on channel 10 (input MPC Pads, output USB MIDI Port 1), Pad Perform › BANK A › Custom › Edit Pad Note Map › Chromatic C1, and Menu › Preferences › Sequencer › Rec Arm Behaviour: Multi with both tracks armed.';
function midiMon(d){const st=d[0]??0,cmd=st&0xF0,ch=(st&15)+1;
  if(cmd===0x90&&d[2])return 'CH'+ch+' NOTE '+d[1]+' v'+d[2];if(cmd===0x80||cmd===0x90)return 'CH'+ch+' NOTE '+d[1]+' off';if(cmd===0xB0)return 'CH'+ch+' CC '+d[1]+' = '+d[2];
  if(cmd===0xE0)return 'CH'+ch+' PITCH WHEEL';if(cmd===0xC0)return 'CH'+ch+' PROGRAM '+(d[1]+1);if(st===0xFA)return 'START';if(st===0xFB)return 'CONTINUE';if(st===0xFC)return 'STOP';if(st===0xF2)return 'SONG POSITION '+(((d[2]??0)<<7)|(d[1]??0));return '';}
/* TRACE MPC-SETUP-01: what the MPC setup screen checks live (nothing on the MPC can be set from here: Akai gives no remote
 * access to its settings, so the screen asks for one setting at a time and turns green when it sees it working):
 * keys arriving (any note from the MPC), its clock (MSYNC.at), where the sound goes (window.__acidAudio, from
 * AudioRoute.java), and the two steps only you can confirm (hearing it through the MPC, saving the template). */
const WIZ={keyAt:0,keyCh:0,shown:false,heard:lget('acidx.mpcHeard','')==='1',saved:lget('acidx.mpcSetupDone','')==='1'};
function mpcConnected(){return (MX.names||[]).find(n=>/mpc/i.test(n))||'';}
function mpcSeenCheck(){
  if(!mpcConnected()||WIZ.shown||WIZ.saved||typeof NATIVE==='undefined'||!NATIVE.openSheet)return;
  WIZ.shown=true;setTimeout(()=>NATIVE.openSheet('mpcsetup'),600);
}
{const ap=midiAutoProfile;midiAutoProfile=function(){ap();mpcSeenCheck();};}
function mpcHeard(v){WIZ.heard=v;lput('acidx.mpcHeard',v?'1':'0');}
function mpcSaved(){WIZ.saved=true;lput('acidx.mpcSetupDone','1');toast('MPC SETUP DONE');}
async function mpcTestSound(){await ensureAudio();const t=engine.ctx.currentTime+.03;drumHit({t:'kick'},110,t);drumHit({t:'kick'},110,t+.43);
  if(!APP.runtime.isPlaying&&typeof tbAudition==='function')setTimeout(()=>tbAudition(0,true),200);}