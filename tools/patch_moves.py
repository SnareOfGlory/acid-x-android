"""web/acidx.html: phrase moves (TRACE MOVES-01). The eight macro pads become moves that know where the phrase is and
play themselves a different way each time: BUILD, BREAK, DROP, STRIP, FILL, STUTTER, SQUELCH, plus WASH as before.
AUTO plays them by itself at phrase ends."""
import os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'web', 'acidx.html')
s = open(P, encoding='utf-8').read()
if 'TRACE MOVES-01' in s: sys.exit('already patched')
def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:90])
    s = s.replace(old, new)

ENGINE = r"""/* TRACE MOVES-01: phrase moves. Each pad is a move that knows where the phrase is and plays itself a different way
 * every time (a version is picked at random, never the same one twice running):
 *  BUILD   rises from the next bar to the next 4-bar line, then lands a DROP there.
 *  BREAK   from the next bar until you tap BREAK or DROP (drop on the next bar) or BUILD (build, then drop).
 *  DROP    lands on the next bar: a gap, swell, echo or chop in the beat before, an impact on the 1, two bars of push.
 *  STRIP   peels the layers away and brings them back so everything returns on a 4-bar line.
 *  FILL    a fill at the end of this bar (or the next one if this bar is half gone).
 *  STUTTER chops one bar from the next beat.   SQUELCH bends the 303s for 2 or 4 bars.   WASH is the plain toggle.
 * Tap a running move again to stop it. AUTO plays moves by itself at phrase ends.
 * Moves skip or add hits in scheduleStep (moveLane) and own the master HPF, shelves and gate while they run;
 * when a move ends those go back to neutral, so the mix comes back exactly as it was. The kick bank is left alone. */
const MACROS=['BUILD','BREAK','DROP','STRIP','FILL','STUTTER','SQUELCH','WASH'];
const MOVE_FL={
  BUILD:[['rush','SNARE RUSH'],['kroll','KICK ROLL'],['climb','ACID CLIMB'],['press','PRESSURE']],
  BREAK:[['half','HALF-TIME'],['dive','FILTER DIVE'],['acid','ACID ONLY'],['under','UNDERWATER'],['space','SPACE OUT']],
  DROP:[['slam','SLAM'],['swell','SWELL'],['double','DOUBLE'],['cut','CUT']],
  STRIP:[['peel','PEEL'],['bottom','BOTTOM OUT'],['solo','SOLO 303'],['shuffle','SHUFFLE']],
  FILL:[['roll','SNARE ROLL'],['kstut','KICK STUTTER'],['tom','TOM RUN'],['spray','HAT SPRAY'],['gap','GAP'],['run','303 RUN'],['claps','CLAP TRAIN']],
  STUTTER:[['stair','STAIRS'],['trip','TRIPLETS'],['chop','CHOP'],['slow','SLOWDOWN']],
  SQUELCH:[['rise','RISE'],['wob','WOBBLE'],['yelp','YELP'],['oct','OCTAVES']]};
const MV={cur:null,next:null,land:null,last:{},auto:false,nodes:[],force:{}};
function mvHold(p,t){if(typeof p.cancelAndHoldAtTime==='function')p.cancelAndHoldAtTime(t);else{const v=p.value;p.cancelScheduledValues(t);p.setValueAtTime(v,t);}}
function mvRamp(p,t,v,tau=.012){if(p)p.setTargetAtTime(v,t,Math.max(.001,tau));}
function mvPick(name){const L=MOVE_FL[name],want=MV.force[name];if(want){const f=L.find(x=>x[0]===want);if(f)return f;}let i=Math.floor(Math.random()*L.length)%L.length;if(L.length>1&&L[i][0]===MV.last[name])i=(i+1+Math.floor(Math.random()*(L.length-1)))%L.length;MV.last[name]=L[i][0];return L[i];}
function mvNow(){return APP.runtime.sched.tick;}
function mvBarsLeft(){const m=MV.cur;if(!m||m.end==null)return null;return Math.max(1,Math.ceil((m.end-mvNow())/16));}
function moveTap(name,quiet){
  if(name==='WASH'){setMacroActive(APP.runtime.macro.active==='WASH'?null:'WASH');macroUiSync();return;}
  const r=APP.runtime;if(!r.isPlaying||!engine.ctx){if(!quiet)toast('PRESS PLAY, THEN TAP A MOVE');return;}
  const k=mvNow(),bt=k%16,nextBar=bt===0?k:k-bt+16,landBar=Math.ceil((k+4)/16)*16,cur=MV.cur;
  let msg='';
  if(cur&&cur.name===name&&name!=='DROP'){
    if(name==='BREAK'){MV.land={at:landBar,fl:mvPick('DROP')};msg='DROP · '+MV.land.fl[1]+' ON THE NEXT BAR';}
    else{MV.next=null;if(name==='BUILD')MV.land=null;cur.end=k;msg=name+' OFF';}
  }else if(name==='DROP'){
    const at=cur&&cur.name==='BUILD'&&MV.land&&MV.land.at<=landBar?MV.land.at:landBar;MV.land={at,fl:mvPick('DROP')};MV.next=null;msg='DROP · '+MV.land.fl[1]+(at-k<=16?' ON THE NEXT BAR':' IN '+Math.ceil((at-k)/16)+' BARS');
  }else{
    const fl=mvPick(name);let at=nextBar;
    if(name==='FILL')at=bt<8?k-bt:nextBar;
    if(name==='STUTTER')at=Math.ceil(k/4)*4;
    if(MV.land&&name!=='FILL')MV.land=null;   // a new move replaces a planned drop; a fill plays into it
    msg=name+' · '+fl[1]+(name==='FILL'||at===k?'':name==='STUTTER'?' · NEXT BEAT':' · NEXT BAR');
    if(name==='FILL'&&at<=k){const tn=engine.ctx.currentTime+.03;MV.next=null;if(MV.cur)mvEnd(k,tn);mvStart({name,fl},k,tn);}
    else MV.next={name,fl,at};
  }
  if(!quiet)toast(msg);macroUiSync();
}
function macroUiSync(){const q=MV.next?MV.next.name:MV.land?'DROP':null;
  document.querySelectorAll('[data-macro]').forEach(b=>{const nm=b.dataset.macro;b.classList.toggle('active',nm==='WASH'?APP.runtime.macro.active==='WASH':!!(MV.cur&&MV.cur.name===nm));b.classList.toggle('queued',nm===q);});
  $('btn-macro-sync')?.classList.toggle('active',MV.auto);$('pd-macro-sync')?.classList.toggle('active',MV.auto);}
function moveAutoToggle(){MV.auto=!MV.auto;toast(MV.auto?'AUTO MOVES ON: FILLS, BUILDS, BREAKS AND DROPS AT PHRASE ENDS':'AUTO MOVES OFF');macroUiSync();}
// ---- sound helpers ----
function mvTrack(...nodes){MV.nodes.push(...nodes);}
function mvReset(t,keepFx){const n=engine.nodes;if(!engine.ctx||!n.masterHPF)return;
  for(const p of [n.masterHPF.frequency,n.macroLowShelf.gain,n.macroHighShelf.gain,n.masterGate.gain])mvHold(p,t);
  mvRamp(n.masterHPF.frequency,t,20,.02);mvRamp(n.macroLowShelf.gain,t,0,.05);mvRamp(n.macroHighShelf.gain,t,0,.05);n.masterGate.gain.setValueAtTime(1,t+.001);
  if(!keepFx)engine.fxHold('move',null,t);
  for(const g of MV.nodes){try{mvHold(g.gain,t);g.gain.setTargetAtTime(0,t,.015);}catch(e){}}MV.nodes=[];}
function mvGap(t0,t1){const g=engine.nodes.masterGate.gain;mvHold(g,t0);g.setValueAtTime(1,t0);g.linearRampToValueAtTime(.0001,t0+.008);g.setValueAtTime(.0001,t1-.004);g.linearRampToValueAtTime(1,t1);}
function mvGate(t0,segs,t1){const g=engine.nodes.masterGate.gain;mvHold(g,t0);let v=1;g.setValueAtTime(1,t0);
  for(const [t,on] of segs){const to=on?1:.0001;if(to===v)continue;g.setValueAtTime(v,t);g.linearRampToValueAtTime(to,t+.003);v=to;}
  g.setValueAtTime(v,t1);g.linearRampToValueAtTime(1,t1+.003);}
function mvRiser(t0,t1,level,top){const c=engine.ctx,n=engine.nodes;if(t1-t0<.2)return;
  const src=c.createBufferSource();src.buffer=engine.getNoiseBuffer();src.loop=true;const bp=c.createBiquadFilter();bp.type='bandpass';bp.Q.value=1.6;
  const g=c.createGain(),vs=c.createGain();vs.gain.value=.4;src.connect(bp);bp.connect(g);g.connect(n.macroHighShelf);g.connect(vs);vs.connect(n.reverb);
  bp.frequency.setValueAtTime(260,t0);bp.frequency.exponentialRampToValueAtTime(top||9000,t1);
  g.gain.setValueAtTime(0,t0);g.gain.linearRampToValueAtTime(.02,t0+.05);g.gain.exponentialRampToValueAtTime(level,Math.max(t0+.08,t1-.01));g.gain.linearRampToValueAtTime(0,t1+.006);
  src.start(t0);src.stop(t1+.05);src.onended=()=>{for(const x of [src,bp,g,vs])try{x.disconnect();}catch(e){}};mvTrack(g);}
function mvSwell(t0,t1){const c=engine.ctx,n=engine.nodes;const src=c.createBufferSource();src.buffer=engine.getNoiseBuffer();src.loop=true;
  const lp=c.createBiquadFilter();lp.type='lowpass';lp.Q.value=.7;const g=c.createGain(),vs=c.createGain();vs.gain.value=.7;
  src.connect(lp);lp.connect(g);g.connect(n.master);g.connect(vs);vs.connect(n.reverb);
  lp.frequency.setValueAtTime(500,t0);lp.frequency.exponentialRampToValueAtTime(12000,t1);g.gain.setValueAtTime(.0005,t0);g.gain.exponentialRampToValueAtTime(.16,t1-.004);g.gain.linearRampToValueAtTime(0,t1);
  src.start(t0);src.stop(t1+.03);src.onended=()=>{for(const x of [src,lp,g,vs])try{x.disconnect();}catch(e){}};}
function mvImpact(t,o){const c=engine.ctx,n=engine.nodes;if(!c)return;
  if(o.crash){const src=c.createBufferSource();src.buffer=engine.getNoiseBuffer();src.loop=true;const hp=c.createBiquadFilter();hp.type='highpass';hp.frequency.value=2800;
    const g=c.createGain(),vs=c.createGain();vs.gain.value=.55;src.connect(hp);hp.connect(g);g.connect(n.master);g.connect(vs);vs.connect(n.reverb);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(o.crash,t+.003);g.gain.setTargetAtTime(0,t+.012,.42);src.start(t);src.stop(t+2.6);src.onended=()=>{for(const x of [src,hp,g,vs])try{x.disconnect();}catch(e){}};}
  if(o.sub){const os=c.createOscillator();os.type='sine';const g=c.createGain();os.connect(g);g.connect(n.master);
    os.frequency.setValueAtTime(52,t);os.frequency.exponentialRampToValueAtTime(33,t+.7);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(o.sub,t+.008);g.gain.setTargetAtTime(0,t+.06,.3);
    os.start(t);os.stop(t+1.9);os.onended=()=>{try{os.disconnect();g.disconnect();}catch(e){}};}}
function mvDrum(t,when,vel,dur,cx,l){engine.triggerDrum(t,{...createEmptyStep(),on:true,a:vel>.92,l:{vel:Math.round(clamp(vel,0,1)*100),...(l||{})}},when,(cx.params&&cx.params.drm)||APP.state.params.drm,dur,cx.kickId||APP.state.kickBank.active,cx.refs||null);}
function mvSyn(params,key,d){const s=params[key]||APP.state.params[key];if(!s)return params;
  return {...params,[key]:{...s,cutoff:clamp(s.cutoff+(d.cutoff||0),0,100),res:d.res!=null?clamp(Math.max(s.res,d.res),0,100):s.res,env:clamp(s.env+(d.env||0),0,100),decay:d.decay!=null?d.decay:s.decay,accent:d.accent!=null?Math.max(s.accent,d.accent):s.accent}};}
// ---- starting and ending ----
function mvStart(it,tick,time){
  const S=secondsPer16th(),n=engine.nodes,bar=Math.floor(tick/16),bt=tick%16,to4=(4-bar%4)||4;
  if(time==null)time=engine.ctx.currentTime+.02;
  const name=it.name,fl=it.fl[0];let end=null;
  if(name==='BUILD')end=tick+16*(it.bars||to4);
  else if(name==='BREAK')end=it.bars?tick+16*it.bars:null;
  else if(name==='STRIP')end=tick+16*(to4+4);
  else if(name==='FILL')end=tick-bt+16;
  else if(name==='STUTTER')end=tick+16;
  else if(name==='SQUELCH')end=tick+16*(it.bars||(Math.random()<.5?2:4));
  else if(name==='DROP')end=tick+32;
  const m=MV.cur={name,fl,label:it.fl[1],t0:tick-(name==='FILL'?bt:0),end,auto:!!it.auto,then:it.then||null,lastN:{}};
  const tEnd=end!=null?time+(end-tick)*S:null,hpf=n.masterHPF.frequency,lo=n.macroLowShelf.gain,hi=n.macroHighShelf.gain;
  if(name==='BUILD'){
    MV.land=MV.land&&MV.land.at===end?MV.land:{at:end,fl:mvPick('DROP')};
    const top={rush:300,kroll:240,climb:140,press:560}[fl];mvHold(hpf,time);hpf.setValueAtTime(20,time);hpf.exponentialRampToValueAtTime(top,tEnd-.02);
    mvHold(hi,time);hi.setValueAtTime(hi.value,time);hi.linearRampToValueAtTime(fl==='press'?6:4,tEnd-.02);
    if(fl!=='climb')mvRiser(time,tEnd-4*S,fl==='press'?.42:.3,fl==='kroll'?6000:9500);
  }else if(name==='BREAK'){
    if(fl==='half')mvRamp(hpf,time,110,.08);
    if(fl==='dive'){mvHold(hpf,time);hpf.setValueAtTime(20,time);hpf.exponentialRampToValueAtTime(650,time+16*S);mvRamp(hi,time,-6,.2);engine.fxHold('move',{sendD:.7,fb:.55},time);engine.fxHold('move',null,time+4*S);}
    if(fl==='acid')engine.fxHold('move',{sendD:.42,sendR:.5,fb:.6},time);
    if(fl==='under'){mvRamp(hi,time,-16,.15);mvRamp(lo,time,4,.15);mvRamp(hpf,time,28,.1);}
    if(fl==='space'){engine.fxHold('move',{sendR:.72,sendD:.34,fb:.68},time);mvRamp(hpf,time,60,.1);}
  }else if(name==='STRIP'){
    const L={peel:['hat','clap','snare','acid2'],bottom:['kick','bass','clap'],solo:['hat','clap','snare','kick','acid2'],shuffle:['hat','clap','snare','acid2','kick'].sort(()=>Math.random()-.5)}[fl];
    m.order=L;const len=end-tick,half=Math.max(8,Math.floor(len/2/4)*4);m.out={};m.back={};
    L.forEach((t,i)=>{m.out[t]=fl==='solo'?Math.min(12,i*3):Math.floor(i*half/L.length/4)*4;m.back[t]=t==='kick'||fl==='solo'?len:half+Math.floor((L.length-1-i)*(len-half)/L.length/4)*4;});
  }else if(name==='STUTTER'){
    const seg=[],sl=(a,b,on)=>seg.push([time+a*S,on],[time+b*S,!on]);
    if(fl==='stair'){[2,1,.5,.25].forEach((d,k)=>{for(let x=k*4;x<k*4+4-1e-9;x+=d){seg.push([time+x*S,true],[time+(x+d*.55)*S,false]);}});}
    if(fl==='trip'){const d=4/3;for(let x=0;x<16-1e-9;x+=d)seg.push([time+x*S,true],[time+(x+d*.5)*S,false]);}
    if(fl==='chop'){for(let x=0;x<16;x++)seg.push([time+x*S,x%4===0||Math.random()<.62]);}
    if(fl!=='slow'){seg.sort((a,b)=>a[0]-b[0]);mvGate(time,seg,tEnd);}
  }else if(name==='DROP'){
    mvHold(lo,time);lo.setValueAtTime(4.5,time);lo.linearRampToValueAtTime(0,tEnd);
  }
  if(!it.auto&&name!=='FILL'&&name!=='DROP')setTimeout(macroUiSync,Math.max(0,(time-engine.ctx.currentTime)*1000));
  macroUiSync();
}
function mvEnd(tick,time){const m=MV.cur;if(!m)return;MV.cur=null;
  mvReset(time);
  if(m.name==='STRIP'&&m.order.includes('kick'))mvImpact(time,{crash:.14});
  if(m.name==='FILL'&&m.fl==='gap')mvImpact(time,{crash:.16});
  if(m.then==='build'&&!MV.next&&!MV.land)mvStart({name:'BUILD',fl:mvPick('BUILD'),auto:m.auto},tick,time);
  macroUiSync();}
function mvPreLand(L,time){const S=secondsPer16th(),t1=time+4*S,f=L.fl[0];
  if(f==='slam')mvGap(time,t1);
  if(f==='swell'){mvSwell(time,t1);engine.fxHold('move',{sendR:.6},time);}
  if(f==='double'){engine.fxHold('move',{sendD:.85,fb:.56},time+2*S);}
  if(f==='cut'){const seg=[];for(let x=0;x<8;x++)seg.push([time+x*S/2,x%2===0]);mvGate(time,seg,t1);}}
function mvLand(L,tick,time){const S=secondsPer16th(),f=L.fl[0];
  if(MV.cur)mvEnd(tick,time);else mvReset(time);
  mvStart({name:'DROP',fl:L.fl,auto:L.auto},tick,time);
  mvImpact(time,{crash:f==='double'?0:.2,sub:f==='swell'?0:.3});
  if(f==='double'){mvDrum('kick',time+S,.9,S,{});}
}
function moveTick(tick,time){
  const r=APP.runtime;if(!engine.ctx||!engine.nodes.masterHPF)return;
  if(MV.land&&tick===MV.land.at-4)mvPreLand(MV.land,time);
  if(MV.land&&tick>=MV.land.at){const L=MV.land;MV.land=null;mvLand(L,tick,time);}
  if(MV.cur&&MV.cur.end!=null&&tick>=MV.cur.end)mvEnd(tick,time);
  if(tick%16===0&&MV.auto&&!MV.cur&&!MV.next&&!MV.land)moveAuto(tick);
  if(MV.next&&tick>=MV.next.at){const it=MV.next;MV.next=null;if(MV.cur)mvEnd(tick,time);mvStart(it,tick,time);}
  const m=MV.cur;if(!m)return;const S=secondsPer16th(),pos=tick-m.t0,L=m.end!=null?m.end-m.t0:0,p=L?pos/L:0;
  if(m.name==='BUILD'&&m.fl==='climb'&&tick%4===0)engine.fxHold('move',{sendD:.12+.5*p,fb:.4+.4*p},time);
  if(m.name==='FILL'&&m.fl==='gap'&&tick%16===12)mvGap(time,time+4*S-.002);
}
function moveAuto(tick){const b=tick/16,R=Math.random(),go=(name,o)=>{MV.next={name,fl:mvPick(name),at:tick,auto:true,...(o||{})};};
  if(b<4)return;
  if(b%32===16&&R<.3)return go('BREAK',{bars:4,then:'build'});
  if(b%16===12&&R<.4)return go('BUILD');
  if(b%16===8&&R<.16)return go('STRIP');
  if(b%8===4&&R<.2)return go('SQUELCH',{bars:2});
  if(b%8===7){if(R<.5)return go('FILL');if(R<.6)return go('STUTTER');}
}
function moveStop(){MV.cur=MV.next=MV.land=null;if(engine.ctx&&engine.nodes.masterHPF)mvReset(engine.ctx.currentTime);macroUiSync();}
// ---- what a move does to each hit (called per lane in scheduleStep; null = play it as written) ----
function moveLane(t,step,idx,tick,time,cx){
  const m=MV.cur;if(!m)return null;
  const S=cx.stepDur,pos=tick-m.t0,bt=tick%16,on=!!(step&&step.on&&!step.rest),A=t==='bass'||t==='acid2',sy=t==='bass'?'syn':'syn2';
  const L=m.end!=null?m.end-m.t0:0,p=L?Math.min(1,pos/L):0,left=m.end!=null?m.end-tick:99,SKIP={skip:true},f=m.fl;
  if(A&&on)m.lastN[t]=step.n;
  switch(m.name){
    case 'BUILD':{
      if(A){const o={params:mvSyn(cx.params,sy,f==='climb'?{cutoff:40*p,res:80+15*p,env:25*p}:{cutoff:24*p})};
        if(f==='climb'&&on){const st={...step};if(left<=16)st.a=true;if(left<=8)st.n=clamp(st.n+12,-36,36);o.step=st;}return o;}
      if(f==='rush'){
        if(t==='snare'||(t==='clap'&&left<=16)){const v=.32+.62*p;if(left<=4){mvDrum(t,time,v,S/2,cx);mvDrum(t,time+S/2,v+.04,S/2,cx);}else{const q=p<.25?4:p<.5?2:1;if(pos%q===0)mvDrum(t,time,v,S,cx);}return SKIP;}
        if(t==='clap')return SKIP;if(t==='kick'&&left<=4)return SKIP;if(t==='hat'&&p>.5&&bt%2)return SKIP;return null;}
      if(f==='kroll'){
        if(t==='kick'){if(left<=4){mvDrum('kick',time,.82+.18*p,S/2,cx);mvDrum('kick',time+S/2,.8,S/2,cx);return SKIP;}if(p>=.75){mvDrum('kick',time,.8+.2*p,S,cx);return SKIP;}if(p>=.5){if(bt%2===0)mvDrum('kick',time,.85,S,cx);return SKIP;}return null;}
        if((t==='snare'||t==='clap')&&p>=.5)return SKIP;return null;}
      if(f==='climb'){if(t==='snare'||t==='clap'||t==='kick'&&left<=4)return SKIP;return null;}
      if(f==='press'){if(t==='snare'&&bt%2===0&&!on){mvDrum('snare',time,.3+.5*p,S,cx);return SKIP;}if(t==='kick'&&left<=2)return SKIP;return null;}
      return null;}
    case 'BREAK':{
      if(f==='half'){if(t==='kick')return bt===0?null:SKIP;if(t==='snare'||t==='clap'){if(bt===8){mvDrum(t,time,.9,S,cx);}return SKIP;}if(t==='hat')return bt%2?SKIP:on?{step:{...step,l:{...(step.l||{}),vel:70}}}:null;return null;}
      if(f==='dive'){if(t==='kick'||t==='snare'||t==='clap')return SKIP;return null;}
      if(f==='acid'){if(t==='hat'){if(bt%4===2)mvDrum('hat',time,.45,S,cx,{decay:70});return SKIP;}if(!A)return SKIP;return on?{params:mvSyn(cx.params,sy,{res:85})}:null;}
      if(f==='under'){if(t==='snare'||t==='clap'||t==='hat')return SKIP;if(t==='kick')return bt%8===0?null:SKIP;return null;}
      if(f==='space'){if(t==='kick'||t==='snare'||t==='clap')return SKIP;if(t==='hat')return on?{step:{...step,l:{...(step.l||{}),vel:60}}}:null;if(A&&on)return {step:{...step,s:true,gate:90}};return null;}
      return null;}
    case 'DROP':{
      if(A){const o={params:mvSyn(cx.params,sy,{cutoff:18*(1-p)})};if(on&&pos<16&&bt%4===0)o.step={...step,a:true};return o;}
      if(t==='kick'&&pos===0)return {step:{...(on?step:createEmptyStep()),on:true,a:true}};
      return null;}
    case 'STRIP':{
      const o=m.out[t];if(o==null)return f==='solo'&&A?{params:mvSyn(cx.params,sy,{cutoff:-22*Math.sin(Math.PI*Math.min(1,p*1.6))})}:null;
      return pos>=o&&pos<m.back[t]?SKIP:null;}
    case 'FILL':{
      if(f==='roll'){if(t==='snare'&&bt>=8){const v=.45+.5*(bt-8)/8;if(bt>=14){mvDrum('snare',time,v,S/2,cx);mvDrum('snare',time+S/2,v+.03,S/2,cx);}else if(bt>=12||bt%2===0)mvDrum('snare',time,v,S,cx);return SKIP;}if(t==='clap'&&bt>=8)return SKIP;return null;}
      if(f==='kstut'){if(t==='kick'&&bt>=12){mvDrum('kick',time,.7+.08*(bt-12),S,cx);if(bt===15)mvDrum('kick',time+S/2,.95,S/2,cx);return SKIP;}if((t==='snare'||t==='clap')&&bt>=12)return SKIP;return null;}
      if(f==='tom'){if(t==='kick'&&bt>=8){if(bt%2===0)mvDrum('kick',time,.85,S,cx,{pt:[2,-1,-4,-8][(bt-8)/2],decay:28});return SKIP;}if((t==='snare'||t==='clap')&&bt>=8)return SKIP;return null;}
      if(f==='spray'){if(t==='hat'&&bt>=12){for(let k=0;k<2;k++)mvDrum('hat',time+k*S/2,.3+.6*Math.abs(Math.sin((bt*2+k)*.9)),S/2,cx,bt===14&&k===0?{decay:85}:null);return SKIP;}return null;}
      if(f==='gap')return null;
      if(f==='run'){if(A&&bt>=12){const nn=(on?step.n:m.lastN[t]??0)+(bt>=14?12:0),st={...createEmptyStep(),on:true,n:clamp(nn,-36,36),a:true,gate:40},sp=cx.params[sy]||APP.state.params[sy];
        for(let k=0;k<2;k++){if(t==='bass')engine.trigger303(st,time+k*S/2,sp,S/2);else engine.trigger303b(st,time+k*S/2,sp,S/2);}return SKIP;}return null;}
      if(f==='claps'){if(t==='clap'&&bt>=12){mvDrum('clap',time,.6+.13*(bt-12),S,cx);return SKIP;}if(t==='snare'&&bt>=12){if(bt===15)mvDrum('snare',time,.95,S,cx);return SKIP;}return null;}
      return null;}
    case 'STUTTER':{
      if(f!=='slow')return null;const beat=Math.floor(pos/4);
      if(A&&on)return {step:{...step,n:clamp(step.n+[0,-2,-5,-12][Math.min(3,beat)],-36,36)}};
      if(t==='kick')return bt%4===0?null:SKIP;if(t==='hat')return SKIP;if(t==='snare'||t==='clap')return bt===8?null:SKIP;return null;}
    case 'SQUELCH':{
      if(!A)return null;
      if(f==='rise')return {params:mvSyn(cx.params,sy,{cutoff:45*p,res:86,env:18})};
      if(f==='wob')return {params:mvSyn(cx.params,sy,{cutoff:28*Math.sin(Math.PI*2*pos/4),res:80})};
      if(f==='yelp')return {params:mvSyn(cx.params,sy,{env:30,res:92,decay:22,accent:90}),step:on&&idx%2===0?{...step,a:true,s:true}:undefined};
      if(f==='oct')return on&&(idx*7+3)%4===0?{step:{...step,n:clamp(step.n+12,-36,36),a:true},params:mvSyn(cx.params,sy,{res:84})}:{params:mvSyn(cx.params,sy,{res:84})};
      return null;}
  }
  return null;
}
"""

