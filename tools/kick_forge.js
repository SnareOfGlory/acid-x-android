/* TRACE KICK-FORGE-01: the kicks, rebuilt the DRUM-FORGE X way (the kick types of the MPC plugin).
 * Layered kicks: one sine whose pitch drops onto the note inside 15-25 ms (no rubber band), split into
 *   WEIGHT  the clean low body: the sine through a soft saturator plus a phase-locked 2nd harmonic, on its own envelope
 *   PUNCH   the same sine driven through a shaper and kept between ~100 Hz and ~3 kHz: the knock, faded out fast
 *   TAIL    none (the DnB kicks are dry), a small room (DEEP, HOUSE) or a ducked techno rumble (TECHNO, INDUSTRIAL)
 *   then a mud cut at 320 Hz, a presence shelf and a soft clip.
 * Hard kicks (HARDSTYLE, RAWSTYLE, GABBER, HARDCORE): a 909-style body pushed through EQ -> distortion twice into a
 *   tuned tail, with a clean sub under it.
 * No noise burst, no click layer, no attack faster than 1 ms, and every envelope lands on exactly 0 before its
 * oscillator stops: the hit is the pitch drop and the knock, nothing ticks.
 * Knobs: TUNE = pitch in semitones from the kick's own note, DECAY = length, TONE = knock brightness,
 *   PUNCH = knock level (hard kicks: how hard the tail is driven), TRANS = how far the pitch drops (the attack). */
