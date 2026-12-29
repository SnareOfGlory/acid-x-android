/* TRACE KICK-FORGE-01: the kicks, rebuilt the DRUM-FORGE X way (the kick types of the MPC plugin).
 * KICK-FORGE-03 (build 20): 13 kicks re-voiced so no two sound alike (note, length, pitch sweep, knock and drive spread
 *   apart; measured with a log-mel + envelope + pitch-path distance, closest pair 1.20 -> 2.35), levels kept as before.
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
 *   PUNCH = knock level (hard kicks: how hard the tail is driven), TRANS = how far the pitch drops (the attack).
 * KICK-PUNCH-01 (build 40): he heard no punch or bass without turning DRIVE all the way up. The ORIGINAL kicks went through
 *   a softened home voicing (punch x.75, knock 30 darker, 60 Hz low cut on a 55-70 Hz note, gain .6): it keeps its pitch
 *   (the 55-82 Hz weight he liked) but plays at full punch, a 35 Hz cut and gain .8. CLASSIC, 909 and 808 were almost a
 *   pure sine (90-400 Hz 15-18 dB under the sub, the band small speakers play); their 2nd harmonic, saturation, knock and
 *   pitch drop are up: CLASSIC knock -21 -> -15 dB, harmonics -18 -> -11 dB, attack -47 -> -25 dB. */