# the move engine replaces the plain macro list
rep("const MACROS=['BUILD','BREAK','DROP','WASH','STUTTER','RUMBLE','SQUELCH','STRIP'];\n", ENGINE)
# taps go to the moves (WASH stays the plain toggle)
rep("function toggleMacro(name){const next=APP.runtime.macro.active===name?null:name;",
    "function toggleMacro(name){if(MACROS.includes(name))return moveTap(name);const next=APP.runtime.macro.active===name?null:name;")
rep("$('btn-macro-sync').onclick=()=>{APP.runtime.macroSync=!APP.runtime.macroSync;$('btn-macro-sync').classList.toggle('active',APP.runtime.macroSync);};",
    "$('btn-macro-sync').onclick=moveAutoToggle;")
rep('<span>PERFORMANCE MACROS</span><button class="btn mini" id="btn-macro-sync">BAR SYNC</button>',
    '<span>PHRASE MOVES</span><button class="btn mini" id="btn-macro-sync" title="Plays moves by itself at phrase ends">AUTO</button>')
# the dock's FX tab
rep("const sync=button('BAR SYNC',()=>{$('btn-macro-sync')?.click();syncDock();},'mini');sync.id='pd-macro-sync';",
    "const sync=button('AUTO',()=>{moveAutoToggle();syncDock();},'mini');sync.id='pd-macro-sync';sync.title='Plays moves by itself at phrase ends';")