(()=>{
const L=(f0,a1,t1,a2,t2,subT,subP,sub2,subSat,sh,pDrive,pHP,pLP,pLvl,pT,pP,tail,tLvl,mud,pres,clip)=>({f0,a1,t1,a2,t2,subT,subP,sub2,subSat,sh,pDrive,pHP,pLP,pLvl,pT,pP,tail,tLvl,mud,pres,clip});
const H=(f0,sweep,sweepT,tailLen,fadeT,g1,pre1Hz,pre1Q,pre1Db,g2,pre2Hz,pre2Q,pre2Db,hardClip,lpHz,midHz,midDb,subLvl,bend)=>({hard:1,f0,sweep,sweepT,tailLen,fadeT,g1,pre1Hz,pre1Q,pre1Db,g2,pre2Hz,pre2Q,pre2Db,hardClip,lpHz,midHz,midDb,subLvl,bend});
// pitch: f0 (1 + a1 e^(-t/t1) + a2 e^(-t/t2)), t in ms. weight: exp(-(t/subT)^subP). punch: exp(-(t/pT)^pP).
const K={
  //            f0     a1  t1   a2  t2  subT  subP sub2 subSat shaper  pDrv pHP  pLP  pLvl pT    pP   tail     tLvl  mud  pres clip
  classic:   L(47.1,  3.6, 4,  .50, 10, .260, 1.5, .12, 1.3, 'round',  2.4, 100, 1800, .80, .070, 1.3, 'dry',    0,   -2,   0,  1.4),
  dnbpunch:  L(55,    4.5, 3,  .40,  8, .125, 2.6, .30, 2.2, 'clip',   6,   110, 2200, 1.0, .085, 1.4, 'dry',    0,   -1.5, 1,  2.5),
  dnbheavy:  L(49,    4.0, 3.5,.45,  9, .150, 2.6, .30, 2.0, 'thud',   9,   100, 2000, .95, .100, 1.4, 'dry',    0,   -1,  .5,  2.2),
  roller:    L(46.2,  3.4, 4,  .40,  9, .170, 2.4, .30, 1.8, 'round',  8,    95, 1800, .90, .090, 1.4, 'dry',    0,    0,   0,  2.0),
  neuro:     L(51.9,  5.0, 3,  .40,  8, .125, 2.5, .15, 2.0, 'hard',   3.4, 130, 2400, .90, .080, 1.3, 'dry',    0,   -2,  1.5, 2.4),
  '909':     L(52,    3.0, 6,  .50, 12, .200, 1.8, .15, 1.6, 'round',  4,   120, 2000, .75, .060, 1.3, 'dry',    0,  -2.5, 1,  1.8),
  '808':     L(43.65, 2.0, 5,  .20, 12, .500, 1.3, .15, 1.8, 'round',  3,   100, 1800, .45, .050, 1.2, 'dry',    0,   -2,   0,  1.3),
  deep:      L(46.2,  3.2, 4.5,.45, 10, .220, 2.0, .18, 1.0, 'round',  4,   110, 2200, .60, .070, 1.4, 'room',  .25,  -3,   1,  1.2),
  house:     L(49,    3.0, 5,  .45, 10, .190, 1.6, .10, 1.2, 'round',  3,   110, 1800, .45, .060, 1.3, 'room',  .20,  -3,   1,  1.2),
  techno:    L(49,    3.5, 4,  .45, 10, .150, 2.2, .10, 1.6, 'thud',   8,   120, 2000, .80, .060, 1.3, 'rumble',.20,  -3,  1.5, 2.0),
  industrial:L(46.2,  4.0, 4,  .50, 10, .170, 2.2, 0,   3.0, 'hard',   3,   140, 2200, .80, .090, 1.4, 'rumble',.20,  -2,  .5,  2.2),
  hardpunch: L(51.9,  6.0, 5,  .55, 11, .220, 2.5, 0,   2.0, 'clip',  14,   160, 2400, .80, .200, 1.6, 'dry',    0,    0,   3,  3.0),
  //            f0    sweep sweepT tail fade  g1  pre1 Q   dB  g2  pre2  Q   dB  hard  lp    mid   dB   sub  bend
  hardstyle: H(55,    7,     9,   .30, .06,  6, 200, .8,  6,  5,  900, 1.2, 5,  0,  7500, 2500, 2.0, .55, -1),
  rawstyle:  H(51.9,  8,     8,   .32, .05, 12, 350, 1,   8, 10, 1400, 2,   7, .6,  9000, 3200, 3.0, .45, -2),
  gabber:    H(55,    6,    11,   .26, .07, 30, 180, .7,  4,  4,  700, .9,  3,  1,  6000, 1800, 1.0, .50,  0),
  hardcore:  H(49,    9,     8,   .22, .05, 22, 260, 1,   6,  8, 1100, 1.6, 6, .8,  8000, 2800, 2.5, .50, -.5)
};
// level of each kick, measured at the default knobs: every kick hits as loud as the old CLASSIC (RMS of its first 100 ms)
const KG={classic:0.575,dnbpunch:0.562,dnbheavy:0.569,roller:0.543,neuro:0.569,'909':0.562,'808':0.537,deep:0.589,house:0.61,techno:0.562,industrial:0.519,hardpunch:0.507,hardstyle:0.537,rawstyle:0.569,gabber:0.582,hardcore:0.556};
const OLD={dist:'hardpunch',rumble:'techno',hard:'hardpunch'};          // the kicks before KICK-FORGE-01
globalThis.ACID_KICK_FORGE={K,KG,OLD};
const clampN=(x,a,b)=>Math.max(a,Math.min(b,x));
const curves=new Map();
const curve=(key,fn,n=1025)=>{let c=curves.get(key);if(!c){c=new Float32Array(n);for(let i=0;i<n;i++)c[i]=fn(i/(n-1)*2-1);curves.set(key,c);}return c;};
const punchFn=(sh,d)=>sh==='round'?x=>Math.tanh(d*x):sh==='thud'?x=>Math.tanh(d*(x+.35))-Math.tanh(d*.35):sh==='hard'?x=>{let q=.25*d*x;q-=Math.floor(q);return Math.sin(2*Math.PI*q);}:x=>clampN(d*x,-1,1);
// exp(-(t/T)^p) sampled until it is 1e-4, the last point exactly 0
const shapeEnv=(T,p,n,cap)=>{const end=Math.min(cap,T*Math.pow(9.21,1/p)),c=new Float32Array(n);for(let i=0;i<n;i++){const t=i/(n-1)*end;c[i]=Math.exp(-Math.pow(t/T,p));}c[n-1]=0;return [c,end];};
const fCurveL=(m,tr,mul)=>{const key='L'+[m.f0,m.a1,m.t1,m.a2,m.t2,tr.toFixed(2),mul].join('|');let c=curves.get(key);if(!c){c=new Float32Array(181);for(let i=0;i<181;i++){const tm=i*.5;c[i]=mul*m.f0*(1+m.a1*tr*Math.exp(-tm/m.t1)+m.a2*Math.exp(-tm/m.t2));}c[180]=mul*m.f0;curves.set(key,c);}return c;};
const fH=(m,t,tl,tr)=>{const tm=t*1000;return m.f0*(1+(m.sweep-1)*tr*Math.exp(-tm/m.sweepT)+.08*Math.exp(-tm/(m.sweepT*3)))*Math.pow(2,m.bend*Math.min(1,t/tl)/12);};

// The kick's persistent tails: one small room and one rumble per audio context, fed by every hit of a kick that has one.
function makeIR(ctx,kind){
  const sr=ctx.sampleRate,len=Math.round(sr*(kind==='room'?.4:1.25)),b=ctx.createBuffer(1,len,sr),d=b.getChannelData(0);
  let s=0x9E3779B9|0;const rnd=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296*2-1;};
  if(kind==='room'){
    const ms=[11.3,17.9,23.7,31.1,41.3,53.9],gn=[.7,-.6,.5,-.42,.35,-.3];
    for(let i=0;i<6;i++)d[Math.round(ms[i]*sr/1000)]+=gn[i]*.6;
    const t0=Math.round(.008*sr);for(let i=t0;i<len;i++){const t=(i-t0)/sr;d[i]+=rnd()*.09*Math.min(1,t/.01)*Math.exp(-6.91*t/.22);}
  }else{
    const t0=Math.round(.03*sr),k=Math.exp(-6.91/(1.2*sr)),r=.02*sr;let env=1;for(let i=t0;i<len;i++){const n=i-t0;d[i]=rnd()*(n<r?n/r:1)*env;env*=k;}
    // scale so a ~50 Hz tone comes out at about the level it went in (the rumble's drive is set against that); for a noise
    // response the average gain is the square root of its energy (0.78: measured at 42-66 Hz on this very response)
    let e=0;for(let i=0;i<len;i++)e+=d[i]*d[i];const g=Math.sqrt(e)*.78;
    for(let i=0;i<len;i++)d[i]/=g;
  }
  return b;
}
function tail(eng,kind){
  const ctx=eng.ctx;if(!eng._kickTails||eng._kickTails.ctx!==ctx)eng._kickTails={ctx};
  const T=eng._kickTails;if(T[kind])return T[kind];
  const dest=eng.nodes?.strips?.kick?.input||eng.nodes?.busDrum||ctx.destination;
  const input=ctx.createGain(),conv=ctx.createConvolver();conv.normalize=false;conv.buffer=makeIR(ctx,kind);input.connect(conv);
  const bq=(type,f,q)=>{const b=ctx.createBiquadFilter();b.type=type;b.frequency.value=f;b.Q.value=q;return b;};
  let b;
  if(kind==='room'){const hp=bq('highpass',150,.707),lp=bq('lowpass',5000,.707);conv.connect(hp);hp.connect(lp);lp.connect(dest);b={input};}
  else{
    const l1=bq('lowpass',125,.6),l2=bq('lowpass',125,.9),ws=ctx.createWaveShaper(),hp=bq('highpass',36,.707),duck=ctx.createGain(),out=ctx.createGain();
    ws.curve=curve('rumble5',x=>Math.tanh(5*3*x)/Math.tanh(5));const pre=ctx.createGain();pre.gain.value=1/3;
    conv.connect(l1);l1.connect(l2);l2.connect(pre);pre.connect(ws);ws.connect(hp);hp.connect(duck);duck.connect(out);out.connect(dest);duck.gain.value=0;
    b={input,duck,out};
  }
  T[kind]=b;return b;
}
// the rumble's duck: out of the way at each hit, back in over ~150 ms (as DRUM-FORGE X: 1 - e^-(t/75ms)^2)
const RISE=(()=>{const c=new Float32Array(64);for(let i=0;i<64;i++){const t=i/63*.3;c[i]=1-Math.exp(-Math.pow(t/.075,2));}return c;})();

/* One kick hit into `out` (the hit's own gain, which the next kick fades out). Returns the time the hit has ended. */
globalThis.acidKickHit=function(X){
  const {ctx,eng,id,time,step,patch,p,out,get,PR,HV,rnd,keep,track}=X;
  const m=K[id]||K.classic,k=patch||p.kick,sr=ctx.sampleRate;
  const tune=get('tune',k.tune),dec=get('decay',k.decay),punch=get('punch',k.punch),trans=get('trans',k.trans),tone=get('tone',k.tone??70),drv=patch?patch.drive:40;
  const st=clampN(((tune??30)-30)*.25,-8,10),P=Math.pow(2,st/12)*PR,cents=1200*Math.log2(P)+(rnd(.0017)-1)*1700;
  const lenMul=step.len>1?Math.pow(Math.min(step.len,4),.6):1,D=Math.min(3,Math.pow(2,((dec??50)-50)/40)*lenMul);
  const k1=clampN((punch??60)/60,0,1.67),tr=Math.round((.5+(trans??50)/100)*(.85+.15*HV)*50)/50,acc=step.a?1.12:1;
  const T=(tone??70)-70;                                    // TONE 70 (the default) = the kick as designed
  const node=(f)=>{const n=f();keep.push(n);return n;};
  const gain=v=>node(()=>{const g=ctx.createGain();g.gain.value=v;return g;});
  const bq=(type,f,q,db)=>node(()=>{const b=ctx.createBiquadFilter();b.type=type;b.frequency.value=Math.min(sr*.45,f);b.Q.value=q;if(db!==undefined)b.gain.value=db;return b;});
  const shaper=(c,os)=>node(()=>{const w=ctx.createWaveShaper();w.curve=c;w.oversample=os||'none';return w;});
  const osc=()=>{const o=ctx.createOscillator();o.type='sine';o.detune.value=cents;return o;};
  const LV=(patch?patch.gain:1)*.9*(KG[id]||1),hp=bq('highpass',patch?Math.max(18,patch.hp):24,.7),lvl=gain(LV*acc*rnd(.02));hp.connect(lvl);lvl.connect(out);
  let end;
  if(!m.hard){
    // ---- layered: weight + punch from one pitch-dropping sine
    const o=osc(),o2=m.sub2>0?osc():null;
    o.frequency.setValueCurveAtTime(fCurveL(m,tr,1),time,.09);if(o2)o2.frequency.setValueCurveAtTime(fCurveL(m,tr,2),time,.09);
    const [we,wEnd]=shapeEnv(m.subT*D,m.subP,256,4),[pe,pEnd]=shapeEnv(m.pT*D,m.pP,128,2);
    const wsum=gain(1/(1+.6*m.sub2)),wsat=shaper(curve('ws'+m.subSat,x=>Math.tanh(m.subSat*x)/Math.tanh(m.subSat)));o.connect(wsat);wsat.connect(wsum);
    if(o2){const g2=gain(m.sub2/(1+.6*m.sub2));o2.connect(g2);g2.connect(wsum);}
    const wenv=gain(0);wenv.gain.setValueCurveAtTime(we,time,wEnd);wsum.connect(wenv);
    const fP=Math.sqrt(P),psh=shaper(curve('p'+m.sh+m.pDrive,punchFn(m.sh,m.pDrive)),'2x'),h1=bq('highpass',m.pHP*fP,.6),h2=bq('highpass',m.pHP*fP,.9),lpf=clampN(m.pLP*Math.pow(2,T/30),400,7000),lp=bq('lowpass',lpf,.707),lp2=bq('lowpass',lpf*1.3,.6);
    const penv=gain(0),pl=m.pLvl*k1*(.6+.4*HV)*(step.a?1.15:1);penv.gain.setValueCurveAtTime(pe.map(v=>v*pl),time,pEnd);
    o.connect(psh);psh.connect(h1);h1.connect(h2);h2.connect(lp);lp.connect(lp2);lp2.connect(penv);
    // finish: 1 ms fade-in, mud cut, presence, soft clip (input headroom x3)
    const fade=gain(0);fade.gain.setValueAtTime(0,time);fade.gain.linearRampToValueAtTime(1,time+.0015);wenv.connect(fade);penv.connect(fade);
    const mud=bq('peaking',320,1.2,m.mud),pres=bq('highshelf',4000,.707,m.pres+T/10),cg=Math.round(m.clip*(.5+drv/80)*20)/20,pre=gain(1/3);
    const clip=shaper(curve('c'+cg.toFixed(2),x=>Math.tanh(cg*3*x)/Math.tanh(cg)),'2x'),top=bq('lowpass',clampN(5000*Math.pow(2,T/30),2500,12000),.6);
    fade.connect(mud);mud.connect(pres);pres.connect(pre);pre.connect(clip);clip.connect(top);top.connect(hp);
    end=time+Math.max(wEnd,pEnd)+.01;
    for(const x of o2?[o,o2]:[o]){x.start(time);x.stop(end);track(x);}
  }else{
    // ---- hard: body -> EQ -> drive -> EQ -> drive (+ hard clip) -> low-pass -> presence, clean sub under it
    const tl=m.tailLen*D,fd=m.fadeT*Math.sqrt(D),kp=Math.round((.25+.75*k1)*(.85+.15*HV)*20)/20;
    const o=osc(),n1=121,c1=new Float32Array(n1),n2=96,c2=new Float32Array(n2),tEnd=tl+5*fd;
    for(let i=0;i<n1;i++)c1[i]=fH(m,i*.0005,tl,tr);
    for(let i=0;i<n2;i++)c2[i]=fH(m,.0605+i/(n2-1)*(tEnd-.0605),tl,tr);
    o.frequency.setValueCurveAtTime(c1,time,.06);o.frequency.setValueCurveAtTime(c2,time+.0605,tEnd-.0605);
    const env=gain(0),ec=new Float32Array(48);for(let i=0;i<48;i++)ec[i]=Math.exp(-3.4539*(i/47*5*fd)/fd);ec[47]=0;
    env.gain.setValueAtTime(0,time);env.gain.linearRampToValueAtTime(1,time+.001);env.gain.setValueAtTime(1,time+tl);env.gain.setValueCurveAtTime(ec,time+tl+.0001,5*fd);
    const vg=gain(.6+.4*HV),e1=bq('peaking',m.pre1Hz*P,m.pre1Q,m.pre1Db),p1=gain(1/3),s1=shaper(curve('h1'+(m.g1*kp).toFixed(2),x=>Math.tanh(m.g1*kp*3*x+.15)-Math.tanh(.15)),'2x');
    const e2=bq('peaking',m.pre2Hz*Math.sqrt(P),m.pre2Q,m.pre2Db),p2=gain(1/3),s2=shaper(curve('h2'+(m.g2*kp).toFixed(2)+'|'+m.hardClip,x=>{const t=Math.tanh(m.g2*kp*3*x);return (1-m.hardClip)*t+m.hardClip*clampN(1.6*t,-1,1);}),'2x');
    const lp=bq('lowpass',clampN(m.lpHz*Math.pow(2,T/30),2000,14000),.707),mid=bq('peaking',m.midHz,.9,m.midDb+T/15),bodyG=gain(.6);
    o.connect(env);env.connect(vg);vg.connect(e1);e1.connect(p1);p1.connect(s1);s1.connect(e2);e2.connect(p2);p2.connect(s2);s2.connect(lp);lp.connect(mid);mid.connect(bodyG);bodyG.connect(hp);
    const sl=bq('lowpass',90,.707),senv=gain(0);senv.gain.setValueAtTime(0,time);senv.gain.linearRampToValueAtTime(m.subLvl,time+.001);senv.gain.setValueAtTime(m.subLvl,time+tl);
    senv.gain.setValueCurveAtTime(ec.map(v=>v*m.subLvl),time+tl+.0001,5*fd);o.connect(sl);sl.connect(senv);senv.connect(hp);
    end=time+tEnd+.01;o.start(time);o.stop(end);track(o);
  }
  // ---- the tail: the hit (after its fade-out gain) feeds the kick's room or rumble
  if(m.tail==='room'||m.tail==='rumble'){
    // the room is linear (send = its level); the rumble is driven, so it gets the hit at full scale and its level is set after the drive
    const b=tail(eng,m.tail),send=gain(b.duck?1/LV:m.tLvl);out.connect(send);send.connect(b.input);
    if(b.duck){try{const d=b.duck.gain;if(typeof d.cancelAndHoldAtTime==='function')d.cancelAndHoldAtTime(time);else d.cancelScheduledValues(time);
      d.setTargetAtTime(0,time,.004);d.setValueCurveAtTime(RISE,time+.03,.3);b.out.gain.setTargetAtTime(m.tLvl*LV,time,.05);}catch(e){}}
  }
  return end;
};
})();