(()=>{
const L=(f0,a1,t1,a2,t2,subT,subP,sub2,subSat,sh,pDrive,pHP,pLP,pLvl,pT,pP,tail,tLvl,mud,pres,clip)=>({f0,a1,t1,a2,t2,subT,subP,sub2,subSat,sh,pDrive,pHP,pLP,pLvl,pT,pP,tail,tLvl,mud,pres,clip});
const H=(f0,sweep,sweepT,tailLen,fadeT,g1,pre1Hz,pre1Q,pre1Db,g2,pre2Hz,pre2Q,pre2Db,hardClip,lpHz,midHz,midDb,subLvl,bend)=>({hard:1,f0,sweep,sweepT,tailLen,fadeT,g1,pre1Hz,pre1Q,pre1Db,g2,pre2Hz,pre2Q,pre2Db,hardClip,lpHz,midHz,midDb,subLvl,bend});
// pitch: f0 (1 + a1 e^(-t/t1) + a2 e^(-t/t2)), t in ms. weight: exp(-(t/subT)^subP). punch: exp(-(t/pT)^pP).
const K={
  //            f0     a1  t1   a2  t2  subT  subP sub2 subSat shaper  pDrv pHP  pLP  pLvl pT    pP   tail     tLvl  mud  pres clip
  classic:   L(47.1,  5.0, 6,  .50, 12, .260, 1.5, .55, 3.0, 'round',  7,   120, 3400,1.35, .075, 1.3, 'dry',    0,   -2,   1.5,1.7),
  dnbpunch:  L(61.7,  5.0, 2,  .35,  6, .090, 2.4, .25, 2.4, 'clip',   7,   140, 3500,1.05, .060, 1.4, 'dry',    0,   -1.5, 2,  2.6),
  dnbheavy:  L(46.2,  3.6, 4,  .45, 10, .200, 2.2, .45, 3.0, 'thud',  10,    90, 1400, .90, .110, 1.4, 'dry',    0,   -1, -.5,  2.4),
  roller:    L(43.65, 3.0, 5,  .35, 10, .380, 2.2, .40, 2.2, 'thud',   5,    90, 1500, .65, .070, 1.4, 'dry',    0,    0,  -1,  1.8),
  neuro:     L(55,    5.5, 2.5,.40,  7, .110, 2.5, .15, 2.0, 'hard',   6,   300, 5000,1.00, .070, 1.2, 'dry',    0,   -2,   3,  2.4),
  '909':     L(52,    3.8,10,  .60, 20, .180, 1.6, .30, 2.2, 'round',  6,   160, 4200,1.10, .050, 1.2, 'dry',    0,  -2.5, 3,  1.9),
  '808':     L(43.65, 3.0, 6,  .25, 12, .500, 1.3, .45, 3.0, 'round',  5,   110, 2800, .95, .060, 1.2, 'dry',    0,   -2,   1,  1.5),
  deep:      L(41.2,  2.6, 5,  .40, 12, .320, 1.8, .15, 1.0, 'round',  3,   110, 1600, .25, .050, 1.4, 'room',  .35,  -3,  -2,  1.1),
  house:     L(55,    2.2, 4,  .35,  8, .150, 1.8, .10, 1.3, 'round',  3,   120, 2200, .55, .040, 1.3, 'room',  .20,  -3,   1,  1.3),
  techno:    L(51.9,  3.5, 3,  .40,  8, .100, 2.4, .10, 1.5, 'thud',   7,   140, 2600, .85, .045, 1.3, 'rumble',.24,  -3,  1.5, 2.0),
  hardpunch: L(51.9,  6.0, 5,  .55, 11, .220, 2.5, 0,   2.0, 'clip',  14,   160, 2400, .80, .200, 1.6, 'dry',    0,    0,   3,  3.0),
  //            f0    sweep sweepT tail fade  g1  pre1 Q   dB  g2  pre2  Q   dB  hard  lp    mid   dB   sub  bend
  hardstyle: H(49,    6,    12,   .13, .03, 30, 180, .8,  6, 24, 1800, 1.2, 6, .65,11000, 2600, 4.0, .45,  0),
  rawstyle:  H(46.25, 2,     8,  1.3, .02, 12, 140, .8,  6,  1, 2600, 1.0, 3,  0, 15000, 1100, 2.0, .50,  0),
  industrial:H(45,    6,    80, 1.18, .015, 8,  95, .9,  9,  4, 2000,  .7, 6, .3,  6000,  300, 4.0, .30,  0),
  rawscreech:H(46.25, 2,     8,  1.3, .02, 14, 140, .8,  6,  1, 3200, 1.0, 3,  0, 16000, 1200, 2.0, .50,  0),
  fakedrop:  H(49,    2,     8,  1.3, .02, 12, 150, .8,  5,  1, 3000, 1.0, 3,  0, 15000, 1000, 2.0, .50,  0),
  gabber:    H(49,   10,    12,   .26, .12, 40, 180, .7,  4,  6,  600, .9,  3,  1,  3800, 1200, 1.0, .55,  0),
  hardcore:  H(61.7,  9,     5,   .14, .04, 22, 260, 1,   6,  8, 1100, 1.6, 6, .8,  8000, 2800, 2.5, .45, -.5)
};
// level of each kick, measured at the default knobs: every kick hits as loud as the old CLASSIC (RMS of its first 100 ms)
const KG={rawscreech:0.471,fakedrop:0.482,hardtechno:0.55,rumble:0.375,harder:1.3,classic:0.575,dnbpunch:0.744,dnbheavy:0.561,roller:0.514,neuro:0.673,'909':0.589,'808':0.537,deep:0.581,house:0.626,techno:0.653,industrial:0.58,hardpunch:0.515,hardstyle:0.554,rawstyle:0.521,gabber:0.617,hardcore:0.568};   // KICK-FORGE-08: re-levelled where lining the layers up moved a kick 0.4 dB or more
// TRACE KICK-FORGE-02: hard techno, rumble and harder kicks, measured from the reference samples he sent (8 hardcore
// techno kicks, 9 rumble kicks at 140, one harder kick at 160): a tone held at full level for most of a beat (the
// length follows the tempo), the pitch drop copied from the references (multiples of the note, every 2 ms for 200 ms),
// the distortion fitted to their harmonics (tanh(k x + b): odd harmonics as a rounded square, b = the even ones).
//   hold/fade: beats held at DECAY 50, then the fade (s). rumble: the tone's own reverb mixed in before the drive, then
//   a 2-pole low-pass (their dark, wobbling body). knock: the bright drive before that low-pass, for the first ms.
//   punch: HARDER's dense distorted first ~70 ms.
const PT={
  hardtechno:[4.776,4.693,4.579,4.43,4.24,4.009,3.827,3.619,3.429,3.247,3.073,2.911,2.79,2.675,2.584,2.511,2.446,2.38,2.314,2.245,2.18,2.118,2.061,2.011,1.967,1.928,1.895,1.864,1.832,1.799,1.764,1.728,1.692,1.656,1.623,1.593,1.568,1.548,1.535,1.526,1.516,1.504,1.487,1.464,1.437,1.409,1.38,1.351,1.323,1.298,1.276,1.258,1.244,1.232,1.222,1.211,1.201,1.19,1.179,1.169,1.158,1.147,1.137,1.126,1.117,1.108,1.1,1.092,1.084,1.076,1.068,1.061,1.052,1.044,1.038,1.032,1.028,1.025,1.023,1.021,1.019,1.017,1.014,1.013,1.011,1.01,1.009,1.008,1.007,1.006,1.005,1.004,1.003,1.002,1.002,1.001,1.001,1.001,1,1,1],
  rumble:[3.891,3.891,3.891,3.891,3.891,3.882,3.801,3.698,3.59,3.469,3.323,3.176,3.012,2.813,2.606,2.423,2.299,2.198,2.126,2.078,2.044,2.022,2.004,1.981,1.954,1.904,1.832,1.759,1.693,1.622,1.573,1.545,1.522,1.498,1.48,1.452,1.416,1.38,1.345,1.312,1.286,1.267,1.251,1.234,1.218,1.201,1.186,1.173,1.163,1.156,1.152,1.148,1.145,1.141,1.137,1.133,1.129,1.124,1.117,1.11,1.103,1.096,1.09,1.084,1.079,1.074,1.069,1.065,1.06,1.056,1.053,1.049,1.046,1.043,1.04,1.038,1.035,1.033,1.031,1.029,1.027,1.025,1.024,1.022,1.021,1.019,1.018,1.017,1.016,1.015,1.014,1.013,1.012,1.011,1.011,1.01,1.009,1.009,1.008,1.008,1],
  harder:[10,7.763,6.082,4.819,3.87,3.157,2.621,2.218,1.915,1.688,1.517,1.388,1.292,1.219,1.165,1.124,1.093,1.07,1.053,1.04,1.03,1.022,1.017,1.013,1.009,1.007,1.005,1.004,1.003,1.002,1.002,1.001,1.001,1.001,1.001,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]};
const S=(note,pt,hold,fade,shape,k,b,shelf,lp,rumble,knock)=>({sus:1,note,pt,hold,fade,shape,k,b,shelf,lp,rumble,knock});
Object.assign(K,{
  //                 note  pitch        hold  fade  shape   k   b     shelf       lp     rumble            knock
  hardtechno:S(53.8, 'hardtechno', .92, .12, 'clip',  60, 1.2, [300,-6],  16000, null,             null),
  rumble:    S(48.7, 'rumble',    1.0,  .025,'tanh',  2.4,1.4, null,        100,  {mix:.8,rt:2.2,duck:.09,tail:{lvl:.8,drive:3,lp:110,len:1.05,k:1.7}},{lvl:4,hp:500,t:.012}),
  // HARDER is the hard-kick recipe (EQ -> drive twice) held for the beat: its measured tail matches RAWSTYLE/HARDCORE
  //            f0  sweep sweepT tail fade   g1  pre1 Q  dB  g2  pre2  Q   dB  hard  lp    mid  dB   sub  bend
  harder:    H(46,  12,  13,    .98, .002, 22, 260, 1,  6,  8, 1100, 1.6, 6, .8,  9000, 2800, 6,   .5,  0)});
K.hardstyle.rev={start:.5,end:.96,rise:2.3,gap:.025,lvl:.95,from:-2,zip:.035,zipTo:2.2,drive:60,lo:1500,hi:12000,clip:.4,shelf:[2500,4]};   // KICK-FORGE-04/05/06: the kick, a gap, then its own reverse bass on the offbeat
/* KICK-FORGE-09 (build 25): RAWSTYLE, RAW SCREECH and FAKEDROP measured from his three rawstyle kicks (155 BPM): a punch
 * of ~0.37-0.40 beat where a screech (falling in 15-50 ms from 1.7-2.8 kHz onto 0.76-1.14 kHz, then held) grinds against
 * the body in one drive and pushes its low end down (the low end swells ~20-30 dB under the punch), cut at the end of the
 * punch; then the tail: the note (F#1 / G1) driven square, its harmonics held up 30-35 dB under it out to 8-16 kHz (the
 * comb), for 1.1 beats. RAWSTYLE: lower screech, a bit of even-harmonic warmth; RAW SCREECH: higher, brighter; FAKEDROP:
 * G1, symmetric (odd harmonics only), brighter 2-4 kHz. end = where the punch is cut (beats), duck = the body's level
 * under it. */
K.rawstyle.scr={from:1900,to:760,t:.03,lvl:2.0,post:.55,end:.37,duck:.12,grit:1.4};K.rawstyle.b2=.12;K.rawstyle.tin=.17;K.rawstyle.comb={hp:700,lvl:.16,shelf:[4500,11]};K.rawstyle.beats=1;K.rawstyle.shelf=[3000,3];
K.rawscreech.scr={from:2800,to:1140,t:.015,lvl:2.2,post:.65,end:.40,duck:.1,grit:1.6};K.rawscreech.b2=.08;K.rawscreech.tin=.17;K.rawscreech.comb={hp:800,lvl:.2,shelf:[4500,11]};K.rawscreech.beats=1;K.rawscreech.shelf=[3500,5];
/* KICK-FORGE-10 (build 26): INDUSTRIAL and RUMBLE measured from his references.
 * INDUSTRIAL (his TKNVLT industrial kicks): for the first ~150 ms the noise is the sound (the low end 15-25 dB
 * down), while a long pitch drop (x6, 80 ms) falls into the sub; then the noise drops ~15 dB under a sub-heavy body,
 * cut at ~1 beat. The noise has its own drive beside the body (noise.post/out/dip), so it stays a continuous wall.
 * RUMBLE (his BOS rumble kicks): a bright click (gone in ~60-100 ms), a dark held body (100 Hz strong, 400 Hz ~30 dB
 * down) for one beat, then its rumble carries on, dark and driven, ~5-25 dB down to ~1.1 s (tail, rt 2.2). */
K.industrial.beats=1;K.industrial.b2=.35;K.industrial.noise={lvl:1.2,hp:150,lp:4500,post:4,out:.85,dip:[.14,-15,.05]};K.industrial.punch={k:16,b:.2,hz:2200,q:.6,lvl:1.6,hold:.07,fade:.05,duck:.15};K.industrial.shelf=[4000,-3];
K.rumble.click={hp:700,lvl:3.6,t:.022};
K.fakedrop.scr={from:1700,to:1000,t:.05,lvl:2.0,post:.55,end:.40,duck:.12,grit:1.4};K.fakedrop.beats=1;K.fakedrop.tin=.15;K.fakedrop.comb={hp:900,lvl:.2,shelf:[4000,10]};K.fakedrop.shelf=[2800,5];
K.hardstyle.scr={from:3600,to:680,t:.08,lvl:1.0,post:.45};K.hardstyle.shelf=[3500,9];   // KICK-FORGE-05: the screech: a tone falling 3.6 kHz -> 680 Hz driven with the body (the rawstyle 'tok'), then a presence shelf
K.harder.beats=1;K.harder.b2=.3;K.harder.punch={k:20,b:.3,hz:1800,q:.8,lvl:2.5,hold:.045,fade:.02,duck:.35};K.rumble.sub=.4;          // tail = 0.98 of a beat (minus its fade) at DECAY 50
const OLD={dist:'hardpunch',hard:'hardpunch'};                          // the kicks before KICK-FORGE-01 (old RUMBLE is the new one)
globalThis.ACID_KICK_FORGE={K,KG,OLD};
const clampN=(x,a,b)=>Math.max(a,Math.min(b,x));
const curves=new Map();
const curve=(key,fn,n=1025)=>{let c=curves.get(key);if(!c){c=new Float32Array(n);for(let i=0;i<n;i++)c[i]=fn(i/(n-1)*2-1);curves.set(key,c);}return c;};
const punchFn=(sh,d)=>sh==='round'?x=>Math.tanh(d*x):sh==='thud'?x=>Math.tanh(d*(x+.35))-Math.tanh(d*.35):sh==='hard'?x=>{let q=.25*d*x;q-=Math.floor(q);return Math.sin(2*Math.PI*q);}:x=>clampN(d*x,-1,1);
// exp(-(t/T)^p) sampled until it is 1e-4, the last point exactly 0
const shapeEnv=(T,p,n,cap)=>{const end=Math.min(cap,T*Math.pow(9.21,1/p)),c=new Float32Array(n);for(let i=0;i<n;i++){const t=i/(n-1)*end;c[i]=Math.exp(-Math.pow(t/T,p));}c[n-1]=0;return [c,end];};
const fCurveL=(m,tr,mul)=>{const key='L'+[m.f0,m.a1,m.t1,m.a2,m.t2,tr.toFixed(2),mul].join('|');let c=curves.get(key);if(!c){c=new Float32Array(181);for(let i=0;i<181;i++){const tm=i*.5;c[i]=mul*m.f0*(1+m.a1*tr*Math.exp(-tm/m.t1)+m.a2*Math.exp(-tm/m.t2));}c[180]=mul*m.f0;curves.set(key,c);}return c;};
const fH=(m,t,tl,tr)=>{const tm=t*1000;return m.f0*(1+(m.sweep-1)*tr*Math.exp(-tm/m.sweepT)+.08*Math.exp(-tm/(m.sweepT*3)))*Math.pow(2,m.bend*Math.min(1,t/tl)/12);};

// KICK-FORGE-09: one second of noise per audio context (the grit in a rawstyle punch)
function kickNoise(ctx){if(kickNoise.ctx===ctx&&kickNoise.b)return kickNoise.b;const sr=ctx.sampleRate,b=ctx.createBuffer(1,sr,sr),d=b.getChannelData(0);let s=0x2545F491|0;for(let i=0;i<sr;i++){s^=s<<13;s^=s>>>17;s^=s<<5;d[i]=(s>>>0)/4294967296*2-1;}kickNoise.ctx=ctx;kickNoise.b=b;return b;}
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
function rumbleIR(ctx,rt){
  const k='_kfIR'+rt;if(ctx[k])return ctx[k];
  const sr=ctx.sampleRate,len=Math.round(sr*Math.min(1.2,rt*1.4)),b=ctx.createBuffer(1,len,sr),d=b.getChannelData(0);
  let s=0x2545F491|0;const rnd=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296*2-1;};
  const t0=Math.round(.01*sr),r=.02*sr,kk=Math.exp(-6.91/(rt*sr));let env=1,e=0;
  for(let i=t0;i<len;i++){const n=i-t0;d[i]=rnd()*(n<r?n/r:1)*env;env*=kk;e+=d[i]*d[i];}
  const g=Math.sqrt(e)*.78;for(let i=0;i<len;i++)d[i]/=g;
  return ctx[k]=b;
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
const ID_CURVE=new Float32Array([-1,1]);
/* KICK-VOICE-01 (build 27): through build 23 every kick was heard through BUILD A (the bank's default): 5 semitones up,
 * DECAY 22, TONE 40, PUNCH 45, TRANS 55, low cut 60 Hz, gain 0.6 (DRIVE 25 on the layered kicks only). Builds 24-25 took
 * that away (BUILD A re-centred 5 semitones down, then ORIGINAL as the default): every kick came out 4-8 semitones lower,
 * 1.2-1.9x longer, 2-4 dB hotter into the drum bus, its weight moved from 60-120 Hz to below 60 Hz. That voicing is now
 * each kick's own (HOME): KICK screen at its defaults = the kick as heard through build 23. The pitch is part of the note
 * (on every bank kick; the pitch-following filters stay where they were designed, as in build 23); the rest is the
 * ORIGINAL kick's (BUILD / DROP carry their own). The kicks built from his reference files in ORIGINAL keep their own. */
const HOME={st:5,D:Math.pow(2,(22-50)/40),k1:1,tr:.05,T:-10,hp:35,lv:.8,drv:40},OWN_VOICE=new Set(['rawstyle','rawscreech','fakedrop','industrial','rumble']);   // KICK-PUNCH-01 (build 40): HOME was k1 .75, T -30, hp 60, lv .6, drv 25
globalThis.acidKickHit=function(X){
  const {ctx,eng,id,time,step,patch,p,out,get,PR,HV,rnd,keep,track}=X;   // X.stepDur: one 16th, for the sustained kicks
  const m=K[id]||K.classic,k=patch||p.kick,sr=ctx.sampleRate;
  const H_=OWN_VOICE.has(id)||!K[id]?null:HOME,O_=H_&&!patch?H_:null;   // KICK-VOICE-01: H_ = its home voicing, O_ = on the ORIGINAL kick
  const tune=get('tune',k.tune),dec=get('decay',k.decay),punch=get('punch',k.punch),trans=get('trans',k.trans),tone=get('tone',k.tone??70),drv0=patch?patch.drive:40,
    DRV=Math.sqrt(Math.max(5,drv0)/40),   // KICK-BANK-02: a BUILD / DROP kick's DRIVE now drives every kick type (it only reached the layered ones); 40 = as designed
    drv=O_?O_.drv:drv0;                   // the layered kicks' own drive (ORIGINAL at home: 25, as through build 23)
  const st=clampN(((tune??30)-30)*.25,-8,10),P=Math.pow(2,st/12)*PR,PH=P*(H_?Math.pow(2,H_.st/12):1),cents=1200*Math.log2(PH)+(rnd(.0017)-1)*1700;   // PH: the note's ratio with its home pitch (the filters that followed TUNE in build 23 follow it)
  const lenMul=step.len>1?Math.pow(Math.min(step.len,4),.6):1,D=Math.min(3,Math.pow(2,((dec??50)-50)/40)*lenMul*(O_?O_.D:1));
  const k1=clampN((punch??60)/60,0,1.67)*(O_?O_.k1:1),tr=Math.round((.5+(trans??50)/100+(O_?O_.tr:0))*(.85+.15*HV)*50)/50,acc=step.a?1.12:1;
  const T=(tone??70)-70+(O_?O_.T:0);                       // TONE 70 (the default) = the kick as designed (at home: as heard through build 23)
  const node=(f)=>{const n=f();keep.push(n);return n;};
  const gain=v=>node(()=>{const g=ctx.createGain();g.gain.value=v;return g;});
  const bq=(type,f,q,db)=>node(()=>{const b=ctx.createBiquadFilter();b.type=type;b.frequency.value=Math.min(sr*.45,f);b.Q.value=q;if(db!==undefined)b.gain.value=db;return b;});
  const shaper=(c,os)=>node(()=>{const w=ctx.createWaveShaper();w.curve=c;w.oversample=os||'none';return w;});
  const osc=()=>{const o=ctx.createOscillator();o.type='sine';o.detune.value=cents;return o;};
  // KICK-FORGE-07: the filters that make a kick's sound follow its pitch (TUNE and the lane PITCH), so a pitched kick is the
  // same kick higher or lower: body filters move with the note (KT), brightness filters half as far (KS, in octaves)
  const KT=f=>f*P,KS=f=>f*Math.sqrt(P);
  // KICK-FORGE-08: an oversampled waveshaper also delays what goes through it (128 samples, 2.7 ms, per '2x' stage in the
  // phone's engine). A layer that skips the shapers (the clean sub under a driven body) was early by that much, so the
  // two lined up at one pitch and cancelled at another: HARDER, RAWSTYLE, GABBER lost 7-9 dB pitched up an octave. Such a
  // layer now goes through as many straight-line shapers, so every layer is delayed the same at any pitch, in any engine.
  const align=(src,n,amp=2)=>{const a=gain(1/amp);src.connect(a);let x=a;for(let i=0;i<n;i++){const w=shaper(ID_CURVE,'2x');x.connect(w);x=w;}const b=gain(amp);x.connect(b);return b;};
  const LV=(patch?patch.gain:(O_?O_.lv:1))*.9*(KG[id]||1),hp=bq('highpass',Math.max(12,(patch?Math.max(18,patch.hp):(O_?O_.hp:24))*Math.min(1,P)),.7),lvl=gain(LV*acc*rnd(.02));hp.connect(lvl);lvl.connect(out);
  let end;
  if(m.sus){
    // ---- sustained (KICK-FORGE-02): held tone -> [+ its reverb] -> drive -> low-pass -> gate at the end of the hold
    const beat=4*(X.stepDur||.107),hold=clampN(m.hold*beat*D,.06,2.5),R=4,o=osc(),tbl=PT[m.pt],fc=new Float32Array(tbl.length);let rTail=0;
    for(let i=0;i<tbl.length;i++)fc[i]=m.note*(1+(tbl[i]-1)*tr);
    o.frequency.setValueCurveAtTime(fc,time,.2);
    const pre=gain(0);pre.gain.setValueAtTime(0,time);pre.gain.linearRampToValueAtTime(1,time+.001);o.connect(pre);
    const into=gain(1/R);pre.connect(into);
    if(m.rumble){const U=m.rumble,cv=node(()=>{const c=ctx.createConvolver();c.normalize=false;c.buffer=rumbleIR(ctx,U.rt);return c;}),rg=gain(0),n=40,rc=new Float32Array(n);
      // the reverb is ducked under the hit and swells in after it (1 - e^-(t/duck)^2), as a rumble is sidechained to its kick
      for(let i=0;i<n;i++){const t=i/(n-1)*4*U.duck;rc[i]=U.mix*(1-Math.exp(-Math.pow(t/U.duck,2)));}
      rg.gain.setValueCurveAtTime(rc,time,4*U.duck);if(U.lp){const sl=bq('lowpass',KT(U.lp),.707);pre.connect(sl);sl.connect(cv);}else pre.connect(cv);cv.connect(rg);rg.connect(into);
      if(U.tail){// KICK-FORGE-10: after the hold the rumble carries on by itself, driven and dark, past the gate
        const UT=U.tail,ts=shaper(curve('rt'+UT.drive,x=>Math.tanh(UT.drive*x)/Math.tanh(UT.drive)),'2x'),tlp=bq('lowpass',KT(UT.lp),.707),tlp2=bq('lowpass',KT(UT.lp)*1.4,.6),tg=gain(0),tn=48,tc=new Float32Array(tn);
        for(let i=0;i<tn;i++)tc[i]=UT.lvl*U.mix*Math.exp(-(UT.k||3.45)*i/(tn-1))*Math.min(1,i/2);tc[tn-1]=0;   // -30 dB by the end (k 3.45; RUMBLE's 2.1 = -18 dB, then the cut)
        tg.gain.setValueAtTime(0,time);tg.gain.setValueAtTime(0,time+hold);tg.gain.setValueCurveAtTime(tc,time+hold+.0001,UT.len);
        const tpre=gain(1/R);cv.connect(tpre);tpre.connect(ts);ts.connect(tlp);tlp.connect(tlp2);tlp2.connect(tg);tg.connect(hp);rTail=UT.len;}}
    const kd=Math.round(m.k*(.8+.2*HV)*(.7+.3*k1)*DRV*20)/20,clip=m.shape==='clip',sh=shaper(curve('s'+m.shape+kd+'|'+m.b,clip?x=>clampN(kd*R*x+m.b,-1,1)-clampN(m.b,-1,1):x=>Math.tanh(kd*R*x+m.b)-Math.tanh(m.b)),'2x');into.connect(sh);
    let tone_=sh;if(m.shelf){const hs=bq('highshelf',KS(m.shelf[0]),.707,m.shelf[1]);sh.connect(hs);tone_=hs;}
    const lp=bq('lowpass',clampN(KS(m.lp)*Math.pow(2,T/30),120,18000),.707),gate=gain(1),fd=Math.max(.006,m.fade),gc=new Float32Array(32);
    for(let i=0;i<32;i++)gc[i]=Math.exp(-6.91*i/31);gc[31]=0;
    gate.gain.setValueAtTime(1,time+hold);gate.gain.setValueCurveAtTime(gc,time+hold+.0001,fd);
    tone_.connect(lp);lp.connect(gate);gate.connect(hp);
    if(m.sub){const sl=bq('lowpass',KT(90),.707),sg=gain(m.sub);align(pre,1).connect(sl);sl.connect(sg);sg.connect(gate);}   // clean weight under the drive
    if(m.knock){const kh=bq('highpass',KT(m.knock.hp),.707),ke=gain(0),n=24,kc=new Float32Array(n);for(let i=0;i<n;i++)kc[i]=m.knock.lvl*k1*Math.exp(-5*i/(n-1));kc[n-1]=0;
      ke.gain.setValueCurveAtTime(kc,time,m.knock.t*5);sh.connect(kh);kh.connect(ke);ke.connect(hp);}
    if(m.click){// KICK-FORGE-10: a bright click on top (RUMBLE)
      const C_=m.click,cs_=ctx.createBufferSource(),ch_=bq('highpass',KS(C_.hp),.7),ce=gain(0),cn=24,cc=new Float32Array(cn);cs_.buffer=kickNoise(ctx);
      for(let i=0;i<cn;i++)cc[i]=C_.lvl*(.5+.5*HV)*k1*Math.exp(-6.9*i/(cn-1));cc[cn-1]=0;ce.gain.setValueCurveAtTime(cc,time,C_.t*4);
      cs_.connect(ch_);ch_.connect(ce);ce.connect(hp);cs_.start(time,Math.random()*.5);cs_.stop(time+C_.t*4+.01);track(cs_);}
    const oEnd=time+hold+fd+.02;end=oEnd+rTail;o.start(time);o.stop(oEnd);track(o);
  }else if(!m.hard){
    // ---- layered: weight + punch from one pitch-dropping sine
    const o=osc(),o2=m.sub2>0?osc():null;
    o.frequency.setValueCurveAtTime(fCurveL(m,tr,1),time,.09);if(o2)o2.frequency.setValueCurveAtTime(fCurveL(m,tr,2),time,.09);
    const [we,wEnd]=shapeEnv(m.subT*D,m.subP,256,4),[pe,pEnd]=shapeEnv(m.pT*D,m.pP,128,2);
    const wsum=gain(1/(1+.6*m.sub2)),wsat=shaper(curve('ws'+m.subSat,x=>Math.tanh(m.subSat*x)/Math.tanh(m.subSat)));o.connect(wsat);align(wsat,1).connect(wsum);
    if(o2){const g2=gain(m.sub2/(1+.6*m.sub2));align(o2,1).connect(g2);g2.connect(wsum);}
    const wenv=gain(0);wenv.gain.setValueCurveAtTime(we,time,wEnd);wsum.connect(wenv);
    const fP=Math.sqrt(PH),psh=shaper(curve('p'+m.sh+m.pDrive,punchFn(m.sh,m.pDrive)),'2x'),h1=bq('highpass',m.pHP*fP,.6),h2=bq('highpass',m.pHP*fP,.9),lpf=clampN(KS(m.pLP)*Math.pow(2,T/30),400,9000),lp=bq('lowpass',lpf,.707),lp2=bq('lowpass',lpf*1.3,.6);
    const penv=gain(0),pl=m.pLvl*k1*(.6+.4*HV)*(step.a?1.15:1);penv.gain.setValueCurveAtTime(pe.map(v=>v*pl),time,pEnd);
    o.connect(psh);psh.connect(h1);h1.connect(h2);h2.connect(lp);lp.connect(lp2);lp2.connect(penv);
    // finish: 1 ms fade-in, mud cut, presence, soft clip (input headroom x3)
    const fade=gain(0);fade.gain.setValueAtTime(0,time);fade.gain.linearRampToValueAtTime(1,time+.0015);wenv.connect(fade);penv.connect(fade);
    const mud=bq('peaking',KT(320),1.2,m.mud),pres=bq('highshelf',KS(4000),.707,m.pres+T/10),cg=Math.round(m.clip*(.5+drv/80)*20)/20,pre=gain(1/3);
    const clip=shaper(curve('c'+cg.toFixed(2),x=>Math.tanh(cg*3*x)/Math.tanh(cg)),'2x'),top=bq('lowpass',clampN(KS(5000)*Math.pow(2,T/30),2500,14000),.6);
    fade.connect(mud);mud.connect(pres);pres.connect(pre);pre.connect(clip);clip.connect(top);top.connect(hp);
    end=time+Math.max(wEnd,pEnd)+.01;
    for(const x of o2?[o,o2]:[o]){x.start(time);x.stop(end);track(x);}
  }else{
    // ---- hard: body -> EQ -> drive -> EQ -> drive (+ hard clip) -> low-pass -> presence, clean sub under it
    // KICK-FORGE-06: with a reverse bass the kick ends before the offbeat (a gap, then the bass): kick - reverse bass - kick
    const fd=m.fadeT*Math.sqrt(D),tl0=m.beats?Math.max(.05,m.tailLen*4*(X.stepDur||.107)*D-5*fd):m.tailLen*D,revAt=m.rev?4*(X.stepDur||.107)*m.rev.start:0,
      tl=m.rev?Math.max(.04,Math.min(tl0,revAt-1.2*fd-m.rev.gap)):tl0,kp=Math.round((.25+.75*k1)*(.85+.15*HV)*DRV*20)/20;
    const o=osc(),n1=121,c1=new Float32Array(n1),n2=96,c2=new Float32Array(n2),tEnd=tl+5*fd;
    // KICK-FORGE-10: a hit shorter than the 60 ms attack curve (HARDER at low DECAY with a ratchet or a fast tempo) gets one
    // curve over its whole length: a second curve of zero or negative length throws a RangeError in a browser
    if(tEnd>.0625){for(let i=0;i<n1;i++)c1[i]=fH(m,i*.0005,tl,tr);for(let i=0;i<n2;i++)c2[i]=fH(m,.0605+i/(n2-1)*(tEnd-.0605),tl,tr);
      o.frequency.setValueCurveAtTime(c1,time,.06);o.frequency.setValueCurveAtTime(c2,time+.0605,tEnd-.0605);}
    else{for(let i=0;i<n1;i++)c1[i]=fH(m,i/(n1-1)*tEnd,tl,tr);o.frequency.setValueCurveAtTime(c1,time,tEnd);}
    const env=gain(0),ec=new Float32Array(48);for(let i=0;i<48;i++)ec[i]=Math.exp(-3.4539*(i/47*5*fd)/fd);ec[47]=0;
    const SW=m.scr&&m.scr.end?Math.min(tl*.8,m.scr.end*4*(X.stepDur||.107)):0;   // KICK-FORGE-09: the screech's punch window
    // KICK-FORGE-10: the punch ramp ends by the time the tail fade starts (a ramp inside a value curve is a NotSupportedError in a browser)
    const PD=SW?m.scr.duck:m.punch?m.punch.duck:1,PT_=Math.min(SW||(m.punch?m.punch.hold+m.punch.fade:.001),tl-.0002);   // under the punch the body comes in late
    // KICK-FORGE-09: tin = how hard the body goes into the drive once the punch is over (the rawstyle tail is a saturated note,
    // not a square: its 3rd harmonic ~15 dB down, the 5th ~28); the punch stays hard because the screech and grit drive it
    const T1=m.tin||1;
    env.gain.setValueAtTime(0,time);env.gain.linearRampToValueAtTime(PD*T1,time+.001);if(SW)env.gain.exponentialRampToValueAtTime(T1,time+PT_);else if(m.punch)env.gain.linearRampToValueAtTime(1,time+PT_);env.gain.setValueAtTime(T1,time+tl);env.gain.setValueCurveAtTime(T1===1?ec:ec.map(v=>v*T1),time+tl+.0001,5*fd);
    const vg=gain(.6+.4*HV),e1=bq('peaking',m.pre1Hz*PH,m.pre1Q,m.pre1Db),p1=gain(1/3),s1=shaper(curve('h1'+(m.g1*kp).toFixed(2),x=>Math.tanh(m.g1*kp*3*x+.15)-Math.tanh(.15)),'2x');
    const e2=bq('peaking',m.pre2Hz*Math.sqrt(PH),m.pre2Q,m.pre2Db),p2=gain(1/3),b2=m.b2||0,s2=shaper(curve('h2'+(m.g2*kp).toFixed(2)+'|'+m.hardClip+'|'+b2,x=>{const G2=m.g2*kp*3,t=Math.tanh(G2*(x+b2))-Math.tanh(G2*b2);return (1-m.hardClip)*t+m.hardClip*clampN(1.6*t,-1,1);}),'2x');
    const lp=bq('lowpass',clampN(KS(m.lpHz)*Math.pow(2,T/30),2000,16000),.707),mid=bq('peaking',KS(m.midHz),.9,m.midDb+T/15),bodyG=gain(.6);
    if(m.scr){// the screech: its own tone into the same drive as the body, so the two grind against each other
      const S=m.scr,so=ctx.createOscillator(),sg=gain(0),nS=40,sc=new Float32Array(nS),sl_=S.lvl*k1*(.6+.4*HV);so.type='sine';so.detune.value=cents;
      for(let i=0;i<nS;i++){const u=i/(nS-1);sc[i]=S.to+(S.from-S.to)*Math.pow(1-u,2.2);}
      so.frequency.setValueCurveAtTime(sc,time,S.t);so.frequency.setValueAtTime(S.to,time+S.t+.0005);
      sg.gain.setValueAtTime(0,time);sg.gain.linearRampToValueAtTime(sl_,time+.001);
      if(SW){sg.gain.setValueAtTime(sl_,time+SW);sg.gain.linearRampToValueAtTime(0,time+SW+.008);}   // cut at the end of the punch
      else{sg.gain.setValueAtTime(sl_,time+tl);sg.gain.setValueCurveAtTime(ec.map(v=>v*sl_),time+tl+.0001,5*fd);}
      so.connect(sg);sg.connect(vg);
      if(S.grit&&SW){// KICK-FORGE-09: noise into the same drive for the punch only: the dense, noisy part of a rawstyle punch
        const ns=ctx.createBufferSource(),nh=bq('highpass',KS(600),.7),ng=gain(0),gl=S.grit*k1*(.6+.4*HV);ns.buffer=kickNoise(ctx);ns.loop=true;
        ng.gain.setValueAtTime(0,time);ng.gain.linearRampToValueAtTime(gl,time+.002);ng.gain.setValueAtTime(gl,time+SW);ng.gain.linearRampToValueAtTime(0,time+SW+.008);
        ns.connect(nh);nh.connect(ng);ng.connect(vg);ns.start(time,Math.random()*.5);ns.stop(time+SW+.02);track(ns);}
      if(S.post){const sd=shaper(curve('sp3',x=>Math.tanh(3*x)/Math.tanh(3)),'2x'),sp=gain(S.post*(.6+.4*HV)),sh2=bq('highpass',KT(400),.7);sg.connect(sd);align(sd,1).connect(sh2);sh2.connect(sp);sp.connect(hp);}   // and on top, driven on its own
      so.start(time);so.stop(time+tEnd+.01);track(so);}
    if(m.noise){// KICK-FORGE-10: noise into the drive for the whole note (INDUSTRIAL): it rides on the body and fills everything
      const N_=m.noise,ns=ctx.createBufferSource(),nh=bq('highpass',KS(N_.hp),.7),nlp=bq('lowpass',KS(N_.lp||18000),.5),ng=gain(0),nl=N_.lvl*(.6+.4*HV);ns.buffer=kickNoise(ctx);ns.loop=true;
      ng.gain.setValueAtTime(0,time);ng.gain.linearRampToValueAtTime(nl,time+.002);ng.gain.setValueAtTime(nl,time+tl);ng.gain.setValueCurveAtTime(ec.map(v=>v*nl),time+tl+.0001,5*fd);
      ns.connect(nh);nh.connect(nlp);nlp.connect(ng);
      const dg=gain(1);if(N_.dip){const d0=time+N_.dip[0];dg.gain.setValueAtTime(1,d0);dg.gain.linearRampToValueAtTime(Math.pow(10,N_.dip[1]/20),d0+(N_.dip[2]||.04));}   // loud through the attack, then down under the body
      if(N_.post){const nd=shaper(curve('nd'+N_.post,x=>Math.tanh(N_.post*x)/Math.tanh(N_.post)),'2x'),ny=gain(N_.out||.5);ng.connect(nd);nd.connect(ny);ny.connect(dg);dg.connect(hp);}   // its own drive, beside the body: a continuous noise wall
      else{ng.connect(dg);dg.connect(vg);}
      ns.start(time,Math.random()*.5);ns.stop(time+tl+5*fd+.02);track(ns);}
    o.connect(env);env.connect(vg);vg.connect(e1);e1.connect(p1);p1.connect(s1);s1.connect(e2);e2.connect(p2);p2.connect(s2);s2.connect(lp);lp.connect(mid);if(m.shelf){const sh=bq('highshelf',KS(m.shelf[0]),.707,m.shelf[1]+T/10);mid.connect(sh);sh.connect(bodyG);}else mid.connect(bodyG);bodyG.connect(hp);
    const sl=bq('lowpass',KT(90),.707),senv=gain(0);senv.gain.setValueAtTime(0,time);senv.gain.linearRampToValueAtTime(m.subLvl*PD,time+.001);if(SW)senv.gain.exponentialRampToValueAtTime(m.subLvl,time+PT_);else if(m.punch)senv.gain.linearRampToValueAtTime(m.subLvl,time+PT_);senv.gain.setValueAtTime(m.subLvl,time+tl);
    senv.gain.setValueCurveAtTime(ec.map(v=>v*m.subLvl),time+tl+.0001,5*fd);align(o,2).connect(sl);sl.connect(senv);senv.connect(hp);
    if(m.comb&&SW){// KICK-FORGE-09: the tail's comb: the note clipped square, only its top kept (one burst of highs per edge), from the end of the punch
      const cs=shaper(curve('cb400',x=>Math.tanh(400*x)),'2x'),c1_=bq('highpass',KT(m.comb.hp),.7),c2_=bq('highpass',KT(m.comb.hp),.7),cg=gain(0),cl=m.comb.lvl*(.7+.3*HV);
      cg.gain.setValueAtTime(0,time);cg.gain.setValueAtTime(0,time+SW);cg.gain.linearRampToValueAtTime(cl,time+SW+.006);cg.gain.setValueAtTime(cl,time+tl);cg.gain.setValueCurveAtTime(ec.map(v=>v*cl),time+tl+.0001,5*fd);
      o.connect(cs);align(cs,1).connect(c1_);c1_.connect(c2_);if(m.comb.shelf){const c3_=bq('highshelf',KS(m.comb.shelf[0]),.707,m.comb.shelf[1]);c2_.connect(c3_);c3_.connect(cg);}else c2_.connect(cg);cg.connect(hp);}
    if(m.punch){// HARDER's first ~50 ms: the body driven much harder and kept to the mids (the dense, bright punch)
      const P=m.punch,pd=shaper(curve('pu'+P.k+'|'+P.b,x=>Math.tanh(P.k*x+P.b)-Math.tanh(P.b)),'2x'),pb=bq('bandpass',KT(P.hz),P.q),pe=gain(0),pc=new Float32Array(24),pl=P.lvl*k1*(.6+.4*HV);
      for(let i=0;i<24;i++)pc[i]=pl*Math.exp(-6.91*i/23);pc[23]=0;
      pe.gain.setValueAtTime(0,time);pe.gain.linearRampToValueAtTime(pl,time+.001);pe.gain.setValueAtTime(pl,time+P.hold);pe.gain.setValueCurveAtTime(pc,time+P.hold+.0001,P.fade);
      vg.connect(pd);align(pd,1).connect(pb);pb.connect(pe);pe.connect(hp);}
    let rEnd=0;
    if(m.rev){// KICK-FORGE-04 (HARDSTYLE): a reverse-bass tail, a decaying, pitch-dropping distorted kick tail played backwards:
      // the body's note, driven, swells up from quiet and dull to full and bright (level and low-pass both rise after the
      // drive, so the swell isn't flattened by it), its pitch climbs back up, and it cuts right before the next beat.
      // DECAY moves where the swell starts; it always ends on the beat.
      // KICK-FORGE-06: its own event on the offbeat: comes in at -15 dB, swells to full, its pitch zips up in the last
      // ~35 ms (a kick's attack played backwards) and it is cut right before the next beat
      const R=m.rev,beat=4*(X.stepDur||.107),re=Math.max(.14,beat*R.end),rs=Math.min(re-.05,beat*R.start),tau=(re-rs)/R.rise;
      const ro=osc(),rin=gain(.9),rd=shaper(curve('rv'+R.drive,x=>Math.tanh(R.drive*x)/Math.tanh(R.drive)),'2x'),rlp=bq('lowpass',KS(R.lo),.9),rg=gain(0),n=64,rc=new Float32Array(n);
      for(let i=0;i<n;i++){const t=rs+(re-rs)*i/(n-1);rc[i]=R.lvl*Math.exp(-(re-t)/tau)*Math.min(1,(t-rs)/.006);}
      rg.gain.setValueAtTime(0,time+rs);rg.gain.setValueCurveAtTime(rc,time+rs+.0001,re-rs);rg.gain.linearRampToValueAtTime(0,time+re+.006);
      rlp.frequency.setValueAtTime(KS(R.lo),time+rs);rlp.frequency.exponentialRampToValueAtTime(clampN(KS(R.hi)*Math.pow(2,T/30),1500,16000),time+re);
      ro.frequency.setValueAtTime(m.f0*Math.pow(2,R.from/12),time+rs);ro.frequency.exponentialRampToValueAtTime(m.f0,time+re-R.zip);ro.frequency.exponentialRampToValueAtTime(m.f0*R.zipTo,time+re);
      if(R.eq){const re_=bq('peaking',KT(R.eq[0]),.7,R.eq[1]);ro.connect(rin);rin.connect(re_);re_.connect(rd);}else{ro.connect(rin);rin.connect(rd);}rd.connect(rlp);rlp.connect(rg);
      if(R.shelf){const rsh=bq('highshelf',KS(R.shelf[0]),.707,R.shelf[1]+T/10);rlp.disconnect();rlp.connect(rsh);rsh.connect(rg);}
      if(R.clip){const rp=gain(1/2),rc2=shaper(curve('rc'+R.clip,x=>(1-R.clip)*Math.tanh(2*x)+R.clip*clampN(3*x,-1,1)),'2x'),ro2=gain(1.4);rg.connect(rp);rp.connect(rc2);rc2.connect(ro2);ro2.connect(hp);}else rg.connect(hp);
      const rl=bq('lowpass',KT(90),.707),rw=gain(0);rw.gain.setValueAtTime(0,time+rs);rw.gain.setValueCurveAtTime(rc.map(v=>v*m.subLvl),time+rs+.0001,re-rs);rw.gain.linearRampToValueAtTime(0,time+re+.006);
      align(ro,R.clip?2:1).connect(rl);rl.connect(rw);rw.connect(hp);                                         // its clean weight under it
      ro.start(time+rs);rEnd=re+.01;ro.stop(time+rEnd);track(ro);
    }
    end=time+Math.max(tEnd,rEnd)+.01;o.start(time);o.stop(end);track(o);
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