rep("const ml=textNode('div','Macros','pd-label');", "const ml=textNode('div','Moves: every tap plays it a new way · tap again to stop','pd-label');")
rep("dockSeg([['macros','MACROS'],['grid','BEAT GRID']]", "dockSeg([['macros','MOVES'],['grid','BEAT GRID']]")
rep("$('pd-macro-sync')?.classList.toggle('active',!!APP.runtime.macroSync);dock.querySelectorAll('[data-macro]').forEach(b=>b.classList.toggle('active',APP.runtime.macro?.active===b.dataset.macro));",
    "macroUiSync();")
# the scheduler: moves run on every tick, and touch each lane's hit
rep("  const mutes=r.mode==='song'?Object.fromEntries(TRACKS.map(t=>[t,false])):computeEffectiveMutes(),pos=r.mode==='song'?C.songPosition(APP.state.song,r.song.startTick+tick):null;",
    "  moveTick(tick,time);\n  const mutes=r.mode==='song'?Object.fromEntries(TRACKS.map(t=>[t,false])):computeEffectiveMutes(),pos=r.mode==='song'?C.songPosition(APP.state.song,r.song.startTick+tick):null;")
rep("    currentIndices[t]=idx;\n    if(!step?.on||step.rest){",
    "    currentIndices[t]=idx;\n    if(MV.cur){const mo=moveLane(t,step,idx,tick,time,{params,kickId,refs,stepDur});if(mo){if(mo.skip)continue;if(mo.step)step=mo.step;if(mo.params)params=mo.params;}}\n    if(!step?.on||step.rest){")
rep("r.random()>(r.macro.active==='DROP'?1:step.p))continue;", "r.random()>(r.macro.active==='DROP'||MV.cur&&MV.cur.name==='DROP'?1:step.p))continue;")
rep("function stopTransport(){\n  const r=APP.runtime;r.isPlaying=false;", "function stopTransport(){\n  const r=APP.runtime;r.isPlaying=false;moveStop();")
open(P, 'w', encoding='utf-8').write(s)
print('patched')
