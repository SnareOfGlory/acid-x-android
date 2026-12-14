
/* TRACE DRUM-MODELS-01: several sounds per drum lane. Each model is its own synthesis recipe (its own layers,
 * envelopes and saturation), not one sound retuned. CLASSIC is the original voice, unchanged. Every model answers the
 * lane's own knobs (TUNE / DECAY / TONE / PUNCH / SNAP ...) and PITCH, and drifts a little per hit like CLASSIC does.
 * Kicks stay low and heavy: no high-pitched kicks, no slow "rubber band" sweeps (every pitch drop is done in < 50 ms). */
globalThis.ACID_DRUM_MODELS={
  kick:[
    {id:'classic',name:'CLASSIC',grp:'ACID-X',desc:'Sub and punch, the ACID-X kick'},
    {id:'dnbpunch',name:'DNB PUNCH',grp:'DNB',desc:'High, short, hard-clipped knock'},
    {id:'dnbheavy',name:'DNB HEAVY',grp:'DNB',desc:'Low, thick, saturated body'},
    {id:'roller',name:'ROLLER',grp:'DNB',desc:'Long rolling weight, thick and dry'},
    {id:'neuro',name:'NEURO',grp:'DNB',desc:'Folded, metallic knock'},
    {id:'909',name:'909',grp:'CLUB',desc:'Punchy, with a long audible pitch sweep'},
    {id:'808',name:'808',grp:'CLUB',desc:'Long deep boom'},
    {id:'deep',name:'DEEP',grp:'CLUB',desc:'Soft and low, roomy'},
    {id:'house',name:'HOUSE',grp:'CLUB',desc:'Tight, warm, small room'},
    {id:'techno',name:'TECHNO',grp:'CLUB',desc:'Tight kick with a rumble tail'},
    {id:'industrial',name:'INDUSTRIAL',grp:'CLUB',desc:'Distorted noise attack, long drop into the sub, cut at the beat'},
    {id:'hardpunch',name:'HARD PUNCH',grp:'CLUB',desc:'Hard driven knock over a heavy sub'},
    {id:'hardtechno',name:'HARD TECHNO',grp:'HARD',desc:'Held square-driven tone for the beat, hard techno'},
    {id:'rumble',name:'RUMBLE',grp:'HARD',desc:'Click on top, dark held body, then its rumble rolls on'},
    {id:'harder',name:'HARDER',grp:'HARD',desc:'Bright punch into a driven tail, cut at the beat'},
    {id:'hardstyle',name:'HARDSTYLE',grp:'HARD',desc:'Screeching, driven kick, then its own reverse bass on the offbeat: kick, bass, kick, bass'},
    {id:'rawstyle',name:'RAWSTYLE',grp:'HARD',desc:'Screech punch, then a long driven tail (F#)'},
    {id:'rawscreech',name:'RAW SCREECH',grp:'HARD',desc:'Higher, brighter screech punch, long driven tail (F#)'},
    {id:'fakedrop',name:'FAKEDROP',grp:'HARD',desc:'Rawstyle punch, bright square tail (G)'},
    {id:'gabber',name:'GABBER',grp:'HARD',desc:'Fuzzy, dark overdriven 909'},
    {id:'hardcore',name:'HARDCORE',grp:'HARD',desc:'Short, high, fast distorted kick'}],
  snare:[
    {id:'classic',name:'CLASSIC',desc:'Two heads, wires and crack'},
    {id:'909',name:'909',desc:'Bright noise over two tones'},
    {id:'808',name:'808',desc:'Tonal body, short snap'},
    {id:'rim',name:'RIM',desc:'Rimshot click'},
    {id:'break',name:'BREAK',desc:'Fat break snare'},
    {id:'crush',name:'CRUSH',desc:'Lo-fi crushed snare'},
    {id:'slam',name:'SLAM',grp:'HARD',desc:'Clipped, thick body, noise held then cut'},
    {id:'hard',name:'HARD',grp:'HARD',desc:'Crack, short body, bright held noise'},
    {id:'punch',name:'PUNCH',grp:'HARD',desc:'Dark, low thump, short'},
    {id:'thud',name:'THUD',grp:'HARD',desc:'Low knock, dark and short'}],
  hat:[
    {id:'classic',name:'CLASSIC',desc:'Six-tone metal'},
    {id:'909',name:'909',desc:'Crisp, bright sizzle'},
    {id:'tick',name:'TICK',desc:'Tight noise tick'},
    {id:'ring',name:'RING',desc:'Clangy ring-mod metal'},
    {id:'shaker',name:'SHAKER',desc:'Soft shaker'}],
  clap:[
    {id:'classic',name:'CLASSIC',desc:'Four hands and a short room'},
    {id:'909',name:'909',desc:'Wide clap with a tail'},
    {id:'808',name:'808',desc:'Tight, pinched clap'},
    {id:'snap',name:'SNAP',desc:'Finger snap'},
    {id:'big',name:'BIG',desc:'Layered rave clap'},
    {id:'rave',name:'RAVE',grp:'HARD',desc:'Dense buzzing mids, cut short'},
    {id:'hands',name:'HANDS',grp:'HARD',desc:'Four clear hands, natural tail'},
    {id:'tight',name:'TIGHT',grp:'HARD',desc:'Quick hands, short'},
    {id:'slap',name:'SLAP',grp:'HARD',desc:'Wide, dense, cut short'}]
};
globalThis.acidDrumModel=(type,p)=>{const L=globalThis.ACID_DRUM_MODELS[type];let id=p?.[type]?.model;if(type==='kick'&&globalThis.ACID_KICK_FORGE?.OLD[id])id=ACID_KICK_FORGE.OLD[id];return L&&L.some(m=>m.id===id)?id:'classic';};
/* Synthesizes one hit of a non-CLASSIC model into `bus`. Returns the time the hit has fully ended. */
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
 *   PUNCH = knock level (hard kicks: how hard the tail is driven), TRANS = how far the pitch drops (the attack). */
(()=>{
const L=(f0,a1,t1,a2,t2,subT,subP,sub2,subSat,sh,pDrive,pHP,pLP,pLvl,pT,pP,tail,tLvl,mud,pres,clip)=>({f0,a1,t1,a2,t2,subT,subP,sub2,subSat,sh,pDrive,pHP,pLP,pLvl,pT,pP,tail,tLvl,mud,pres,clip});
const H=(f0,sweep,sweepT,tailLen,fadeT,g1,pre1Hz,pre1Q,pre1Db,g2,pre2Hz,pre2Q,pre2Db,hardClip,lpHz,midHz,midDb,subLvl,bend)=>({hard:1,f0,sweep,sweepT,tailLen,fadeT,g1,pre1Hz,pre1Q,pre1Db,g2,pre2Hz,pre2Q,pre2Db,hardClip,lpHz,midHz,midDb,subLvl,bend});
// pitch: f0 (1 + a1 e^(-t/t1) + a2 e^(-t/t2)), t in ms. weight: exp(-(t/subT)^subP). punch: exp(-(t/pT)^pP).
const K={
  //            f0     a1  t1   a2  t2  subT  subP sub2 subSat shaper  pDrv pHP  pLP  pLvl pT    pP   tail     tLvl  mud  pres clip
  classic:   L(47.1,  3.6, 4,  .50, 10, .260, 1.5, .12, 1.3, 'round',  2.4, 100, 1800, .80, .070, 1.3, 'dry',    0,   -2,   0,  1.4),
  dnbpunch:  L(61.7,  5.0, 2,  .35,  6, .090, 2.4, .25, 2.4, 'clip',   7,   140, 3500,1.05, .060, 1.4, 'dry',    0,   -1.5, 2,  2.6),
  dnbheavy:  L(46.2,  3.6, 4,  .45, 10, .200, 2.2, .45, 3.0, 'thud',  10,    90, 1400, .90, .110, 1.4, 'dry',    0,   -1, -.5,  2.4),
  roller:    L(43.65, 3.0, 5,  .35, 10, .380, 2.2, .40, 2.2, 'thud',   5,    90, 1500, .65, .070, 1.4, 'dry',    0,    0,  -1,  1.8),
  neuro:     L(55,    5.5, 2.5,.40,  7, .110, 2.5, .15, 2.0, 'hard',   6,   300, 5000,1.00, .070, 1.2, 'dry',    0,   -2,   3,  2.4),
  '909':     L(52,    3.8,10,  .60, 20, .180, 1.6, .12, 1.6, 'round',  5,   170, 3600, .90, .045, 1.2, 'dry',    0,  -2.5, 2.5,1.8),
  '808':     L(43.65, 2.0, 5,  .20, 12, .500, 1.3, .15, 1.8, 'round',  3,   100, 1800, .45, .050, 1.2, 'dry',    0,   -2,   0,  1.3),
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
const HOME={st:5,D:Math.pow(2,(22-50)/40),k1:45/60,tr:.05,T:-30,hp:60,lv:.6,drv:25},OWN_VOICE=new Set(['rawstyle','rawscreech','fakedrop','industrial','rumble']);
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
    for(let i=0;i<n1;i++)c1[i]=fH(m,i*.0005,tl,tr);
    for(let i=0;i<n2;i++)c2[i]=fH(m,.0605+i/(n2-1)*(tEnd-.0605),tl,tr);
    o.frequency.setValueCurveAtTime(c1,time,.06);o.frequency.setValueCurveAtTime(c2,time+.0605,tEnd-.0605);
    const env=gain(0),ec=new Float32Array(48);for(let i=0;i<48;i++)ec[i]=Math.exp(-3.4539*(i/47*5*fd)/fd);ec[47]=0;
    const SW=m.scr&&m.scr.end?Math.min(tl*.8,m.scr.end*4*(X.stepDur||.107)):0;   // KICK-FORGE-09: the screech's punch window
    const PD=SW?m.scr.duck:m.punch?m.punch.duck:1,PT_=SW||(m.punch?m.punch.hold+m.punch.fade:.001);   // under the punch the body comes in late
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
globalThis.acidDrumModelHit=function(X){
  const {ctx,type,MD,time,step,p,patch,out,bus,get,accent:A,PR,HV,rnd,shp,nz,track,keep,curves}=X;
  const SR=ctx.sampleRate,cap=f=>Math.min(SR*.44,f);
  const osc=(w,f)=>{const o=ctx.createOscillator();o.type=w;o.frequency.setValueAtTime(f,time);return o;};
  const biq=(t,f,q)=>{const b=ctx.createBiquadFilter();b.type=t;b.frequency.value=f;b.Q.value=q;keep.push(b);return b;};
  const gain=v=>{const g=ctx.createGain();g.gain.value=v;keep.push(g);return g;};
  // attack-then-exponential envelope on a gain param: 0 → a over att, held until t+hold, then decays with time constant tau
  const ad=(g,t,a,att,tau,hold=0)=>{g.setValueAtTime(0,t);g.linearRampToValueAtTime(a,t+att);if(hold>0)g.setValueAtTime(a,t+att+hold);g.setTargetAtTime(0,t+att+hold,tau);return t+att+hold+tau*7;};
  const vca=(src,a,att,tau,hold=0,t=time)=>{const g=ctx.createGain();keep.push(g);const e=ad(g.gain,t,a,att,tau,hold);src.connect(g);return [g,e];};
  const stair=n=>{n=Math.max(3,Math.round(n));const key='q'+n;let c=curves.get(key);if(!c){c=new Float32Array(4096);for(let i=0;i<4096;i++){const x=i/4095*2-1;c[i]=Math.round(x*n)/n;}curves.set(key,c);}const ws=ctx.createWaveShaper();ws.curve=c;ws.oversample='none';keep.push(ws);return ws;};
  let end=time+.3;
  if(type==='snare'){
    const sn=get('snap',p.snare.snap),tone=get('tone',p.snare.tone),dk=2**((get('decay',50)-50)/40),len=Math.min(step.len||1,3),f0=(150+tone*1.1)*PR*rnd(.004),HA=1.15-.3*HV;
    const G={'909':1.04,'808':.94,rim:1.95,break:1.14,crush:.98}[MD]||1;
    const lvl=gain(.9*G*rnd(.03));
    const pre=MD==='crush'?stair(6+tone*.1):shp({'909':1.8,'808':1.4,rim:2.5,break:2.2}[MD]||1.6),post=MD==='crush'?biq('lowpass',cap(6000*PR),.6):null;
    bus.connect(pre);if(post){pre.connect(post);post.connect(lvl);}else pre.connect(lvl);lvl.connect(out);
    const tones=(modes,w,drop,dropT)=>{let e=time;for(const [m,a,tau] of modes){const o=osc(w,f0*m*drop),[g,ge]=vca(o,a*A*HA,.001,tau*dk);o.frequency.exponentialRampToValueAtTime(f0*m,time+dropT);g.connect(bus);o.start(time);o.stop(ge);track(o,g);e=Math.max(e,ge);}return e;};
    const noise=(chain,l,att,tau,t=time)=>{const n=nz(t,att+tau*7+.01);let x=n;for(const b of chain){x.connect(b);x=b;}const [g,ge]=vca(x,l,att,tau,0,t);g.connect(bus);track(n,g);return ge;};
    if(MD==='909'){
      const e1=tones([[1.18,.42,.032],[2.05,.22,.02]],'triangle',1.15,.01);
      const e2=noise([biq('highpass',1800*PR,.5),biq('lowpass',cap((7500+tone*30)*PR),.5)],(.5+sn*.007)*A*(.55+.45*HV),.0012,(.04+sn*.0008)*dk*len);
      end=Math.max(e1,e2)+.02;
    }else if(MD==='808'){
      const e1=tones([[1.55,.5,.055],[3.1,.12+tone*.003,.028]],'sine',1.08,.006);
      const e2=noise([biq('highpass',cap(2600*PR),.5)],(.3+sn*.006)*A*(.55+.45*HV),.001,(.035+sn*.0005)*dk*len);
      end=Math.max(e1,e2)+.02;
    }else if(MD==='rim'){
      const r=PR*(.8+tone*.004),hp=biq('highpass',300,.7);hp.connect(bus);let e=time;
      for(const [f,a,tau] of [[455,.7,.007],[1667,.5,.005]]){const o=osc('sine',f*r),[g,ge]=vca(o,a*A*HA,.0004,tau*dk);g.connect(hp);o.start(time);o.stop(ge);track(o,g);e=Math.max(e,ge);}
      const e2=noise([biq('highpass',cap(5000*PR),.6)],sn/100*.5*A,.0003,.0015);end=Math.max(e,e2)+.02;
    }else if(MD==='break'){
      const e1=tones([[1,.55,.075],[2.3,.2,.03]],'sine',1.35,.018);
      const e2=noise([biq('bandpass',cap((3800+tone*20)*PR),.6),biq('lowpass',cap(11000*PR),.5)],(.45+sn*.005)*A*(.55+.45*HV),.0015,(.06+sn*.0007)*dk*len);
      const e3=noise([biq('lowpass',cap(2800*PR),.5)],.12*A,.004,.1*dk,time+.006);
      end=Math.max(e1,e2,e3)+.02;
    }else{ // crush
      const e1=tones([[1,.5,.05]],'sine',1.2,.012);
      const e2=noise([biq('highpass',1200*PR,.5)],(.45+sn*.004)*A*(.55+.45*HV),.001,(.07+sn*.0008)*dk*len);
      end=Math.max(e1,e2)+.02;
    }
  }else if(type==='hat'){
    const dec=get('decay',p.hat.decay),tone=get('tone',p.hat.tone),ln=step.len||1,L=ln>1?(.18+dec/100*.5)*Math.min(ln,4)/2:.03+dec/100*.12;
    const tau=L/3.2*(.85+.25*HV),rate=2**((tone-70)/100)*PR;
    const G={'909':.49,tick:.41,ring:.85,shaker:.6}[MD]||1;
    const amp=ctx.createGain();keep.push(amp);const lvl=gain(1.15*G*rnd(.06));
    let stopT;
    if(MD==='909'){
      const hp=biq('highpass',cap(7500*rate),.7),bp=biq('bandpass',cap(9000*rate),1),mix=gain(.12),tame=shp(2.2,'2x');
      bus.connect(hp);hp.connect(amp);mix.connect(bp);bp.connect(amp);amp.connect(tame);tame.connect(lvl);lvl.connect(out);
      stopT=ad(amp.gain,time,.9*3*A,.0005,tau);
      const n=nz(time,stopT-time);n.connect(bus);track(n);
      for(const f of [3400,5100,6800]){const o=osc('square',f*rate*rnd(.003));o.connect(mix);o.start(time);o.stop(stopT);track(o);}
    }else if(MD==='tick'){
      const t2=ln>1?tau:Math.min(tau,.006+dec*.0002),hp=biq('highpass',cap(9000*rate),.7);
      bus.connect(hp);hp.connect(amp);amp.connect(lvl);lvl.connect(out);
      stopT=ad(amp.gain,time,1.6*A,.0004,t2);const n=nz(time,stopT-time);n.connect(bus);track(n);
    }else if(MD==='ring'){
      const rm=ctx.createGain();rm.gain.value=0;keep.push(rm);const bp=biq('bandpass',cap(8200*rate),1.1),hp=biq('highpass',cap(6000*rate),.6),tame=shp(2.5,'2x'),x3=gain(.3);
      bus.connect(bp);bp.connect(hp);hp.connect(amp);amp.connect(tame);tame.connect(lvl);lvl.connect(out);
      stopT=ad(amp.gain,time,.9*4*A,.0006,tau);
      const o1=osc('square',560*rate*rnd(.003)),o2=osc('square',845*rate*rnd(.003)),o3=osc('square',1243*rate*rnd(.003)),m2=gain(.9);
      o2.connect(m2);m2.connect(rm.gain);o1.connect(rm);rm.connect(bus);o3.connect(x3);x3.connect(bus);
      for(const o of [o1,o2,o3]){o.start(time);o.stop(stopT);track(o);}
    }else{ // shaker
      const bp=biq('bandpass',cap(6200*rate),1.3);bus.connect(bp);bp.connect(amp);amp.connect(lvl);lvl.connect(out);
      stopT=ad(amp.gain,time,1.4*A*(.8+.2*HV),.009,tau*1.2);const n=nz(time,stopT-time);n.connect(bus);track(n);
    }
    end=stopT+.02;
  }else{ // clap
    const dec=get('decay',p.clap.decay),tone=get('tone',p.clap.tone),len=Math.min(step.len||1,3),bpF=cap((750+tone*15)*PR)*rnd(.02),tauT=(.05+dec*.0035)*len;
    const G={'909':.73,'808':1.47,snap:.89,big:.58}[MD]||1;
    const lvl=gain(2.1*G*rnd(.04)),glue=shp(MD==='big'?2:1.5);bus.connect(glue);glue.connect(lvl);lvl.connect(out);
    // hands: one noise source through a gate that opens n times; returns the time of the last burst
    const hands=(dest,n,gap,jit,tau)=>{const src=nz(time,.12),g=ctx.createGain();keep.push(g);src.connect(g);g.connect(dest);track(src,g);const P=g.gain;P.setValueAtTime(0,time);let t=time;
      for(let b=0;b<n;b++){const a=.85*A*(.6+.4*HV)*(b===n-1?1:.75+.25*Math.random());P.setValueAtTime(0,t);P.linearRampToValueAtTime(a,t+.0007);P.setTargetAtTime(0,t+.0012,tau);if(b<n-1)t+=gap+Math.random()*jit;}return t;};
    const tail=(t,f,q,l,tau)=>{const n=nz(t,tau*8),b=biq('bandpass',f,q),[g,e]=vca(b,l,.003,tau,0,t);n.connect(b);g.connect(bus);track(n,g);return e;};
    if(MD==='909'){
      const bp=biq('bandpass',bpF*1.25,1.6),hp=biq('highpass',500,.6);bp.connect(hp);hp.connect(bus);
      const t=hands(bp,3,.0105,.003,.003);end=tail(t,bpF*1.1,.9,.5*A*(.7+.3*HV),tauT)+.02;
    }else if(MD==='808'){
      const bp=biq('bandpass',bpF*1.05,3.2);bp.connect(bus);const t=hands(bp,3,.007,.002,.0022);end=tail(t,bpF,2,.38*A*(.7+.3*HV),tauT*.6)+.02;
    }else if(MD==='snap'){
      const n=nz(time,.05),b=biq('bandpass',cap(2300*PR*(.8+tone*.004)),2.2),[g,e]=vca(b,.9*A,.0006,.005+dec*.00008);n.connect(b);g.connect(bus);track(n,g);
      const o=osc('sine',1900*PR),[og,oe]=vca(o,.35*A,.0003,.004);o.frequency.exponentialRampToValueAtTime(1100*PR,time+.006);og.connect(bus);o.start(time);o.stop(oe);track(o,og);
      end=Math.max(e,oe)+.02;
    }else{ // big
      const split=gain(1),b1=biq('bandpass',bpF*.8,1.4),b2=biq('bandpass',cap(bpF*1.7),1.4);split.connect(b1);split.connect(b2);b1.connect(bus);b2.connect(bus);
      const t=hands(split,5,.006,.008,.0032);end=tail(t,bpF,.8,.55*A*(.7+.3*HV),tauT*1.15)+.02;
    }
  }
  return end;
};

/* TRACE SC-FORGE-01 (build 22): snares and claps rebuilt from the hard-techno snares and claps he sent (TKNVLT HT SNARE 1-4,
 * CLAP 1-4), measured layer by layer: body pitch path, sub, noise colour and how each band dies, burst spacing, and where
 * the sound is cut. What his references have and the old voices did not:
 *   - a body you can hear: a tone that drops onto its note in 20-40 ms (258 -> 172 Hz, 280 -> 194 Hz ...), driven so it
 *     has harmonics, with an octave-under thump under it (the old ones were a thin sine under a long hiss)
 *   - noise that holds, then is CUT (a gate at 0.1-0.3 s), instead of a hiss fading for half a second
 *   - claps centred on 0.8-2 kHz (the old ones sat at 2.5-3.5 kHz) and gated at 80-200 ms
 *   - everything through one saturator (glue), so the layers are welded into one dense hit
 * Snare:  BODY  osc (sine/triangle) dropping from f0*drop to f0 in dropT -> its own drive -> envelope (hold, then tau)
 *         MODE2 the second head (ratio, level, tau)   SUB an octave (or ratio) under the body
 *         NOISE hp -> lp -> peak -> envelope (hold, then tau)   CRACK 1-3 ms of bright noise at the stick hit
 * Clap:   HANDS one noise through a gate opened n times (gap, jitter), each burst decaying with bTau, louder to the last
 *         BAND  hp -> band-pass (+ an AIR band)   TAIL the room after the last burst (hold, then tau), optional BUZZ (the
 *         dense rave texture: the tail chopped at ~300 Hz)   BODY an optional low thump
 * then: glue (tanh k) -> gate (held to `gate`, cut in `rel`) -> level.
 * Knobs: DECAY = gate and tails (x2 per +40), TONE = body pitch and noise colour, SNAP = noise / crack level, PITCH = all
 * of it. Velocity: harder = more drop, brighter, more crack. RIM and SNAP keep their own voices.
 */
(()=>{
//            f0   drop  dropT  wave   body[lvl,hold,tau]   bdrv  m2[ratio,lvl,tau]   sub[ratio,lvl,tau]  nz[hp,lp,pkHz,pkDb,pkQ,lvl,hold,tau]          crack glue gate  rel   G
const S=(f0,drop,dropT,wave,body,bdrv,m2,sub,nz,crack,glue,gate,rel,G,x)=>Object.assign({f0,drop,dropT,wave,body,bdrv,m2,sub,nz,crack,glue,gate,rel,G},x||{});
const SN={
  classic:S(188, 1.5, .022,'sine',    [.9,.010,.035], 2.2, [1.6,.30,.025], [.5,.22,.035], [1100,9500, 4800,3,.8, .60,.030,.050], .32, 1.5, .24, .030,0.50),
  '909':  S(196, 1.4, .016,'triangle',[.8,.006,.030], 2.0, [1.75,.36,.020],[.5,.14,.03],  [1700,11000,7000,3,.7, .75,.040,.055], .36, 1.5, .27, .035,0.48),
  '808':  S(232, 1.25,.012,'sine',    [.95,.010,.050],1.6, [2.0,.14,.03],  null,          [2400,9000, 6000,2,.8, .42,.010,.045], .18, 1.8, .22, .030,0.53),
  break:  S(172, 1.65,.024,'sine',    [1.0,.014,.050],3.0, [1.55,.30,.03], [.5,.30,.045], [900, 9500, 3800,4,.7, .72,.030,.075], .30, 2.6, .30, .040,0.48),
  crush:  S(180, 1.5, .02, 'sine',    [.9,.012,.040], 2.6, [1.6,.25,.03],  [.5,.25,.04],  [1200,8000, 4200,3,.8, .70,.030,.070], .26, 3.0, .26, .030,0.49,{crush:7,crushLp:6500}),
  // from his references
  slam:   S(172, 1.5, .040,'sine',    [1.0,.015,.025],4.0, [1.55,.22,.03], [.5,.12,.03],  [1000,8500, 7000,3,.6, .70,.080,.050], .25, 6.0, .20, .040,0.40),   // SNARE 1: clipped, thick, noise held then cut
  hard:   S(194, 1.45,.030,'sine',    [.9,.006,.025], 2.6, [1.6,.18,.04],  [.5,.10,.025], [1800,9000, 4500,3,.6, .50,.110,.050], .65, 1.2, .27, .040,0.48),   // SNARE 2: crack, short body, bright held noise
  punch:  S(172, 1.25,.025,'sine',    [1.0,.012,.030],3.0, [1.6,.28,.025], [.55,.25,.03], [900, 9000, 3000,2,.7, .50,.015,.035], .28, 1.6, .18, .030,0.50),   // SNARE 3: dark, low thump, shorter
  thud:   S(129, 1.33,.020,'sine',    [1.0,.018,.030],3.0, [1.75,.35,.02], [.5,.50,.025], [700, 7000, 2500,3,.8, .40,.012,.032], .22, 2.0, .15, .025,0.50)   // SNARE 4: low knock, dark, short
};
//              n  gap    jit   bTau    band[hz,q]  hp   air[hz,q,lvl]    tail[lvl,hold,tau,hz,q]       body[hz,lvl,tau]  buzz[hz,depth] glue gate  rel   G
const C=(n,gap,jit,bTau,band,hp,air,tail,body,buzz,glue,gate,rel,G)=>({n,gap,jit,bTau,band,hp,air,tail,body,buzz,glue,gate,rel,G});
const CP={
  classic:C(4,.0090,.004,.0030,[1150,1.3], 450,[3200,1.0,.35],[.55,.010,.060,1050,1.0],null,           null,     2.4, .22, .030,1.00),
  '909':  C(3,.0105,.003,.0032,[1350,1.2], 550,[4000,.9,.45], [.60,.015,.085,1250,.9], null,           null,     2.2, .32, .040,.95),
  '808':  C(3,.0070,.002,.0024,[1050,2.0], 500,null,          [.45,.005,.040,1000,1.8],null,           null,     2.0, .16, .025,1.72),
  big:    C(5,.0065,.008,.0034,[950,1.2],  400,[1900,1.3,.70],[.65,.030,.090,1150,.8], [180,.25,.03],  null,     3.0, .30, .040,0.61),
  // from his references
  rave:   C(6,.0032,.0015,.0024,[1000,1.6],500,[3200,1.4,.12],[.85,.080,.200,1000,1.4],[160,.05,.05],  [330,.35],4.0, .095,.006,.85),   // CLAP 1: dense, buzzing mids, cut at ~95 ms
  hands:  C(4,.0115,.0015,.0040,[1050,1.1],750,[4200,.8,.20], [.70,.010,.032,1150,.9], null,           null,     2.4, .20, .040,.95),   // CLAP 2: four clear hands, natural tail
  tight:  C(3,.0085,.0020,.0030,[1400,1.4],500,[3500,1.2,.20],[.40,.004,.016,1400,1.2],null,           null,     2.6, .19, .020,1.83),   // CLAP 3: quick hands, short
  slap:   C(5,.0050,.0030,.0030,[1000,0.9],350,[3800,.7,.60], [.85,.060,.200,1000,.8], [200,.06,.04],  null,     3.4, .068,.005,.85)   // CLAP 4: wide, dense, cut at ~80 ms
};
globalThis.ACID_SC_FORGE={SN,CP};
const curves=new Map();
const curve=(key,fn,n=1025)=>{let c=curves.get(key);if(!c){c=new Float32Array(n);for(let i=0;i<n;i++)c[i]=fn(i/(n-1)*2-1);curves.set(key,c);}return c;};
/* One snare or clap hit of model MD into `out`. Returns the time it has ended, or null if MD isn't one of these. */
globalThis.acidSCHit=function(X){
  const {ctx,type,MD,time,step,p,out,get,accent:A,PR,HV,rnd,nz,track,keep}=X;
  const m=(type==='snare'?SN:CP)[MD];if(!m)return null;
  const SR=ctx.sampleRate,cap=f=>Math.min(SR*.44,Math.max(20,f));
  const gain=v=>{const g=ctx.createGain();g.gain.value=v;keep.push(g);return g;};
  const biq=(t,f,q,db)=>{const b=ctx.createBiquadFilter();b.type=t;b.frequency.value=cap(f);b.Q.value=q;if(db!==undefined)b.gain.value=db;keep.push(b);return b;};
  const shaper=(key,fn)=>{const w=ctx.createWaveShaper();w.curve=curve(key,fn);w.oversample='2x';keep.push(w);return w;};
  const sat=k=>shaper('t'+k,x=>Math.tanh(k*x)/Math.tanh(k));
  // attack, hold, then exponential decay with tau; lands on 0. Returns its end.
  const env=(g,t,a,att,hold,tau)=>{g.setValueAtTime(0,t);g.linearRampToValueAtTime(a,t+att);g.setValueAtTime(a,t+att+hold);g.setTargetAtTime(0,t+att+hold,tau);return t+att+hold+tau*7;};
  const dec=get('decay',type==='clap'?40:50),dk=Math.pow(2,(dec-(type==='clap'?40:50))/40),len=Math.min(step.len||1,3),lenMul=len>1?Math.pow(len,.7):1;
  const gateT=Math.max(.03,m.gate*dk*lenMul),rel=m.rel;
  // output: bus -> glue -> gate -> level
  const bus=gain(1),glue=sat(m.glue),pre=gain(1/Math.max(1,m.glue*.45)),gate=gain(0),lvl=gain(m.G*rnd(.03));
  bus.connect(pre);pre.connect(glue);
  let last=glue;
  if(m.crush){const st=shaper('q'+m.crush,x=>Math.round(x*m.crush)/m.crush),lp=biq('lowpass',m.crushLp*PR,.6);glue.connect(st);st.connect(lp);last=lp;}
  last.connect(gate);gate.connect(lvl);lvl.connect(out);
  const G=gate.gain;G.setValueAtTime(0,time);G.linearRampToValueAtTime(1,time+.0006);G.setValueAtTime(1,time+gateT);G.linearRampToValueAtTime(0,time+gateT+rel);
  const stopAt=time+gateT+rel+.01;let end=stopAt;
  if(type==='snare'){
    const tone=get('tone',p.snare.tone??70),sn=get('snap',p.snare.snap??70),T=(tone-70)/100,SN_=.45+sn/127;   // SNAP 70 = 1.0
    const f0=m.f0*Math.pow(2,T*.5)*PR*rnd(.004),dropR=1+(m.drop-1)*(.7+.3*HV)*(A>1?1.12:1),hv=.55+.45*HV;
    const tonal=(ratio,lvl,hold,tau,drv,wave)=>{
      const o=ctx.createOscillator();o.type=wave||'sine';o.frequency.setValueAtTime(f0*ratio*dropR,time);o.frequency.exponentialRampToValueAtTime(f0*ratio,time+m.dropT);
      const g=gain(0),e=env(g.gain,time,lvl*A*(1.1-.2*HV),.0008,hold,tau);
      if(drv>1){const d=sat(drv);o.connect(d);d.connect(g);}else o.connect(g);
      g.connect(bus);o.start(time);o.stop(Math.min(e,stopAt));track(o,g);};
    tonal(1,m.body[0],m.body[1],m.body[2]*dk,m.bdrv,m.wave);
    if(m.m2)tonal(m.m2[0],m.m2[1],0,m.m2[2]*dk,1,'sine');
    if(m.sub)tonal(m.sub[0],m.sub[1],m.body[1],m.sub[2]*dk,1.5,'sine');
    {const [hp,lp,pk,pkDb,pkQ,l,hold,tau]=m.nz,cf=Math.pow(2,T*1.2)*PR,d=Math.min(stopAt-time,hold+tau*dk*8+.01),n=nz(time,d);
      const h=biq('highpass',hp*cf,.6),lo=biq('lowpass',lp*cf*(.75+.25*HV),.6),pe=biq('peaking',pk*cf,pkQ,pkDb),g=gain(0);
      env(g.gain,time,l*SN_*A*hv,.0012,hold*dk,tau*dk);n.connect(h);h.connect(lo);lo.connect(pe);pe.connect(g);g.connect(bus);track(n,h,lo,pe,g);}
    if(m.crack>0){const n=nz(time,.03),h=biq('highpass',3200*PR,.7),g=gain(0);env(g.gain,time,m.crack*SN_*A*(.4+.6*HV),.0004,0,.0025);n.connect(h);h.connect(g);g.connect(bus);track(n,h,g);}
  }else{
    const tone=get('tone',p.clap.tone??70),T=(tone-70)/100,cf=Math.pow(2,T*1.2)*PR*rnd(.02),hv=.6+.4*HV;
    const hands=gain(0),src=nz(time,m.n*(m.gap+m.jit)+.05),hp=biq('highpass',m.hp*cf,.6),bp=biq('bandpass',m.band[0]*cf,m.band[1]);
    src.connect(hands);hands.connect(hp);hp.connect(bp);bp.connect(bus);track(src,hands,hp,bp);
    if(m.air){const ab=biq('bandpass',m.air[0]*cf,m.air[1]),ag=gain(m.air[2]);hp.connect(ab);ab.connect(ag);ag.connect(bus);}
    const H=hands.gain;H.setValueAtTime(0,time);let t=time;
    for(let b=0;b<m.n;b++){const a=1.6*A*hv*(.7+.3*b/Math.max(1,m.n-1))*(b===m.n-1?1:.85+.15*Math.random());
      H.setValueAtTime(0,t);H.linearRampToValueAtTime(a,t+.0006);H.setTargetAtTime(0,t+.001,m.bTau);if(b<m.n-1)t+=m.gap+(Math.random()-.5)*m.jit;}
    {const [l,hold,tau,hz,q]=m.tail,d=Math.min(stopAt-t,hold*dk+tau*dk*8+.01),n=nz(t,Math.max(.02,d)),tb=biq('bandpass',hz*cf,q),th=biq('highpass',m.hp*cf,.6),g=gain(0);
      env(g.gain,t,l*A*hv,.002,hold*dk,tau*dk);n.connect(th);th.connect(tb);
      if(m.buzz){const bz=gain(1-m.buzz[1]),bo=ctx.createOscillator(),bg=gain(m.buzz[1]);bo.type='square';bo.frequency.value=m.buzz[0]*PR;bo.connect(bg);bg.connect(bz.gain);tb.connect(bz);bz.connect(g);bo.start(t);bo.stop(stopAt);track(bo,bz,bg);}
      else tb.connect(g);
      g.connect(bus);track(n,tb,th,g);}
    if(m.body){const [hz,l,tau]=m.body,o=ctx.createOscillator(),g=gain(0);o.frequency.setValueAtTime(hz*1.4*PR,time);o.frequency.exponentialRampToValueAtTime(hz*PR,time+.02);
      const e=env(g.gain,time,l*A,.001,0,tau*dk);o.connect(g);g.connect(bus);o.start(time);o.stop(Math.min(e,stopAt));track(o,g);}
  }
  return end;
};
})();

/* ACID-X — song edition. Derived from the supplied ACID_MASTER_BLASTER_X.
 * TRACE CORE-01: retain the original five-track, eight-pattern schema.
 * SRC: user-supplied createEmptyStep/createEmptyPattern/migratePattern/ARCS.
 * IMPL: pure state, validation, phrase resolution and arrangement functions.
 */
'use strict';
(function (root) {
  const TRACK_CONFIG = [
    { id:'bass', label:'303', type:'bass', cls:'t-bass' },
    { id:'kick', label:'BD', type:'drum', cls:'t-drum', inputId:'load-kick' },
    { id:'snare',label:'SD', type:'drum', cls:'t-drum', inputId:'load-snare' },
    { id:'hat',label:'CH',type:'drum',cls:'t-drum',inputId:'load-hat' },
    { id:'clap',label:'CP',type:'drum',cls:'t-drum',inputId:'load-clap' },
    { id:'acid2',label:'TB2',type:'bass',cls:'t-bass t-acid2' }
  ];
  const TRACKS = TRACK_CONFIG.map(t=>t.id);
  const clamp = (v,lo,hi)=>Math.min(hi,Math.max(lo,v));
  const finite = (v,f=0)=>typeof v==='number' && Number.isFinite(v) ? v : f;
  const integer = (v,lo,hi,f=lo)=>clamp(Math.round(finite(v,f)),lo,hi);
  const clone = v=>JSON.parse(JSON.stringify(v));
  const uid = ()=>globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  const object = v=>v !== null && typeof v==='object' && !Array.isArray(v);
  const safeText = (v,f='',n=80)=>typeof v==='string'?v.slice(0,n):f;
  const CONDITIONS=['always','every2','every3','every4','first','not1st','rand25','rand50','rand75'];
  const SCALE_INTERVALS={chromatic:[0,1,2,3,4,5,6,7,8,9,10,11],minor:[0,2,3,5,7,8,10],major:[0,2,4,5,7,9,11],phrygian:[0,1,3,5,7,8,10],dorian:[0,2,3,5,7,9,10],pentatonic:[0,3,5,7,10],blues:[0,3,5,6,7,10],whole:[0,2,4,6,8,10]};
  const SCALES={techno:[0,0,-12,12,-5],acid:[0,1,3,5,7,8,10,12,15,-12],house:[0,3,5,7,10,12],dnb:[0,3,7,10,12,-12],dubstep:[0,0,-12,12,7,10]};
  function createEmptyStep(){return {on:false,n:0,a:false,s:false,t:false,gate:50,rest:false,cond:'always',offset:0,r:1,p:1,len:1,l:{}};}
  const NS=32; // TRACE STEPS32-01: every loop holds 32 steps (2 bars of 1/16).
  function createEmptyPattern(stepCount=NS){return Object.assign({stepCount:integer(stepCount,1,NS,NS),reso:1},Object.fromEntries(TRACKS.map(t=>[t,Array.from({length:NS},createEmptyStep)])));}
  /* Copy bar 1 into bar 2 for every lane whose bar 2 is empty (used for old 16-step loops and 16-step generators). */
  function loopFill(p,n=16){for(const t of TRACKS){const a=p[t];if(!Array.isArray(a))continue;if(a.slice(n,NS).some(s=>s&&(s.on||s.rest)))continue;for(let i=n;i<NS;i++)a[i]=clone(a[i%n]);}
    for(const k of ['stabs','vox'])if(Array.isArray(p[k])&&!p[k].slice(n).some(Boolean))for(let i=n;i<NS;i++)p[k][i]=p[k][i%n]?clone(p[k][i%n]):0;
    if(object(p.dmotion))for(const t of Object.keys(p.dmotion)){const a=p.dmotion[t];if(Array.isArray(a)&&!a.slice(n).some(v=>v!==null))for(let i=n;i<NS;i++)a[i]=a[i%n];}
    for(const mk of ['motion','motion2'])if(object(p[mk]))for(const k of Object.keys(p[mk])){const a=p[mk][k];if(Array.isArray(a)&&!a.slice(n).some(v=>v!==null))for(let i=n;i<NS;i++)a[i]=a[i%n];}
    if(object(p.enh))for(const t of Object.keys(p.enh)){const m=p.enh[t];for(const key of ['base','out'])if(Array.isArray(m[key]))for(let i=n;i<NS;i++)m[key][i]=clone(m[key][i%n]);}
    for(const k of ['tb','tb2'])if(object(p[k])&&Array.isArray(p[k].time)&&!p[k].time.slice(n).some(x=>x!=='rest'))for(let i=n;i<NS;i++)p[k].time[i]=p[k].time[i%n];
    p.stepCount=NS;return p;}
  function migrateStep(raw){
    const s=object(raw)?raw:{}; const out=createEmptyStep();
    for(const k of ['on','a','s','t','rest']) out[k]=!!s[k];
    out.n=integer(s.n,-24,24,0); out.gate=integer(s.gate,10,100,50);
    out.offset=integer(s.offset,-50,50,0); out.r=integer(s.r,1,4,1);
    out.p=clamp(finite(s.p,finite(s.prob,1)),0,1); out.len=integer(s.len,1,NS,1);
    out.cond=CONDITIONS.includes(s.cond)?s.cond:'always';
    if(object(s.l)) for(const k of ['cutoff','res','env','decay','accent','drive','lfoRate','lfoAmt','porta','unison','detune','sub','chorus','crush','tune','tone','punch','trans','snap','vel']){
      if(Number.isFinite(s.l[k])) out.l[k]=clamp(s.l[k],k==='tune'?-24:0,100);
    }
    if(typeof s.kickId==='string' && (s.kickId==='original'||KICK_PRESETS.some(k=>k.id===s.kickId))) out.kickId=s.kickId;
    if(s.x===true) out.x=true; // TRACE ENH-01: ghost added by Enhance
    return out;
  }
  /* TRACE ENH-01: compact step storage for Enhance takes (0 = empty default step). */
  const ENH_FEELS=['groove','build','drop','break'];
  const STAB_SHAPES=['bow','rubber','squelch','dub']; // TRACE STAB-01
  // TRACE MIXER-03: one validator for the jam mix and per-section mixes.
  function cleanMixer(M){M=object(M)?M:{};const defPan={hat:20,clap:-15},out={};for(const t of TRACKS){const m=object(M[t])?M[t]:{};
    out[t]={level:integer(m.level,0,100,80),pan:integer(m.pan,-100,100,defPan[t]??0),echo:integer(m.echo,0,100,0),space:integer(m.space,0,100,0),
      tone:integer(m.tone,-100,100,0),drive:integer(m.drive,0,100,0),filter:integer(m.filter,-100,100,0),decay:integer(m.decay,-100,100,0),pitch:integer(m.pitch,-12,12,0)};}return out;}
  function packStep(s){const m=migrateStep(s),d=createEmptyStep(),o={};for(const k of Object.keys(m)){if(k==='l'){if(Object.keys(m.l).length)o.l=m.l;}else if(m[k]!==d[k])o[k]=m[k];}return Object.keys(o).length?o:0;}
  function unpackStep(v){return migrateStep(object(v)?v:{});}
  function migratePattern(raw){
    const p=object(raw)?raw:{}; const legacy=!Array.isArray(p.bass)||p.bass.length<=16; const out=createEmptyPattern(legacy?Math.min(16,integer(p.stepCount,1,16,16)):p.stepCount);
    out.reso=[1,2,4].includes(p.reso)?p.reso:1;
    for(const t of TRACKS) for(let i=0;i<NS;i++) out[t][i]=migrateStep(p[t]?.[i]);
    if(object(p.enh)){const e={};for(const t of TRACKS){const m=p.enh[t];if(!object(m)||!Array.isArray(m.base)||!Array.isArray(m.out))continue;
      e[t]={seed:integer(m.seed,1,2147483646,1),amt:integer(m.amt,0,100,35),feel:ENH_FEELS.includes(m.feel)?m.feel:'groove',base:Array.from({length:NS},(_,i)=>packStep(unpackStep(m.base[i]))),out:Array.from({length:NS},(_,i)=>packStep(unpackStep(m.out[i])))};}
      if(Object.keys(e).length)out.enh=e;}
    // TRACE MOTION-01: recorded fader moves, one value (or null) per step.
    if(object(p.dmotion)){const dm={};for(const t of ['kick','snare','hat','clap']){const a0=p.dmotion[t];if(!Array.isArray(a0))continue;const a=Array.from({length:NS},(_,i)=>typeof a0[i]==='number'&&Number.isFinite(a0[i])?clamp(Math.round(a0[i]),-12,12):null);if(a.some(x=>x!==null))dm[t]=a;}if(Object.keys(dm).length)out.dmotion=dm;}
    for(const mk of ['motion','motion2'])if(object(p[mk])){const m={};for(const k of ['cutoff','res','env','decay','accent','drive']){if(!Array.isArray(p[mk][k]))continue;const a=Array.from({length:NS},(_,i)=>{const v=p[mk][k][i];return typeof v==='number'&&Number.isFinite(v)?clamp(Math.round(v),0,100):null;});if(a.some(x=>x!==null))m[k]=a;}if(Object.keys(m).length)out[mk]=m;}
    // TRACE VOX-01: vocal slices played from KEYS and recorded into the loop: {id (clip), sl (phrase|0-3), st (semitones), len}.
    if(Array.isArray(p.vox)){const vx=Array.from({length:NS},(_,i)=>{const e=p.vox[i];if(!object(e)||typeof e.id!=='string'||!e.id)return 0;const sl=e.sl==='phrase'?'phrase':integer(e.sl,0,3,0);return {id:e.id.slice(0,64),sl,st:integer(e.st,-36,36,0),len:integer(e.len,1,NS,1)};});if(vx.some(Boolean))out.vox=vx;}
    // TRACE TB-MODE-01: TB-style pitch list + time list behind the 303 lane.
    if(object(p.tb)){const pitch=Array.isArray(p.tb.pitch)?p.tb.pitch.slice(0,NS).filter(object).map(e=>({n:integer(e.n,-36,36,0),a:!!e.a,s:!!e.s})):[];const time=Array.from({length:NS},(_,i)=>['note','tie','rest'].includes(p.tb.time?.[i])?p.tb.time[i]:'rest');out.tb={pitch,time};if(typeof p.tbSig==='string')out.tbSig=p.tbSig.slice(0,24);}
    if(object(p.tb2)){const pitch=Array.isArray(p.tb2.pitch)?p.tb2.pitch.slice(0,NS).filter(object).map(e=>({n:integer(e.n,-36,36,0),a:!!e.a,s:!!e.s})):[];const time=Array.from({length:NS},(_,i)=>['note','tie','rest'].includes(p.tb2.time?.[i])?p.tb2.time[i]:'rest');out.tb2={pitch,time};if(typeof p.tbSig2==='string')out.tbSig2=p.tbSig2.slice(0,24);}
    if(Array.isArray(p.stabs)){const st=Array.from({length:NS},(_,i)=>{const e=p.stabs[i];return object(e)?{n:integer(e.n,-36,36,0),sh:STAB_SHAPES.includes(e.sh)?e.sh:'bow',len:integer(e.len,1,NS,1)}:0;});if(st.some(Boolean))out.stabs=st;}
    if(legacy&&out.stepCount===16)loopFill(out);
    return out;
  }
  const patStepCount=p=>integer(p?.stepCount,1,NS,NS);
  const patternTicks=p=>patStepCount(p)*([1,2,4].includes(p?.reso)?p.reso:1);
  const clonePattern=p=>migratePattern(clone(p));
  function evalCondition(cond,bar,rng=Math.random){
    const b=bar+1;
    if(cond==='every2')return b%2===0;
    if(cond==='every3')return b%3===0;
    if(cond==='every4')return b%4===0;
    if(cond==='first')return b===1;
    if(cond==='not1st')return b>1;
    if(cond==='rand25')return rng()<.25;
    if(cond==='rand50')return rng()<.5;
    if(cond==='rand75')return rng()<.75;
    return true;
  }
  function snapToScale(note,scale){
    if(!scale?.lock||scale.mode==='chromatic')return clamp(note,-24,24);
    const intervals=SCALE_INTERVALS[scale.mode]||SCALE_INTERVALS.minor;
    let best=0,dist=Infinity;
    for(let n=-24;n<=24;n++){
      if(!intervals.includes(((n-scale.root)%12+12)%12))continue;
      const d=Math.abs(note-n); if(d<dist){best=n;dist=d;}
    }
    return best;
  }
  function euclidean(pulses,steps){
    steps=integer(steps,1,32,16);pulses=integer(pulses,0,steps,0);
    if(!pulses)return Array(steps).fill(0);if(pulses===steps)return Array(steps).fill(1);
    const pattern=[],counts=[],remainders=[pulses];let divisor=steps-pulses,level=0;
    while(true){counts.push(Math.floor(divisor/remainders[level]));remainders.push(divisor%remainders[level]);divisor=remainders[level];level++;if(remainders[level]<=1)break;}
    counts.push(divisor);
    function build(l){if(l===-1)pattern.push(0);else if(l===-2)pattern.push(1);else{for(let i=0;i<counts[l];i++)build(l-1);if(remainders[l])build(l-2);}}
    build(level);const first=pattern.indexOf(1);return pattern.slice(first).concat(pattern.slice(0,first));
  }
  function noteName(semi){return ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][((semi%12)+12)%12]+(Math.floor(semi/12)+2);}
  const DEFAULT_PARAMS={
    syn:{cutoff:50,res:80,env:70,decay:40,accent:50,drive:20,wave:'sawtooth',sub:0,lfoRate:40,lfoAmt:0,porta:0,unison:0,detune:8,chorus:0,crush:0,filterType:'lowpass',model:'classic'},
    syn2:{cutoff:58,res:72,env:62,decay:30,accent:60,drive:30,wave:'square',sub:0,lfoRate:40,lfoAmt:0,porta:0,unison:0,detune:8,chorus:0,crush:0,filterType:'lowpass',model:'classic'},
    drm:{kick:{tune:30,decay:50,tone:70,punch:60,trans:50,model:'classic'},snare:{snap:70,tone:70,model:'classic'},hat:{decay:20,tone:70,model:'classic'},clap:{decay:40,tone:70,model:'classic'}},
    fx:{delay:0,verb:0,vol:70,rave:35,fb:50,size:50,glue:35},deck:{vol:80,speed:100,lo:0,hi:0},scale:{root:0,mode:'chromatic',lock:false},
    engine:{euclid:Object.fromEntries(TRACKS.map(t=>[t,{p:0,s:16}])),poly:Object.fromEntries(TRACKS.map(t=>[t,null])),shift:Object.fromEntries(TRACKS.map(t=>[t,0])),arp:{active:false,mode:'up',rate:2,octs:2,gate:50}}
  };
  function cleanParams(raw){
    const p=object(raw)?raw:{};const d=clone(DEFAULT_PARAMS);
    for(const cat of ['syn','syn2','fx','deck'])for(const [k,v] of Object.entries(d[cat])){
      if(typeof v==='number')d[cat][k]=clamp(finite(p[cat]?.[k],v),k==='speed'?50:0,k==='speed'?200:100);
    }
    for(const t of ['kick','snare','hat','clap']){for(const [k,v] of Object.entries(d.drm[t]))if(typeof v==='number')d.drm[t][k]=clamp(finite(p.drm?.[t]?.[k],v),0,100);d.drm[t].model=acidDrumModel(t,p.drm);}
    if(['square','sawtooth'].includes(p.syn?.wave))d.syn.wave=p.syn.wave;
    if(['lowpass','bandpass','highpass'].includes(p.syn?.filterType))d.syn.filterType=p.syn.filterType;
    d.syn.model=p.syn?.model==='ladder-v2'?'ladder-v2':'classic';
    if(['square','sawtooth'].includes(p.syn2?.wave))d.syn2.wave=p.syn2.wave;if(['lowpass','bandpass','highpass'].includes(p.syn2?.filterType))d.syn2.filterType=p.syn2.filterType;d.syn2.model=p.syn2?.model==='ladder-v2'?'ladder-v2':'classic';
    d.scale={root:integer(p.scale?.root,0,11,0),mode:Object.hasOwn(SCALE_INTERVALS,p.scale?.mode)?p.scale.mode:'chromatic',lock:!!p.scale?.lock};
    for(const t of TRACKS){d.engine.euclid[t]={p:integer(p.engine?.euclid?.[t]?.p,0,NS,0),s:integer(p.engine?.euclid?.[t]?.s,1,NS,16)};d.engine.poly[t]=p.engine?.poly?.[t]?integer(p.engine.poly[t],1,32,16):null;d.engine.shift[t]=integer(p.engine?.shift?.[t],-50,50,0);}   /* TRACE GROOVE-TRACK-01: per-track SHIFT (ms) and LENGTH 1-32 replace the global swing */
    const a=p.engine?.arp||{};d.engine.arp={active:!!a.active,mode:['up','down','updown','random','order'].includes(a.mode)?a.mode:'up',rate:[1,2,4,8].includes(a.rate)?a.rate:2,octs:integer(a.octs,1,4,2),gate:integer(a.gate,10,100,50)};
    return d;
  }
  /* TRACE KICK-01: each role stores an independent patch or sample reference.
   * SRC: supplied synthDrum kick layers; new timbres are original design choices.
   * IMPL: no stateful EQ/fader morph is needed to switch roles. */
  /* TRACE KICK-BANK-02 (build 24): BUILD and DROP are the kick you picked on the KICK screen, played with other settings:
   * BUILD lighter (shorter, less low end, quieter), DROP heavier (longer, harder, more drive). They keep the kick's own
   * note now (TUNE 30): their TUNE values were written for the kick before the kick types, where 50 was normal, so on
   * today's scale (30 = the kick's own note, 4 steps = 1 semitone) they played it 2.5 to 10 semitones higher. */
  const KICK_PRESETS=[
    {id:'build-A',role:'build',letter:'A',name:'TIGHT',desc:'Short and dry; the low end held back for the build.',tune:30,decay:22,tone:40,punch:45,trans:55,hp:60,drive:25,gain:0.6},
    {id:'build-B',role:'build',letter:'B',name:'WOOD',desc:'Woody attack with a compact mid body.',tune:30,decay:28,tone:50,punch:55,trans:45,hp:70,drive:22,gain:0.5},
    {id:'build-C',role:'build',letter:'C',name:'GRIT',desc:'Driven upper body, reduced sub.',tune:30,decay:30,tone:75,punch:60,trans:60,hp:85,drive:70,gain:0.48},
    {id:'build-D',role:'build',letter:'D',name:'TICK',desc:'Very short, bright and a semitone up, for fast rolls.',tune:34,decay:10,tone:65,punch:30,trans:85,hp:110,drive:15,gain:0.45},
    {id:'drop-A',role:'drop',letter:'A',name:'SLAM',desc:'Hard knock, driven body that cuts through on any speaker.',tune:30,decay:52,tone:62,punch:92,trans:85,hp:30,drive:55,gain:0.95},
    {id:'drop-B',role:'drop',letter:'B',name:'THUNDER',desc:'Deep driven body with a long controlled tail.',tune:30,decay:70,tone:55,punch:88,trans:75,hp:30,drive:60,gain:0.95},
    {id:'drop-C',role:'drop',letter:'C',name:'CRUSHER',desc:'Heavily driven, bright, aggressive attack.',tune:30,decay:58,tone:90,punch:100,trans:95,hp:34,drive:85,gain:0.85},
    {id:'drop-D',role:'drop',letter:'D',name:'SUBSTORM',desc:'Long low body a semitone down, saturated so the sub reads on small speakers.',tune:26,decay:82,tone:50,punch:86,trans:78,hp:28,drive:60,gain:0.97}
  ];
  /* the build 5-23 bank values: a saved patch still equal to these (never edited) moves to the new ones */
  const PREV_KICKS={'build-A':[50,22,40,45,55,60,25,.6],'build-B':[60,28,50,55,45,70,22,.5],'build-C':[48,30,75,60,60,85,70,.48],'build-D':[70,10,65,30,85,110,15,.45],'drop-A':[46,52,62,92,85,30,55,.95],'drop-B':[43,70,55,88,75,30,60,.95],'drop-C':[46,58,90,100,95,34,85,.85],'drop-D':[40,82,50,86,78,28,60,.97]};
  /* TRACE FORGE-02: the v4 kick bank values; a saved patch still equal to these is moved to the new values. */
  const OLD_KICKS={'build-A':[53,12,35,35,60,115,12,.55],'build-B':[64,19,52,52,48,125,24,.54],'build-C':[50,23,80,64,65,160,58,.48],'build-D':[72,6,65,22,85,190,8,.52],'drop-A':[36,48,68,94,90,25,43,.94],'drop-B':[29,82,45,86,79,24,30,.95],'drop-C':[40,57,94,100,96,28,87,.77],'drop-D':[23,91,30,78,78,23,22,.97]};
  const ARCS={
    acid:[['intro',8,.1],['build',8,.3],['groove',16,.5],['rise',8,.7],['peak',8,.9],['break',4,.2],['drop',8,.95],['groove',8,.6],['outro',8,.2]],
    techno:[['intro',8,.15],['build',8,.4],['groove',16,.65],['rise',8,.8],['peak',8,1],['break',4,.1],['drop',16,1],['groove',8,.7],['outro',4,.2]],
    house:[['intro',8,.2],['groove',16,.5],['build',8,.65],['peak',8,.8],['break',8,.3],['drop',8,.85],['groove',16,.6],['outro',8,.2]],
    dnb:[['intro',4,.2],['build',8,.5],['peak',16,.9],['break',4,.15],['drop',8,1],['groove',8,.7],['outro',4,.2]],
    dubstep:[['intro',8,.15],['build',8,.5],['break',4,.1],['drop',8,1],['groove',4,.6],['build',4,.7],['drop',8,1],['outro',4,.15]]
  };
  for(const g of Object.keys(ARCS)) ARCS[g]=ARCS[g].map(([phase,bars,intensity])=>({phase,bars,intensity}));
  const PHASES=['intro','groove','build','rise','predrop','drop','peak','break','outro'];
  const PHASE_LABELS={intro:'INTRO',groove:'GROOVE',build:'BUILD',rise:'RISE',predrop:'PRE-DROP',drop:'DROP',peak:'PEAK',break:'BREAKDOWN',outro:'OUTRO'};
  /* Suggestions below are editable arrangement choices, not universal genre rules. */
  const GUIDANCE={
    intro:{aim:'Introduce the pulse and one identifiable motif. Leave room to add layers.',bass:'A few filtered notes can establish the motif without revealing the full phrase.',kick:'Try Build A or B; a full kick is also a valid mixing intro.',snare:'Leave empty, or use an occasional accent.',hat:'A simple repeating hat can introduce the pulse.',clap:'Optional; reserve a regular backbeat for the groove.',fx:'A quiet atmosphere or short delay tail can establish space.'},
    groove:{aim:'Let the main loop become familiar. Use small variations at phrase boundaries.',bass:'Use the complete bass motif; vary one or two notes near the end.',kick:'Keep a stable kick and bass relationship. Select any bank that fits.',snare:'Place the main backbeat or a sparse supporting pattern.',hat:'Use a consistent hat pattern, with a small end-of-phrase variation.',clap:'Support or alternate the snare rather than filling every gap.',fx:'Keep space for a transition at the end of this section.'},
    build:{aim:'Increase anticipation over a defined number of bars.',bass:'Thin the low end or tease a shortened version of the motif.',kick:'Try a dedicated build kick; its patch stays separate from the drop kick.',snare:'Try increasing roll density near the end, rather than throughout.',hat:'Increase density or brightness gradually.',clap:'Optional support; leave space around the snare roll.',fx:'A rising filter or delay movement can make the bar count audible.'},
    rise:{aim:'Make the next downbeat predictable, then leave room for the impact.',bass:'Repeat a recognizable fragment or open the filter.',kick:'Use Build C/D, or remove kicks in the final bar.',snare:'A short accelerating fill can mark the final one or two bars.',hat:'Build density; remove some layers before the impact.',clap:'A few accents can support the countdown.',fx:'A brief Beat Grid variation can mark the last bar.'},
    predrop:{aim:'Create a short transition that contrasts with the drop.',bass:'Try removing the low bass or leaving one held motif.',kick:'A short build kick, or no kick, leaves space for the drop.',snare:'Use a fill, a final accent, or intentional silence.',hat:'Consider a pause before the downbeat.',clap:'An isolated accent is often enough.',fx:'Try a one-bar chop. Release it before or on the drop.'},
    drop:{aim:'Return the defining rhythm with a clear first downbeat.',bass:'Play the main motif. Check that the kick and bass have room.',kick:'Choose Drop A/B/C/D for a separate full-body kick sound.',snare:'Restore the backbeat; leave the first kick transient clear.',hat:'Bring back the rhythmic layer that was held out of the build.',clap:'Support the backbeat, or keep it absent for contrast.',fx:'Keep the initial transient clear; add fills later in the phrase.'},
    peak:{aim:'Sustain the highest intended intensity without changing every bar.',bass:'A full phrase and selected accents can carry the section.',kick:'Use a drop bank patch with a tail that suits the tempo.',snare:'Keep the groove intact; add fills at phrase endings.',hat:'A fuller hat pattern can add movement.',clap:'Layer only where it improves the rhythm.',fx:'Use brief changes, leaving the core rhythm recognizable.'},
    break:{aim:'Reduce rhythmic density and make the returning groove feel distinct.',bass:'Try sustained notes, a filtered motif, or silence.',kick:'Try no kick or a light build patch.',snare:'Usually a useful place to remove the regular backbeat.',hat:'Remove or simplify the repeating hats.',clap:'Sparse accents can preserve a sense of time.',fx:'A reverb or delay tail can connect the surrounding sections.'},
    outro:{aim:'Remove layers in a controlled order and give the track an ending.',bass:'Reduce the motif, close the filter, or leave only drums.',kick:'Keep a stable kick, then remove it at the chosen ending.',snare:'Simplify fills and gradually remove the backbeat.',hat:'A simple hat can support the final transition.',clap:'Optional; remove it before the last phrase for contrast.',fx:'Leave enough tail after the final note when recording.'}
  };
  const GENRE_NOTES={acid:'Acid: keep the 303 motif identifiable; use accent, slide and filter contrast.',techno:'Techno: a repeated groove can carry longer sections; try subtractive transitions.',house:'House: try a stable four-beat kick and a recognizable repeating backbeat.',dnb:'DnB: try broken kick placement with a strong snare backbeat; count bars at the displayed tempo.',dubstep:'Dubstep: a half-time backbeat can leave space for bass phrases and drop contrast.'};
  function newSection(type='intro',bars=8){return {id:uid(),name:PHASE_LABELS[type]||'SECTION',type:PHASES.includes(type)?type:'groove',bars:integer(bars,1,128,8),energy:['drop','peak'].includes(type)?.95:type==='break'?.2:.5,kickId:['drop','peak'].includes(type)?'drop-A':'build-A',lanes:Object.fromEntries(TRACKS.map(t=>[t,[]])),mutes:Object.fromEntries(TRACKS.map(t=>[t,false])),grid:null};}
  function newSong(genre='acid'){
    const arc=ARCS[genre]||ARCS.acid;
    return {title:'UNTITLED ARRANGEMENT',genre:Object.hasOwn(ARCS,genre)?genre:'acid',loop:false,seed:1729,sections:arc.map(a=>Object.assign(newSection(a.phase,a.bars),{energy:a.intensity}))};
  }
  function defaultState(){return {
    v:3,bpm:140,currentPattern:0,chain:[0],chainIndex:0,lastPresetName:'Techno Rumble',lastPresetType:'techno',patterns:Array.from({length:8},()=>createEmptyPattern()),params:clone(DEFAULT_PARAMS),
    samplesMeta:{kick:null,snare:null,hat:null,clap:null},sampleRefs:{kick:null,snare:null,hat:null,clap:null},mutes:Object.fromEntries(TRACKS.map(t=>[t,false])),solos:Object.fromEntries(TRACKS.map(t=>[t,false])),patternNames:Array(8).fill(''),
    clips:[],song:newSong(),kickBank:{active:'original',followSong:true,v:2,patches:clone(KICK_PRESETS).map(k=>({...k,sampleId:null}))},scenes:Array(8).fill(null),midiMap:null,stepOct:0,stab:{shape:'bow',oct:0,snap:false},vocal:{clips:[],active:null,loop:{on:false,bars:4},fx:{filter:0,pitch:0,crush:0,delay:20,verb:15,level:80}},sound:{mix:true,kick:true,hat:true,snare:true,clap:true,acid:true,dub:true,fkick:true,fsnare:true,fhat:true,fclap:true},xfade:{a:null,b:null,pos:0},mixer:cleanMixer({})
  };}
  function cleanClip(raw){
    if(!object(raw)||!Array.isArray(raw.patterns)||!raw.patterns.length)return null;
    const c={id:safeText(raw.id,uid(),64),name:safeText(raw.name,'LOOP',32),patterns:raw.patterns.slice(0,128).map(p=>{const m=migratePattern(p);delete m.enh;return m;}),params:cleanParams(raw.params),sampleRefs:{},kickId:KICK_PRESETS.some(k=>k.id===raw.kickId)?raw.kickId:'original'};
    for(const t of ['kick','snare','hat','clap'])c.sampleRefs[t]=typeof raw.sampleRefs?.[t]==='string'?raw.sampleRefs[t]:null;
    c.ticks=c.patterns.reduce((n,p)=>n+patternTicks(p),0); return c;
  }
  const clipTicks=c=>c.patterns.reduce((n,p)=>n+patternTicks(p),0);
  function resolveClip(c,tick){
    if(!c||!c.patterns?.length)return null; const len=clipTicks(c);let pos=((tick%len)+len)%len;
    for(const p of c.patterns){const t=patternTicks(p);if(pos<t)return {pattern:p,index:Math.floor(pos/p.reso),fire:pos%p.reso===0,stepTicks:p.reso};pos-=t;}return null;
  }
  function totalBars(song){return song.sections.reduce((n,s)=>n+s.bars,0);}
  function songPosition(song,tick){
    const total=totalBars(song)*16;if(!total)return null;
    if(tick>=total&&!song.loop)return null;
    let pos=((tick%total)+total)%total,start=0;
    for(let i=0;i<song.sections.length;i++){const s=song.sections[i];if(pos<s.bars*16)return {section:s,index:i,localTick:pos,startTick:start,bar:Math.floor(pos/16),totalTicks:total};pos-=s.bars*16;start+=s.bars*16;}
    return null;
  }
  function resolveSongLane(state,pos,track){
    if(!pos||pos.section.mutes?.[track])return null;
    const slot=pos.section.lanes[track].find(s=>pos.localTick>=s.start*16&&pos.localTick<(s.start+s.bars)*16);
    if(!slot)return null;const clip=state.clips.find(c=>c.id===slot.clipId);if(!clip)return null;
    const r=resolveClip(clip,pos.localTick-slot.start*16+(slot.offset||0));return r?{...r,clip,slot,step:r.pattern[track][r.index]}:null;
  }
  function placeClip(section,track,clipId,start=0,bars=section.bars-start){
    if(!TRACKS.includes(track))throw new Error('Unknown track');
    start=integer(start,0,section.bars-1,0);bars=integer(bars,1,section.bars-start,1);const end=start+bars;
    const next=[];
    for(const b of section.lanes[track]){
      const be=b.start+b.bars;
      if(be<=start||b.start>=end){next.push(b);continue;}
      if(b.start<start)next.push({...b,bars:start-b.start});
      if(be>end)next.push({...b,id:uid(),start:end,bars:be-end,offset:(b.offset||0)+(end-b.start)*16});
    }
    next.push({id:uid(),clipId,start,bars,offset:0});section.lanes[track]=next.sort((a,b)=>a.start-b.start);
  }
  function resizeSection(section,bars){
    const previous=section.bars;section.bars=integer(bars,1,128,previous);
    for(const t of TRACKS){section.lanes[t]=section.lanes[t].filter(b=>b.start<section.bars).map(b=>({...b,bars:b.start+b.bars===previous?section.bars-b.start:Math.min(b.bars,section.bars-b.start)}));}
  }
  function validateState(raw){
    if(!object(raw))throw new Error('Project must be an object.');
    if(!Array.isArray(raw.patterns))throw new Error('Project has no pattern bank.');
    const d=defaultState();d.bpm=clamp(finite(raw.bpm,140),50,300);d.currentPattern=integer(raw.currentPattern,0,7,0);
    for(let i=0;i<8;i++)d.patterns[i]=migratePattern(raw.patterns[i]);
    d.chain=Array.isArray(raw.chain)?raw.chain.filter(v=>Number.isInteger(v)&&v>=0&&v<8).slice(0,64):[d.currentPattern];if(!d.chain.length)d.chain=[d.currentPattern];
    d.chainIndex=integer(raw.chainIndex,0,d.chain.length-1,0);d.params=cleanParams(raw.params);if(raw.scale)d.params.scale=cleanParams({scale:raw.scale}).scale;
    d.lastPresetName=safeText(raw.lastPresetName,'Techno Rumble');d.lastPresetType=Object.hasOwn(SCALES,raw.lastPresetType)?raw.lastPresetType:'techno';d.stepOct=integer(raw.stepOct,-2,2,0);
    for(const t of TRACKS){d.mutes[t]=!!raw.mutes?.[t];d.solos[t]=!!raw.solos?.[t];if(t!=='bass'&&t!=='acid2'){d.sampleRefs[t]=typeof raw.sampleRefs?.[t]==='string'?raw.sampleRefs[t]:null;d.samplesMeta[t]=object(raw.samplesMeta?.[t])?{name:safeText(raw.samplesMeta[t].name),size:finite(raw.samplesMeta[t].size)}:null;}}
    for(let i=0;i<8;i++)d.patternNames[i]=safeText(raw.patternNames?.[i],'',24);
    d.clips=(Array.isArray(raw.clips)?raw.clips:[]).slice(0,128).map(cleanClip).filter(Boolean);
    const ids=new Set();d.clips=d.clips.filter(c=>{if(ids.has(c.id))return false;ids.add(c.id);return true;});
    if(object(raw.song)){
      d.song.title=safeText(raw.song.title,'UNTITLED ARRANGEMENT');d.song.genre=Object.hasOwn(ARCS,raw.song.genre)?raw.song.genre:'acid';d.song.loop=!!raw.song.loop;d.song.seed=integer(raw.song.seed,1,2147483647,1729);
      if(Array.isArray(raw.song.sections)) d.song.sections=raw.song.sections.slice(0,64).filter(object).map(r=>{
        const s=newSection(r.type,r.bars);s.id=safeText(r.id,uid(),64);s.name=safeText(r.name,PHASE_LABELS[s.type],40);s.energy=clamp(finite(r.energy,s.energy),0,1);s.mutes=Object.fromEntries(TRACKS.map(t=>[t,!!r.mutes?.[t]]));if(object(r.mix))s.mix=cleanMixer(r.mix);
        s.kickId=['none','original',...KICK_PRESETS.map(k=>k.id)].includes(r.kickId)?r.kickId:s.kickId;
        for(const t of TRACKS){const slots=Array.isArray(r.lanes?.[t])?r.lanes[t]:[];for(const b of slots.filter(object).slice(0,128)){
          if(!ids.has(b.clipId))continue;placeClip(s,t,b.clipId,integer(b.start,0,s.bars-1,0),integer(b.bars,1,s.bars,1));
          const target=s.lanes[t].find(x=>x.start===integer(b.start,0,s.bars-1,0));if(target)target.offset=integer(b.offset,0,65536,0);
        }}return s;
      });
    }
    const kb=raw.kickBank;
    if(object(kb)){d.kickBank.active=['original',...KICK_PRESETS.map(k=>k.id)].includes(kb.active)?kb.active:'original';
      /* KICK-BANK-03 (build 25): a first start used to put the kick on BUILD A (shorter, quieter, low end cut), so the kick picked
       * on the KICK screen was never heard as itself. Once, a bank still on BUILD A goes to ORIGINAL; moments keep their own kick. */
      if(!(kb.v>=2)&&d.kickBank.active==='build-A')d.kickBank.active='original';d.kickBank.followSong=kb.followSong!==false;d.kickBank.patches=d.kickBank.patches.map(k=>{
      const r=kb.patches?.find?.(x=>x?.id===k.id);if(!r)return k;
      const F8=['tune','decay','tone','punch','trans','hp','drive','gain'],same=o=>o&&F8.every((f,i)=>r[f]===o[i]);if(same(OLD_KICKS[k.id])||same(PREV_KICKS[k.id]))return {...k,sampleId:typeof r.sampleId==='string'?r.sampleId:null};
      const out={...k,sampleId:typeof r.sampleId==='string'?r.sampleId:null};for(const p of ['tune','decay','tone','punch','trans','drive'])out[p]=clamp(finite(r[p],k[p]),0,100);out.hp=clamp(finite(r.hp,k.hp),20,300);out.gain=clamp(finite(r.gain,k.gain),.05,1.5);return out;
    });}
    if(Array.isArray(raw.scenes))d.scenes=Array.from({length:8},(_,i)=>{const s=raw.scenes[i];return object(s)&&Array.isArray(s.patterns)?{name:safeText(s.name,'SCENE '+(i+1),24),ts:finite(s.ts),bpm:clamp(finite(s.bpm,140),50,300),patterns:Array.from({length:8},(_,j)=>migratePattern(s.patterns[j])),params:cleanParams(s.params),currentPattern:integer(s.currentPattern,0,7,0),chain:Array.isArray(s.chain)?s.chain.filter(v=>Number.isInteger(v)&&v>=0&&v<8):[0],mutes:Object.fromEntries(TRACKS.map(t=>[t,!!s.mutes?.[t]])),solos:Object.fromEntries(TRACKS.map(t=>[t,!!s.solos?.[t]])),kickId:KICK_PRESETS.some(k=>k.id===s.kickId)?s.kickId:'original'}:null;});
    d.stab={shape:STAB_SHAPES.includes(raw.stab?.shape)?raw.stab.shape:'bow',oct:integer(raw.stab?.oct,-2,1,0),snap:!!raw.stab?.snap};
    // TRACE SOUND-02: sound upgrade switches (each has an exact ORIGINAL path).
    {const S=object(raw.sound)?raw.sound:{},drum=S.drums!==false,pick=k=>typeof S[k]==='boolean'?S[k]:drum;
     d.sound={mix:S.mix!==false,kick:S.kick!==false,hat:pick('hat'),snare:pick('snare'),clap:pick('clap'),acid:S.acid!==false,dub:S.dub!==false,fkick:S.fkick!==false,fsnare:S.fsnare!==false,fhat:S.fhat!==false,fclap:S.fclap!==false};}
    // TRACE MIXER-01: per-track mixer (level 0-100 with 80 = unity, tone/pan -100..100, drive 0-100).
    d.mixer=cleanMixer(raw.mixer);
    // TRACE MOMENT-01: four jam moments (INTRO/BUILD/DROP/BREAK): mutes, solos, mix, vocal loop, kick, loop.
    {const KIDS=['original',...KICK_PRESETS.map(k=>k.id)],M=Array.isArray(raw.moments)?raw.moments:[];
     d.moments=Array.from({length:5},(_,i)=>{const m=M[i];if(!object(m))return null;
       return {mutes:Object.fromEntries(TRACKS.map(t=>[t,!!m.mutes?.[t]])),solos:Object.fromEntries(TRACKS.map(t=>[t,!!m.solos?.[t]])),mixer:cleanMixer(m.mixer),vocal:!!m.vocal,
         pattern:Number.isInteger(m.pattern)&&m.pattern>=0&&m.pattern<8?m.pattern:null,kick:KIDS.includes(m.kick)?m.kick:null};});}
    // TRACE XFADE-01: A/B sound snapshots for the dock crossfader.
    {const X=object(raw.xfade)?raw.xfade:{},snap=v=>object(v)?{syn:Object.fromEntries(Object.entries(object(v.syn)?v.syn:{}).filter(([k,x])=>typeof x==='number'&&Number.isFinite(x)).map(([k,x])=>[k,clamp(x,0,100)])),fx:{delay:clamp(finite(v.fx?.delay,0),0,100),verb:clamp(finite(v.fx?.verb,0),0,100)},mixer:cleanMixer(v.mixer)}:null;
     d.xfade={a:snap(X.a),b:snap(X.b),pos:clamp(finite(X.pos,0),0,1)};}
    // TRACE VOCAL-01: vocal clips reference audio assets; trims/chops/gain are stored here.
    {const vr=object(raw.vocal)?raw.vocal:{},fx=object(vr.fx)?vr.fx:{};
     d.vocal={clips:[],active:null,loop:{on:!!vr.loop?.on,bars:[0,1,2,4,8].includes(vr.loop?.bars)?vr.loop.bars:4},
       fx:{filter:integer(fx.filter,-100,100,0),pitch:integer(fx.pitch,-12,12,0),crush:integer(fx.crush,0,100,0),delay:integer(fx.delay,0,100,20),verb:integer(fx.verb,0,100,15),level:integer(fx.level,0,100,80)}};
     if(Array.isArray(vr.clips))for(const c of vr.clips.slice(0,24)){if(!object(c)||typeof c.id!=='string'||!c.id||c.id.length>64||d.vocal.clips.some(x=>x.id===c.id))continue;
       const start=Math.max(0,finite(c.start,0)),end=Math.max(start+.02,finite(c.end,start+1)),pts=Array.isArray(c.chops)?c.chops.map(x=>finite(x,NaN)).filter(x=>x>start&&x<end).sort((a,b)=>a-b).slice(0,3):[];
       while(pts.length<3)pts.push(start+(end-start)*(pts.length+1)/4);pts.sort((a,b)=>a-b);
       d.vocal.clips.push({id:c.id,name:safeText(c.name,'Vocal',60),src:['eleven','mic','file'].includes(c.src)?c.src:'file',start,end,chops:pts,gain:clamp(finite(c.gain,1),.1,8)});}
     d.vocal.active=d.vocal.clips.some(c=>c.id===vr.active)?vr.active:(d.vocal.clips[0]?.id||null);}
    if(object(raw.midiMap)){d.midiMap={};for(const [cc,m] of Object.entries(raw.midiMap)){if(!/^\d+$/.test(cc)||+cc>127||!object(m))continue;if(['syn','fx','drm','bpm','xy'].includes(m.cat))d.midiMap[cc]={cat:m.cat,sub:safeText(m.sub)||null,param:safeText(m.param),label:safeText(m.label)};}}
    {const fx=d.params?.fx;const dl=fx?.delay||0,vb=fx?.verb||0;if(dl||vb){
      const mv=mx=>{if(!mx)return;for(const t of ['bass','acid2']){if(!mx[t])continue;mx[t].echo=clamp(Math.round((mx[t].echo||0)+dl),0,100);mx[t].space=clamp(Math.round((mx[t].space||0)+vb*.83),0,100);}
        for(const t of ['kick','snare','hat','clap']){if(mx[t])mx[t].space=clamp(Math.round((mx[t].space||0)+vb*.7),0,100);}};
      mv(d.mixer);for(const m of d.moments||[])mv(m?.mixer);for(const s of d.song?.sections||[])mv(s?.mix);
      fx.delay=0;fx.verb=0;api.fxMigrated=true;}}
    return d;
  }
  function seededRandom(seed){let n=seed|0;return ()=>{n|=0;n=n+0x6D2B79F5|0;let t=Math.imul(n^n>>>15,1|n);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};}
  const api={NS,loopFill,TRACK_CONFIG,TRACKS,clamp,finite,integer,clone,uid,object,safeText,CONDITIONS,SCALE_INTERVALS,SCALES,createEmptyStep,createEmptyPattern,migrateStep,migratePattern,patStepCount,patternTicks,clonePattern,evalCondition,snapToScale,euclidean,noteName,DEFAULT_PARAMS,cleanParams,KICK_PRESETS,ARCS,PHASES,PHASE_LABELS,GUIDANCE,GENRE_NOTES,newSection,newSong,defaultState,cleanClip,clipTicks,resolveClip,totalBars,songPosition,resolveSongLane,placeClip,resizeSection,validateState,seededRandom,packStep,unpackStep,ENH_FEELS,STAB_SHAPES};
  if(typeof module==='object'&&module.exports)module.exports=api;root.AcidCore=api;
})(globalThis);


/* TRACE ENH-01: Pattern Enhancer. You program intent; Enhance programs performance.
 * Pure functions: no DOM, no audio. Rules it never breaks:
 *  1. A hit you placed is never removed, moved or re-pitched, and any setting you
 *     made on a step (accent, ratchet, probability, lock, condition...) is kept.
 *  2. Structural hits (downbeats, backbeats, the first 303 note) always fire.
 *  3. Added notes are quiet, marked ghosts (step.x) and appear only above a threshold.
 *  4. Within one take (seed), raising Amount only adds detail; lowering only removes it.
 *  5. Every take is derived from the original lane, so enhancements never stack.
 * Phrase variation uses the existing trig conditions (÷4 = bar 4 of every 4), so
 * fills land on phrase boundaries instead of randomly. */
'use strict';
(function(root){
  const C=root.AcidCore,{TRACKS,clamp,createEmptyStep,migrateStep}=C;
  const FEELS={
    groove:{label:'Groove',prob:1,ratchet:1,ghost:1,timing:1,accent:1,fill:'every4',bright:0,ramp:false},
    build:{label:'Build',prob:.35,ratchet:1.7,ghost:1.3,timing:.6,accent:1.1,fill:'always',bright:6,ramp:true},
    drop:{label:'Drop',prob:.25,ratchet:.75,ghost:.85,timing:.5,accent:1.5,fill:'every4',bright:3,ramp:false},
    break:{label:'Breakdown',prob:1.6,ratchet:.35,ghost:.6,timing:1.3,accent:.6,fill:'every4',bright:-8,ramp:false}
  };
  const LANE={bass:'303',acid2:'TB 2',kick:'Kick',snare:'Snare',hat:'Hats',clap:'Clap'};
  function mix(x){x^=x>>>16;x=Math.imul(x,0x7FEB352D);x^=x>>>15;x=Math.imul(x,0x846CA68B);x^=x>>>16;return x>>>0;}
  // One fixed random number per (take, lane, step, decision). Amount only moves thresholds.
  function draw(seed,t,i,k){let x=mix(seed|0);x=mix(x^Math.imul(t+1,0x9E3779B1));x=mix(x^Math.imul(i+1,0x85EBCA77));x=mix(x^Math.imul(k+1,0xC2B2AE3D));return x/4294967296;}
  const r2=v=>Math.round(v*100)/100;

  function enhanceLane(o){
    const a=clamp((o.amount??35)/100,0,1),F=FEELS[o.feel]||FEELS.groove,feel=FEELS[o.feel]?o.feel:'groove';
    const n=clamp(o.n||16,1,32),reso=o.reso||1,T=Math.max(0,TRACKS.indexOf(o.track));
    const base=o.base.map(s=>migrateStep(s)),lane=base.map(s=>migrateStep(s)),D=createEmptyStep();
    const S={track:o.track,held:0,accent:0,soft:0,loose:0,nudge:0,ratchet:0,roll:0,rollAt:-1,ghost:0,fill:0,fillCond:F.fill,lock:0,open:-1,flam:0,slide:0,tie:0,gate:0,rise:false};
    const hits=[];for(let i=0;i<n;i++)if(base[i].on&&!base[i].rest)hits.push(i);
    if(!hits.length||a<=0)return {lane,summary:S};
    const R=(i,k)=>draw(o.seed,T,i,k);
    const chance=(start,slope,m=1)=>clamp((a-start)*slope*m,0,1);
    const depth=(k=2)=>clamp(a*k,0,1);
    const q=i=>(i*reso)%16,isBeat=i=>q(i)%4===0,isOff=i=>q(i)%4===2,isSix=i=>q(i)%2===1,isBack=i=>q(i)===4||q(i)===12;
    const endZone=i=>i>=n-Math.max(1,Math.round(n/4));
    const busy=o.busy||{},other=(t,i)=>!!busy[t]?.[i];
    const free=i=>i>=0&&i<n&&!base[i].on&&!base[i].rest;
    const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
    const set=(i,k,v)=>{if(!same(base[i][k],D[k])||same(v,D[k]))return false;lane[i][k]=v;return true;};
    const lock=(i,k,v)=>{if(base[i].l[k]!==undefined)return false;lane[i].l[k]=Math.round(clamp(v,0,100));return true;};
    const soften=(i,amt)=>{const v=Math.round(100-amt);return v<98&&lock(i,'vel',v)&&!!++S.soft;};
    const nudge=(i,ms)=>{const v=Math.round(clamp(ms,-50,50));return !!v&&set(i,'offset',v)&&!!++S.nudge;};
    const loosen=(i,drop,floor=.55)=>{const v=r2(Math.max(floor,1-drop));return v<1&&set(i,'p',v)&&!!++S.loose;};
    const ghost=(i,g,kind='ghost')=>{
      const s=createEmptyStep();Object.assign(s,{on:true,x:true,p:r2(clamp(g.p??1,.05,1)),offset:Math.round(clamp(g.offset||0,-50,50)),cond:g.cond||'always',r:g.r||1});
      s.l.vel=Math.round(clamp(g.vel,5,100));for(const[k,v]of Object.entries(g.locks||{}))s.l[k]=Math.round(clamp(v,0,100));lane[i]=s;S[kind]++;
    };
    const pickGhosts=(cands,count,make)=>{cands.sort((x,y)=>y.w-x.w);for(const c of cands.slice(0,Math.max(0,count)))make(c.i);};
    const drumP=o.params?.drm?.[o.track]||{},syn=(o.track==='acid2'?o.params?.syn2:o.params?.syn)||o.params?.syn||{};

    if(o.track==='snare'){
      let struct=hits.filter(isBack);if(!struct.length)struct=hits.filter(isBeat);if(!struct.length){struct=[hits[0]];S.anchor=true;}
      const last=hits.at(-1),endHit=endZone(last)&&!struct.includes(last)?last:null;
      const fillEnd=endHit??n,fillSteps=[fillEnd-1,fillEnd-2],tone=drumP.tone??70;
      for(const i of hits){
        if(struct.includes(i)){
          S.held++;
          if(R(i,0)<chance(.04,4,F.accent)&&set(i,'a',true))S.accent++;
          if(R(i,1)<chance(.15,2.5,F.timing))nudge(i,(1+R(i,2)*4)*F.timing);           // laid-back backbeat
        }else if(i===endHit){
          const r=Math.min(4,(a>=.8?3:a>=.55?2:1)+(F.ramp&&a>=.45?1:0));
          if(r>1&&set(i,'r',r)){S.roll=r;S.rollAt=i;}
          if(a>=.25&&lock(i,'tone',tone+8+F.bright))S.lock++;
          if(a>=.45&&set(i,'a',true))S.accent++;
        }else{
          if(R(i,3)<chance(.1,3))soften(i,(12+R(i,4)*18)*depth());
          if(R(i,5)<chance(.25,1.6,F.prob))loosen(i,(.12+R(i,6)*.23)*depth(1.5)*Math.min(1.4,F.prob));
          if(R(i,7)<chance(.15,1.8,F.timing))nudge(i,(3+R(i,8)*7)*F.timing);
          if(R(i,9)<chance(.45,1.4,F.ratchet)&&(i+1>=n||free(i+1))&&set(i,'r',2))S.ratchet++;
          if(R(i,10)<chance(.3,1.2)&&lock(i,'tone',tone+(R(i,11)-.5)*16+F.bright))S.lock++;
        }
      }
      // Phrase fill: a conditional ghost roll leading into the last hit or the loop restart.
      if(a>=.3){const span=a>=.7?2:1;for(let k=1;k<=span;k++){const i=fillEnd-k;if(!free(i)||other('kick',i)||other('clap',i))break;ghost(i,{vel:64-(k-1)*16,p:1,r:a>=.6?3:2,cond:F.fill,locks:{tone:tone+F.bright}},'fill');}}
      // Ghost notes on in-between sixteenths, kept off kick and clap hits.
      if(a>=.4){const cands=[];for(let i=0;i<n;i++){if(!free(i)||fillSteps.includes(i)||other('kick',i)||other('clap',i)||isBeat(i))continue;cands.push({i,w:R(i,20)*(isSix(i)?1:.55)});}
        pickGhosts(cands,Math.floor(1+clamp((a-.4)/.6,0,1)*4*F.ghost),i=>ghost(i,{vel:26+R(i,21)*14+(F.ramp?i/n*14:0),p:(.5+R(i,22)*.3)*(F.prob>1?.8:1),offset:R(i,23)*5*F.timing,locks:{tone:tone-10+F.bright}}));}
    }
    else if(o.track==='kick'){
      const last=hits.at(-1);
      for(const i of hits){
        if(isBeat(i)){
          S.held++;
          if(q(i)===0){if(R(i,0)<chance(.04,4,F.accent)&&set(i,'a',true))S.accent++;}
          else if(isBack(i)&&feel!=='drop'&&R(i,1)<chance(.55,2))soften(i,4+R(i,2)*4);   // subtle pump
        }else{
          if(R(i,3)<chance(.15,3))soften(i,(8+R(i,4)*14)*depth());
          if(R(i,5)<chance(.35,1.5,F.timing))nudge(i,(1+R(i,6)*3)*F.timing);
          if(R(i,7)<chance(.5,1.4,F.prob))loosen(i,(.15+R(i,8)*.15)*depth(1.5),.7);
          if(i===last&&endZone(i)&&R(i,9)<chance(.6,2,F.ratchet)&&(i+1>=n||free(i+1))&&set(i,'r',2))S.ratchet++;
        }
      }
      // Pickup kick into the next phrase, only on phrase ends.
      const j=n-1;if(a>=.62&&n>=4&&base[0].on&&!isBeat(j)&&free(j))ghost(j,{vel:58+R(j,20)*10,p:1,cond:F.fill},'fill');
    }
    else if(o.track==='hat'){
      const offs=hits.filter(i=>isOff(i)&&(i+1>=n||free(i+1))),openAt=offs.length?offs.at(-1):-1,tone=drumP.tone??70;
      if(openAt>=0&&R(openAt,30)<chance(.3,3,feel==='break'?1.5:1)&&lock(openAt,'decay',(drumP.decay??20)+25+R(openAt,31)*15)){S.open=openAt;S.lock++;}
      const last=hits.at(-1),sparse=hits.length<=n*.6;
      for(const i of hits){
        if(isOff(i)){
          if(!other('kick',i)&&hits.length>2&&R(i,0)<chance(.2,2.5,F.accent)&&set(i,'a',true))S.accent++;
        }else if(isBeat(i)){
          if(R(i,1)<chance(.08,4))soften(i,(15+R(i,2)*12)*depth(2.2));
          if(feel==='break'&&R(i,3)<chance(.5,1.2))loosen(i,.15,.8);
        }else{
          if(R(i,4)<chance(.08,4))soften(i,(28+R(i,5)*15)*depth(2.2));
          if(R(i,6)<chance(.15,2,F.timing))nudge(i,(2+R(i,7)*6)*F.timing);
          if(R(i,8)<chance(.3,1.5,F.prob))loosen(i,(.1+R(i,9)*.25)*depth(1.5)*Math.min(1.4,F.prob),.6);
        }
        const room=i+1>=n||free(i+1);
        if(i===last&&endZone(i)&&a>=.7&&room){if(set(i,'r',F.ramp?(a>=.85?4:3):2)){S.roll=lane[i].r;S.rollAt=i;}}
        else if(q(i)%4===3&&room&&R(i,10)<chance(.4,1.2,F.ratchet)&&set(i,'r',2))S.ratchet++;
        if(i!==openAt&&R(i,11)<chance(.3,.9)&&lock(i,'tone',tone+(R(i,12)-.5)*12+F.bright))S.lock++;
      }
      if(sparse&&a>=.5){const cands=[];for(let i=0;i<n;i++){if(!free(i)||(openAt>=0&&i===openAt+1)||isBeat(i))continue;if(!isSix(i)&&hits.length>n/4)continue;cands.push({i,w:R(i,20)});}
        pickGhosts(cands,Math.floor(1+clamp((a-.5)/.5,0,1)*4*F.ghost),i=>ghost(i,{vel:28+R(i,21)*14+(F.ramp?i/n*16:0),p:.45+R(i,22)*.3,offset:(2+R(i,23)*5)*F.timing}));}
    }
    else if(o.track==='clap'){
      let struct=hits.filter(isBack);if(!struct.length)struct=hits.filter(isBeat);
      for(const i of hits){
        if(other('snare',i)){if(R(i,0)<chance(.1,3)&&set(i,'offset',Math.round((7+R(i,1)*7)*depth(2))||0))S.flam++;}   // clap sits just behind the snare
        else if(struct.includes(i)){S.held++;if(R(i,2)<chance(.1,3,F.accent)&&set(i,'a',true))S.accent++;}
        else{if(R(i,3)<chance(.15,3))soften(i,(10+R(i,4)*15)*depth());if(R(i,5)<chance(.3,1.4,F.prob))loosen(i,(.15+R(i,6)*.25)*depth(1.5)*Math.min(1.4,F.prob),.6);}
        if(R(i,7)<chance(.35,1)&&lock(i,'decay',(drumP.decay??40)+(R(i,8)-.5)*20))S.lock++;
        if(F.bright&&R(i,9)<chance(.3,1)&&lock(i,'tone',(drumP.tone??70)+F.bright))S.lock++;
      }
      const ls=struct.at(-1);if(a>=.55&&ls!==undefined){const i=ls-1;if(free(i)&&!other('snare',i))ghost(i,{vel:45+R(i,20)*12,p:1,cond:F.fill,offset:3*F.timing},'fill');}
    }
    else if(o.track==='bass'||o.track==='acid2'){
      const notes=hits,endOf=i=>i+Math.max(1,base[i].len||1);
      const nextAdj=i=>{const j=endOf(i);return j<n&&base[j].on&&!base[j].rest?j:-1;};
      const struct=new Set(notes.filter(isBeat));struct.add(notes[0]);
      const slideIn=new Set();for(const i of notes){const j=nextAdj(i);if(j>=0&&base[i].s)slideIn.add(j);}
      // Fixed split per take: connective notes may loosen/ratchet/darken; the rest may accent/slide/tie.
      const conn=new Set(notes.filter(i=>!struct.has(i)&&!base[i].a&&!base[i].s&&!base[i].t&&!slideIn.has(i)&&R(i,16)<.45));
      // Accents: a steady share of the line, favouring notes after rests and on the beat.
      const acc=new Set(notes.filter(i=>base[i].a)),already=acc.size;
      const want=Math.round(notes.length*clamp((.1+.3*a)*F.accent,0,.5))-already;
      const ranked=notes.filter(i=>!base[i].a&&!conn.has(i)).map(i=>({i,w:R(i,0)+(i>0&&!base[i-1].on?.3:0)+(isBeat(i)?.12:isOff(i)?.08:0)})).sort((x,y)=>y.w-x.w);
      for(const c of ranked){if(acc.size-already>=want)break;if(acc.has(c.i-1)&&acc.has(c.i-2))continue;if(set(c.i,'a',true)){acc.add(c.i);S.accent++;}}
      // Slides between nearby pitches; true ties between repeated pitches.
      for(const i of notes){const j=nextAdj(i);if(j<0||conn.has(i)||conn.has(j))continue;const d=base[j].n-base[i].n;
        if(d===0){if(R(j,1)<chance(.25,1.2)&&set(j,'t',true))S.tie++;}
        else if((Math.abs(d)<=7||Math.abs(d)===12)&&R(i,2)<chance(.1,1.1)&&set(i,'s',true))S.slide++;}
      // Gates: longer before rests, clipped when the next note follows (a slide or tie overrides gate in the voice).
      for(const i of notes){const j=endOf(i),restAfter=j>=n||!base[j].on;
        if(restAfter){if(R(i,3)<chance(.2,1.6)&&set(i,'gate',Math.round(70+R(i,4)*25)))S.gate++;}
        else if(R(i,5)<chance(.3,1.4)&&set(i,'gate',Math.round(28+R(i,6)*12)))S.gate++;}
      // Filter locks: accents bite, build lines open up, breakdowns darken, the phrase end speaks.
      const lastNote=notes.at(-1),endNote=endZone(lastNote)?lastNote:-1;
      for(const i of notes){
        if(lane[i].a&&R(i,7)<chance(.3,1.5)&&lock(i,'env',(syn.env??70)+8+R(i,8)*10))S.lock++;
        if(F.ramp&&a>=.3&&i!==endNote){if(lock(i,'cutoff',(syn.cutoff??50)+(-10+26*i/Math.max(1,n-1))*a)){S.lock++;S.rise=true;}}
        else if(F.bright<0&&conn.has(i)&&R(i,9)<chance(.25,1.5)&&lock(i,'cutoff',(syn.cutoff??50)-6-R(i,10)*8))S.lock++;
      }
      if(endNote>=0&&R(endNote,11)<chance(.4,2)){if(lock(endNote,'cutoff',(syn.cutoff??50)+10+R(endNote,12)*8+Math.max(0,F.bright)))S.lock++;if(lock(endNote,'res',(syn.res??80)+5))S.lock++;}
      // Probability and the odd ratchet, only on connective notes.
      for(const i of conn){
        if(R(i,13)<chance(.4,.9,F.prob))loosen(i,(.1+R(i,14)*.15)*depth(1.2),.7);
        const j=endOf(i);if(a>=.72&&(j>=n||free(j))&&R(i,15)<chance(.72,2,F.ratchet)&&set(i,'r',2))S.ratchet++;}
    }
    return {lane:lane.map(x=>migrateStep(x)),summary:S};
  }

  const NOUN={kick:['downbeat','downbeats'],snare:['backbeat','backbeats'],clap:['backbeat','backbeats']};
  function describe(S){
    const p=[],pl=(n,one,many)=>n+' '+(n===1?one:many);
    if(S.held&&NOUN[S.track])p.push(pl(S.held,...(S.anchor?['anchor hit','anchor hits']:NOUN[S.track]))+' kept solid');
    if(S.accent)p.push(pl(S.accent,'accent','accents'));
    if(S.slide)p.push(pl(S.slide,'slide','slides'));
    if(S.tie)p.push(pl(S.tie,'tie','ties'));
    if(S.gate)p.push(pl(S.gate,'gate change','gate changes'));
    if(S.soft)p.push(pl(S.soft,'hit softened','hits softened'));
    if(S.loose)p.push(pl(S.loose,'hit loosened','hits loosened'));
    if(S.nudge)p.push(pl(S.nudge,'hit laid back','hits laid back'));
    if(S.flam)p.push('clap flammed behind the snare');
    if(S.open>=0)p.push('open hat on step '+(S.open+1));
    if(S.ratchet)p.push(pl(S.ratchet,'ratchet','ratchets'));
    if(S.roll)p.push('×'+S.roll+' roll on step '+(S.rollAt+1));
    if(S.rise)p.push('filter rises through the bar');
    else if(S.lock)p.push(pl(S.lock,'sound lock','sound locks'));
    if(S.ghost)p.push(pl(S.ghost,'ghost note','ghost notes'));
    if(S.fill)p.push(S.fillCond==='always'?'fill every bar':'fill on bar 4 of every 4');
    return p.length?p.join(', '):'no changes at this amount';
  }
  root.AcidEnhance={FEELS,LANE,draw,enhanceLane,describe};
})(globalThis);


/* TRACE PRESET-01 / SRC: supplied PRESET_DATA and PHRASE_PRESETS.
 * IMPL: same note/drum data in a compact literal representation. The earlier
 * duplicate Dubstep Wobble is retained as Dubstep Sub Wobble. */
'use strict';
(function(root){
  const C=root.AcidCore;
  const bits=s=>Array.from(s.replace(/\s/g,''),Number);
  const data={};
  function add(name,bpm,type,on,n,s,a,l,drums){data[name]={bpm,type,bass:{on:bits(on),n,s:bits(s),a:bits(a),l},drums:Object.fromEntries(Object.entries(drums).map(([k,v])=>[k,bits(v)]))};}
  const K='1000 1000 1000 1000', H='0010 0010 0010 0010', CP='0000 1000 0000 1000';
  add('Classic Hard Techno',145,'techno','1111 1111 1111 1111',[-12],'0','1010',{cutoff:30,res:20,env:40,drive:35},{kick:K,hat:H,clap:CP});
  add('Hard Acid Techno',150,'acid','1011 1001 1010 1110',[0,0,12,0,-12,0,0,0,0,0,12,0,-5,0,0,0],'1011 0000 1000 1100','1010 1000 1010 0100',{cutoff:60,res:85,dist:60,env:80,decay:55},{kick:K,snare:'0000 1000 0000 1001',hat:'1010 1010 1010 1111'});
  add('Acid Trance 90s',142,'acid','1101 1011 1101 1010',[0,12,0,0,7,0,12,0,0,0,0,12,5,0,0,0],'1100 1011 0000 1000','1001 0010 1001 0000',{delay:45,verb:40,cutoff:55,res:70,env:65},{kick:K,hat:'0011 0011 0011 0011',clap:CP});
  add('Warehouse Rave',138,'techno','1001 0010 1001 0100',[-24,0,0,-24,0,0,-12,0,-24,0,0,-24,0,-12,0,0],'0','1001 0010 1001 0100',{res:25,drive:50,cutoff:40,env:45},{kick:K,snare:H,hat:'1111 1111 1111 1111'});
  add('Acid House',125,'house','1010 1010 1010 1010',[0,0,12,0,-5,0,0,0,7,0,0,0,12,0,0,0],'0100 0100 0000 0010','1001 0000 1000 0000',{cutoff:55,res:75,env:70},{kick:K,hat:H,clap:CP});
  add('Techno Rumble',132,'techno','1111 1111 1111 1111',[-12],'0','1001',{cutoff:35,res:25,env:40,drive:45},{kick:K,hat:'0111 0111 0111 0111'});
  add('Dubstep Sub Wobble',140,'dubstep','1001 0010 1001 0010',[-24,0,0,-24,0,0,-12,0,-24,0,0,-24,0,0,-12,0],'1001 0010 1001 0010','1001 0010 1001 0010',{lfoRate:65,lfoAmt:85,cutoff:50,res:55},{kick:'1000 0000 0000 0000',snare:'0000 0000 1000 0000',hat:'1010 1010 1010 1010'});
  add('Hypnotic Minimal',132,'techno','1000 1001 1000 1000',[-12,0,0,0,-12,0,0,-5,-12,0,0,0,-12,0,0,0],'0000 0001 0000 0000','1000 1000 1000 1000',{cutoff:35,res:78,env:68,decay:48,drive:20},{kick:K,hat:H,clap:'0000 0000 1000 0000'});
  add('Berlin Peak',138,'techno','1010 1010 1010 1011',[-12,0,-12,0,-12,0,0,0,-12,0,-12,0,-12,0,0,-5],'0000 0010 0000 0010','1000 1010 1000 1001',{cutoff:42,res:72,drive:45,env:55},{kick:K,snare:CP,hat:'1011 1011 1011 1011',clap:CP});
  add('Detroit Roll',130,'techno','1001 0100 1001 0110',[-12,0,0,0,0,-5,0,0,-12,0,0,0,0,-5,-7,0],'0001 0000 0001 0010','1001 0000 1001 0010',{cutoff:48,res:68,env:62,drive:30},{kick:K,hat:'0010 0010 0010 0011',clap:CP});
  add('Acid Squelch 303',140,'acid','1111 1111 1111 1111',[0,3,5,7,10,7,5,3,0,12,10,7,5,3,0,-5],'0101 0101 0101 0100','1001 1001 1001 1001',{cutoff:55,res:92,env:88,decay:60,drive:50},{kick:K,hat:H});
  add('Dark Psytrance',148,'acid','1111 1111 1111 1111',[-12,-12,0,-12,-12,-12,0,-12,-12,-12,5,-12,-12,-12,0,-7],'0','1000 1000 1010 1001',{cutoff:40,res:80,env:75,drive:45,decay:35},{kick:K,hat:'0101 0101 0101 0101'});
  add('Dub Techno',120,'techno','1000 0000 1000 0000',[-12,0,0,0,0,0,0,0,-7,0,0,0,0,0,0,0],'0000 0000 1000 0000','1000 0000 1000 0000',{cutoff:30,res:40,env:50,delay:65,verb:55,drive:15},{kick:K,hat:H,clap:CP});
  add('Industrial Slam',142,'techno','1101 1011 1101 1011',[-12,-12,0,-12,-12,0,-12,-5,-12,-12,0,-12,-12,0,-12,-7],'0','1101 1011 1101 1011',{cutoff:38,res:55,env:60,drive:68,decay:28},{kick:'1010 1000 1010 1001',snare:CP,hat:'1111 1111 1111 1111',clap:'0000 0000 0000 1010'});
  add('Goa Trance Lead',145,'acid','1010 1011 1010 1101',[0,0,7,0,12,0,10,7,5,0,0,0,3,7,0,12],'1010 1011 0000 1101','1000 1010 1000 0101',{cutoff:58,res:75,env:72,delay:40,verb:30},{kick:K,hat:'0101 0101 0101 0101',clap:CP});
  add('Breakbeat Hardcore',160,'dnb','1001 0100 1010 0010',[-12,0,0,0,0,-5,0,0,-12,0,0,0,0,0,-7,0],'0','1001 0100 1000 0010',{cutoff:45,res:48,env:55,drive:40},{kick:'1000 0010 0000 1000',snare:'0000 1000 0010 0100',hat:'1111 1111 1111 1111'});
  add('Dubstep Wobble',140,'dubstep','1010 1000 1101 0010',[-12,0,0,0,-10,0,0,0,-12,-5,0,-7,0,0,-12,0],'1010 1000 1101 0000','1010 1000 1101 0010',{cutoff:35,res:85,env:80,decay:70,drive:55,lfoRate:75,lfoAmt:70},{kick:'1000 0000 0000 0000',snare:CP,hat:H});
  add('Deep House Groove',124,'house','1010 0010 1011 0100',[-12,0,-5,0,0,0,-7,0,-12,0,-5,-3,0,0,0,0],'0000 0010 0010 0000','1000 0010 1001 0100',{cutoff:42,res:58,env:52,delay:28,verb:25},{kick:K,hat:H,clap:CP});
  add('UK Garage',135,'house','1001 1000 1101 0100',[-12,0,0,-5,-12,0,0,0,-12,-7,0,-5,0,-10,0,0],'0001 0000 0001 0000','1000 1000 1000 0000',{cutoff:50,res:60,env:58,drive:25},{kick:'1000 0010 1000 0000',snare:'0000 1000 0001 0100',hat:'1010 1010 1010 1011'});
  add('Doom Minimal',115,'techno','1000 0000 1000 0001',[-24,0,0,0,0,0,0,0,-24,0,0,0,0,0,0,-19],'0','1000 0000 1000 0001',{cutoff:25,res:35,env:40,drive:50,decay:70},{kick:K,hat:'0000 0010 0000 0010'});
  add('DnB Roller',174,'dnb','1000 0000 0010 0000',[0,0,0,0,0,0,0,0,0,0,5,0,0,0,0,0],'1','1',{cutoff:45,res:30,env:50},{kick:'1000 0000 0010 0000',snare:CP,hat:'1010 1010 1010 1010'});
  const phrases={
    'Acid Crawl':{bass:[[0,0,1,1],[2,3,0,0],[3,7,1,1],[5,10,0,0],[6,12,1,1],[8,7,0,0],[10,3,1,1],[11,0,0,0],[13,-5,1,1],[15,0,1,0]],syn:{cutoff:58,res:84,env:78,decay:52,drive:34}},
    'Jack Phrase':{bass:[[0,0,1],[2,7,0],[4,10,1],[6,12,0,1],[8,7,0],[10,3,1],[12,0,1],[14,-5,0]],drums:{kick:K,hat:H,clap:CP},syn:{cutoff:46,res:73,env:66,decay:40,drive:20}},
    'Reese Stab':{bass:[[0,-12,1],[6,-5,0],[8,-12,1],[14,-7,0]],drums:{kick:'1000 0010 1000 0010',snare:CP,hat:'1010 1010 1010 1010'},syn:{cutoff:34,res:30,env:48,decay:58,drive:44}},
    'Squelch Run':{bass:[[0,0,1,1],[1,1,0,1],[2,3,1,1],[3,5,0,1],[4,7,1,0],[8,12,1,1],[9,10,0,1],[10,8,1,1],[11,7,0,1],[12,5,1,0]],syn:{cutoff:66,res:92,env:88,decay:60,drive:48}},
    'Warehouse Loop':{bass:[[0,-12,1],[3,-12,0],[6,-5,1],[8,-12,1],[11,-7,0],[14,-5,1]],drums:{kick:K,snare:H,hat:'1111 1111 1111 1111'},syn:{cutoff:38,res:41,env:44,decay:47,drive:39}},
    'Triplet Tease':{bass:[[0,0,1,0,3],[4,7,0,0,3],[8,3,1,0,3],[12,10,0,0,3]],syn:{cutoff:54,res:78,env:72,decay:49,drive:28}}
  };
  function patternFromPreset(name){
    const p=data[name];if(!p)throw new Error('Unknown preset: '+name);
    const out=C.createEmptyPattern();const val=(a,i)=>a?.length?a[i%a.length]:0;
    for(let i=0;i<C.NS;i++){Object.assign(out.bass[i],{on:!!val(p.bass.on,i),n:val(p.bass.n,i),s:!!val(p.bass.s,i),a:!!val(p.bass.a,i)});for(const t of ['kick','snare','hat','clap'])out[t][i].on=!!val(p.drums[t],i);}
    return out;
  }
  function phrasePattern(name){const p=phrases[name],out=C.createEmptyPattern();if(!p)throw new Error('Unknown phrase');for(const [i,n,a,s,r]of p.bass)Object.assign(out.bass[i],{on:true,n,a:!!a,s:!!s,r:r||1});for(const[t,seq]of Object.entries(p.drums||{}))bits(seq).forEach((v,i)=>out[t][i].on=!!v);return C.loopFill(out);}
  root.AcidPresets={data,phrases,patternFromPreset,phrasePattern};
  if(typeof module==='object'&&module.exports)module.exports=root.AcidPresets;
})(globalThis);


/* TRACE GRID-02: four-beat stereo resequencing, with a forward-only live input.
 * SRC: https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor/process
 * SRC: https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletGlobalScope/currentFrame
 * IMPL: copy a beat-aligned snapshot, then read its mapped slices. Crossfade only
 * discontinuous read-head jumps; contiguous sixteenths are never windowed to zero.
 * This class is shared by the worklet and the file:// fallback, and tested as DSP.
 */
'use strict';
(function(root){
  class BeatGridDSP {
    constructor(rate,report=()=>{}){
      this.rate=rate;this.capacity=Math.ceil(rate*16);
      this.ring=[new Float32Array(this.capacity),new Float32Array(this.capacity)];
      this.snap=[new Float32Array(Math.ceil(rate*5)),new Float32Array(Math.ceil(rate*5))];
      this.write=0;this.filled=0;this.frame=0;this.commands=[];
      this.active=false;this.mix=0;this.target=0;this.length=0;this.position=0;
      this.map=Array.from({length:16},(_,i)=>i/16);this.end=Infinity;this.startFrame=0;
      this.report=report;this.captureCount=0;this.lastAddress=-1;
      this.fade=Math.max(1,Math.round(rate*.001));this.jumpRemaining=0;this.oldAddress=0;
      this.rates=null;this.gains=null;this.g=1;this.gk=1-Math.exp(-1/Math.max(1,rate*.002));this.lastRate=1;this.oldRate=1;
    }
    cleanMap(map){return Array.isArray(map)&&map.length?map.slice(0,64).map(v=>Math.max(0,Math.min(.999999,Number.isFinite(v)?v:0))):Array.from({length:16},(_,i)=>i/16);}
    cleanSlots(v,n,def,lo,hi){return Array.isArray(v)&&v.length?Array.from({length:n},(_,i)=>{const x=Number(v[i]);return Number.isFinite(x)?Math.max(lo,Math.min(hi,x)):def;}):null;}
    command(c){
      const at=Math.max(this.frame,Math.round(Number.isFinite(c.at)?c.at:this.frame));
      if(c.type==='start'){
        const length=Math.max(1,Math.min(Math.ceil(this.rate*4.8),Math.round(Number.isFinite(c.length)?c.length:1)));
        this.commands=this.commands.filter(x=>x.type!=='start');
        const map=this.cleanMap(c.map);
        this.commands.push({...c,length,map,rates:this.cleanSlots(c.rates,map.length,1,-4,4),gains:this.cleanSlots(c.gains,map.length,1,0,1.5),at});
      }else if(c.type==='stop'){
        this.commands=this.commands.filter(x=>x.type!=='start'||x.at<at);
        this.commands.push({type:'stop',at});
      }else if(c.type==='map'){const map=this.cleanMap(c.map);this.commands.push({...c,map,rates:this.cleanSlots(c.rates,map.length,1,-4,4),gains:this.cleanSlots(c.gains,map.length,1,0,1.5),at});}
      else if(c.type==='sustain'){
        for(const x of this.commands)if(x.type==='start')delete x.duration;
        this.end=Infinity;
      }
      this.commands.sort((a,b)=>a.at-b.at);
    }
    apply(c){
      if(c.type==='stop'){this.target=0;this.active=false;this.report({type:'stopped',frame:this.frame});return;}
      if(c.type==='map'){this.map=c.map;this.rates=c.rates||null;this.gains=c.gains||null;return;}
      const back=Number.isFinite(c.captureEnd)?this.frame-Math.round(c.captureEnd):Math.round(c.back||c.length)-c.length;
      const age=Math.max(0,back)+c.length;
      if(age>this.filled){this.report({type:'warming',framesNeeded:age-this.filled});return;}
      this.length=c.length;this.map=c.map;this.rates=c.rates||null;this.gains=c.gains||null;this.g=1;
      this.position=((Math.round(c.phase||0)+this.frame-c.at)%this.length+this.length)%this.length;
      this.captureCount++;
      for(let ch=0;ch<2;ch++)for(let i=0;i<c.length;i++)this.snap[ch][i]=this.ring[ch][(this.write-age+i+this.capacity)%this.capacity];
      this.lastAddress=-1;this.jumpRemaining=0;this.active=true;this.target=1;
      this.startFrame=this.frame;
      this.end=Number.isFinite(c.duration)?this.frame+Math.max(1,Math.round(c.duration)):Infinity;
      this.report({type:'started',frame:this.frame,length:this.length,phase:this.position,sourceStart:this.frame-age});
    }
    sample(ch,address){
      const p=((address%this.length)+this.length)%this.length,j=Math.floor(p),fraction=p-j;
      return this.snap[ch][j]*(1-fraction)+this.snap[ch][(j+1)%this.length]*fraction;
    }
    process(inputs,outputs,startFrame){
      if(Number.isFinite(startFrame))this.frame=startFrame;
      const N=outputs[0]?.length||0,fadeStep=1/Math.max(1,this.rate*.004);
      for(let i=0;i<N;i++){
        while(this.commands.length&&this.commands[0].at<=this.frame)this.apply(this.commands.shift());
        if(this.active&&this.frame>=this.end){this.active=false;this.target=0;this.report({type:'stopped',frame:this.frame});}
        this.mix+=Math.max(-fadeStep,Math.min(fadeStep,this.target-this.mix));
        if(Math.abs(this.mix-this.target)<1e-9)this.mix=this.target;
        let address=0,rr=1,gt=1;
        if(this.length){
          const part=this.length/this.map.length,slot=Math.floor(this.position/part)%this.map.length;
          if(this.rates)rr=this.rates[slot];if(this.gains)gt=this.gains[slot];
          address=(this.map[slot]*this.length+(this.position-slot*part)*rr)%this.length;if(address<0)address+=this.length;
          if(this.lastAddress>=0){
            let expected=(this.lastAddress+this.lastRate)%this.length;if(expected<0)expected+=this.length;
            const delta=Math.abs(address-expected);
            if(Math.min(delta,this.length-delta)>.05){this.oldAddress=expected;this.oldRate=this.lastRate;this.jumpRemaining=this.fade;}
          }
        }
        this.g+=(gt-this.g)*this.gk;
        for(let ch=0;ch<2;ch++){
          const raw=inputs[ch]?.[i]??inputs[0]?.[i]??0,dry=Number.isFinite(raw)?raw:0;
          this.ring[ch][this.write]=dry;
          let wet=this.length?this.sample(ch,address):0;
          if(this.jumpRemaining&&this.length){const old=this.sample(ch,this.oldAddress);const weight=this.jumpRemaining/this.fade;wet=wet*(1-weight)+old*weight;}
          wet*=this.g;
          if(outputs[ch])outputs[ch][i]=dry*(1-this.mix)+wet*this.mix;
        }
        if(this.jumpRemaining){this.jumpRemaining--;let o=(this.oldAddress+this.oldRate)%Math.max(1,this.length);if(o<0)o+=this.length;this.oldAddress=o;}
        this.lastAddress=address;this.lastRate=rr;this.write=(this.write+1)%this.capacity;
        this.filled=Math.min(this.filled+1,this.capacity);this.frame++;
        if(this.active||this.mix>0)this.position=(this.position+1)%Math.max(1,this.length);
      }
    }
  }
  root.BeatGridDSP=BeatGridDSP;
  if(typeof module==='object'&&module.exports)module.exports={BeatGridDSP};
})(globalThis);


/* TRACE ACID-VOICE-01: a monophonic acid voice with independently controllable
 * cutoff and envelope, accent articulation, and non-retriggering slide/tie.
 * SRC: https://www.roland.com/global/products/rc_tb-303/ (control vocabulary).
 * SRC: https://developer.mozilla.org/en-US/docs/Web/API/BiquadFilterNode/Q
 * SRC: https://developer.mozilla.org/en-US/docs/Web/API/BiquadFilterNode/detune
 * SRC: https://developer.mozilla.org/en-US/docs/Web/API/AudioParam/cancelAndHoldAtTime
 * SRC: https://developer.mozilla.org/en-US/docs/Web/API/WaveShaperNode
 * IMPL: original 303-inspired synthesis, not a measured Roland circuit model.
 * Two cascaded filter stages, pre-filter drive, soft output saturation and a DC
 * blocker. Web Audio handles oscillator band limiting and node oversampling.
 * The filter Q values for lowpass/highpass are expressed in dB, not linear Q.
 */
'use strict';
(function (root) {
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const EPS = 0.0001;
  const CLASSIC = Object.freeze({
    cutoff: 35, res: 82, env: 64, decay: 44, accent: 72, drive: 28,
    wave: 'sawtooth', sub: 0, lfoRate: 40, lfoAmt: 0, porta: 0,
    unison: 0, detune: 8, chorus: 0, crush: 0, filterType: 'lowpass', model: 'classic'
  });
  function settings(params, locks = {}, sampleRate = 48000) {
    const p = { ...CLASSIC, ...params, ...locks };
    for (const key of Object.keys(CLASSIC)) {
      if (typeof CLASSIC[key] === 'number') {
        p[key] = clamp(Number.isFinite(p[key]) ? p[key] : CLASSIC[key], 0, 100);
      }
    }
    const cutoffHz = 40 * Math.pow(128, p.cutoff / 100);
    // Five-octave contour at full envelope. Bound the peak below Nyquist.
    const maxCents = 1200 * Math.log2(Math.min(17000, sampleRate * 0.43) / cutoffHz);
    return {
      ...p, cutoffHz,
      resonanceDb: -3 + 27 * Math.pow(p.res / 100, 1.25),
      envelopeCents: Math.max(0, Math.min(maxCents, p.env * 60)),
      envelopeSeconds: 0.035 * Math.pow(30, p.decay / 100),
      slideSeconds: 0.060 + p.porta * 0.0014,
      accentAmount: p.accent / 100,
      model: p.model === 'ladder-v2' ? 'ladder' : 'classic',
      ladderK: 3.96 * Math.pow(p.res / 100, 1.05),
      ladderDrive: 1 + p.drive * 0.012,
      ladderMakeup: LADDER_MAKEUP(3.96 * Math.pow(p.res / 100, 1.05)) * (1 + 0.52 * (1 - Math.exp(-3.96 * Math.pow(p.res / 100, 1.05) / 1.1))) * 1.104 / (1 + 0.31 * p.drive * 0.012)
    };
  }
  function saturationCurve(bias = 0) {
    const curve = new Float32Array(4097);
    const center = Math.tanh(bias), normalization = Math.tanh(1.5 + Math.abs(bias));
    for (let i = 0; i < curve.length; i++) {
      const x = i * 2 / (curve.length - 1) - 1;
      curve[i] = (Math.tanh(1.5 * x + bias) - center) / normalization;
    }
    return curve;
  }
  const PRE_CURVE = saturationCurve(0.08), POST_CURVE = saturationCurve(0.025);
  // Level match against the classic filter (offline-rendered, see TRACE LADDER-01).
  function LADDER_MAKEUP(k) { return LADDER_GAIN[0] + LADDER_GAIN[1] * k + LADDER_GAIN[2] * k * k; }
  const LADDER_GAIN = [0.91, 0.25, 0.042];
  function gain(ctx, value) { const node = ctx.createGain(); node.gain.value = value; return node; }
  function hold(param, time) {
    if (typeof param.cancelAndHoldAtTime === 'function') param.cancelAndHoldAtTime(time);
    else { const value = param.value; param.cancelScheduledValues(time); param.setValueAtTime(value, time); }
  }
  function smooth(param, value, time, live) {
    if (live) { hold(param, time); param.setTargetAtTime(value, time, 0.010); }
    else param.setValueAtTime(value, time);
  }
  function create(ctx, destination, lfo) {
    const osc = ctx.createOscillator(), sub = ctx.createOscillator(), uni = ctx.createOscillator();
    const inputGain = gain(ctx, 0.48), inputSat = ctx.createWaveShaper();
    inputSat.curve = PRE_CURVE; inputSat.oversample = '2x';
    const filter = ctx.createBiquadFilter(), filter2 = ctx.createBiquadFilter();
    filter.type = filter2.type = 'lowpass'; filter2.Q.value = -3.0103;
    const postGain = gain(ctx, 0.32), voiceDist = ctx.createWaveShaper(), classicOut = gain(ctx, 1), ladderOut = gain(ctx, 0);
    voiceDist.curve = POST_CURVE; voiceDist.oversample = '2x';
    const dcBlock = ctx.createBiquadFilter(); dcBlock.type = 'highpass'; dcBlock.frequency.value = 18; dcBlock.Q.value = -3.0103;
    const vca = gain(ctx, 0), subGain = gain(ctx, 0), uniGain = gain(ctx, 0), lfoGain = gain(ctx, 0);
    const envelope = ctx.createConstantSource(), envelopeDepth = gain(ctx, 0);
    const accentEnvelope = ctx.createConstantSource(), accentDepth = gain(ctx, 0);
    envelope.offset.value = 0; accentEnvelope.offset.value = 0;
    sub.type = 'square';
    osc.connect(inputGain); sub.connect(subGain); subGain.connect(inputGain);
    uni.connect(uniGain); uniGain.connect(inputGain);
    inputGain.connect(inputSat); inputSat.connect(filter); filter.connect(filter2);
    filter2.connect(classicOut); classicOut.connect(postGain); ladderOut.connect(postGain); postGain.connect(voiceDist); voiceDist.connect(dcBlock);
    dcBlock.connect(vca); vca.connect(destination);
    envelope.connect(envelopeDepth); accentEnvelope.connect(accentDepth);
    for (const stage of [filter, filter2]) {
      envelopeDepth.connect(stage.detune); accentDepth.connect(stage.detune); lfoGain.connect(stage.detune);
    }
    if (lfo) lfo.connect(lfoGain);
    osc.start(); sub.start(); uni.start(); envelope.start(); accentEnvelope.start();
    return { osc, sub, uni, inputGain, inputSat, filter, filter2, postGain, voiceDist, dcBlock,
      vca, subGain, uniGain, lfoGain, envelope, envelopeDepth, accentEnvelope, accentDepth,
      classicOut, ladderOut, ladder: null, liveFc: 0, stabShape: null, stabCutoff: 0, stabDetune: 0,
      stopAt: 0, startedAt: 0, peak: 0.55, dest: destination, parked: false, busy: false, locks: {}, followGlobal: true,
      envelopeTriggers: 0, lastArticulation: 'idle', settings: settings(CLASSIC, {}, ctx.sampleRate) };
  }
  function apply(v, params, locks, time, sampleRate, live = false) {
    const s = settings(params, locks, sampleRate);
    v.settings = s;
    v.osc.type = v.uni.type = s.wave === 'square' ? 'square' : 'sawtooth';
    const type = ['lowpass', 'bandpass', 'highpass'].includes(s.filterType) ? s.filterType : 'lowpass';
    v.filter.type = type; v.filter2.type = type === 'lowpass' ? 'lowpass' : 'allpass';
    smooth(v.filter.frequency, s.cutoffHz, time, live);
    smooth(v.filter2.frequency, Math.min(sampleRate * 0.43, s.cutoffHz * 1.18), time, live);
    smooth(v.filter.Q, type === 'bandpass' ? 0.7 + s.res * 0.11 : s.resonanceDb, time, live);
    smooth(v.filter2.Q, type === 'lowpass' ? -3.0103 : 0.707, time, live);
    // Envelope amount is a gain on a separate modulation signal. Moving cutoff
    // or envelope depth never deletes the in-progress filter contour.
    smooth(v.envelopeDepth.gain, s.envelopeCents, time, live);
    smooth(v.accentDepth.gain, Math.min(1100 * s.accentAmount, s.envelopeCents * 0.32), time, live);
    smooth(v.inputGain.gain, 0.38 + s.drive * 0.009, time, live);
    smooth(v.postGain.gain, (0.33 + s.drive * 0.0018) / (1 + s.res * 0.0035), time, live);
    smooth(v.subGain.gain, s.sub * 0.005, time, live);
    smooth(v.uniGain.gain, s.unison * 0.0035, time, live);
    smooth(v.uni.detune, s.detune, time, live);
    smooth(v.lfoGain.gain, s.lfoAmt * 12, time, live);
    const ladderOn = !!v.ladder && s.model === 'ladder';
    if (v.ladder && v.ladderOn !== ladderOn) { const a = v.ladder.parameters.get('active'); a.cancelScheduledValues(time); a.setValueAtTime(ladderOn ? 1 : 0, time); }
    v.ladderOn = ladderOn;
    smooth(v.classicOut.gain, ladderOn ? 0 : 1, time, live);
    smooth(v.ladderOut.gain, ladderOn ? s.ladderMakeup * (type === 'lowpass' ? 1 : type === 'bandpass' ? 1.5 : 1.7) : 0, time, live);
    if (v.ladder) {
      const L = v.ladder.parameters;
      smooth(L.get('cutoff'), s.cutoffHz, time, live);
      smooth(L.get('resonance'), s.ladderK, time, live);
      smooth(L.get('drive'), s.ladderDrive, time, live);
      L.get('mode').setValueAtTime(type === 'lowpass' ? 0 : type === 'bandpass' ? 1 : 2, time);
    }
    return s;
  }
  function wake(v) { if (v.parked) { try { v.vca.connect(v.dest); } catch (e) {} v.parked = false; } }
  function park(v, now) { if (!v.parked && v.dest && now > v.stopAt + 0.6) { try { v.vca.disconnect(v.dest); } catch (e) {} v.parked = true; } }
  function trigger(v, step, params, time, stepDur, options = {}) {
    wake(v);
    const s = apply(v, params, step.l || {}, time, options.sampleRate || 48000);
    const legato = !!options.legato, oldFreq = options.lastFreq;
    const frequency = 65.40639132514966 * Math.pow(2, step.n / 12);
    const glide = legato ? s.slideSeconds : s.porta * 0.0018;
    for (const [osc, divisor] of [[v.osc, 1], [v.sub, 2], [v.uni, 1]]) {
      hold(osc.frequency, time);
      if (oldFreq && glide > 0.001) {
        osc.frequency.setValueAtTime(oldFreq / divisor, time);
        osc.frequency.exponentialRampToValueAtTime(frequency / divisor, time + glide);
      } else osc.frequency.setValueAtTime(frequency / divisor, time);
    }
    const span = clamp(step.len || 1, 1, 16) * stepDur;
    const carry = step.s || options.nextTie;
    const duration = Math.max(0.022, carry ? span + 0.025 : span * clamp(step.gate ?? 50, 10, 100) / 100);
    const end = time + duration + 0.015, tail = end - 0.015;
    if (!legato) {
      v.envelopeTriggers++;
      v.startedAt = time;
      const env = v.envelope.offset;
      env.cancelScheduledValues(time); env.setValueAtTime(EPS, time);
      env.linearRampToValueAtTime(1, time + 0.0018);
      // TRACE ACID-ENV-02: the original contour fell to 1e-4 within envelopeSeconds (time constant ~17 ms at Decay 44),
      // so the squelch was gone before it was heard. NEW: a true exponential decay whose time constant follows Decay.
      if (options.envNew) env.setTargetAtTime(0, time + 0.0018, 0.04 + 0.42 * Math.pow(s.decay / 100, 1.5));
      else { env.exponentialRampToValueAtTime(EPS, time + s.envelopeSeconds); env.setValueAtTime(0, time + s.envelopeSeconds + 0.001); }
      const acc = v.accentEnvelope.offset;
      acc.cancelScheduledValues(time); acc.setValueAtTime(EPS, time);
      if (step.a) {
        acc.linearRampToValueAtTime(1, time + 0.005);
        acc.exponentialRampToValueAtTime(EPS, time + Math.max(0.09, s.envelopeSeconds * 1.3));
        // TRACE SOUND-02: back-to-back accents push the filter further (options.accentBoost > 1 only then).
        if (options.accentBoost > 1) v.accentDepth.gain.setValueAtTime(Math.min(1100 * s.accentAmount, s.envelopeCents * 0.32) * options.accentBoost, time);
      }
      v.peak = 0.57 * (step.a ? 1 + s.accentAmount * 0.8 : 1) / (1 + s.unison * 0.0025) * (options.envNew ? 1.3 : 1); // TRACE ACID-ENV-02: level match
      v.vca.gain.cancelScheduledValues(time); v.vca.gain.setValueAtTime(EPS, time);
      v.vca.gain.linearRampToValueAtTime(v.peak, time + 0.0015);
      // TRACE SOUND-02: long notes decay naturally; short notes stay exactly as before (floor at 0.72).
      v.vca.gain.exponentialRampToValueAtTime(v.peak * (options.ampDecay ? Math.min(0.72, Math.max(0.18, Math.exp(-(tail - time) / (0.15 + s.decay * 0.006)))) : 0.72), tail);
      v.lastArticulation = step.a ? 'accent' : 'note';
    } else {
      // Preserve the actual scheduled value at the next note's audio time;
      // AudioParam.value on the JS thread is not that future value.
      hold(v.vca.gain, time);
      v.vca.gain.setTargetAtTime(v.peak * 0.72, time, 0.07);
      v.vca.gain.setValueAtTime(v.peak * 0.72, tail);
      v.lastArticulation = step.t ? 'tie' : 'slide';
    }
    v.vca.gain.exponentialRampToValueAtTime(EPS, end);
    v.vca.gain.setValueAtTime(0, end + 0.001);
    v.stopAt = end; v.busy = true; v.locks = { ...(step.l || {}) }; ladderActive(v, time, end);
    return frequency;
  }
  function release(v, time) {
    hold(v.vca.gain, time); v.vca.gain.linearRampToValueAtTime(0, time + 0.005);
    for (const node of [v.envelope, v.accentEnvelope]) {
      hold(node.offset, time); node.offset.linearRampToValueAtTime(0, time + 0.008);
    }
    v.lfoGain.gain.cancelScheduledValues(time); v.lfoGain.gain.setValueAtTime(0, time);
    v.stopAt = time + 0.008; v.busy = false; ladderActive(v, time, v.stopAt);
  }
  /* TRACE LADDER-01: nonlinear 4-pole ladder for the acid voice (AudioWorklet).
   * Zero-delay-feedback one-pole stages (Zavalishin, "The Art of VA Filter Design"),
   * tanh saturation on the feedback-summed input so resonance compresses and bites
   * when driven, a 30 Hz high-pass in the feedback path (keeps DC out of the loop; 150 Hz
   * over-boosted sub notes, see TRACE AUDIT-01), and 2x oversampling.
   * Multimode outputs mix the stage taps: LP24, BP12, HP12. Cutoff arrives as Hz
   * plus an a-rate detune in cents, so the existing envelope/accent/LFO signals
   * connect exactly as they did to the biquads. Original implementation. */
  const LADDER_SOURCE = `
class AcidLadderProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors(){return [
    {name:'cutoff',defaultValue:800,minValue:10,maxValue:24000,automationRate:'a-rate'},
    {name:'detune',defaultValue:0,minValue:-12000,maxValue:12000,automationRate:'a-rate'},
    {name:'resonance',defaultValue:0,minValue:0,maxValue:4.2,automationRate:'k-rate'},
    {name:'drive',defaultValue:1,minValue:0.1,maxValue:8,automationRate:'k-rate'},
    {name:'mode',defaultValue:0,minValue:0,maxValue:2,automationRate:'k-rate'},
    {name:'active',defaultValue:1,minValue:0,maxValue:1,automationRate:'k-rate'}];}
  constructor(){
    super();this.s0=0;this.s1=0;this.s2=0;this.s3=0;this.fbl=0;this.prev=0;this.fs=sampleRate*2;
    this.hpA=1-Math.exp(-2*Math.PI*30/this.fs);this.maxFc=Math.min(20000,sampleRate*0.42);
    this.report=false;this.blocks=0;this.lc=NaN;this.ld=NaN;this.g=0;this.G=0;this.fc=800;
    this.port.onmessage=e=>{if(e.data&&typeof e.data.report==='boolean')this.report=e.data.report;};
  }
  process(ins,outs,P){
    const out=outs[0]&&outs[0][0];if(!out)return true;
    if(P.active[0]<0.5){out.fill(0);return true;} /* voice silent: hold state, skip DSP */
    const inp=ins[0]&&ins[0][0],N=out.length,cut=P.cutoff,det=P.detune,cutC=cut.length===1,detC=det.length===1;
    const k=P.resonance[0],drive=P.drive[0],mode=Math.round(P.mode[0]),fs=this.fs,maxFc=this.maxFc,hpA=this.hpA;
    let s0=this.s0,s1=this.s1,s2=this.s2,s3=this.s3,fbl=this.fbl,prev=this.prev,lc=this.lc,ld=this.ld,g=this.g,G=this.G,fc=this.fc;
    for(let n=0;n<N;n++){
      const c=cutC?cut[0]:cut[n],d=detC?det[0]:det[n];
      if((n&7)===0&&(c!==lc||d!==ld)){ /* coefficients every 8 samples */ lc=c;ld=d;fc=c*Math.exp(d*0.0005776226504666211);fc=fc<10?10:fc>maxFc?maxFc:fc;g=Math.tan(Math.PI*fc/fs);G=g/(1+g);}
      const G2=G*G,G3=G2*G,G4=G2*G2,den=1/(1+k*G4),x=inp?inp[n]:0;let acc=0;
      for(let o=0;o<2;o++){
        const xi=o===0?(prev+x)*0.5:x;
        const S=(G3*s0+G2*s1+G*s2+s3)*(1-G);
        const u=Math.tanh((xi*drive-k*(S-fbl))*den);
        let v=(u-s0)*G;const y1=v+s0;s0=y1+v;
        v=(y1-s1)*G;const y2=v+s1;s1=y2+v;
        v=(y2-s2)*G;const y3=v+s2;s2=y3+v;
        v=(y3-s3)*G;const y4=v+s3;s3=y4+v;
        fbl+=(y4-fbl)*hpA;
        acc+=mode===0?y4:mode===1?4*(y2-2*y3+y4):(u-2*y1+y2);
      }
      prev=x;out[n]=acc*0.5;
    }
    if(!(Math.abs(s0)+Math.abs(s1)+Math.abs(s2)+Math.abs(s3)<1e6)){s0=s1=s2=s3=fbl=0;}
    if(Math.abs(s3)<1e-20)s3=0;if(Math.abs(s2)<1e-20)s2=0;if(Math.abs(s1)<1e-20)s1=0;if(Math.abs(s0)<1e-20)s0=0;
    this.s0=s0;this.s1=s1;this.s2=s2;this.s3=s3;this.fbl=fbl;this.prev=prev;this.lc=lc;this.ld=ld;this.g=g;this.G=G;this.fc=fc;
    if(this.report&&++this.blocks>=12){this.blocks=0;this.port.postMessage(fc);}
    return true;
  }
}
registerProcessor('acid-ladder-v1',AcidLadderProcessor);
`;
  function attachLadder(v, ctx, onFc) {
    const L = new AudioWorkletNode(ctx, 'acid-ladder-v1', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit' });
    L.parameters.get('active').setValueAtTime(0, ctx.currentTime); v.ladderOn = false;
    v.inputSat.connect(L); L.connect(v.ladderOut);
    for (const m of [v.envelopeDepth, v.accentDepth, v.lfoGain]) m.connect(L.parameters.get('detune'));
    if (onFc) { L.port.onmessage = e => { v.liveFc = e.data; }; L.port.postMessage({ report: true }); }
    v.ladder = L; return L;
  }

  /* TRACE STAB-02: stab v2. v1 measured dull: its filter contour reached a
   * near-sine ~100-180 Hz within 50-100 ms and the amp took 8-14 ms to peak.
   * v2: base cutoff raised, filter contour is a real exponential decay with a
   * per-shape time constant (stays bright through the bow), a fast "snap"
   * contour on top for the transient, sub-millisecond amp attack with a short
   * overshoot, faster pitch bows, and a post-filter drive + presence chain. */
  const STABS = Object.freeze({
    bow:     { label: 'Bow',     bend: 12, bendTime: 0.11,  overshoot: 0,  cutoff: 48, res: 88, env: 82,  fenvTau: 0.16, snap: 1800, snapTau: 0.045, drive: 75, bite: 0.75, ring: 1.3, sustain: 0.6,  level: 1, throw: 0 },
    rubber:  { label: 'Rubber',  bend: 7,  bendTime: 0.045, overshoot: -2, cutoff: 44, res: 94, env: 76,  fenvTau: 0.08, snap: 1500, snapTau: 0.035, drive: 70, bite: 0.7,  ring: 0.5, sustain: 0.5,  level: 1, throw: 0 },
    squelch: { label: 'Squelch', bend: 0,  bendTime: 0,     overshoot: 0,  cutoff: 36, res: 97, env: 100, fenvTau: 0.22, snap: 2400, snapTau: 0.06,  drive: 85, bite: 0.85, ring: 0.8, sustain: 0.58, level: 1, throw: 0 },
    dub:     { label: 'Dub',     bend: 3,  bendTime: 0.14,  overshoot: 0,  cutoff: 42, res: 86, env: 70,  fenvTau: 0.3,  snap: 1200, snapTau: 0.05,  drive: 55, bite: 0.5,  ring: 2.2, sustain: 0.7,  level: 1, throw: 0.8 }
  });
  // Asymmetric tanh (even + odd harmonics). Input stays inside [-1,1]; the pre gain sets how hard it is driven.
  const STAB_CURVE = (() => { const c = new Float32Array(4097), D = 4, b = 0.15, z = Math.tanh(b), norm = Math.tanh(D + b) - z;
    for (let i = 0; i < c.length; i++) { const x = i * 2 / (c.length - 1) - 1; c[i] = (Math.tanh(D * x + b) - z) / norm; } return c; })();
  const STAB_POST = pre => STAB_LEVEL / (0.3 + 0.9 * pre);
  let STAB_LEVEL = 0.21; // TRACE STAB-03: -2.5 dB after feedback that it sat too loud
  function stabChain(ctx, destination) {
    const pre = gain(ctx, 0.8), shaper = ctx.createWaveShaper(), hp = ctx.createBiquadFilter(), presence = ctx.createBiquadFilter(), post = gain(ctx, 1);
    shaper.curve = STAB_CURVE; shaper.oversample = '4x';
    hp.type = 'highpass'; hp.frequency.value = 38; hp.Q.value = 0.7;
    presence.type = 'peaking'; presence.frequency.value = 2400; presence.Q.value = 0.8; presence.gain.value = 4;
    pre.connect(shaper); shaper.connect(hp); hp.connect(presence); presence.connect(post); post.connect(destination);
    return { input: pre, pre, shaper, hp, presence, post };
  }
  function stabBite(chain, sh, time) {
    const pre = 0.25 + (sh.bite ?? 0.7) * 0.75;
    hold(chain.pre.gain, time); chain.pre.gain.setValueAtTime(pre, time);
    hold(chain.post.gain, time); chain.post.gain.setValueAtTime(STAB_POST(pre), time);
  }
  function stab(v, o) {
    wake(v);
    const sh = STABS[o.shape] || STABS.bow, time = o.time;
    const p = { ...CLASSIC, ...(o.params || {}), model: 'ladder-v2', cutoff: sh.cutoff, res: sh.res, env: sh.env, decay: 50, accent: 100,
      drive: Math.max(o.params?.drive ?? 28, sh.drive), lfoAmt: 0, porta: 0 };
    const s = apply(v, p, {}, time, o.sampleRate || 48000);
    const f = 65.40639132514966 * Math.pow(2, clamp(o.note, -36, 36) / 12);
    for (const [osc, div] of [[v.osc, 1], [v.sub, 2], [v.uni, 1]]) {
      hold(osc.frequency, time);
      const target = f / div;
      if (sh.bend) {
        osc.frequency.setValueAtTime(target * Math.pow(2, sh.bend / 12), time);
        if (sh.overshoot) {
          osc.frequency.exponentialRampToValueAtTime(target * Math.pow(2, sh.overshoot / 12), time + sh.bendTime);
          osc.frequency.exponentialRampToValueAtTime(target, time + sh.bendTime * 2.4);
        } else osc.frequency.exponentialRampToValueAtTime(target, time + sh.bendTime);
      } else osc.frequency.setValueAtTime(target, time);
    }
    for (const d of [v.osc.detune, v.sub.detune]) { hold(d, time); d.setValueAtTime(0, time); }
    hold(v.uni.detune, time); v.uni.detune.setValueAtTime(s.detune, time);
    const env = v.envelope.offset;
    env.cancelScheduledValues(time); env.setValueAtTime(EPS, time);
    env.linearRampToValueAtTime(1, time + 0.0012); env.setTargetAtTime(0, time + 0.0012, sh.fenvTau);
    const acc = v.accentEnvelope.offset;
    acc.cancelScheduledValues(time); acc.setValueAtTime(EPS, time);
    acc.linearRampToValueAtTime(1, time + 0.0008); acc.setTargetAtTime(0, time + 0.0008, sh.snapTau);
    v.accentDepth.gain.setValueAtTime(sh.snap, time);
    v.peak = 0.57 * (1 + s.accentAmount * 0.8) * sh.level;
    const g = v.vca.gain; hold(g, time);
    g.linearRampToValueAtTime(v.peak * 1.3, time + 0.0008);
    g.setTargetAtTime(v.peak, time + 0.0008, 0.018);
    g.setTargetAtTime(v.peak * sh.sustain, time + 0.07, 0.25);
    v.stabShape = sh; v.stabCutoff = s.cutoffHz; v.stabDetune = s.detune; v.stopAt = Infinity; v.busy = true;
    v.lastArticulation = 'stab'; ladderActive(v, time, Infinity);
    return s;
  }
  function ladderActive(v, from, until) {
    if (!v.ladder || !v.ladderOn) return;
    const a = v.ladder.parameters.get('active'), on = Math.max(0, from - 0.012);
    a.cancelScheduledValues(on); a.setValueAtTime(1, on); if (Number.isFinite(until)) a.setValueAtTime(0, until + 0.06);
  }
  function stabRelease(v, time) {
    const sh = v.stabShape || STABS.bow, g = v.vca.gain;
    hold(g, time); g.setTargetAtTime(0, time, sh.ring / 4.6);
    g.setValueAtTime(0, time + sh.ring * 1.4);
    v.stopAt = time + sh.ring * 1.4; v.busy = false; ladderActive(v, time, v.stopAt);
    return v.stopAt;
  }
  function stabBend(v, semis, cents, time) {
    const b = clamp(semis, -24, 24) * 100;
    for (const d of [v.osc.detune, v.sub.detune]) { hold(d, time); d.setTargetAtTime(b, time, 0.012); }
    hold(v.uni.detune, time); v.uni.detune.setTargetAtTime((v.stabDetune || 0) + b, time, 0.012);
    const fc = clamp((v.stabCutoff || 200) * Math.pow(2, clamp(cents, -4800, 4800) / 1200), 20, 16000);
    if (v.ladder) { const c = v.ladder.parameters.get('cutoff'); hold(c, time); c.setTargetAtTime(fc, time, 0.015); }
    hold(v.filter.frequency, time); v.filter.frequency.setTargetAtTime(fc, time, 0.015);
    hold(v.filter2.frequency, time); v.filter2.frequency.setTargetAtTime(Math.min(16000, fc * 1.18), time, 0.015);
  }

  const api = { wake, park, CLASSIC, settings, create, apply, trigger, release, LADDER_SOURCE, attachLadder, STABS, stab, stabRelease, stabBend, LADDER_GAIN, stabChain, stabBite, setStabLevel: v => { STAB_LEVEL = v; } };
  root.AcidVoice = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);


/* ACID-X audio graph, derived from the supplied initAudio/trigger303/synthDrum.
 * TRACE AUDIO-01: audio-time scheduling, never setTimeout for note envelopes.
 * SRC: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Advanced_techniques
 * SRC: https://developer.mozilla.org/en-US/docs/Web/API/AudioParam/setValueAtTime
 * IMPL: monophonic acid voice with alternating release nodes, original synth/drum structure, scheduled
 * choke, separate sidechain gain, connected crush return, bounded final output.
 */
'use strict';
(function(root){
  const C=root.AcidCore, EPS=1e-4;
  const positive=n=>Math.max(EPS,Number.isFinite(n)?n:EPS);
  const curveCache=new Map();
  // TRACE DRIVE-02: the channel DRIVE curve over +-STRIP_DRIVE_RANGE (the input is scaled down by it first): tanh, unity below ~0.35.
  const STRIP_DRIVE_RANGE=4,RAVE_RANGE=4,stripCurves=new Map();
  function stripDriveCurve(drv,ks=.06){const key=drv+'|'+ks;if(stripCurves.has(key))return stripCurves.get(key);const k=1+drv*ks,g=.35/Math.tanh(.35*k),N=4096,c=new Float32Array(N);
    for(let i=0;i<N;i++)c[i]=Math.tanh(k*STRIP_DRIVE_RANGE*(i*2/(N-1)-1))*g;stripCurves.set(key,c);return c;}
  function wideDistortionCurve(amount){const drive=1+Math.round(amount)*.085,R=STRIP_DRIVE_RANGE,N=8192,c=new Float32Array(N);for(let i=0;i<N;i++){const x=R*(i*2/(N-1)-1);c[i]=Math.tanh(x*drive)/Math.tanh(drive);}return c;}
  function makeDistortionCurve(amount){
    const k=Math.round(C.clamp(amount,0,100));if(curveCache.has(k))return curveCache.get(k);
    const size=2048,curve=new Float32Array(size),drive=1+k*.085;
    for(let i=0;i<size;i++){const x=i*2/(size-1)-1;curve[i]=Math.tanh(x*drive)/Math.tanh(drive);}
    curveCache.set(k,curve);return curve;
  }
  function ramp(param,time,value,tau=.012){if(param)param.setTargetAtTime(value,time,Math.max(.001,tau));}
  function hold(param,time){if(typeof param.cancelAndHoldAtTime==='function')param.cancelAndHoldAtTime(time);else{const v=param.value;param.cancelScheduledValues(time);param.setValueAtTime(v,time);}}
  function env(param,time,peak,end,attack=.002){param.setValueAtTime(EPS,time);param.linearRampToValueAtTime(positive(peak),time+attack);param.exponentialRampToValueAtTime(EPS,Math.max(time+attack+.001,end));}
  class AcidAudioEngine {
    constructor(getState,onStatus,onGrid){this.getState=getState;this.onStatus=onStatus;this.onGrid=onGrid;this.ctx=null;this.nodes={};this.ready=null;this.assets=new Map();this.sources=new Set();this.noiseBuf=null;this.lastVoice=null;this.lastFreq=null;this.previousSlide=false;this.chokes={};this.deck={source:null,buffer:null,assetId:null,isPlaying:false,offset:0,anchor:0,speed:1};this.preview=null;this.backend='not started';this.macro=null;this.qfxSlots=new Map();this.rec=null;this.recorded={};this.disposed=false;}
    async ensure(){
      if(this.ready){if(this.ctx?.state==='suspended')await this.ctx.resume();return this.ready;}
      const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw new Error('This browser does not provide Web Audio.');
      let lh='interactive';/* TRACE LATENCY-03: always the low-latency path (the old STABLE choice is ignored). */this.ctx=new AC({latencyHint:lh});this.latencyMode=lh;const resume=this.ctx.state==='suspended'?this.ctx.resume():Promise.resolve();
      this.ready=this.build().then(()=>resume).then(()=>this);try{return await this.ready;}catch(e){this.ready=null;try{await this.ctx.close();}catch{}this.ctx=null;throw e;}
    }
    async build(){
      const ctx=this.ctx,n=this.nodes;const gain=(v=1)=>{const g=ctx.createGain();g.gain.value=v;return g;};const filter=(type,f,q=.7)=>{const b=ctx.createBiquadFilter();b.type=type;b.frequency.value=f;b.Q.value=q;return b;};
      n.master=gain(1);n.masterVolume=gain(.7);n.previewGain=gain(.55);n.previewGain.connect(n.master);
      n.busBass=gain(1.25);n.bassDuck=gain(1);n.busDrum=gain(.8);n.drumGate=gain(1);
      n.lfo=ctx.createOscillator();n.lfo.type='sine';n.lfo.frequency.value=2;n.lfo.start();
      n.voicePool=[];
      // Two alternating release voices implement one monophonic line. Slides
      // and ties reuse the same voice. No eight-voice overlap or cleanup timers.
      for(let i=0;i<2;i++)n.voicePool.push(root.AcidVoice.create(ctx,n.busBass,n.lfo));
      // TRACE TB2-01: the second TB-03 line. Its own two-voice pool, bus, kick duck and channel strip.
      n.lfo2=ctx.createOscillator();n.lfo2.type='sine';n.lfo2.frequency.value=2;n.lfo2.start();
      n.bus2=gain(1.25);n.duck2=gain(1);n.voicePool2=[];for(let i=0;i<2;i++)n.voicePool2.push(root.AcidVoice.create(ctx,n.bus2,n.lfo2));
      n.chorusDry=gain(1);n.chorusWet=gain(0);n.chorusMix=gain(1);n.chorusDly1=ctx.createDelay(.05);n.chorusDly2=ctx.createDelay(.05);n.chorusDly1.delayTime.value=.008;n.chorusDly2.delayTime.value=.011;
      n.chorusLFO1=ctx.createOscillator();n.chorusLFO2=ctx.createOscillator();n.chorusLFO1.frequency.value=.75;n.chorusLFO2.frequency.value=1.15;n.chorusLFOG1=gain(.003);n.chorusLFOG2=gain(.0025);
      n.chorusLFO1.connect(n.chorusLFOG1);n.chorusLFO2.connect(n.chorusLFOG2);n.chorusLFOG1.connect(n.chorusDly1.delayTime);n.chorusLFOG2.connect(n.chorusDly2.delayTime);n.chorusLFO1.start();n.chorusLFO2.start();
      n.busBass.connect(n.chorusDry);n.busBass.connect(n.chorusDly1);n.busBass.connect(n.chorusDly2);n.chorusDly1.connect(n.chorusWet);n.chorusDly2.connect(n.chorusWet);n.chorusDry.connect(n.chorusMix);n.chorusWet.connect(n.chorusMix);
      n.crushDry=gain(1);n.crushWet=gain(0);n.crushOut=gain(1);n.chorusMix.connect(n.crushDry);n.crushDry.connect(n.crushOut);
      n.dist=ctx.createWaveShaper();n.dist.oversample='2x';n.dist.curve=makeDistortionCurve(20);n.raveIn=gain(1);n.raveEmph=filter('peaking',1000,.8);n.raveDe=filter('peaking',1000,.8);n.raveLP=filter('lowpass',ctx.sampleRate/2,-3.0103);n.raveEmph.gain.value=0;n.raveDe.gain.value=0;   /* TRACE RAVE-02: pre-/de-emphasis around the RAVE shaper; at RAVE 0 all of these are exact pass-throughs */
      n.crushOut.connect(n.raveIn);n.raveIn.connect(n.raveEmph);n.raveEmph.connect(n.dist);n.dist.connect(n.raveDe);n.raveDe.connect(n.raveLP);n.raveLP.connect(n.bassDuck);
      // TRACE TB2-PARITY-01: TB 2 gets its own chorus + bitcrush chain (same design, its own settings) before its kick duck.
      {const c={dry:gain(1),wet:gain(0),mix:gain(1),d1:ctx.createDelay(.05),d2:ctx.createDelay(.05),l1:ctx.createOscillator(),l2:ctx.createOscillator(),g1:gain(.003),g2:gain(.0025),crDry:gain(1),crWet:gain(0),crOut:gain(1)};
        c.d1.delayTime.value=.009;c.d2.delayTime.value=.012;c.l1.frequency.value=.7;c.l2.frequency.value=1.05;c.l1.connect(c.g1);c.l2.connect(c.g2);c.g1.connect(c.d1.delayTime);c.g2.connect(c.d2.delayTime);c.l1.start();c.l2.start();
        n.bus2.connect(c.dry);n.bus2.connect(c.d1);n.bus2.connect(c.d2);c.d1.connect(c.wet);c.d2.connect(c.wet);c.dry.connect(c.mix);c.wet.connect(c.mix);c.mix.connect(c.crDry);c.crDry.connect(c.crOut);n.dist2=ctx.createWaveShaper();n.dist2.oversample='2x';n.raveIn2=gain(1);n.raveEmph2=filter('peaking',1000,.8);n.raveDe2=filter('peaking',1000,.8);n.raveLP2=filter('lowpass',ctx.sampleRate/2,-3.0103);n.raveEmph2.gain.value=0;n.raveDe2.gain.value=0;
      c.crOut.connect(n.raveIn2);n.raveIn2.connect(n.raveEmph2);n.raveEmph2.connect(n.dist2);n.dist2.connect(n.raveDe2);n.raveDe2.connect(n.raveLP2);n.raveLP2.connect(n.duck2);n.ch2=c;}
      // TRACE MIXER-01: channel strips. Neutral settings pass audio through unchanged (the strip folds to mono before the panner, sqrt2 make-up keeps centre = original level; the 303 bus is L=R).
      // TRACE DRIVE-02: DRIVE. The drive curve now covers +-4 (was +-1: a kick over 1.0 - RUMBLE hits 1.35 - was clipped flat,
      // its sub squared into a 49 Hz buzz); the clean signal it blends with is delayed like the 2x-oversampled drive (2.7 ms;
      // they combed); on the KICK channel the sub under 70 Hz stays clean (LR4 split; a lowpass/highpass Q is in dB here, -3.01 = Butterworth) and only the body / click above it is
      // driven - a driven sustained sub is a square wave. DRIVE 0 takes the old path untouched.
      const sr_=ctx.sampleRate,dly=()=>{const d=ctx.createDelay(.02);d.delayTime.value=128/sr_;return d;};
      const mkStrip=(dest,key)=>{const s={filt:filter('lowpass',20000,.75),filtOn:false,input:gain(1),low:filter('lowshelf',200),high:filter('highshelf',2500),dry:gain(1),shaper:ctx.createWaveShaper(),wet:gain(0),sum:gain(1),comp:gain(1),pan:ctx.createStereoPanner?ctx.createStereoPanner():null,
          dd:dly(),dryD:gain(0),pre:gain(1/STRIP_DRIVE_RANGE)};
        s.low.gain.value=0;s.high.gain.value=0;s.shaper.oversample='2x';s.input.connect(s.low);s.low.connect(s.high);s.high.connect(s.dry);s.shaper.connect(s.wet);s.shaperOn=false;s.dry.connect(s.sum);s.wet.connect(s.sum);
        s.dd.connect(s.dryD);s.dryD.connect(s.sum);s.pre.connect(s.shaper);
        if(key==='kick'){const XO=70,xl=[filter('lowpass',XO,-3.0103),filter('lowpass',XO,-3.0103)],xh=[filter('highpass',XO,-3.0103),filter('highpass',XO,-3.0103)];s.subD=dly();s.subG=gain(0);
          s.post=filter('lowpass',9000,-3.0103);s.shaper.disconnect();s.shaper.connect(s.post);s.post.connect(s.wet);s.kDrive={k:.1,mMax:.65};   // the driven edge rounded off at 9 kHz; a harder curve, and 35% of the clean body always under it (the click survives)
          xl[0].connect(xl[1]);xl[1].connect(s.subD);s.subD.connect(s.subG);s.subG.connect(s.sum);xh[0].connect(xh[1]);xh[1].connect(s.dd);xh[1].connect(s.pre);s.driveIn=[[s.high,xh[0]],[s.high,xl[0]]];}
        else s.driveIn=[[s.high,s.dd],[s.high,s.pre]];
        if(s.pan){s.comp.gain.value=Math.SQRT2;s.comp.channelCount=1;s.comp.channelCountMode='explicit';s.comp.channelInterpretation='speakers';s.sum.connect(s.comp);s.comp.connect(s.pan);s.pan.connect(dest);}else s.sum.connect(dest);return s;};
      n.strips={};for(const t of ['kick','snare','hat','clap'])n.strips[t]=mkStrip(n.busDrum,t);
      n.bassStrip=mkStrip(n.master);n.bassDuck.connect(n.bassStrip.input);n.strip2=mkStrip(n.master);n.duck2.connect(n.strip2.input);
      n.drumComp=ctx.createDynamicsCompressor();Object.assign(n.drumComp.threshold,{value:-15});n.drumComp.knee.value=6;n.drumComp.ratio.value=4;n.drumComp.attack.value=.005;n.drumComp.release.value=.12;
      n.drumSat=ctx.createWaveShaper();n.drumSatIn=gain(1/STRIP_DRIVE_RANGE);n.drumSat.curve=wideDistortionCurve(8);/* TRACE DRIVE-02: same curve inside +-1, carried on smoothly to +-4 (a kick over 1.0 was clipped flat here: RUMBLE 1.24, HARDER 2) *//* TRACE MUD-01: softer drum-bus glue (was 14: +7 dB on every tail, hard odd harmonics) */n.drumSat.oversample='none';/* TRACE LATENCY-02: was 2x = 2.9 ms on every drum hit */n.drumPad=gain(.85);n.busDrum.connect(n.drumGate);n.drumGate.connect(n.drumComp);n.drumComp.connect(n.drumSatIn);n.drumSatIn.connect(n.drumSat);n.drumSat.connect(n.drumPad);n.drumPad.connect(n.master);
      n.sendDelay=gain(.2);n.sendReverb=gain(.15);n.delay=ctx.createDelay(2);n.delayFeedback=gain(.3);n.delayReturnHPF=filter('highpass',280,.5);n.dubDirect=gain(1);n.dubHP=filter('highpass',120,-3);n.dubLP=filter('lowpass',2600,-3);n.dubSat=ctx.createWaveShaper();n.dubSat.oversample='2x';{const c=new Float32Array(2048);for(let i=0;i<c.length;i++){const x=i*2/(c.length-1)-1;c[i]=Math.tanh(x*1.6)/1.6;}n.dubSat.curve=c;}n.dubWet=gain(0);n.echoLP=filter('lowpass',4800,-3.0103);n.echoHP=filter('highpass',140,-3.0103);n.delay.connect(n.echoLP);n.echoLP.connect(n.echoHP);n.echoHP.connect(n.dubDirect);n.dubDirect.connect(n.delayFeedback);   /* TRACE ECHO-02: each repeat loses some top (4.8 kHz) and bottom (140 Hz), like tape: they darken and thin as they fade (they went round unfiltered) */n.delay.connect(n.dubHP);n.dubHP.connect(n.dubLP);n.dubLP.connect(n.dubSat);n.dubSat.connect(n.dubWet);n.dubWet.connect(n.delayFeedback);n.delayFeedback.connect(n.delay);n.sendDelay.connect(n.delay);n.delay.connect(n.delayReturnHPF);n.delayReturnHPF.connect(n.master);
      n.reverb=ctx.createConvolver();n.reverb.buffer=this.raveIR(this.getState().params.fx.size??50);this._irSize=this.getState().params.fx.size??50;n.verbDirect=gain(1);n.verbHP=filter('highpass',320,.7);n.verbCut=gain(0);n.sendReverb.connect(n.verbDirect);n.verbDirect.connect(n.reverb);n.sendReverb.connect(n.verbHP);n.verbHP.connect(n.verbCut);n.verbCut.connect(n.reverb);
      // TRACE MIXER-02: per-track Echo (delay) and Space (reverb) sends; 0 = disconnected in effect (gain 0).
      n.trackVerbIn=filter('highpass',320,-3);n.trackVerbIn.connect(n.reverb);
      for(const s of [...Object.values(n.strips),n.bassStrip,n.strip2]){s.echo=gain(0);s.space=gain(0);s.sum.connect(s.echo);s.sum.connect(s.space);s.echo.connect(n.delay);s.space.connect(n.trackVerbIn);}
      n.verbDuck=gain(1);n.reverb.connect(n.verbDuck);n.verbDuck.connect(n.master);n.bassStrip.sum.connect(n.sendDelay);n.bassStrip.sum.connect(n.sendReverb);n.strip2.sum.connect(n.sendDelay);n.strip2.sum.connect(n.sendReverb);/* TRACE MUD-01: the whole drum bus (kick included) no longer feeds the reverb; per-drum SPACE sends still do. */
      n.deckGain=gain(.8);n.deckHP=filter('highpass',20);n.deckLP=filter('lowpass',Math.min(20000,ctx.sampleRate*.45));n.deckAnalyser=ctx.createAnalyser();n.deckAnalyser.fftSize=256;
      n.deckGain.connect(n.deckHP);n.deckHP.connect(n.deckLP);n.deckLP.connect(n.master);n.deckLP.connect(n.deckAnalyser);n.deckLP.connect(n.sendDelay);n.deckLP.connect(n.sendReverb);
      n.masterHPF=filter('highpass',20);n.macroLowShelf=filter('lowshelf',60);n.macroHighShelf=filter('highshelf',3000);n.masterGate=gain(1);n.glue=ctx.createDynamicsCompressor();n.glue.threshold.value=0;n.glue.knee.value=6;n.glue.ratio.value=2.5;n.glue.attack.value=.012;n.glue.release.value=.2;n.glueOut=gain(1);n.master.connect(n.glue);n.glue.connect(n.glueOut);n.glueOut.connect(n.masterHPF);n.masterHPF.connect(n.macroLowShelf);n.macroLowShelf.connect(n.macroHighShelf);n.pfLo=filter('lowshelf',250);n.pfLo.gain.value=0;n.pfHi=filter('highshelf',2500);n.pfHi.gain.value=0;n.pfFilt=filter('lowpass',20000,.75);n.pfStage={input:n.pfHi,low:n.masterGate,filt:n.pfFilt,filtOn:false};n.macroHighShelf.connect(n.pfLo);n.pfLo.connect(n.pfHi);n.pfHi.connect(n.masterGate);
      n.limiter=ctx.createDynamicsCompressor();n.limiter.threshold.value=-4;n.limiter.knee.value=1;n.limiter.ratio.value=20;n.limiter.attack.value=.002;n.limiter.release.value=.14;
      n.safetyClip=ctx.createWaveShaper();const cap=new Float32Array(2048);for(let i=0;i<cap.length;i++)cap[i]=C.clamp(i*2/(cap.length-1)-1,-.98,.98);n.safetyClip.curve=cap;n.clipHard=cap;{const s=new Float32Array(4096);for(let i=0;i<s.length;i++){const x=i*2/(s.length-1)-1,a=Math.abs(x);s[i]=Math.sign(x)*(a<=.72?a:.72+.26*Math.tanh((a-.72)/.26));}n.clipSoft=s;}
      n.analyser=ctx.createAnalyser();n.analyser.fftSize=2048;n.spectrum=ctx.createAnalyser();n.spectrum.fftSize=512;
      // TRACE STAB-01: the stab has its own voice and bus, so it never cuts the bassline.
      n.stabBus=gain(1);n.stabThrow=gain(0);n.stabBus.connect(n.busBass);n.stabBus.connect(n.stabThrow);n.stabThrow.connect(n.delay);
      n.stabChain=root.AcidVoice.stabChain(ctx,n.stabBus);n.stabVoice=root.AcidVoice.create(ctx,n.stabChain.input,n.lfo);n.stabVoice.followGlobal=false;
      clearInterval(this.parkTimer);this.parkTimer=setInterval(()=>{if(!this.ctx||this.ctx.state!=='running')return;const now=this.ctx.currentTime;for(const v of [...(n.voicePool||[]),...(n.voicePool2||[]),n.stabVoice])if(v)root.AcidVoice.park(v,now);},400);
      // TRACE VOCAL-01: vocal bus. Filter -> lo-fi (dry/wet) -> level; its own delay, throw and reverb sends.
      n.vocalIn=gain(1);n.vocalLP=filter('lowpass',Math.min(20000,ctx.sampleRate*.45),.9);n.vocalHP=filter('highpass',20,.9);n.vocalDry=gain(1);n.vocalWet=gain(0);n.vocalOut=gain(.79);n.vocalLofi=ctx.createWaveShaper();
      n.vocalIn.connect(n.vocalLP);n.vocalLP.connect(n.vocalHP);n.vocalHP.connect(n.vocalDry);n.vocalHP.connect(n.vocalLofi);n.vocalLofi.connect(n.vocalWet);n.vocalDry.connect(n.vocalOut);n.vocalWet.connect(n.vocalOut);n.vocalOut.connect(n.master);
      n.vocalDelaySend=gain(0);n.vocalVerbSend=gain(0);n.vocalThrow=gain(0);n.vocalOut.connect(n.vocalDelaySend);n.vocalOut.connect(n.vocalVerbSend);n.vocalOut.connect(n.vocalThrow);n.vocalDelaySend.connect(n.delay);n.vocalThrow.connect(n.delay);n.vocalVerbSend.connect(n.reverb);
      await this.buildProcessors();
      // TRACE LATENCY-01: drum-bus glue and master limiter without the browser compressor's 6 ms look-ahead each.
      // The limiter also holds every sample under the safety clip (0.97, instant), so a transient that the look-ahead used to catch
      // cannot reach the hard safety clip. Attacks run faster (bus x0.33, limiter x0.1) to stand in for the look-ahead they no
      // longer have (measured: same loudness and punch as before within 0.5 dB). Same parameters and the same AudioParam names, so every caller keeps working.
      if(this.backend==='AudioWorklet'){try{
        const zl=(instant,attackScale)=>{const w=new AudioWorkletNode(ctx,'acid-zldyn-v1',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit',processorOptions:{preDelay:0,instant,attackScale}});for(const k of ['threshold','knee','ratio','attack','release'])w[k]=w.parameters.get(k);return w;};
        const copy=(a,b)=>{for(const k of ['threshold','knee','ratio','attack','release'])b[k].value=a[k].value;};
        const dc=zl(false,.33);copy(n.drumComp,dc);n.drumGate.disconnect(n.drumComp);n.drumComp.disconnect();n.drumGate.connect(dc);dc.connect(n.drumSatIn);n.drumComp=dc;
        const lim=zl(true,.1);copy(n.limiter,lim);lim.threshold.value+=0;n.limiter=lim;{const gl=zl(false,.5);copy(n.glue,gl);n.master.disconnect(n.glue);n.glue.disconnect();n.master.connect(gl);gl.connect(n.glueOut);n.glue=gl;}this.zeroLatency=true;
      }catch(e){this.zeroLatency=false;}}
      this.applySound();
      // TRACE SOUND-02: six square oscillators rendered once into a buffer; each hat plays a slice of it.
      try{const oc=new OfflineAudioContext(1,Math.round(ctx.sampleRate*1.8),ctx.sampleRate),mg=oc.createGain();mg.gain.value=1/6;mg.connect(oc.destination);
        for(const f of [205.3,304.4,369.6,522.7,540,800]){const o=oc.createOscillator();o.type='square';o.frequency.value=f*1.135;o.connect(mg);o.start(0);}
        this.metalBuffer=await oc.startRendering();}catch(e){this.metalBuffer=null;}
      n.qCrush=ctx.createWaveShaper();n.masterGate.connect(n.qCrush);n.qCrush.connect(n.grid);n.grid.connect(n.limiter);   /* TRACE QFX-PUNCH-01: CRUSH STUTTER's bit-crusher; no curve = a plain pass-through */n.limiter.connect(n.safetyClip);n.safetyClip.connect(n.masterVolume);n.masterVolume.connect(n.analyser);n.analyser.connect(n.spectrum);n.spectrum.connect(ctx.destination);
      for(const kind of ['Master','Bass','Drum','FxWet'])n['stem'+kind]=ctx.createMediaStreamDestination();
      n.masterVolume.connect(n.stemMaster);n.bassStrip.sum.connect(n.stemBass);n.strip2.sum.connect(n.stemBass);n.drumPad.connect(n.stemDrum);n.delayReturnHPF.connect(n.stemFxWet);n.reverb.connect(n.stemFxWet);
      this.updateParams();this.onStatus('Audio ready · '+this.backend);
    }
    async buildProcessors(){
      const ctx=this.ctx,n=this.nodes;
      const source=`${root.BeatGridDSP.toString()}
class AcidGridProcessor extends AudioWorkletProcessor {
 constructor(){super();this.dsp=new BeatGridDSP(sampleRate,d=>this.port.postMessage(d));this.port.onmessage=e=>this.dsp.command(e.data);}
 process(ins,outs){this.dsp.process(ins[0]||[],outs[0]||[],currentFrame);return true;}
}
registerProcessor('acid-grid-v3',AcidGridProcessor);
class AcidCrusherProcessor extends AudioWorkletProcessor {
 static get parameterDescriptors(){return [{name:'bits',defaultValue:16,minValue:2,maxValue:16,automationRate:'k-rate'}];}
 process(ins,outs,params){const input=ins[0]||[],output=outs[0]||[],scale=Math.pow(2,params.bits[0]-1);for(let c=0;c<output.length;c++)for(let i=0;i<output[c].length;i++)output[c][i]=Math.round((input[c]?.[i]??input[0]?.[i]??0)*scale)/scale;return true;}
}
registerProcessor('acid-crusher-v3',AcidCrusherProcessor);
class AcidMasterCrushProcessor extends AudioWorkletProcessor {
 static get parameterDescriptors(){return [{name:'amount',defaultValue:0,minValue:0,maxValue:1,automationRate:'k-rate'}];}
 constructor(){super();this.h=[0,0];this.c=0;}
 process(ins,outs,P){const I=ins[0]||[],O=outs[0]||[],a=P.amount[0],n=O[0]?O[0].length:0;
  if(a<=0.001){for(let ch=0;ch<O.length;ch++){const x=I[ch]||I[0];if(x)O[ch].set(x);else O[ch].fill(0);}return true;}
  const q=Math.pow(2,15-a*11.5),step=1+Math.floor(a*a*7);let c=this.c;
  for(let i=0;i<n;i++){if(c<=0){for(let ch=0;ch<O.length;ch++){const x=I[ch]||I[0];this.h[ch]=x?Math.round(x[i]*q)/q:0;}c=step;}c--;for(let ch=0;ch<O.length;ch++)O[ch][i]=this.h[ch]||0;}
  this.c=c;return true;}
}
registerProcessor('acid-master-crush-v1',AcidMasterCrushProcessor);
${root.AcidVoice.LADDER_SOURCE}
class AcidVocalLofiProcessor extends AudioWorkletProcessor {
 static get parameterDescriptors(){return [{name:'amount',defaultValue:0,minValue:0,maxValue:1,automationRate:'k-rate'}];}
 constructor(){super();this.h=0;this.c=0;}
 process(ins,outs,P){const x=ins[0]&&ins[0][0],y=outs[0]&&outs[0][0];if(!y)return true;if(!x){y.fill(0);return true;}
  const a=P.amount[0];if(a<=0.001){y.set(x);return true;}
  const q=Math.pow(2,15-a*12),step=1+Math.floor(a*a*9);let h=this.h,c=this.c;
  for(let i=0;i<y.length;i++){if(c<=0){h=Math.round(x[i]*q)/q;c=step;}c--;y[i]=h;}
  this.h=h;this.c=c;return true;}
}
registerProcessor('acid-vocal-lofi-v1',AcidVocalLofiProcessor);
class AcidZLDynProcessor extends AudioWorkletProcessor {
 /* TRACE LATENCY-01: the browser compressor (DynamicsCompressorNode) delays everything through it by a fixed
  * 256-frame look-ahead (5.3-5.8 ms). The drum bus had two in series (bus glue + master limiter) = ~12 ms on
  * every hit, the 303 one. This is the same compressor design (static knee/ratio curve, auto make-up gain,
  * adaptive release, sine-warped gain) with the look-ahead set to zero, so nothing waits. */
 static get parameterDescriptors(){return [
  {name:'threshold',defaultValue:-24,minValue:-100,maxValue:0,automationRate:'k-rate'},
  {name:'knee',defaultValue:30,minValue:0,maxValue:40,automationRate:'k-rate'},
  {name:'ratio',defaultValue:12,minValue:1,maxValue:20,automationRate:'k-rate'},
  {name:'attack',defaultValue:.003,minValue:0,maxValue:1,automationRate:'k-rate'},
  {name:'release',defaultValue:.25,minValue:0,maxValue:1,automationRate:'k-rate'}];}
 constructor(o){super();const p=(o&&o.processorOptions)||{};this.pre=Math.max(0,Math.min(1023,p.preDelay|0));this.aS=p.attackScale>0?p.attackScale:1;
  this.buf=[new Float32Array(1024),new Float32Array(1024)];this.w=0;this.det=1;this.gain=1;this.maxAtt=-1;this.div=0;this.rate=1;this.sdg=1;
  this.inst=!!p.instant;this.cT=null;this.cK=null;this.cR=null;this.k=1;this.lt=0;this.slope=1;this.kt=0;this.ktDb=0;this.yktDb=0;}
 static db(x){return 20*Math.log10(x);} static lin(d){return Math.pow(10,d/20);}
 kneeCurve(x,k){if(x<this.lt)return x;return this.lt+(1-Math.exp(-k*(x-this.lt)))/k;}
 sat(x,k){if(x<this.kt)return this.kneeCurve(x,k);const xDb=AcidZLDynProcessor.db(x);return AcidZLDynProcessor.lin(this.yktDb+this.slope*(xDb-this.ktDb));}
 slopeAt(x,k){if(x<this.lt)return 1;const x2=x*1.001,xDb=AcidZLDynProcessor.db(x),x2Db=AcidZLDynProcessor.db(x2),yDb=AcidZLDynProcessor.db(this.kneeCurve(x,k)),y2Db=AcidZLDynProcessor.db(this.kneeCurve(x2,k));return (y2Db-yDb)/(x2Db-xDb);}
 kAtSlope(s){const xDb=this.cT+this.cK,x=AcidZLDynProcessor.lin(xDb);let minK=.1,maxK=10000,k=5;for(let i=0;i<15;i++){const sl=this.slopeAt(x,k);if(sl<s)maxK=k;else minK=k;k=Math.sqrt(minK*maxK);}return k;}
 curve(t,kn,r){if(t===this.cT&&kn===this.cK&&r===this.cR)return this.k;this.cT=t;this.cK=kn;this.cR=r;this.lt=AcidZLDynProcessor.lin(t);this.slope=1/r;
  const k=this.kAtSlope(1/r);this.ktDb=t+kn;this.kt=AcidZLDynProcessor.lin(this.ktDb);this.yktDb=AcidZLDynProcessor.db(this.kneeCurve(this.kt,k));this.k=k;return k;}
 process(ins,outs,P){const inp=ins[0]||[],out=outs[0]||[];const nOut=out.length;if(!nOut)return true;const n=out[0].length;
  const k=this.curve(P.threshold[0],P.knee[0],P.ratio[0]),makeup=Math.pow(1/this.sat(1,k),.6),sr=sampleRate;
  const attF=Math.max(.0005,P.attack[0]*this.aS)*sr,relF=Math.max(.001,P.release[0])*sr,satRelF=.0025*sr;
  const y1=relF*.09,y2=relF*.16,y3=relF*.42,y4=relF*.98;
  const kA=.9999999999999998*y1+1.8432219684323923e-16*y2-1.9373394351676423e-16*y3+8.824516011816245e-18*y4;
  const kB=-1.5788320352845888*y1+2.3305837032074286*y2-.9141194204840429*y3+.1623677525612032*y4;
  const kC=.5334142869106424*y1-1.272736789213631*y2+.9258856042207512*y3-.18656310191776226*y4;
  const kD=.08783463138207234*y1-.1694162967925622*y2+.08588057951595272*y3-.00429891410546283*y4;
  const kE=-.042416883008123074*y1+.1115693827987602*y2-.09764676325265872*y3+.028494263462021576*y4;
  const L=inp[0],R=inp[1]||inp[0],B0=this.buf[0],B1=this.buf[1],pre=this.pre;
  let det=this.det,g=this.gain,w=this.w;
  for(let i=0;i<n;i++){
   if(this.div===0){/* envelope rate once per 32 frames, as in the browser's own kernel */
    const dg=det,sdg=Math.asin(Math.min(1,dg))/(.5*Math.PI);let diff=AcidZLDynProcessor.db(g/sdg);
    if(sdg>g){this.maxAtt=-1;if(!isFinite(diff))diff=-1;let x=Math.min(0,Math.max(-12,diff));x=.25*(x+12);const x2=x*x,x3=x2*x,x4=x2*x2;const rf=kA+kB*x+kC*x2+kD*x3+kE*x4;this.rate=AcidZLDynProcessor.lin(5/rf);}
    else{if(!isFinite(diff))diff=1;if(this.maxAtt===-1||this.maxAtt<diff)this.maxAtt=diff;const eff=Math.max(.5,this.maxAtt);this.rate=1-Math.pow(.25/eff,1/attF);}
    this.sdg=sdg;}
   this.div=(this.div+1)&31;
   const a=L?L[i]:0,b=R?R[i]:0;B0[w]=a;B1[w]=b;const ab=Math.max(a<0?-a:a,b<0?-b:b);
   const sh=this.sat(ab,k),att=ab<=.0001?1:sh/ab;let attDb=-AcidZLDynProcessor.db(att);attDb=Math.max(2,attDb);
   const srr=AcidZLDynProcessor.lin(attDb/satRelF)-1,rate=att>det?srr:1;det+=(att-det)*rate;det=Math.min(1,det);if(!isFinite(det))det=1;
   if(this.rate<1)g+=(this.sdg-g)*this.rate;else{g*=this.rate;g=Math.min(1,g);}
   let tg=makeup*Math.sin(.5*Math.PI*g);if(this.inst&&ab*tg>.97)tg=.97/ab;const r=(w-pre)&1023;
   out[0][i]=B0[r]*tg;if(nOut>1&&out[1])out[1][i]=B1[r]*tg;w=(w+1)&1023;}
  this.det=det;this.gain=g;this.w=w;return true;}
}
registerProcessor('acid-zldyn-v1',AcidZLDynProcessor);
`;
      let url=null;
      try{
        if(!ctx.audioWorklet||!window.AudioWorkletNode)throw new Error('AudioWorklet unavailable');
        // Blob module URLs are rejected when the page is opened as a local file (opaque origin);
        // a data: URL loads in both cases, so the worklets (grid + ladder) no longer fall back.
        try{url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));await ctx.audioWorklet.addModule(url);}
        catch(blobError){await ctx.audioWorklet.addModule('data:text/javascript;charset=utf-8,'+encodeURIComponent(source));}
        n.grid=new AudioWorkletNode(ctx,'acid-grid-v3',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2],channelCount:2,channelCountMode:'explicit'});
        n.grid.port.onmessage=e=>this.onGrid(e.data);
        n.grid.addEventListener('processorerror',()=>{this.onStatus('Beat Grid processor failed. Reload before performing.');});
        n.crushNode=new AudioWorkletNode(ctx,'acid-crusher-v3',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2]});try{n.qCrushW=new AudioWorkletNode(ctx,'acid-master-crush-v1',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2]});n.qCrushW.connect(n.grid);}catch{n.qCrushW=null;}n.crushNode2=new AudioWorkletNode(ctx,'acid-crusher-v3',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2]});
        this.gridCommand=c=>n.grid.port.postMessage(c);this.backend='AudioWorklet';
        try{const L=new AudioWorkletNode(ctx,'acid-vocal-lofi-v1',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:1,channelCountMode:'explicit'});n.vocalHP.disconnect(n.vocalLofi);n.vocalLofi.disconnect();n.vocalHP.connect(L);L.connect(n.vocalWet);n.vocalLofi=L;}catch(e){console.warn('Vocal lo-fi worklet unavailable',e);}
        try{for(const v of [...n.voicePool,...(n.voicePool2||[]),n.stabVoice])root.AcidVoice.attachLadder(v,ctx,true);this.ladder=true;}catch(e){this.ladder=false;console.warn('Ladder filter unavailable',e);}
      }catch(error){
        this.ladder=false;
        if(!ctx.createScriptProcessor)throw new Error('No supported audio-buffer processor: '+error.message);
        n.grid=ctx.createScriptProcessor(512,2,2);this.gridDSP=new root.BeatGridDSP(ctx.sampleRate,d=>this.onGrid(d));
        n.grid.onaudioprocess=e=>this.gridDSP.process([e.inputBuffer.getChannelData(0),e.inputBuffer.getChannelData(1)],[e.outputBuffer.getChannelData(0),e.outputBuffer.getChannelData(1)],Math.round(e.playbackTime*ctx.sampleRate));
        this.gridCommand=c=>this.gridDSP.command(c);n.crushNode2=ctx.createScriptProcessor(512,2,2);n.crushNode2.onaudioprocess=e=>{const scale=2**(15-(this.getState().params.syn2?.crush||0)*.14);for(let c=0;c<2;c++){const a=e.inputBuffer.getChannelData(c),b=e.outputBuffer.getChannelData(c);for(let i=0;i<b.length;i++)b[i]=Math.round(a[i]*scale)/scale;}};n.crushNode=ctx.createScriptProcessor(512,2,2);
        n.crushNode.onaudioprocess=e=>{const scale=2**(15-(this.getState().params.syn.crush||0)*.14);for(let c=0;c<2;c++){const a=e.inputBuffer.getChannelData(c),b=e.outputBuffer.getChannelData(c);for(let i=0;i<b.length;i++)b[i]=Math.round(a[i]*scale)/scale;}};
        this.backend='ScriptProcessor fallback (512 frames)';
      }finally{if(url)URL.revokeObjectURL(url);}
      n.chorusMix.connect(n.crushNode);n.crushNode.connect(n.crushWet);n.crushWet.connect(n.crushOut);
      if(n.crushNode2&&n.ch2){n.ch2.mix.connect(n.crushNode2);n.crushNode2.connect(n.ch2.crWet);n.ch2.crWet.connect(n.ch2.crOut);n.crushOn2=true;}
    }
    getNoiseBuffer(){if(this.noiseBuf)return this.noiseBuf;const ctx=this.ctx,b=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate),a=b.getChannelData(0),rng=C.seededRandom(7319);for(let i=0;i<a.length;i++)a[i]=rng()*2-1;this.noiseBuf=b;return b;}
    generateImpulseResponse(seconds){const ctx=this.ctx,len=Math.floor(ctx.sampleRate*seconds),buf=ctx.createBuffer(2,len,ctx.sampleRate),rng=C.seededRandom(87912);for(let c=0;c<2;c++){const a=buf.getChannelData(c);for(let i=Math.floor(ctx.sampleRate*.003);i<len;i++)a[i]=(rng()*2-1)*Math.pow(1-i/len,3.5)*.6;}return buf;}
    updateParams(time){if(!this.ctx||!this.nodes.masterVolume)return;const t=time??this.ctx.currentTime,p=this.getState().params,n=this.nodes;
      ramp(n.masterVolume.gain,t,p.fx.vol/100,.02);this.resolveFx(t);
      this.applyRave(t,p);const wet=(p.syn.crush||0)/100;ramp(n.crushWet.gain,t,wet,.02);ramp(n.crushDry.gain,t,1-wet,.02);if(n.crushNode){if(n.crushOn===undefined)n.crushOn=true;const want=wet>0;if(want&&!n.crushOn){try{n.chorusMix.connect(n.crushNode);}catch{}n.crushOn=true;}else if(!want&&n.crushOn){clearTimeout(this.crushT);this.crushT=setTimeout(()=>{if((this.getState().params.syn.crush||0)>0||!n.crushOn)return;try{n.chorusMix.disconnect(n.crushNode);}catch{}n.crushOn=false;},120);}}if(n.crushNode?.parameters)n.crushNode.parameters.get('bits').setValueAtTime(Math.max(2,16-wet*14),t);
      const ch=(p.syn.chorus||0)/100;ramp(n.chorusWet.gain,t,ch*.45,.02);ramp(n.chorusDry.gain,t,1-ch*.25,.02);ramp(n.chorusLFOG1.gain,t,.002+ch*.005);ramp(n.chorusLFOG2.gain,t,.002+ch*.004);ramp(n.lfo.frequency,t,.1+p.syn.lfoRate*.2,.02);
      if(n.ch2&&p.syn2){const s2=p.syn2,c=n.ch2,w2=(s2.crush||0)/100,c2=(s2.chorus||0)/100;ramp(c.crWet.gain,t,w2,.02);ramp(c.crDry.gain,t,1-w2,.02);
        if(n.crushNode2){const want=w2>0;if(want&&!n.crushOn2){try{c.mix.connect(n.crushNode2);}catch{}n.crushOn2=true;}else if(!want&&n.crushOn2){clearTimeout(this.crushT2);this.crushT2=setTimeout(()=>{if((this.getState().params.syn2?.crush||0)>0||!n.crushOn2)return;try{c.mix.disconnect(n.crushNode2);}catch{}n.crushOn2=false;},120);}
          if(n.crushNode2.parameters)n.crushNode2.parameters.get('bits').setValueAtTime(Math.max(2,16-w2*14),t);}
        ramp(c.wet.gain,t,c2*.45,.02);ramp(c.dry.gain,t,1-c2*.25,.02);ramp(c.g1.gain,t,.002+c2*.005);ramp(c.g2.gain,t,.002+c2*.004);ramp(n.lfo2.frequency,t,.1+(s2.lfoRate??p.syn.lfoRate)*.2,.02);}
      this.updateDeckParams(t);this.applyQfx(t);this.updateAcidControls(t);
    }
    safeTime(t){return Math.max(this.ctx.currentTime+.001,Number.isFinite(t)?t:this.ctx.currentTime+.01);}
    getStepParam(step,key,def){return Number.isFinite(step.l?.[key])?step.l[key]:def;}
    trigger303(step,time,params,stepDur,options={}){
      if(!step?.on||step.rest||!this.ctx)return;
      const p=params||this.getState().params.syn;
      time=this.safeTime(time+(step.offset||0)/1000);
      stepDur=stepDur||60/this.getState().bpm*.25;
      const legato=!!this.lastVoice&&!!this.lastFreq&&(step.t||this.previousSlide)&&this.lastVoice.stopAt>=time-.01;
      const pool=this.nodes.voicePool;
      const v=legato?this.lastVoice:(pool.find(x=>x!==this.lastVoice&&x.stopAt<=time)||pool.reduce((a,b)=>a.stopAt<b.stopAt?a:b));
      if(!legato&&this.lastVoice&&this.lastVoice!==v)root.AcidVoice.release(this.lastVoice,time);
      const effective=this.macro==='SQUELCH'?{...p,res:Math.max(p.res,94),env:Math.max(p.env,78)}:p;
      let accentBoost=1;const up=this.soundFlags().acid;
      if(up&&step.a&&!legato){const c=(this.accentCharge||0)*Math.exp(-Math.max(0,time-(this.accentAt??-9))/.3);accentBoost=1+Math.min(1,c)*.9;this.accentCharge=Math.min(1,c+.45);this.accentAt=time;}
      this.lastFreq=root.AcidVoice.trigger(v,step,effective,time,stepDur,{...options,legato,lastFreq:this.lastFreq,sampleRate:this.ctx.sampleRate,accentBoost,ampDecay:!!up,envNew:!!up});
      v.followGlobal=p===this.getState().params.syn;
      ((this.nodes.voicePool===this.nodes.voicePool2&&this.nodes.lfo2)||this.nodes.lfo).frequency.setValueAtTime(.1+v.settings.lfoRate*.2,time);
      this.lastVoice=v;this.previousSlide=!!step.s;
    }
    updateAcidControls(time=this.ctx?.currentTime){
      if(!this.ctx)return;
      for(const v of this.nodes.voicePool||[]){
        if(v.followGlobal&&v.stopAt>time)root.AcidVoice.apply(v,this.getState().params.syn,v.locks,time,this.ctx.sampleRate,true);
      }
      for(const v of this.nodes.voicePool2||[]){if(v.follow2&&v.stopAt>time)root.AcidVoice.apply(v,this.getState().params.syn2,v.locks,time,this.ctx.sampleRate,true);}
    }
    breakLegato(){this.previousSlide=false;this.lastFreq=null;}
    drumKey(type,step,p,patch,stepDur){
      const F=this.soundFlags(),L=step.l||{},lk={};for(const k of ['tune','decay','tone','punch','trans','snap','pt'])if(Number.isFinite(L[k]))lk[k]=Math.round(L[k]);lk.hv=Math.round((Number.isFinite(L.vel)?L.vel:100)/8);
      const v=type==='kick'?(patch?{id:patch.id,tune:patch.tune,decay:patch.decay,tone:patch.tone,punch:patch.punch,trans:patch.trans,drive:patch.drive,hp:patch.hp,gain:patch.gain}:p.kick):p[type];
      return JSON.stringify([type,!!F[type],!!F['f'+type],!!step.a,step.len>1?step.len:1,step.len>1?Math.round(stepDur*1000):0,lk,v]);
    }
    drumLearn(key,type,step,p,patch,stepDur){
      this.drumCache??=new Map();this.drumSeen??=new Map();this.drumBusy??=0;
      const n=(this.drumSeen.get(key)||0)+1;this.drumSeen.set(key,n);if(this.drumSeen.size>400)this.drumSeen.clear();
      this.drumPending??=new Set();if(n<2||this.drumPending.has(key)||this.drumBusy>=3)return;this.drumBusy++;this.drumPending.add(key);
      const sr=this.ctx.sampleRate,off=new OfflineAudioContext(1,Math.round(sr*2.6),sr),fe=Object.create(this);
      fe.ctx=off;fe._noCache=true;fe.noiseBuf=null;fe.sources=new Set();fe.chokes={};
      const o=off.createGain();o.connect(off.destination);const st=JSON.parse(JSON.stringify(step));
      try{fe.synthDrum(type,st,.004,JSON.parse(JSON.stringify(p)),patch?{...patch}:null,o,stepDur);}catch(e){this.drumBusy--;this.drumPending.delete(key);return;}
      off.startRendering().then(b=>{this.drumBusy--;this.drumPending.delete(key);const a=b.getChannelData(0);let end=a.length;while(end>1&&Math.abs(a[end-1])<2e-5)end--;end=Math.min(a.length,end+64);
                // the render starts 4 ms in (synth time .004): trim that lead so the sample starts on the hit
        const lead=Math.round(.004*sr),u=this.ctx.createBuffer(1,Math.max(1,end-lead),sr);u.getChannelData(0).set(a.subarray(lead,end));
        this.drumCache.set(key,u);while(this.drumCache.size>48)this.drumCache.delete(this.drumCache.keys().next().value);}).catch(()=>{this.drumBusy--;this.drumPending.delete(key);});
    }
    breakLegato2(){if(this.tb2){this.tb2.previousSlide=false;this.tb2.lastFreq=null;}}
    // TRACE TB2-01: the same 303 trigger, run against the second pool and its own legato/accent state.
    trigger303b(step,time,params,stepDur,options={}){
      if(!this.ctx||!this.nodes.voicePool2)return;const L=this.tb2||(this.tb2={lastVoice:null,lastFreq:null,previousSlide:false,accentCharge:0,accentAt:-9});const P2=params||this.getState().params.syn2;
      const S=[this.lastVoice,this.lastFreq,this.previousSlide,this.accentCharge,this.accentAt,this.nodes.voicePool];
      this.lastVoice=L.lastVoice;this.lastFreq=L.lastFreq;this.previousSlide=L.previousSlide;this.accentCharge=L.accentCharge;this.accentAt=L.accentAt;this.nodes.voicePool=this.nodes.voicePool2;
      try{this.trigger303(step,time,P2,stepDur,options);const v=this.lastVoice;if(v){v.followGlobal=false;v.follow2=P2===this.getState().params.syn2;}}
      finally{L.lastVoice=this.lastVoice;L.lastFreq=this.lastFreq;L.previousSlide=this.previousSlide;L.accentCharge=this.accentCharge;L.accentAt=this.accentAt;[this.lastVoice,this.lastFreq,this.previousSlide,this.accentCharge,this.accentAt,this.nodes.voicePool]=S;}
    }
    // TRACE SOUND-02: upgrade switches. abOriginal = momentary 'hear original' (not saved).
    soundFlags(){return this.abOriginal?{}:(this.getState().sound||{});}

    /* TRACE RAVE-01: the rave chain. RAVE drives both TB lines (2x oversampled tanh, level-matched) in front of their echo and
     * space sends, so the echoes and the reverb are fed the driven sound. FDBK takes the dotted-8th echo from a few repeats
     * to self-oscillation (the dub loop filters and saturates it). SIZE sets a darker reverb from 1.6 s to 6 s (the tail
     * loses its top as it fades). GLUE is one compressor over the whole mix, level-matched. */
    raveCurve(v){v=Math.round(Math.max(0,Math.min(100,v)));const c=(this._rc||(this._rc=new Map()));let r=c.get(v);if(r)return r;   // TRACE RAVE-02: over +-RAVE_RANGE (the input is scaled down by it first)
      const k=1+13*Math.pow(v/100,1.6),g=Math.pow(k,.42*(1-Math.exp(-(k-1)/4.5))-1)*Math.pow(10,2.3*Math.pow(v/100,2.5)/20),N=8192;r=new Float32Array(N);for(let i=0;i<N;i++){const x=RAVE_RANGE*(i/(N-1)*2-1);r[i]=g*Math.tanh(k*x);}c.set(v,r);return r;}
    raveIR(size){const ctx=this.ctx,sr=ctx.sampleRate,sec=1.6+Math.max(0,Math.min(100,size))*.044,len=Math.floor(sr*sec),pre=Math.floor(sr*.01),buf=ctx.createBuffer(2,len,sr);
      for(let ch=0;ch<2;ch++){const a=buf.getChannelData(ch),rng=C.seededRandom(87912+ch*7919);let y=0;
        for(let i=pre;i<len;i++){const u=(i-pre)/(len-pre),fc=9000*Math.pow(1200/9000,u),c=1-Math.exp(-2*Math.PI*fc/sr);y+=c*((rng()*2-1)-y);a[i]=y*Math.exp(-6.9*u);}}
      return buf;}
    applyRave(t,p){const n=this.nodes;if(!n.dist)return;const v=p.fx.rave??0;
      // TRACE RAVE-02: RAVE was barely audible (0 to 100 moved the 303's tone and level under 2 dB: a saw that is already driven
      // hardly changes in a plain tanh) and its curve covered only +-1. Now the 1 kHz squelch is pushed into the shaper (+9 dB at
      // 100, taken back out after it, so the tone stays and the dirt grows there), the curve covers +-4 and gets much harder
      // above 40 (RAVE 35, the default, is about as before), and the fizz is rounded off at 9 kHz.
      if(this._raveV!==v){this._raveV=v;const c=v>0?this.raveCurve(v):null,on=v>0,E=9*v/100,R=RAVE_RANGE;n.dist.curve=c;if(n.dist2)n.dist2.curve=c;
        for(const[i,e,d,l]of[[n.raveIn,n.raveEmph,n.raveDe,n.raveLP],[n.raveIn2,n.raveEmph2,n.raveDe2,n.raveLP2]]){if(!i)continue;
          i.gain.setValueAtTime(on?1/R:1,t);e.gain.setValueAtTime(on?E:0,t);d.gain.setValueAtTime(on?-E:0,t);l.frequency.setValueAtTime(on?9000:this.ctx.sampleRate/2,t);}}
      const gl=p.fx.glue??0;if(n.glue){ramp(n.glue.threshold,t,-1-gl*.16,.05);ramp(n.glue.ratio,t,2.5,.05);ramp(n.glue.knee,t,6,.05);ramp(n.glue.attack,t,.012,.05);ramp(n.glue.release,t,.2,.05);}
      if(n.glueOut)ramp(n.glueOut.gain,t,Math.pow(10,-1.8*(1-Math.exp(-gl/30))/20),.05);
      const sz=p.fx.size??50;if(n.reverb&&this._irSize!==sz){clearTimeout(this._irT);this._irT=setTimeout(()=>{if(!this.ctx)return;this._irSize=sz;n.reverb.buffer=this.raveIR(sz);},250);}}
    applySound(){if(!this.ctx||!this.nodes.verbCut)return;const n=this.nodes,f=this.soundFlags(),t=this.ctx.currentTime;
      ramp(n.verbDirect.gain,t,f.mix?0:1,.02);ramp(n.verbCut.gain,t,f.mix?1:0,.02);n.safetyClip.curve=f.mix?n.clipSoft:n.clipHard;n.safetyClip.oversample='none';/* TRACE LATENCY-02: was 2x in MIX mode = 2.9 ms on everything; the limiter keeps peaks under it now */
      ramp(n.dubDirect.gain,t,f.dub?0:1,.02);ramp(n.dubWet.gain,t,f.dub?1:0,.02);
      // TRACE PUNCH-01: drum-bus compressor lets the first 18 ms of each hit through (was 5 ms, which flattened the attack).
      n.drumComp.attack.setValueAtTime(f.mix?.018:.005,t);n.drumComp.ratio.setValueAtTime(f.mix?2:4,t);n.drumComp.threshold.setValueAtTime(f.mix?-8:-15,t);n.limiter.attack.setValueAtTime(f.mix?.006:.002,t);
      this.applyMixer();}
    // TRACE MIXER-01: HEAR ORIGINAL also returns every strip to neutral.
    applyMixer(mix,time){if(!this.ctx||!this.nodes.strips)return;const n=this.nodes,t=Math.max(this.ctx.currentTime,time??0),ab=!!this.abOriginal,M=mix||this.sectionMix||this.getState().mixer||{},th=this.throws||{};
      const TRIM={hat:1.05,clap:1.1},fx=this.focus;
      const set=(s,c={},key)=>{const lv=ab?80:(c.level??80),tone=ab?0:(c.tone??0),drv=ab?0:(c.drive??0),pan=ab?0:(c.pan??0),fl=ab?0:(c.filter??0);
        // TRACE MIX-04: TRIM lifts hats and clap 2-2.5 dB (measured 7-8 dB under the kick/snare in the full mix). FOCUS dips every other channel ~7 dB while you hold a channel's fader.
        ramp(s.input.gain,t,lv<=0?0:Math.pow(lv/80,3.1)*(TRIM[key]||1)*(fx&&fx!==key?.42:1),.02);
        if(s.filt){const f=s.filt;if(fl!==0){const a=Math.abs(fl)/100,type=fl<0?'lowpass':'highpass';if(f.type!==type){f.type=type;f.frequency.setValueAtTime(fl<0?20000:20,t);}
            ramp(f.frequency,t,fl<0?20000*Math.pow(.0075,a):20*Math.pow(350,a),.03);ramp(f.Q,t,.75+a*2.2,.03);
            if(!s.filtOn){try{s.input.disconnect(s.low);}catch{}s.input.connect(f);f.connect(s.low);s.filtOn=true;}}
          else if(s.filtOn){s.filtOn=false;ramp(f.frequency,t,f.type==='lowpass'?20000:20,.02);ramp(f.Q,t,.7,.02);setTimeout(()=>{if(s.filtOn)return;try{s.input.disconnect(f);f.disconnect(s.low);}catch{}s.input.connect(s.low);},90);}}ramp(s.low.gain,t,-tone*.03,.02);ramp(s.high.gain,t,tone*.06,.02);
        // TRACE DRIVE-02: DRIVE 0 = the old clean path alone; above 0 the delayed clean copy blends into the drive (fully driven from 15).
        const KD=s.kDrive,m=Math.min(1,drv/15)*(KD?KD.mMax:1),on=drv>0;ramp(s.dry.gain,t,on?0:1,.03);ramp(s.dryD.gain,t,on?1-m:0,.03);ramp(s.wet.gain,t,on?m/(1+drv*.013)*(s.wetTrim||1):0,.03);if(s.subG)ramp(s.subG.gain,t,on?1:0,.03);
        if(on&&!s.shaperOn){for(const[a,b]of s.driveIn)a.connect(b);s.shaperOn=true;}else if(!on&&s.shaperOn){s.shaperOn=false;setTimeout(()=>{if(!s.shaperOn)for(const[a,b]of s.driveIn)try{a.disconnect(b);}catch{}},150);}
        if(on&&s.drv!==drv){s.drv=drv;s.shaper.curve=stripDriveCurve(drv,KD?KD.k:.06);}
        if(s.pan)ramp(s.pan.pan,t,Math.max(-1,Math.min(1,pan/100)),.02);
        if(s.echo){if(!th[key+':echo'])ramp(s.echo.gain,t,ab?0:(c.echo??0)/100*.7,.02);if(!th[key+':space'])ramp(s.space.gain,t,ab?0:(c.space??0)/100*.9,.02);}};
      for(const k of ['kick','snare','hat','clap'])set(n.strips[k],M[k],k);set(n.bassStrip,M.bass,'bass');if(n.strip2)set(n.strip2,M.acid2,'acid2');}
    // TRACE PERF-ENG-01: PERFORM kills (low / high shelves, -40 dB while held) and the master filter ribbon
    // (down = low-pass, up = high-pass, centre = out of the path).
    perfKill(band,on){if(!this.ctx||!this.nodes.pfLo)return;const f=band==='lo'?this.nodes.pfLo:this.nodes.pfHi,t=this.ctx.currentTime;hold(f.gain,t);f.gain.setTargetAtTime(on?-40:0,t,on?.008:.03);}
    perfFilter(fl,q){if(!this.ctx||!this.nodes.pfStage)return;const s=this.nodes.pfStage,f=s.filt,t=this.ctx.currentTime;   // q: the XY pad's resonance (else from the depth)
      if(fl!==0){const a=Math.abs(fl)/100,type=fl<0?'lowpass':'highpass';if(f.type!==type){f.type=type;f.frequency.setValueAtTime(fl<0?20000:20,t);}
        ramp(f.frequency,t,fl<0?20000*Math.pow(.006,a):20*Math.pow(400,a),.02);ramp(f.Q,t,q??(.75+a*3),.02);
        if(!s.filtOn){try{s.input.disconnect(s.low);}catch{}s.input.connect(f);f.connect(s.low);s.filtOn=true;}}
      else if(s.filtOn){s.filtOn=false;ramp(f.frequency,t,f.type==='lowpass'?20000:20,.02);ramp(f.Q,t,.7,.02);setTimeout(()=>{if(s.filtOn)return;try{s.input.disconnect(f);f.disconnect(s.low);}catch{}s.input.connect(s.low);},90);}}
    // TRACE MIXER-03: hold-to-throw a track's Echo or Space to full; release returns to its slider.
    throwSend(track,kind,on){if(!this.ctx||!this.nodes.strips)return;const n=this.nodes,s=track==='bass'?n.bassStrip:track==='acid2'?n.strip2:n.strips[track];if(!s?.echo)return;
      const t=this.ctx.currentTime,key=track+':'+kind;this.throws??={};if(on)this.throws[key]=true;else delete this.throws[key];
      const p=kind==='echo'?s.echo.gain:s.space.gain;hold(p,t);
      if(on)p.setTargetAtTime(kind==='echo'?.95:1,t,.01);
      else{const c=(this.sectionMix||this.getState().mixer||{})[track]||{};p.setTargetAtTime(this.abOriginal?0:(c[kind]??0)/100*(kind==='echo'?.7:.9),t,.08);}
      if(kind==='echo'){const any=Object.keys(this.throws).some(k=>k.endsWith(':echo'));this.fxHold('throw',any?{fb:.55}:null,t);}}
    // TRACE STAB-01: live and recorded stabs.
    stabDown(note,shape,time){/* TRACE NO-STAB-01: stabs retired; recorded stabs stay in saved loops but never sound */return null;if(!this.ctx)return null;const n=this.nodes,v=n.stabVoice;time=this.safeTime(time);
      root.AcidVoice.stabBite(n.stabChain,root.AcidVoice.STABS[shape]||root.AcidVoice.STABS.bow,time);
      root.AcidVoice.stab(v,{note,shape,time,params:this.getState().params.syn,sampleRate:this.ctx.sampleRate});
      const sh=root.AcidVoice.STABS[shape]||root.AcidVoice.STABS.bow,t=n.stabThrow.gain;hold(t,time);t.setValueAtTime(sh.throw,time);
      if(sh.throw){clearTimeout(this._stabRel);this.fxHold('stab',{fb:.52},time);}
      this.stabAt=time;this.stabShape=sh;return time;}
    stabUp(time){if(!this.ctx||this.stabAt==null)return;const n=this.nodes;time=Math.max(this.safeTime(time),this.stabAt+.03);
      const end=root.AcidVoice.stabRelease(n.stabVoice,time),sh=this.stabShape;
      if(sh?.throw){const t=n.stabThrow.gain;hold(t,time);t.setTargetAtTime(0,time+sh.ring*.35,.25);clearTimeout(this._stabRel);this._stabRel=setTimeout(()=>this.fxHold('stab',null),Math.max(0,(end-this.ctx.currentTime)*1000));}
      return end;}
    stabBend(semis,cents){if(!this.ctx)return;root.AcidVoice.stabBend(this.nodes.stabVoice,semis,cents,this.ctx.currentTime);}
    stabHit(note,shape,time,dur){const t=this.stabDown(note,shape,time);if(t!==null)this.stabUp(t+Math.max(.04,dur));}
    stabLevel(){const v=this.nodes.stabVoice;return v?v.vca.gain.value:0;}
    // TRACE VOCAL-01: one choked sample voice (newest hit wins), short fades against clicks.
    vocalPlay(buffer,from,to,time,rate=1,level=1){if(!this.ctx||!buffer)return null;const n=this.nodes,ctx=this.ctx;time=this.safeTime(time);
      from=Math.max(0,Math.min(from,buffer.duration-.01));to=Math.max(from+.01,Math.min(to,buffer.duration));rate=Math.max(.25,Math.min(4,rate));
      this.vocalStop(time);const src=ctx.createBufferSource(),g=ctx.createGain(),end=time+(to-from)/rate;
      src.buffer=buffer;src.playbackRate.setValueAtTime(rate,time);g.gain.setValueAtTime(0,time);g.gain.linearRampToValueAtTime(level,time+.003);
      g.gain.setValueAtTime(level,Math.max(time+.003,end-.008));g.gain.linearRampToValueAtTime(0,end);src.connect(g);g.connect(n.vocalIn);src.start(time,from);src.stop(end+.02);
      const voice={src,g,end};this.vocalVoice=voice;src.onended=()=>{try{src.disconnect();g.disconnect();}catch{}if(this.vocalVoice===voice)this.vocalVoice=null;};return {time,end};}
    vocalStop(time){const v=this.vocalVoice;if(!v||!this.ctx)return;time=Math.max(this.ctx.currentTime,time??this.ctx.currentTime);this.vocalVoice=null;if(time>=v.end)return;
      hold(v.g.gain,time);v.g.gain.linearRampToValueAtTime(0,time+.01);try{v.src.stop(time+.015);}catch{}}
    vocalFx(fx){if(!this.ctx)return;const n=this.nodes,t=this.ctx.currentTime,f=(fx.filter||0)/100,c=(fx.crush||0)/100,wet=Math.min(1,c/.4);
      ramp(n.vocalLP.frequency,t,Math.min(f<0?20000*Math.pow(300/20000,-f):20000,this.ctx.sampleRate*.45),.03);ramp(n.vocalHP.frequency,t,f>0?20*Math.pow(2500/20,f):20,.03);
      ramp(n.vocalDry.gain,t,1-wet,.02);ramp(n.vocalWet.gain,t,wet,.02);
      if(n.vocalLofi.parameters)ramp(n.vocalLofi.parameters.get('amount'),t,c,.02);
      else{const bits=Math.round(16-c*12);if(n.vocalBits!==bits){n.vocalBits=bits;const q=Math.pow(2,bits-1),cv=new Float32Array(4096);for(let i=0;i<cv.length;i++)cv[i]=Math.round((i/(cv.length-1)*2-1)*q)/q;n.vocalLofi.curve=cv;}}
      ramp(n.vocalOut.gain,t,Math.pow((fx.level??80)/100,1.5)*1.1,.02);ramp(n.vocalDelaySend.gain,t,(fx.delay||0)/100*.8,.02);ramp(n.vocalVerbSend.gain,t,(fx.verb||0)/100*.7,.02);}
    vocalThrow(on){if(!this.ctx)return;const n=this.nodes,t=this.ctx.currentTime;ramp(n.vocalThrow.gain,t,on?.95:0,on?.01:.08);this.fxHold('vthrow',on?{fb:.55}:null,t);}
    trackSource(source,nodes,category='seq'){
      const entry={source,nodes,category};this.sources.add(entry);
      source.onended=()=>{this.sources.delete(entry);try{source.disconnect();}catch{}for(const node of nodes){try{node.disconnect();}catch{}}};return entry;
    }
    triggerSidechain(time){if(this.nodes.duck2&&!this._d2){this._d2=1;const b=this.nodes.bassDuck;this.nodes.bassDuck=this.nodes.duck2;try{this.triggerSidechain(time);}finally{this.nodes.bassDuck=b;this._d2=0;}}if(this.nodes.verbDuck&&!this._d2){const v=this.nodes.verbDuck.gain;hold(v,time);v.setTargetAtTime(.42,time,.002);v.setTargetAtTime(1,time+.02,.12);}const g=this.nodes.bassDuck.gain;hold(g,time);
      // TRACE ACID-DUCK-02: the original dropped the 303 by 13 dB for ~60 ms on every kick, smearing every on-beat note. NEW: -5 dB, quick recovery.
      if(this.soundFlags().acid){g.setTargetAtTime(.56,time,.0015);g.setTargetAtTime(1,time+.01,.03);}else{g.setTargetAtTime(.22,time,.0015);g.setTargetAtTime(1,time+.025,.035);}}
    choke(type,time){const prev=this.chokes[type];if(prev){const K=type==='kick';try{prev.gain.cancelScheduledValues(time);prev.gain.setValueAtTime(prev._g??1,time);prev.gain.setTargetAtTime(0,time,K?.004:.0012);}catch{}if(prev._srcs){for(const s of prev._srcs){try{s.stop(time+(K?.045:.012));}catch{}}prev._srcs=null;}}}
    triggerDrum(type,step,time,params,stepDur,kickId='original',sampleRefs=null){
      if(!step?.on||step.rest||!this.ctx)return;time=this.safeTime(time+(step.offset||0)/1000);
      if(this.macro==='STRIP'&&type!=='kick')return;if(this.macro==='BREAK'&&!step.a)return;
      const state=this.getState(),p=params||state.params.drm;
      let patch=null,assetId=(sampleRefs||state.sampleRefs)[type];
      if(type==='kick'){
        if(kickId==='none')return;
        patch=state.kickBank.patches.find(k=>k.id===(step.kickId||kickId));
        if(patch)assetId=patch.sampleId;
        this.choke(type,time);this.triggerSidechain(time);
      }else if(type==='hat')this.choke(type,time);
      const vel=Number.isFinite(step.l?.vel)?Math.min(100,Math.max(0,step.l.vel))/100:1;const output=this.ctx.createGain();output._g=Math.pow(vel,1.3);output.gain.setValueAtTime(output._g,time);output.connect(this.nodes.strips?.[type]?.input||this.nodes.busDrum);
      if(type==='kick'||type==='hat')this.chokes[type]=output;
      const asset=assetId?this.assets.get(assetId):null;
      if(assetId&&!asset?.buffer){output.disconnect();return;}
      {const M=this.sectionMix||state.mixer||{},ch0=M[type]||{},ch=Number.isFinite(step.cp)?{...ch0,pitch:step.cp}:ch0;if(!this.abOriginal&&(ch.pitch||ch.decay)){
        // TRACE MIX-04: channel PITCH (semitones) and DECAY (-100..100) become locks on this hit.
        const L={...(step.l||{})},base=(type==='kick'?patch||p.kick:p[type])||{},fin=Number.isFinite;
        // TRACE DRUM-PITCH-02: PITCH is real pitch in semitones on every drum and every sample (incl. kick-bank samples); TONE stays brightness.
        if(ch.pitch)L.pt=Math.max(-24,Math.min(24,(fin(L.pt)?L.pt:0)+ch.pitch));
        if(ch.decay)L.decay=clamp((fin(L.decay)?L.decay:base.decay??50)+ch.decay*.5,0,100);
        step={...step,l:L};
        if(ch.decay<0&&type==='snare'&&!this.soundFlags().fsnare&&!asset?.buffer){const len=.05+(1+ch.decay/100)*.25;output.gain.setTargetAtTime(0,time+len,len*.3);}}}
      if(asset?.buffer)this.playSample(type,step,time,asset.buffer,patch||p[type],output,stepDur,!!patch);
      else this.synthDrum(type,step,time,p,patch,output,stepDur);
    }
    playSample(type,step,time,buf,p,out,stepDur,bank){
      const ctx=this.ctx,src=ctx.createBufferSource();src.buffer=buf;const tune=(bank?0:this.getStepParam(step,'tune',0))+this.getStepParam(step,'pt',0),rate=2**(tune/12),HV=Math.max(0,Math.min(1,((Number.isFinite(step.l?.vel)?step.l.vel:100)-35)/65));src.playbackRate.setValueAtTime(rate,time);
      const tone=this.getStepParam(step,'tone',p.tone??70),decay=this.getStepParam(step,'decay',p.decay??50);
      const lp=ctx.createBiquadFilter();lp.type='lowpass';lp.frequency.setValueAtTime(Math.min(ctx.sampleRate*.45,(300+tone*197)*(.55+.45*HV)),time);
      const hp=ctx.createBiquadFilter();hp.type='highpass';hp.frequency.value=bank?p.hp:20;
      const gain=ctx.createGain(),dur=Math.max(.02,Math.min(buf.duration/rate,(step.len||1)>1?(step.len*stepDur):(.05+decay*.035)));
      env(gain.gain,time,(step.a?1.15:1)*(bank?p.gain:.8),time+dur,.001);
      src.connect(lp);lp.connect(hp);hp.connect(gain);gain.connect(out);src.start(time);src.stop(time+dur+.005);this.trackSource(src,[lp,hp,gain,out]);
    }
    synthDrum(type,step,time,p,patch,out,stepDur){
      // TRACE PERF-05: a synth drum hit is built from 10-20 audio nodes. The second time the same sound is asked for
      // (same voice, settings, accent, length), it is rendered once in the background into a sample; from then on
      // that hit is one sample player. Change a setting and the next hits are synthesized again until the new sound is cached.
      // TRACE DRUM-SYNTH-03: the PERF-05 hit cache is retired. It replayed one frozen render of each drum from its second hit on
      // (identical hits, and a 100-250 ms main-thread stall each time it rendered on a phone-class CPU).
      const ctx=this.ctx;const get=(key,def)=>this.getStepParam(step,key,def);const accent=step.a?1.2:1;
      // TRACE DRUM-VEL-01: PR = pitch ratio from the PITCH lock; HV = how hard the hit is (velocity 35 → 0, 100 → 1). Harder = brighter / snappier, not just louder.
      const PR=2**(Math.max(-24,Math.min(24,get('pt',0)))/12),HV=Math.max(0,Math.min(1,((Number.isFinite(step.l?.vel)?step.l.vel:100)-35)/65));
      const keep=[];const sources=[];let end=time+.25;
      const track=(src,...nodes)=>{sources.push(src);keep.push(...nodes);};
      const FG=this.soundFlags();
      if((type==='kick'&&FG.fkick)||(type==='snare'&&FG.fsnare)||(type==='hat'&&FG.fhat)||(type==='clap'&&FG.fclap)){
        // TRACE DRUM-SYNTH-03: every hit is synthesized live from layers, each with its own envelope. Nothing is cached or replayed
        // (TRACE PERF-05 turned each drum into one frozen render after its second hit). Saturation sits AFTER each layer's
        // envelope with unity small-signal gain, so a tail gets cleaner as it fades instead of staying one flat clipped tone.
        // Noise starts at a random point of a 2 s buffer and each hit drifts a few cents / a fraction of a dB, so sixteen hats
        // in a row are sixteen different hats. PITCH moves the oscillators themselves: no buffer is ever repitched.
        const rnd=a=>1+(Math.random()*2-1)*a;
        const curves=this.dsCurves||(this.dsCurves=new Map());
        const shp=(k,os)=>{k=Math.round(k*20)/20;let c=curves.get(k);if(!c){c=new Float32Array(2048);for(let i=0;i<2048;i++){const x=i/2047*2-1;c[i]=Math.tanh(k*x)/k;}curves.set(k,c);}const ws=ctx.createWaveShaper();ws.curve=c;ws.oversample=os||this.dsOS||'none';keep.push(ws);return ws;};
        if(!this.liveNz||this.liveNzCtx!==ctx){const b=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate),a=b.getChannelData(0);for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1;this.liveNz=b;this.liveNzCtx=ctx;}
        const nz=(t,dur)=>{const b=this.liveNz,s=ctx.createBufferSource();s.buffer=b;s.start(t,Math.random()*Math.max(0,b.duration-dur-.05));s.stop(t+dur+.02);return s;};
        const bus=ctx.createGain();keep.push(bus);
        const MD=acidDrumModel(type,p);
        if(type==='kick'){end=acidKickHit({ctx,eng:this,id:MD,time,step,p,patch,out,get,PR,HV,rnd,keep,track,stepDur});}
        else if((type==='snare'||type==='clap')&&globalThis.acidSCHit&&ACID_SC_FORGE[type==='snare'?'SN':'CP'][MD]){end=acidSCHit({ctx,type,MD,time,step,p,out,get,accent,PR,HV,rnd,nz,track,keep});}
        else if(MD!=='classic'){end=acidDrumModelHit({ctx,type,MD,time,step,p,patch,out,bus,get,accent,PR,HV,rnd,shp,nz,track,keep,curves});}
        else if(type==='snare'){
          const snap=get('snap',p.snare.snap),tone=get('tone',p.snare.tone),dk=Math.pow(2,(get('decay',50)-50)/40),len=Math.min(step.len||1,3),f0=(150+tone*1.1)*PR*rnd(.004);
          const lvl=ctx.createGain(),glue=shp(1.6);lvl.gain.value=.9*rnd(.03);bus.connect(glue);glue.connect(lvl);lvl.connect(out);keep.push(lvl);
          // BODY: two drum-head modes with a quick pitch drop.
          let bodyEnd=time;
          for(const [m,a,tau] of [[1,.48,.045],[1.62,.26,.028]]){const o=ctx.createOscillator(),g=ctx.createGain(),A=a*accent*(1.15-.3*HV),T=tau*dk;o.type='sine';o.frequency.setValueAtTime(f0*m*1.3,time);o.frequency.exponentialRampToValueAtTime(f0*m,time+.016);
            g.gain.setValueAtTime(0,time);g.gain.linearRampToValueAtTime(A,time+.001);g.gain.setTargetAtTime(0,time+.002,T);o.connect(g);g.connect(bus);o.start(time);o.stop(time+.01+T*8);bodyEnd=Math.max(bodyEnd,time+.01+T*8);track(o,g);}
          // WIRES: the rattle. Band-passed noise whose length follows DECAY; SNAP adds level and top.
          const wt=(.045+snap*.0006)*dk*len,wl=(.42+snap*.006)*accent*(.55+.45*HV);
          {const n=nz(time,wt*8),hp=ctx.createBiquadFilter(),lp=ctx.createBiquadFilter(),g=ctx.createGain();hp.type='highpass';hp.frequency.value=1500*PR;hp.Q.value=.5;lp.type='lowpass';lp.frequency.value=Math.min(ctx.sampleRate*.45,(5500+tone*45+snap*20)*PR);lp.Q.value=.5;
            g.gain.setValueAtTime(0,time);g.gain.linearRampToValueAtTime(wl,time+.0015);g.gain.setTargetAtTime(0,time+.004,wt);n.connect(hp);hp.connect(lp);lp.connect(g);g.connect(bus);track(n,hp,lp,g);}
          // CRACK: a few milliseconds of bright noise at the stick hit.
          {const n=nz(time,.02),hp=ctx.createBiquadFilter(),g=ctx.createGain(),c=(.26+snap*.005)*accent*(.4+.6*HV);hp.type='highpass';hp.frequency.value=Math.min(ctx.sampleRate*.45,4200*PR);
            g.gain.setValueAtTime(0,time);g.gain.linearRampToValueAtTime(c,time+.0004);g.gain.setTargetAtTime(0,time+.0008,.003);n.connect(hp);hp.connect(g);g.connect(bus);track(n,hp,g);}
          end=Math.max(bodyEnd,time+.004+wt*8)+.03;
        }else if(type==='hat'){
          const dec=get('decay',p.hat.decay),tone=get('tone',p.hat.tone),ln=step.len||1,L=ln>1?(.18+dec/100*.5)*Math.min(ln,4)/2:.03+dec/100*.12;
          const tau=L/3.2*(.85+.25*HV),stopT=time+.003+tau*7.5,rate=2**((tone-70)/100)*PR;
          const bp=ctx.createBiquadFilter(),hp=ctx.createBiquadFilter(),amp=ctx.createGain(),lvl=ctx.createGain(),tame=shp(2.5,'2x');lvl.gain.value=1.15*rnd(.06);
          bp.type='bandpass';bp.frequency.value=Math.min(ctx.sampleRate*.44,10000*rate);bp.Q.value=.7;hp.type='highpass';hp.frequency.value=Math.min(ctx.sampleRate*.44,7000*rate*(.85+.2*HV));hp.Q.value=.6;
          bus.connect(bp);bp.connect(hp);hp.connect(amp);amp.connect(tame);tame.connect(lvl);lvl.connect(out);keep.push(bp,hp,amp,lvl);
          // METAL: six square oscillators at the classic inharmonic ratios, all moved by PITCH; each hit drifts a few cents.
          const mix=ctx.createGain();mix.gain.value=1/6;mix.connect(bus);keep.push(mix);
          for(const f of [205.3,304.4,369.6,522.7,540,800]){const o=ctx.createOscillator();o.type='square';o.frequency.value=f*rate*rnd(.003);o.connect(mix);o.start(time);o.stop(stopT);track(o);}
          // AIR: a little noise on top for the sizzle.
          {const n=nz(time,stopT-time),g=ctx.createGain();g.gain.value=.22;n.connect(g);g.connect(bus);track(n,g);}
          const A=amp.gain;A.setValueAtTime(0,time);A.linearRampToValueAtTime(.9*4*accent,time+.0006);A.setTargetAtTime(0,time+.0015,tau);
          end=stopT+.02;
        }else{
          const dec=get('decay',p.clap.decay),tone=get('tone',p.clap.tone),len=Math.min(step.len||1,3),bpF=Math.min(ctx.sampleRate*.4,(750+tone*15)*PR)*rnd(.02),tauT=(.05+dec*.0035)*len;
          const lvl=ctx.createGain(),glue=shp(1.5);lvl.gain.value=2.1*rnd(.04);bus.connect(glue);glue.connect(lvl);lvl.connect(out);keep.push(lvl);
          // HANDS: four quick bursts, spaced a little differently on every hit.
          const bp=ctx.createBiquadFilter(),g=ctx.createGain(),n=nz(time,.08);bp.type='bandpass';bp.frequency.value=bpF;bp.Q.value=2.2;n.connect(g);g.connect(bp);bp.connect(bus);track(n,g,bp);
          let t=time;const G=g.gain;G.setValueAtTime(0,time);
          for(let b=0;b<4;b++){const a=.85*accent*(.6+.4*HV)*(b===3?1:.75+.25*Math.random());G.setValueAtTime(0,t);G.linearRampToValueAtTime(a,t+.0007);G.setTargetAtTime(0,t+.0012,.0028);if(b<3)t+=.0085+Math.random()*.004;}
          // ROOM: the short tail after the last burst; DECAY sets its length.
          const rn=nz(t,tauT*8),rb=ctx.createBiquadFilter(),rg=ctx.createGain();rb.type='bandpass';rb.frequency.value=bpF*.9;rb.Q.value=1.1;
          rg.gain.setValueAtTime(0,t);rg.gain.linearRampToValueAtTime(.42*accent*(.7+.3*HV),t+.003);rg.gain.setTargetAtTime(0,t+.005,tauT);rn.connect(rb);rb.connect(rg);rg.connect(bus);track(rn,rb,rg);
          end=t+.03+tauT*8;
        }
      }else if(type==='kick'&&this.soundFlags().kick){
      // TRACE PUNCH-01: two-stage pitch drop (snap, then body), a 40 ms full-level hold before the decay, firmer click, harder saturation.
      const k=patch||p.kick,tune=get('tune',k.tune),dec=get('decay',k.decay),punch=get('punch',k.punch),trans=get('trans',k.trans),tone=get('tone',k.tone),base=28*2**(tune*.025)*PR;
      const duration=Math.min(3,(.08+dec*.007)*(step.len>1?Math.min(step.len,4):1)),L=.95*accent*1.0;end=time+duration+.035;
      const mix=ctx.createGain(),sat=ctx.createWaveShaper(),lp=ctx.createBiquadFilter(),hp=ctx.createBiquadFilter(),pad=ctx.createGain();sat.curve=makeDistortionCurve(patch?Math.max(patch.drive,24)+punch*.3:30+punch*.5);sat.oversample='2x';lp.type='lowpass';lp.frequency.value=140+tone*40;hp.type='highpass';hp.frequency.value=patch?patch.hp:26;pad.gain.value=patch?patch.gain:.8;
      mix.connect(sat);sat.connect(lp);lp.connect(hp);hp.connect(pad);pad.connect(out);keep.push(mix,sat,lp,hp,pad);
      const body=ctx.createOscillator(),bg=ctx.createGain();body.type='sine';const f=body.frequency;f.setValueAtTime(base*(5+punch*.03)*(.7+.3*HV),time);f.exponentialRampToValueAtTime(base*1.7,time+.012);f.exponentialRampToValueAtTime(positive(base),time+.06+punch*.0004);
      const G=bg.gain;G.setValueAtTime(0,time);G.linearRampToValueAtTime(L,time+.0015);G.setValueAtTime(L,time+.04);G.exponentialRampToValueAtTime(EPS,time+duration);body.connect(bg);bg.connect(mix);body.start(time);body.stop(end);track(body,bg);
      const harm=ctx.createOscillator(),hg=ctx.createGain();harm.type='triangle';harm.frequency.setValueAtTime(base*2.6,time);harm.frequency.exponentialRampToValueAtTime(positive(base*2),time+.03);env(hg.gain,time,(.12+tone*.002)*accent,time+.09,.001);harm.connect(hg);hg.connect(mix);harm.start(time);harm.stop(time+.12);track(harm,hg);
      const click=ctx.createOscillator(),cg=ctx.createGain();click.type='sine';click.frequency.setValueAtTime(base*(9+trans*.06),time);click.frequency.exponentialRampToValueAtTime(positive(base*2),time+.006);env(cg.gain,time,(.18+trans*.006)*accent*(.45+.55*HV),time+.009,.0003);click.connect(cg);cg.connect(pad);click.start(time);click.stop(time+.03);track(click,cg);
      const noise=ctx.createBufferSource(),nhp=ctx.createBiquadFilter(),ng=ctx.createGain();noise.buffer=this.getNoiseBuffer();nhp.type='highpass';nhp.frequency.value=2200+trans*30;env(ng.gain,time,(.05+trans*.003)*accent,time+.006,.0005);noise.connect(nhp);nhp.connect(ng);ng.connect(pad);noise.start(time);noise.stop(time+.03);track(noise,nhp,ng);
    }else if(type==='kick'){
        const k=patch||p.kick,tune=get('tune',k.tune),dec=get('decay',k.decay),punch=get('punch',k.punch),trans=get('trans',k.trans),tone=get('tone',k.tone);
        const base=28*2**(tune*.025)*PR,start=base*(2.5+punch*.025)*(.75+.25*HV)*(step.a?1.1:1),sweep=.025+punch*.00055;
        const duration=Math.min(3,(.06+dec*.007)*(step.len>1?Math.min(step.len,4):1));end=time+duration+.035;
        const mix=ctx.createGain(),sat=ctx.createWaveShaper(),lp=ctx.createBiquadFilter(),hp=ctx.createBiquadFilter(),pad=ctx.createGain();sat.curve=makeDistortionCurve(patch?k.drive:18+punch*.45);sat.oversample='2x';lp.type='lowpass';lp.frequency.value=100+tone*34;hp.type='highpass';hp.frequency.value=patch?k.hp:24;pad.gain.value=patch?k.gain:.82;
        mix.connect(sat);sat.connect(lp);lp.connect(hp);hp.connect(pad);pad.connect(out);keep.push(mix,sat,lp,hp,pad);
        const body=ctx.createOscillator(),bg=ctx.createGain();body.type='sine';body.frequency.setValueAtTime(start,time);body.frequency.exponentialRampToValueAtTime(positive(base),time+sweep);env(bg.gain,time,.9*accent,time+duration,.001);body.connect(bg);bg.connect(mix);body.start(time);body.stop(end);track(body,bg);
        const harm=ctx.createOscillator(),hg=ctx.createGain();harm.type=tone>60?'square':'triangle';harm.frequency.setValueAtTime(start*.5,time);harm.frequency.exponentialRampToValueAtTime(positive(base*.5),time+sweep*.7);env(hg.gain,time,tone*.0035*accent,time+duration*.55,.001);harm.connect(hg);hg.connect(mix);harm.start(time);harm.stop(end);track(harm,hg);
        if(trans>2){
          const click=ctx.createOscillator(),cg=ctx.createGain();click.type='sine';click.frequency.setValueAtTime(base*(3+trans*.04),time);click.frequency.exponentialRampToValueAtTime(positive(base*1.5),time+.008);env(cg.gain,time,trans*.006*accent,time+.006+trans*.00006,.0005);click.connect(cg);cg.connect(pad);click.start(time);click.stop(time+.026);track(click,cg);
          const noise=ctx.createBufferSource(),nhp=ctx.createBiquadFilter(),ng=ctx.createGain();noise.buffer=this.getNoiseBuffer();nhp.type='highpass';nhp.frequency.value=1500+trans*35;env(ng.gain,time,trans*.0035*accent,time+.004+trans*.00005,.001);noise.connect(nhp);nhp.connect(ng);ng.connect(pad);noise.start(time);noise.stop(time+.04);track(noise,nhp,ng);
        }
      }else if(type==='hat'&&this.soundFlags().hat){
        // TRACE SOUND-02: metallic hat: six detuned square oscillators (the 808 approach) + a little air.
        const dec=get('decay',p.hat.decay),tone=get('tone',p.hat.tone),duration=(.04+dec*.0025)*Math.min(step.len||1,4),ratio=(.82+tone*.0045)*PR;
        const metal=ctx.createBufferSource(),bp=ctx.createBiquadFilter(),hp=ctx.createBiquadFilter(),g=ctx.createGain(),air=ctx.createBufferSource(),ag=ctx.createGain();
        metal.buffer=this.metalBuffer||this.getNoiseBuffer();metal.playbackRate.value=this.metalBuffer?ratio/1.135:1;this.hatHits=(this.hatHits||0)+1;
        bp.type='bandpass';bp.frequency.value=Math.min(ctx.sampleRate*.44,(8200+tone*40)*PR*(.9+.15*HV));bp.Q.value=.9;hp.type='highpass';hp.frequency.value=Math.min(ctx.sampleRate*.44,(6000+tone*25)*PR);
        air.buffer=this.getNoiseBuffer();air.loop=true;ag.gain.value=.14;air.connect(ag);ag.connect(bp);air.start(time);air.stop(time+duration+.03);track(air,ag);
        metal.connect(bp);metal.start(time,(this.hatHits*.137)%.3);metal.stop(time+duration+.03);track(metal);
        bp.connect(hp);hp.connect(g);g.connect(out);keep.push(bp,hp,g);env(g.gain,time,1.62*accent,time+duration,.0008);end=time+duration+.04;
      }else if(type==='snare'&&this.soundFlags().snare){
        // TRACE SOUND-02: two tuned body tones with a fast pitch drop, plus shaped noise for the crack.
        const snap=get('snap',p.snare.snap),tone=get('tone',p.snare.tone),f1=(165+tone*.7)*PR;
        for(const [f,dec,lvl] of [[f1,.12,.5],[f1*1.78,.05,.1]]){const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.setValueAtTime(f*1.3,time);o.frequency.exponentialRampToValueAtTime(f,time+.018);env(g.gain,time,lvl*1.12*accent,time+dec,.0012);o.connect(g);g.connect(out);o.start(time);o.stop(time+dec+.03);track(o,g);}
        const noise=ctx.createBufferSource(),hp=ctx.createBiquadFilter(),pk=ctx.createBiquadFilter(),ng=ctx.createGain();noise.buffer=this.getNoiseBuffer();
        hp.type='highpass';hp.frequency.value=(1500+tone*18)*PR;pk.type='peaking';pk.frequency.value=5200;pk.Q.value=.9;pk.gain.value=6;
        env(ng.gain,time,snap*0.005*accent*(.5+.6*HV),time+.13+snap*.0012,.0008);noise.connect(hp);hp.connect(pk);pk.connect(ng);ng.connect(out);noise.start(time);noise.stop(time+.3);track(noise,hp,pk,ng);end=time+.31;
      }else if(type==='clap'&&this.soundFlags().clap){
        // TRACE SOUND-02: four quick bursts, then a softer, darker room tail.
        const dec=get('decay',p.clap.decay),tone=get('tone',p.clap.tone),tailDur=.09+dec*.004,L=0.5*accent*(.7+.3*HV);
        const noise=ctx.createBufferSource(),bp=ctx.createBiquadFilter(),g=ctx.createGain();noise.buffer=this.getNoiseBuffer();noise.loop=true;bp.type='bandpass';bp.frequency.value=(1700+tone*14)*PR*(.9+.15*HV);bp.Q.value=1.4;
        const G=g.gain;G.setValueAtTime(EPS,time);const bursts=[[0,1],[.011,.8],[.022,.9],[.034,1]];
        bursts.forEach(([o,a],i)=>{G.setValueAtTime(EPS,time+o);G.linearRampToValueAtTime(L*a,time+o+.0012);if(i<3)G.exponentialRampToValueAtTime(L*a*.1,time+o+.009);});
        G.exponentialRampToValueAtTime(EPS,time+.034+tailDur*.6);noise.connect(bp);bp.connect(g);g.connect(out);noise.start(time);noise.stop(time+.04+tailDur);track(noise,bp,g);
        const room=ctx.createBufferSource(),rbp=ctx.createBiquadFilter(),rg=ctx.createGain();room.buffer=this.getNoiseBuffer();room.loop=true;rbp.type='bandpass';rbp.frequency.value=(1100+tone*8)*PR;rbp.Q.value=.7;
        rg.gain.setValueAtTime(EPS,time);rg.gain.setValueAtTime(EPS,time+.03);rg.gain.linearRampToValueAtTime(L*0.3,time+.04);rg.gain.exponentialRampToValueAtTime(EPS,time+.04+tailDur*1.4);
        room.connect(rbp);rbp.connect(rg);rg.connect(out);room.start(time);room.stop(time+.06+tailDur*1.4);track(room,rbp,rg);end=time+.07+tailDur*1.4;
      }else if(type==='snare'){
        const snap=get('snap',p.snare.snap),tone=get('tone',p.snare.tone),osc=ctx.createOscillator(),filter=ctx.createBiquadFilter(),g=ctx.createGain(),noise=ctx.createBufferSource(),hp=ctx.createBiquadFilter(),ng=ctx.createGain();
        osc.type='triangle';osc.frequency.value=200;filter.type='lowpass';filter.frequency.value=300+tone*150;env(g.gain,time,.42*accent,time+.12);osc.connect(filter);filter.connect(g);g.connect(out);osc.start(time);osc.stop(time+.25);track(osc,filter,g);
        noise.buffer=this.getNoiseBuffer();hp.type='highpass';hp.frequency.value=800+tone*20;env(ng.gain,time,snap*.0065*accent,time+.18);noise.connect(hp);hp.connect(ng);ng.connect(out);noise.start(time);noise.stop(time+.25);track(noise,hp,ng);end=time+.26;
      }else{
        const dec=get('decay',p[type].decay),tone=get('tone',p[type].tone),noise=ctx.createBufferSource(),bp=ctx.createBiquadFilter(),g=ctx.createGain();noise.buffer=this.getNoiseBuffer();noise.loop=true;bp.type='bandpass';bp.frequency.value=Math.min(ctx.sampleRate*.44,(type==='hat'?6000:1600)+tone*(type==='hat'?60:24));bp.Q.value=1;
        const duration=(.04+dec*.0025)*Math.min(step.len||1,4);env(g.gain,time,(type==='hat'?.32:.5)*accent,time+duration);if(type==='clap'){
          g.gain.setValueAtTime(.01,time+.006);g.gain.linearRampToValueAtTime(.45*accent,time+.009);g.gain.setValueAtTime(.01,time+.014);g.gain.linearRampToValueAtTime(.4*accent,time+.018);
        }
        noise.connect(bp);bp.connect(g);g.connect(out);noise.start(time);noise.stop(time+duration+.03);track(noise,bp,g);end=time+duration+.04;
      }
      // One scheduled silent sentinel owns the shared graph cleanup. It ends only
      // after all sound sources, so no early transient disconnect cuts the body.
      const sentinel=ctx.createConstantSource();const silent=ctx.createGain();silent.gain.value=0;sentinel.connect(silent);silent.connect(out);sentinel.start(time);sentinel.stop(end+.01);
      for(const s of sources)this.trackSource(s,[]);if(type==='kick'||type==='hat')out._srcs=sources;
      this.trackSource(sentinel,[silent,...keep,out]);
    }
    stopSequence(){if(!this.ctx)return;const t=this.ctx.currentTime;if(this.sectionMix){this.sectionMix=null;this.applyMixer(null,t);setTimeout(()=>typeof syncSoundUps==='function'&&syncSoundUps(),0);}this.vocalStop(t);if(this.nodes.vocalThrow)ramp(this.nodes.vocalThrow.gain,t,0,.05);for(const v of this.nodes.voicePool||[])root.AcidVoice.release(v,t);for(const v of this.nodes.voicePool2||[])root.AcidVoice.release(v,t);if(this.tb2){this.tb2.lastVoice=null;this.tb2.lastFreq=null;this.tb2.previousSlide=false;}if(this.nodes.stabVoice&&!this.stabHeld){root.AcidVoice.release(this.nodes.stabVoice,t);hold(this.nodes.stabThrow.gain,t);this.nodes.stabThrow.gain.setValueAtTime(0,t);}for(const e of [...this.sources])if(e.category==='seq'){try{e.source.stop(t+.004);}catch{}}this.lastVoice=null;this.lastFreq=null;this.previousSlide=false;this.chokes={};this.gridCommand?.({type:'stop',at:Math.round(t*this.ctx.sampleRate)});this.setMacro(null,t);}
    setMacro(name,time){
      this.macro=name;if(!this.ctx)return;const t=time??this.ctx.currentTime,n=this.nodes;
      for(const p of [n.masterHPF.frequency,n.macroLowShelf.gain,n.macroHighShelf.gain,n.masterGate.gain])hold(p,t);
      n.masterGate.gain.setValueAtTime(1,t);ramp(n.masterHPF.frequency,t,20,.01);ramp(n.macroLowShelf.gain,t,0,.01);ramp(n.macroHighShelf.gain,t,0,.01);
      if(name==='BUILD'){n.masterHPF.frequency.setValueAtTime(20,t);n.masterHPF.frequency.linearRampToValueAtTime(220,t+60/this.getState().bpm*16);ramp(n.macroHighShelf.gain,t,3);}
      if(name==='BREAK'){ramp(n.masterHPF.frequency,t,700,.1);ramp(n.macroHighShelf.gain,t,-8,.1);}
      if(name==='DROP'){ramp(n.macroLowShelf.gain,t,3,.005);ramp(n.macroHighShelf.gain,t,2,.005);}
      this.fxHold('macro',name==='WASH'?{sendR:.7,sendD:.65,fb:.68}:null,t);
      if(name==='RUMBLE'){ramp(n.macroHighShelf.gain,t,-16);ramp(n.macroLowShelf.gain,t,5);ramp(n.masterHPF.frequency,t,28);}
      if(name==='SQUELCH')ramp(n.macroHighShelf.gain,t,4);
      if(name==='STRIP')ramp(n.macroHighShelf.gain,t,-4);
      if(!name)this.updateParams(t);
    }
    scheduleMacroTick(time,dur){if(this.macro!=='STUTTER')return;const g=this.nodes.masterGate.gain;g.setValueAtTime(1,time);g.setValueAtTime(.015,time+dur*.45);g.setValueAtTime(1,time+dur*.9);}
    /* TRACE FX-RESOLVE-01: delay send, reverb send, delay feedback and delay time are decided in ONE place.
     * Every gesture (echo throw, stab throw, vocal throw, WASH macro, quick FX, XY pad / joystick) registers a hold;
     * the result is the base setting plus the strongest hold. Turning an unrelated knob can't cancel a throw any more,
     * and letting go of a gesture returns exactly to what is still held (or to the base). */
    fxHold(key,v,time){this.fxHolds??=new Map();if(v)this.fxHolds.set(key,v);else this.fxHolds.delete(key);this.resolveFx(time);}
    resolveFx(time){if(!this.ctx||!this.nodes.delayFeedback)return;const t=time??this.ctx.currentTime,n=this.nodes,st=this.getState(),p=st.params;
      // TRACE ECHO-02 / SPACE-02: FDBK 100 was a feedback of exactly 1.0 (the echo never died: -16 dB, then still -23.5 dB 10 s after the music stopped); up to 50 as before, then up to .85.
      // SPACE at 100 was only ~-11 dB under the dry 303; now up to ~-3 dB, on a curve so the low settings stay gentle.
      let sendD=p.fx.delay*.007,sendR=Math.pow((p.fx.verb||0)/100,1.3)*1.8;const fbx=(p.fx.fb??18)/100;let fb=fbx<=.5?.15+fbx*.85:.575+(fbx-.5)*.55,dt=60/st.bpm*.75;
      for(const v of (this.fxHolds||new Map()).values()){if(v.sendD!=null)sendD=Math.max(sendD,v.sendD);if(v.sendR!=null)sendR=Math.max(sendR,v.sendR);if(v.fb!=null)fb=Math.max(fb,v.fb);if(v.dt!=null)dt=v.dt;}
      fb=Math.min(fb,.9);const up=fb>n.delayFeedback.gain.value+.01;ramp(n.sendDelay.gain,t,sendD,.02);ramp(n.sendReverb.gain,t,sendR,.02);ramp(n.delayFeedback.gain,t,fb,up?.02:.35);ramp(n.delay.delayTime,t,Math.min(1.9,dt),.03);}
    applyQfx(t=this.ctx?.currentTime){
      if(!this.ctx)return;const n=this.nodes,p=this.getState().params;
      let sendD=null,sendR=null,fb=null,dt=null,hpf=null;
      for(const fx of this.qfxSlots.values()){
        if(fx.type==='delay'){sendD=.8;fb=.6;dt=60/this.getState().bpm*4/fx.div;}
        if(fx.type==='reverb')sendR=.85;
        if(fx.type==='filter')hpf=800;
        if(fx.type==='flange'){sendD=.7;fb=.5;dt=.006;}
      }
      const any=sendD!==null||sendR!==null||fb!==null||dt!==null;this.fxHold('qfx',any?{sendD,sendR,fb,dt}:null,t);if(hpf!==null)ramp(n.masterHPF.frequency,t,hpf);
    }
    qfxStart(slot,type,div){this.qfxStop(slot);const fx={type,div,lfos:[]};this.qfxSlots.set(slot,fx);
      // TRACE QFX-PUNCH-01: HP WASHOUT sweeps the whole mix up through a high-pass while every track is thrown into the reverb
      // (and the echo); CRUSH STUTTER crushes the master to 5 bits and chops it at the pad's division. Both snap back on release.
      if(type==='washout'){const t=this.ctx.currentTime;this.nodes.masterHPF.frequency.cancelScheduledValues(t);this.nodes.masterHPF.frequency.setTargetAtTime(1600,t,.55);fx.throws=[...TRACKS];for(const tr of fx.throws){this.throwSend(tr,'space',true);if(tr!=='kick')this.throwSend(tr,'echo',true);}}
      if(type==='crush'){const n=this.nodes;
        if(n.qCrushW){n.qCrushW.parameters.get('amount').setValueAtTime(.72,this.ctx.currentTime);n.masterGate.connect(n.qCrushW);n.qCrush.curve=new Float32Array([0,0]);fx.crushW=true;}   // the dry master muted, the crushed copy (bits + sample-and-hold) in its place
        else{const c=new Float32Array(1025);for(let i=0;i<c.length;i++){const x=i/512-1;c[i]=Math.round(x*8)/8;}n.qCrush.curve=c;}
        const osc=this.ctx.createOscillator(),g=this.ctx.createGain();osc.type='square';osc.frequency.value=this.getState().bpm/60*div/4;g.gain.value=.48;n.masterGate.gain.value=.52;osc.connect(g);g.connect(n.masterGate.gain);osc.start();fx.lfos.push({osc,g});}
      if(type==='phaser'){
        const ctx=this.ctx,osc=ctx.createOscillator(),g=ctx.createGain();osc.frequency.value=this.getState().bpm/60*(4/div);g.gain.value=400;osc.connect(g);g.connect(this.nodes.masterHPF.frequency);osc.start();fx.lfos.push({osc,g});ramp(this.nodes.masterHPF.frequency,ctx.currentTime,600);
      }
      if(type==='gate'){const osc=this.ctx.createOscillator(),g=this.ctx.createGain();osc.type='square';osc.frequency.value=this.getState().bpm/60*div/4;g.gain.value=.45;this.nodes.drumGate.gain.value=.55;osc.connect(g);g.connect(this.nodes.drumGate.gain);osc.start();fx.lfos.push({osc,g});}
      this.applyQfx();
    }
    qfxStop(slot){const fx=this.qfxSlots.get(slot);if(!fx)return;for(const{osc,g}of fx.lfos){try{osc.stop();osc.disconnect();g.disconnect();}catch{}}this.qfxSlots.delete(slot);if(this.ctx){ramp(this.nodes.drumGate.gain,this.ctx.currentTime,1);
      if(fx.throws)for(const tr of fx.throws){this.throwSend(tr,'space',false);if(tr!=='kick')this.throwSend(tr,'echo',false);}
      if(fx.type==='crush'&&!Array.from(this.qfxSlots.values()).some(f=>f.type==='crush')){const n=this.nodes;n.qCrush.curve=null;if(fx.crushW){try{n.masterGate.disconnect(n.qCrushW);}catch{}n.qCrushW.parameters.get('amount').setValueAtTime(0,this.ctx.currentTime);}if(!this.macro)ramp(n.masterGate.gain,this.ctx.currentTime,1,.005);}
      if(!this.macro&&!Array.from(this.qfxSlots.values()).some(f=>f.type==='filter'||f.type==='phaser'||f.type==='washout')){this.nodes.masterHPF.frequency.cancelScheduledValues(this.ctx.currentTime);ramp(this.nodes.masterHPF.frequency,this.ctx.currentTime,20);}this.applyQfx();}}
    deckPosition(time=this.ctx?.currentTime||0){const d=this.deck;if(!d.buffer)return 0;return ((d.offset+(d.isPlaying?(time-d.anchor)*d.speed:0))%d.buffer.duration+d.buffer.duration)%d.buffer.duration;}
    startDeck(){if(!this.ctx||!this.deck.buffer)return;const d=this.deck;this.stopDeck();const src=this.ctx.createBufferSource(),t=this.ctx.currentTime;src.buffer=d.buffer;src.loop=true;d.speed=this.getState().params.deck.speed/100;src.playbackRate.setValueAtTime(d.speed,t);src.connect(this.nodes.deckGain);src.start(t,d.offset);d.source=src;d.anchor=t;d.isPlaying=true;src.onended=()=>{src.disconnect();if(d.source===src){d.source=null;d.isPlaying=false;}};}
    stopDeck(){const d=this.deck;if(d.isPlaying)d.offset=this.deckPosition();const old=d.source;d.source=null;d.isPlaying=false;try{old?.stop();}catch{}try{old?.disconnect();}catch{}}
    updateDeckParams(t=this.ctx?.currentTime){if(!this.ctx||!this.nodes.deckGain)return;const n=this.nodes,p=this.getState().params.deck,d=this.deck;
      ramp(n.deckGain.gain,t,p.vol/100);ramp(n.deckHP.frequency,t,20+p.lo*20);ramp(n.deckLP.frequency,t,Math.min(this.ctx.sampleRate*.45,20000-p.hi*195));
      const rate=p.speed/100;if(d.isPlaying&&rate!==d.speed){d.offset=this.deckPosition(t);d.anchor=t;d.speed=rate;d.source.playbackRate.setValueAtTime(rate,t);}
    }
    async addAsset(id,name,bytes,maxSec=720){await this.ensure();const buffer=await this.ctx.decodeAudioData(bytes.slice(0));if(buffer.duration>maxSec*1.08)throw new Error('Audio file is longer than '+Math.round(maxSec/60*10)/10+' minutes.');const asset={id,name,bytes,buffer};this.assets.set(id,asset);return asset;}
    previewAsset(id){const a=this.assets.get(id);if(!a)return;this.stopPreview();const src=this.ctx.createBufferSource(),g=this.ctx.createGain(),t=this.ctx.currentTime;src.buffer=a.buffer;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.7,t+.003);src.connect(g);g.connect(this.nodes.previewGain);src.start(t);this.preview=src;src.onended=()=>{src.disconnect();g.disconnect();if(this.preview===src)this.preview=null;};}
    stopPreview(){try{this.preview?.stop();}catch{}this.preview=null;}
    /* TRACE REC-01 / SRC: https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/stop_event
     * IMPL: await every recorder's stop event, each following its final dataavailable. */
    async startRecording(){
      await this.ensure();if(this.rec)return;if(!window.MediaRecorder)throw new Error('MediaRecorder is unavailable.');
      const mime=['audio/webm;codecs=opus','audio/ogg;codecs=opus','audio/mp4','audio/webm'].find(t=>MediaRecorder.isTypeSupported(t))||'';
      const taps={master:this.nodes.stemMaster,bass:this.nodes.stemBass,drum:this.nodes.stemDrum,fx:this.nodes.stemFxWet};const recs={};
      try{
        for(const[k,tap]of Object.entries(taps)){const mr=new MediaRecorder(tap.stream,mime?{mimeType:mime}:{}),chunks=[];let resolve,reject;const done=new Promise((a,b)=>{resolve=a;reject=b;});done.catch(()=>{});mr.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};mr.onstop=()=>resolve(new Blob(chunks,{type:mr.mimeType||mime||'audio/webm'}));mr.onerror=e=>reject(e.error||new Error('Recording failed.'));recs[k]={mr,done};}
        for(const r of Object.values(recs))r.mr.start(250);this.rec=recs;
      }catch(e){for(const r of Object.values(recs))if(r.mr.state!=='inactive')r.mr.stop();throw e;}
    }
    async stopRecording(){if(!this.rec)return this.recorded;const recs=this.rec;this.rec=null;for(const r of Object.values(recs))if(r.mr.state!=='inactive')r.mr.stop();const entries=await Promise.all(Object.entries(recs).map(async([k,r])=>[k,await r.done]));this.recorded=Object.fromEntries(entries);return this.recorded;}
  }
  root.AcidAudioEngine=AcidAudioEngine;
})(globalThis);


/* ACID_MASTER_BLASTER_X → ACID-X Song Edition.
 * TRACE APP-01 / SRC: supplied APP singleton, sequencer, editor and storage.
 * IMPL: retains five lanes/eight patterns, adds non-destructive captured clips,
 * section arrangement and musical-time clock. Source API links: SOURCES.txt.
 */
'use strict';
const C=globalThis.AcidCore;
const AcidPresets=globalThis.AcidPresets;
const AcidAudioEngine=globalThis.AcidAudioEngine;
const {TRACK_CONFIG,TRACKS,clamp,clone,uid,createEmptyStep,createEmptyPattern,migratePattern,patStepCount,patternTicks,clonePattern,noteName,ARCS,PHASES,PHASE_LABELS,GUIDANCE,GENRE_NOTES,KICK_PRESETS}=C;
const PRESET_DATA=AcidPresets.data,PHRASE_PRESETS=AcidPresets.phrases;
const STORAGE_KEY='acid-master-blaster-x-v3-2',LEGACY_STORAGE_KEY='acid-master-blaster-x-v1';
const $=id=>document.getElementById(id);
const APP={state:C.defaultState(),runtime:{ctx:null,nodes:{},isPlaying:false,starting:false,mode:'jam',view:'jam',sidebarOff:false,stepOct:0,
  sched:{tick:0,patternTick:0,nextNoteTime:0,timerId:null,lookaheadMs:12,scheduleAheadSec:.06,originTime:0,barCount:0,tempo:[],endAt:null},
  uiq:[],uiStep:0,heldStep:null,editStep:{track:'bass',idx:0},stepMode:{enabled:true,track:'bass',idx:0},pendingPattern:null,pendingKick:null,pendingMacro:undefined,macroSync:false,
  samples:{kick:null,snare:null,hat:null,clap:null},sampleBin:[],history:{undo:[],redo:[],lastPush:0},random:Math.random,
  telemetry:{rms:0,peak:0,tension:0,surprise:0},director:{enabled:false,lastMove:0,mood:'idle'},macro:{active:null},song:{startTick:0,endTick:null,selected:null,block:null,clip:null,position:null},
  arp:{idx:0,dir:1,notes:[]},rec:{active:false},uiDue:0,errors:[],loading:false,shift:false,bankAuditionId:'build-A'}};
const _xLog=Object.fromEntries(['log','info','warn','error'].map(k=>{const fn=typeof console?.[k]==='function'?console[k].bind(console):()=>{};return[k,(...a)=>{try{fn(...a);}catch{}}];}));
function toast(message,ms=2200){const el=$('toast');el.textContent=String(message);el.hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.hidden=true,ms);}
function status(message){$('app-status').textContent=message;}
function reportError(error){const text=error?.message||String(error);APP.runtime.errors.push(text);_xLog.error(error);const el=$('error-panel');el.replaceChildren();const p=document.createElement('p');p.textContent=text;const b=button('DISMISS',()=>el.hidden=true,'mini');el.append(p,b);el.hidden=false;}
function run(fn){return (...args)=>{try{const p=fn(...args);if(p?.catch)p.catch(reportError);}catch(e){reportError(e);}};}
function button(text,fn,cls='mini'){const el=document.createElement('button');el.type='button';el.className='btn '+cls;el.textContent=text;if(fn)el.addEventListener('click',run(fn));return el;}
function textNode(tag,text,cls=''){const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;}
function setOptions(el,items,value){el.replaceChildren();for(const item of items){const[v,label]=Array.isArray(item)?item:[item,String(item).toUpperCase()];const o=new Option(label,String(v));el.add(o);}if(value!==undefined)el.value=String(value);}
function confirmAction(title,message,action){$('confirm-title').textContent=title;$('confirm-text').textContent=message;$('confirm-modal').hidden=false;$('confirm-yes').onclick=run(async()=>{$('confirm-modal').hidden=true;await action();});$('confirm-cancel').onclick=()=>$('confirm-modal').hidden=true;}
function promptAction(title,message,defaultValue,action){const modal=$('prompt-modal'),inp=$('prompt-input');$('prompt-title').textContent=title;$('prompt-text').textContent=message;inp.value=defaultValue??'';modal.hidden=false;setTimeout(()=>{inp.focus();inp.select();},20);const submit=run(async()=>{const val=inp.value;modal.hidden=true;await action(val);});const cancel=()=>{modal.hidden=true;};$('prompt-ok').onclick=submit;$('prompt-cancel').onclick=cancel;inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();submit();}else if(e.key==='Escape'){e.preventDefault();cancel();}};}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
function isTypingTarget(e){return e.target instanceof HTMLElement&&(e.target.matches('input,textarea,select')||e.target.isContentEditable);}
const engine=new AcidAudioEngine(()=>APP.state,status,onGridMessage);
async function ensureAudio(){await engine.ensure();APP.runtime.ctx=engine.ctx;APP.runtime.nodes=engine.nodes;$('grid-backend').textContent=engine.backend;for(const asset of engine.assets.values())if(!asset.buffer){asset.buffer=await engine.ctx.decodeAudioData(asset.bytes.slice(0));}for(const t of ['kick','snare','hat','clap'])APP.runtime.samples[t]=engine.assets.get(APP.state.sampleRefs[t])?.buffer||null;return engine;}
/* TRACE STORE-01 / SRC: https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB
 * IMPL: audio bytes remain in IndexedDB; JSON export embeds those original bytes. */
let database=null;
function openDatabase(){return new Promise(resolve=>{if(!window.indexedDB)return resolve(null);let request;try{request=indexedDB.open('acid-x-song-edition',1);}catch{return resolve(null);}request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('assets'))db.createObjectStore('assets',{keyPath:'id'});if(!db.objectStoreNames.contains('project'))db.createObjectStore('project');};request.onsuccess=()=>{database=request.result;resolve(database);};request.onerror=()=>resolve(null);request.onblocked=()=>resolve(null);});}
function dbRead(store,key){return new Promise((resolve,reject)=>{if(!database)return resolve(key===undefined?[]:null);const tx=database.transaction(store,'readonly'),r=key===undefined?tx.objectStore(store).getAll():tx.objectStore(store).get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function dbWrite(store,value,key){return new Promise((resolve,reject)=>{if(!database)return reject(new Error('Browser storage is unavailable. Use SAVE JSON to preserve this project.'));const tx=database.transaction(store,'readwrite');if(key===undefined)tx.objectStore(store).put(value);else tx.objectStore(store).put(value,key);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});}
async function loadState(){
  await openDatabase();let data=null,legacy=false;
  try{const local=localStorage.getItem(STORAGE_KEY);if(local)data=JSON.parse(local);else{const old=localStorage.getItem('acid-master-blaster-x-v3-1')||localStorage.getItem('acid-master-blaster-x-v3')||localStorage.getItem(LEGACY_STORAGE_KEY);if(old){data=JSON.parse(old);legacy=true;}}}catch(e){_xLog.warn('Local state read failed',e);}
  try{const db=await dbRead('project','current-v3-2')||await dbRead('project','current-v3-1');if(db&&(!data||!legacy&&(db._savedAt||0)>(data._savedAt||0)))data=db;const assets=await dbRead('assets');for(const a of assets||[])if(a?.bytes instanceof ArrayBuffer)engine.assets.set(a.id,{...a,buffer:null});}catch(e){status('Storage read issue: '+e.message);}
  if(data){APP.state=C.validateState(data);if(legacy){try{const scenes=JSON.parse(localStorage.getItem('acid-x-scenes-v1')||'null');if(Array.isArray(scenes))APP.state=C.validateState({...APP.state,scenes});}catch{}status('Legacy project imported; original save left untouched.');}}
  else{APP.state.song.sections=[];APP.state.song.title='My song';APP.state.patterns[0]=AcidPresets.patternFromPreset('Hard Acid Techno');APP.state.patternNames[0]='ACID LOOP';APP.state.bpm=140;Object.assign(APP.state.params.syn,AcidVoice.CLASSIC);{const m=activeMix();m.bass.echo=18;m.bass.space=5;}}
  APP.runtime.song.selected=APP.state.song.sections[0]?.id||null;APP.runtime.stepOct=APP.state.stepOct;return !!data;
}
async function saveState(){const payload={...APP.state,_savedAt:Date.now()};let localOK=false,dbOK=false;try{localStorage.setItem(STORAGE_KEY,JSON.stringify(payload));localOK=true;}catch{}try{await dbWrite('project',payload,'current-v3-2');dbOK=true;}catch{}if(!localOK&&!dbOK){$('store-status').textContent='SAVE JSON REQUIRED';status('Browser save unavailable · use More → Project → Save project');return false;}$('store-status').textContent='saved';return true;}
function saveStateDebounced(){clearTimeout(saveStateDebounced.timer);saveStateDebounced.timer=setTimeout(()=>run(saveState)(),300);}
function pushHistory(force=false){const h=APP.runtime.history,snap=JSON.stringify(APP.state);if(!force&&h.undo.at(-1)===snap)return;if(h.undo.at(-1)!==snap){h.undo.push(snap);if(h.undo.length>40)h.undo.shift();h.redo=[];}}
function pushHistoryDebounced(){clearTimeout(pushHistoryDebounced.timer);pushHistoryDebounced.timer=setTimeout(()=>pushHistory(),250);}
function commit(render=true){saveStateDebounced();pushHistory();if(render)refreshUI();}
function mutateState(fn,render=true){fn();commit(render);}
function undo(){clearTimeout(pushHistoryDebounced.timer);pushHistory();const h=APP.runtime.history;if(h.undo.length<2)return toast('NOTHING TO UNDO');stopForEdit();h.redo.push(h.undo.pop());APP.state=C.validateState(JSON.parse(h.undo.at(-1)));refreshUI();saveStateDebounced();toast('UNDO');}
function redo(){const h=APP.runtime.history;if(!h.redo.length)return toast('NOTHING TO REDO');stopForEdit();const s=h.redo.pop();h.undo.push(s);APP.state=C.validateState(JSON.parse(s));refreshUI();saveStateDebounced();toast('REDO');}
function stopForEdit(){/* TRACE NEVER-STOP-01: edits apply live; the song reads the arrangement on every step. */}
function bytesToBase64(bytes){const a=new Uint8Array(bytes);let out='';for(let i=0;i<a.length;i+=24576){let s='';for(const v of a.subarray(i,i+24576))s+=String.fromCharCode(v);out+=btoa(s);}return out;}
function base64ToBytes(str){if(typeof str!=='string')throw new Error('Invalid embedded audio.');const s=atob(str),a=new Uint8Array(s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a.buffer;}
async function exportProjectJSON(){
  $('export-status').textContent='exporting';const assets=[];
  for(const a of engine.assets.values())assets.push({id:a.id,name:a.name,bytes:bytesToBase64(a.bytes)});
  const payload={...clone(APP.state),assets,exportedAt:new Date().toISOString()};const blob=new Blob([JSON.stringify(payload)],{type:'application/json'});downloadBlob(blob,'ACID-X_'+new Date().toISOString().replace(/[:.]/g,'-')+'.json');$('export-status').textContent='project saved';toast('PROJECT + AUDIO EXPORTED');
}
async function importProjectJSON(file){
  if(file.size>192*1024*1024)throw new Error('Project file exceeds 192 MB.');const raw=JSON.parse(await file.text()),state=C.validateState(raw),assets=new Map();
  if(Array.isArray(raw.assets)){
    await ensureAudio();let total=0;
    for(const a of raw.assets){if(!C.object(a)||typeof a.id!=='string'||a.id.length>64)throw new Error('Invalid audio asset identifier.');const bytes=base64ToBytes(a.bytes);total+=bytes.byteLength;if(total>128*1024*1024)throw new Error('Embedded audio exceeds 128 MB.');const buffer=await engine.ctx.decodeAudioData(bytes.slice(0));assets.set(a.id,{id:a.id,name:C.safeText(a.name,'SAMPLE'),bytes,buffer});}
  }
  stopTransport();engine.stopDeck();engine.stopPreview();
  APP.state=state;for(const a of assets.values()){engine.assets.set(a.id,a);try{await dbWrite('assets',{id:a.id,name:a.name,bytes:a.bytes});}catch{toast('Imported audio is in memory. SAVE JSON before closing.',6000);}}
  APP.runtime.song.selected=state.song.sections[0]?.id||null;APP.runtime.song.clip=null;APP.runtime.song.block=null;refreshUI();commit(false);showMissingAssets();toast('PROJECT LOADED');
}
function missingAssetIds(){const refs=new Set();for(const c of APP.state.vocal?.clips||[])refs.add(c.id);for(const id of Object.values(APP.state.sampleRefs))if(id)refs.add(id);for(const k of APP.state.kickBank.patches)if(k.sampleId)refs.add(k.sampleId);for(const c of APP.state.clips)for(const id of Object.values(c.sampleRefs))if(id)refs.add(id);return [...refs].filter(id=>!engine.assets.has(id));}
function showMissingAssets(){const missing=missingAssetIds();const legacy=['kick','snare','hat','clap'].filter(t=>APP.state.samplesMeta[t]&&!APP.state.sampleRefs[t]);const el=$('compat-banner');if(missing.length||legacy.length){el.textContent=missing.length?`${missing.length} referenced audio file(s) are unavailable. Reassign them or import a JSON export containing the audio. Missing sample lanes remain silent.`:`Legacy project contains sample names without audio (${legacy.join(', ')}). Reassign those samples; original synthesized drums are available meanwhile.`;el.hidden=false;}else el.hidden=true;}
function applyPresetGlobalParams(map){for(const[k,v]of Object.entries(map||{})){if(!Number.isFinite(v))continue;if(k==='dist')APP.state.params.syn.drive=clamp(v,0,100);else if(k in APP.state.params.syn)APP.state.params.syn[k]=clamp(v,0,100);else if(k in APP.state.params.fx)APP.state.params.fx[k]=clamp(v,0,100);}}
function loadPreset(name){const p=PRESET_DATA[name];if(!p)return;APP.state.patterns[APP.state.currentPattern]=AcidPresets.patternFromPreset(name);APP.state.bpm=p.bpm;applyPresetGlobalParams(p.bass.l);APP.state.lastPresetName=name;APP.state.lastPresetType=p.type;commit();toast(name+' LOADED');}
function applyPhrasePreset(name){const pp=PHRASE_PRESETS[name];if(!pp)return;const old=APP.state.patterns[APP.state.currentPattern];const p=AcidPresets.phrasePattern(name);p.stepCount=old.stepCount;p.reso=old.reso;APP.state.patterns[APP.state.currentPattern]=p;applyPresetGlobalParams(pp.syn);APP.state.lastPresetName=name;commit();toast(name.toUpperCase());}
function refreshParamsToAudioAndUI(){syncFadersFromState();if(engine.ctx)engine.updateParams();$('lcd-bpm').value=String(APP.state.bpm);$('btn-wave').textContent=synObj().wave==='square'?'SQUARE':'SAW';$('btn-filter-type').textContent={lowpass:'LOW-PASS',bandpass:'BAND-PASS',highpass:'HIGH-PASS'}[synObj().filterType];$('btn-unison-toggle').classList.toggle('active',synObj().unison>0);if(typeof syncSoundStatus==='function')syncSoundStatus();}
function computeEffectiveMutes(){const anySolo=Object.values(APP.state.solos).some(Boolean);return Object.fromEntries(TRACKS.map(t=>[t,anySolo?!APP.state.solos[t]:!!APP.state.mutes[t]]));}
function secondsPer16th(){return 60/APP.state.bpm*.25;}
/* TRACE CLOCK-01: pattern completion and musical bar completion are independent.
 * SRC: supplied secondsPer16th/advanceStep/schedulerTick and MDN sequencing guide.
 * IMPL: absolute 1/16 ticks define 4-beat bars; each pattern uses its own reso. */
function nextQuantTime(quant){const ctx=engine.ctx,s=APP.runtime.sched;let t=ctx.currentTime+.015;if(quant==='now')return t;const unit=quant==='bar'?16:4;const beat=secondsPer16th();if(APP.runtime.isPlaying){const origin=s.nextNoteTime-s.tick*beat;const tick=Math.ceil((t-origin)/beat/unit)*unit;t=origin+tick*beat;}else{const origin=engine.deck.isPlaying?engine.deck.anchor:0;const len=beat*unit;t=origin+Math.ceil((t-origin)/len)*len;}return Math.max(t,ctx.currentTime+.003);}
function scheduleStep(tick,time){
  const r=APP.runtime,s=r.sched,base=secondsPer16th();
  if(tick%4===0&&r.pendingKick!==null){APP.state.kickBank.active=r.pendingKick;r.pendingKick=null;renderKickBanks();saveStateDebounced();}
  if(tick%16===0){
    if(typeof momentBar==='function')momentBar(tick,time);
    if(r.pendingMacro!==undefined){setMacroActive(r.pendingMacro,time);r.pendingMacro=undefined;}
    if(r.mode==='jam'){
      if(r.pendingPattern!==null){APP.state.currentPattern=r.pendingPattern;APP.state.chain=[r.pendingPattern];APP.state.chainIndex=0;r.pendingPattern=null;s.patternTick=0;}
      if(tick>0){if(_morph.active)tickMorph();if(COMPOSER.active)composerTick();if(r.director.enabled&&!COMPOSER.active&&tick%64===0)directorTick();}
    }
  }
  if(TEMP.pending&&tick%16===0)tempApply();   // TRACE TEMP-01: BACK lands on the bar line
  moveTick(tick,time);
  const mutes=r.mode==='song'?Object.fromEntries(TRACKS.map(t=>[t,false])):computeEffectiveMutes(),pos=r.mode==='song'?C.songPosition(APP.state.song,r.song.startTick+tick):null;
  if(r.mode==='song'&&(!pos||(r.song.endTick!==null&&r.song.startTick+tick>=r.song.endTick))){s.endAt=time;return false;}
  const pat=APP.state.patterns[APP.state.currentPattern],eng=APP.state.params.engine,arp=eng.arp;
  const currentIndices={};
  for(const t of TRACKS){
    if(mutes[t])continue;
    let step,params,stepDur,refs,kickId,idx,nextTie=false;
    if(r.mode==='song'){
      const a=C.resolveSongLane(APP.state,pos,t);if(!a||!a.fire)continue;
      step=a.step;if(t==='bass'){step=motionStep(a.pattern,a.index,step);if(r.tbTr&&step?.on)step={...step,n:clamp(step.n+r.tbTr,-36,36)};}else if(t==='acid2'&&r.tbTr&&step?.on)step={...step,n:clamp(step.n+r.tbTr,-36,36)};params=a.clip.params;stepDur=base*a.stepTicks;refs=a.clip.sampleRefs;idx=a.index;
      kickId=APP.state.kickBank.followSong?pos.section.kickId:APP.state.kickBank.active;
      nextTie=!!a.pattern[t][(idx+1)%a.pattern.stepCount]?.t;
    }else{
      if(t==='bass'&&arp.active){scheduleArp(tick,time,base,pat);continue;}
      const reso=pat.reso||1;if(s.patternTick%reso!==0)continue;
      const poly=eng.poly[t];idx=poly?Math.floor(tick/reso)%poly:Math.floor(s.patternTick/reso);if(idx>=C.NS)continue;
      step=pat[t][idx];if(t==='bass'){if(keysHoldStep('bass',idx,pat))continue;step=motionStep(pat,idx,step);if(r.keySkip&&r.keySkip.idx===idx&&time<r.keySkip.until)continue;if(r.tbTr&&step?.on)step={...step,n:clamp(step.n+r.tbTr,-36,36)};}else if(t==='acid2'){if(keysHoldStep('acid2',idx,pat))continue;step=motionStep(pat,idx,step,'acid2');if(r.key2Skip&&r.key2Skip.idx===idx&&time<r.key2Skip.until)continue;if(r.tbTr&&step?.on)step={...step,n:clamp(step.n+r.tbTr,-36,36)};}else{step=drumMotionStep(pat,t,idx,step);const ds=r.drumSkip?.[t];if(ds&&ds.idx===idx&&time<ds.until)continue;}params=APP.state.params;stepDur=base*reso;refs=APP.state.sampleRefs;kickId=APP.state.kickBank.active;nextTie=!!pat[t][(idx+1)%pat.stepCount]?.t;
    }
    currentIndices[t]=idx;
    if(MV.cur){const mo=moveLane(t,step,idx,tick,time,{params,kickId,refs,stepDur});if(mo){if(mo.skip)continue;if(mo.step)step=mo.step;if(mo.params)params=mo.params;}}
    if(!step?.on||step.rest){if(t==='bass')engine.breakLegato();else if(t==='acid2')engine.breakLegato2?.();continue;}
    const condBar=Math.floor(tick/16);if(!C.evalCondition(step.cond,condBar,r.random)||r.random()>(r.macro.active==='DROP'||MV.cur&&MV.cur.name==='DROP'?1:step.p))continue;
    const shift=(eng?.shift?.[t]||0)/1000;   // TRACE GROOVE-TRACK-01: this track early (-) or late (+), in ms; the global swing is gone
    if(isAcidT(t)){const tr=activeMix()?.[t]?.pitch||0;if(tr)step={...step,n:clamp(step.n+tr,-36,36)};}
    for(let rat=0;rat<(step.r||1);rat++){
      const when=time+shift+rat*stepDur/(step.r||1);
      if(t==='bass')engine.trigger303(step,when,params.syn,stepDur/(step.r||1),{nextTie});else if(t==='acid2')engine.trigger303b(step,when,params.syn2||APP.state.params.syn2,stepDur/(step.r||1),{nextTie});
      else engine.triggerDrum(t,step,when,params.drm,stepDur/(step.r||1),kickId,refs);
    }
  }
  // TRACE MIXER-03: a section's own mix takes over on its first tick; other sections use the jam mix.
  if(r.mode==='song'&&pos&&pos.localTick===0)setSectionMix(pos.section.mix||null,pos.section.name,time);
  else if(r.mode!=='song'&&engine.sectionMix)setSectionMix(null,null,time);
  // TRACE VOCAL-01: the vocal phrase loops on bar lines every N bars (song or jam clock).
  // TRACE TB-TRANS-01: live transpose takes effect on the next bar line.
  if(tick%16===0&&r.tbTrPending!=null){r.tbTr=r.tbTrPending;r.tbTrPending=null;setTimeout(()=>typeof tbSync==='function'&&tbSync(),Math.max(0,(time-(engine.ctx?.currentTime||0))*1000));}
  if(tick===0)VOC.anchor=null;if(tick%16===0&&APP.state.vocal.loop.on)vocalLoopTick(r.mode==='song'?r.song.startTick+tick:tick,time);
  // TRACE STAB-01: recorded stabs follow the 303 lane's clock, mute/solo and song clips.
  if(!mutes.bass&&!engine.stabHeld){let sp=null,si=-1,sd=base;
    if(r.mode==='song'){const a=C.resolveSongLane(APP.state,pos,'bass');if(a&&a.fire){sp=a.pattern;si=a.index;sd=base*a.stepTicks;}}
    else{const reso=pat.reso||1;if(s.patternTick%reso===0){sp=pat;si=Math.floor(s.patternTick/reso);sd=base*reso;}}
    const ev=sp?.stabs?.[si];
    if(ev&&si<patStepCount(sp)&&!(r.stabSkip&&r.stabSkip.idx===si&&time<r.stabSkip.until))engine.stabHit(ev.n,ev.sh,time,ev.len*sd);
    const vx=sp?.vox?.[si];if(vx&&si<patStepCount(sp)&&!(r.voxSkip&&r.voxSkip.idx===si&&time<r.voxSkip.until))voxPlayEvent(vx,time,sd);}
  engine.scheduleMacroTick(time,base);
  r.uiq.push({time,tick,pattern:APP.state.currentPattern,step:Math.floor(s.patternTick/(pat.reso||1)),indices:currentIndices,pos});
  return true;
}
function scheduleArp(tick,time,base,pat){
  const cfg=APP.state.params.engine.arp,r=APP.runtime.arp;
  if(!r.notes.length||tick%16===0){r.notes=[];for(let o=0;o<cfg.octs;o++)for(const st of pat.bass.slice(0,pat.stepCount))if(st.on&&!st.rest)r.notes.push(clamp(st.n+o*12,-24,24));if(['up','updown'].includes(cfg.mode))r.notes.sort((a,b)=>a-b);if(cfg.mode==='down')r.notes.sort((a,b)=>b-a);}
  if(!r.notes.length)return;const spacing=4/cfg.rate;if(spacing>=1&&tick%spacing)return;const count=spacing<1?2:1;
  for(let k=0;k<count;k++){const idx=((r.idx%r.notes.length)+r.notes.length)%r.notes.length;const note=r.notes[idx];if(cfg.mode==='random')r.idx=Math.floor(APP.runtime.random()*r.notes.length);else if(cfg.mode==='updown'){r.idx+=r.dir;if(r.idx>=r.notes.length){r.dir=-1;r.idx=Math.max(0,r.notes.length-2);}if(r.idx<0){r.dir=1;r.idx=Math.min(1,r.notes.length-1);}}else r.idx=(r.idx+1)%r.notes.length;
    engine.trigger303({...createEmptyStep(),on:true,n:note,gate:cfg.gate},time+k*base/2,APP.state.params.syn,base*spacing);
  }
}
function advanceStep(){
  const s=APP.runtime.sched,p=APP.state.patterns[APP.state.currentPattern];s.nextNoteTime+=secondsPer16th();s.tick++;s.barCount=Math.floor(s.tick/16);s.patternTick++;
  if(APP.runtime.mode==='jam'&&s.patternTick>=patternTicks(p)){s.patternTick=0;if(APP.state.chain.length>1){APP.state.chainIndex=(APP.state.chainIndex+1)%APP.state.chain.length;APP.state.currentPattern=APP.state.chain[APP.state.chainIndex];}}
}
function schedulerTick(){
  const r=APP.runtime,s=r.sched,ctx=engine.ctx;if(!ctx||!r.isPlaying||s.endAt!==null)return;
  const now=ctx.currentTime;
  // Do not burst a backlog of stale notes after the browser suspends/throttles.
  if(s.nextNoteTime<now-.25){if(s.nextNoteTime<now-3){stopTransport();toast('Playback stopped after an audio-clock interruption. Press PLAY to restart.',5500);return;}
    /* TRACE HEALTH-02: a hiccup under 3 s no longer stops the music: the missed steps are skipped and playback carries on in time. */
    let n=0;while(s.nextNoteTime<now+.02&&n++<2048)advanceStep();audioHealthSample(-1,.2);}
  const ahead=schedAhead(s,now);audioHealthSample(s.nextNoteTime-now,ahead);if(s.nextNoteTime<now){s.late=(s.late||0)+1;if(s.late>=6&&!s.lateWarned&&s.scheduleAheadSec>=AHEAD_MAX){s.lateWarned=true;toast('THE PHONE IS FALLING BEHIND: CLOSE OTHER APPS OR TABS',6000);}}
  schedFill(now+ahead);
  s.timerId=setTimeout(schedulerTick,s.lookaheadMs);
}
/* TRACE LATENCY-04: look-ahead adapts. 60 ms when the phone keeps up (was a fixed 100 ms + 25 ms timer). The first 3 s after PLAY
 * use 120 ms while the page settles. When a timer tick arrives with under 15 ms of scheduled audio left, it grows (x1.5, up to
 * 200 ms) before anything plays late; after 8 s without trouble it eases back down. */
const AHEAD_MIN=.06,AHEAD_MAX=.2;
function schedAhead(s,now){const margin=s.nextNoteTime-now;s.calm??=now;
  if(margin<.015){s.scheduleAheadSec=Math.min(AHEAD_MAX,s.scheduleAheadSec*1.5+.01);s.calm=now;}
  else if(now-s.calm>8){s.scheduleAheadSec=Math.max(AHEAD_MIN,s.scheduleAheadSec*.85);s.calm=now;}
  const a=now<(s.warmUntil||0)?Math.max(s.scheduleAheadSec,.12):s.scheduleAheadSec,sh=APP.state.params.engine.shift,early=sh?-Math.min(0,...Object.values(sh))/1000:0;
  return early?Math.max(a,early+.03):a;}   // TRACE GROOVE-TRACK-01: a track shifted early is scheduled that much further ahead, so its hits are never late
/* TRACE LATENCY-06: before the page does heavy work (re-drawing the grid or the pattern bank, switching views, opening a dock
 * sheet or the note editor), the next 180 ms of notes are scheduled first, so a slow redraw can never make a note late.
 * Knob moves and mutes never trigger this, so they still land within the short look-ahead. */
let SCHED_BUSY=false;
function schedFill(until){const r=APP.runtime,s=r.sched,ctx=engine.ctx;if(SCHED_BUSY||!ctx||!r.isPlaying||s.endAt!==null)return;SCHED_BUSY=true;
  try{let guard=0;while(s.nextNoteTime<until&&guard++<128){if(!scheduleStep(s.tick,s.nextNoteTime))break;advanceStep();}}finally{SCHED_BUSY=false;}}
function schedBoost(){const ctx=engine.ctx;if(ctx&&APP.runtime.isPlaying)schedFill(ctx.currentTime+.18);}
function schedGuardInstall(){for(const n of ['renderSequencerGrid','renderPatternBank','renderChainReadout','setView','nedShow','updateGridUI','saveState','syncVocalUI']){const o=window[n];if(typeof o!=='function'||o.__boost)continue;const w=function(...a){schedBoost();return o.apply(this,a);};w.__boost=true;window[n]=w;}
  for(const ev of ['pointerdown','click'])document.addEventListener(ev,e=>{if(e.target.closest?.('.pd-tabs,.th-label,#btn-tb,#btn-jam-view,#btn-song-view,#btn-mixer,#btn-perf'))schedBoost();},true);}
async function startTransport(mode=APP.runtime.mode,sectionId=null){if(mode!=='jam')mode='jam';
  if(APP.runtime.starting)return;APP.runtime.starting=true;
  try{
    if(APP.runtime.isPlaying)stopTransport();const warm=engine.ctx?.state==='running';await ensureAudio();if(engine.ctx.state!=='running')throw new Error('Audio is suspended. Tap PLAY again to enable browser audio.');
    APP.runtime.mode=mode;
    if(mode==='song'){
      if(!APP.state.song.sections.length)throw new Error('Add a song section first.');
      if(missingAssetIds().length)showMissingAssets();stopComposer(true);APP.runtime.director.enabled=false;
      let start=0;APP.runtime.song.startTick=0;APP.runtime.song.endTick=null;
      if(sectionId)for(const s of APP.state.song.sections){if(s.id===sectionId){APP.runtime.song.startTick=start;APP.runtime.song.endTick=start+s.bars*16;break;}start+=s.bars*16;}
      APP.runtime.random=C.seededRandom(APP.state.song.seed);APP.state.kickBank.followSong=true;
    }else APP.runtime.random=Math.random;
    const s=APP.runtime.sched;const lead=warm?.035:.12;Object.assign(s,{tick:0,barCount:0,patternTick:0,nextNoteTime:engine.ctx.currentTime+lead,originTime:engine.ctx.currentTime+lead,endAt:null,calm:engine.ctx.currentTime,warmUntil:engine.ctx.currentTime+3});APP.runtime.uiq=[];APP.runtime.isPlaying=true;APP.runtime.arp={idx:0,dir:1,notes:[]};
    if(!APP.state.chain.includes(APP.state.currentPattern))APP.state.chain=[APP.state.currentPattern];APP.state.chainIndex=Math.max(0,APP.state.chain.indexOf(APP.state.currentPattern));
    schedulerTick();
    $('btn-play').textContent='STOP';$('btn-play').classList.add('active');$('transport-mode-label').textContent=mode==='song'?'SONG TRANSPORT':'JAM TRANSPORT';$('btn-song-play').classList.toggle('active',mode==='song');
    syncDirectControls();
  }finally{APP.runtime.starting=false;}
}
function stopTransport(){
  const r=APP.runtime;r.isPlaying=false;moveStop();{const b=$('btn-play');if(b)b.classList.remove('ah-on','ah-warn','ah-bad');AH.level=0;AH.until=0;}if(typeof momentStop==='function')momentStop();clearTimeout(r.sched.timerId);r.sched.timerId=null;r.sched.endAt=null;r.uiq=[];r.pendingPattern=null;r.pendingKick=null;r.pendingMacro=undefined;engine.stopSequence();clearQuickFx();releaseGrid();r.macro.active=null;
  $('btn-play').textContent='PLAY';$('btn-play').classList.remove('active');$('btn-song-play').classList.remove('active');$('song-now').textContent='Ready to play';$('song-next').textContent='Press Play to hear the song from the beginning.';syncDirectControls();
  document.querySelectorAll('.is-playing,.section-card.playing,.beat-dot.active,.macro-grid .active').forEach(el=>el.classList.remove('is-playing','playing','active'));
  if(r.view&&r.mode!==r.view){r.mode=r.view;$('transport-mode-label').textContent=r.mode==='song'?'SONG TRANSPORT':'JAM TRANSPORT';}
  if(typeof pfSync==='function')pfSync();
}
async function togglePlay(){if(APP.runtime.isPlaying)stopTransport();else await startTransport();}
function setBpm(bpm){const v=Number(bpm);if(!Number.isFinite(v))return;if(APP.runtime.isPlaying||engine.deck.isPlaying){releaseGrid();APP.runtime.gridResetTime=engine.ctx.currentTime;}APP.state.bpm=clamp(Math.round(v),50,300);$('lcd-bpm').value=APP.state.bpm;engine.updateParams();renderSongTotals();saveStateDebounced();pushHistoryDebounced();}
let taps=[];
function tapTempo(){const now=performance.now();if(taps.length&&now-taps.at(-1)>2000)taps=[];taps.push(now);if(taps.length>5)taps.shift();if(taps.length>=2){const avg=(taps.at(-1)-taps[0])/(taps.length-1);const bpm=Math.round(60000/avg);if(bpm>=50&&bpm<=300)setBpm(bpm);}}


/* TRACE EDIT-01 / SRC: supplied Pattern Bank, step editor, faders and piano roll.
 * IMPL: original operations retained, unified keyboard dispatch, one-note advance,
 * and actual pointer capture for drag completion/cancellation.
 * SRC: https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture */
'use strict';
let _patternClipboard=null,_patMenuTarget=-1;
const PR={active:false,scrollSemi:12,numVis:25,keyW:23,rowH:9,drag:null};
function renderPatternBank(){
  const el=$('pattern-bank');el.replaceChildren();
  for(let i=0;i<8;i++){
    const wrap=document.createElement('div');wrap.className='pat-wrap';const p=APP.state.patterns[i];const b=button('P'+(i+1),e=>{
      if(b.dataset.longPress==='1'){b.dataset.longPress='0';return;}
      if(e.shiftKey||APP.runtime.shift){if(APP.state.chain.length<64)APP.state.chain.push(i);APP.runtime.shift=false;$('shift-btn').classList.remove('active');}
      else if(APP.runtime.isPlaying&&APP.runtime.mode==='jam'){APP.runtime.pendingPattern=i;toast('P'+(i+1)+' QUEUED FOR NEXT BAR');}
      else{APP.state.currentPattern=i;APP.state.chain=[i];APP.state.chainIndex=0;}
      renderPatternBank();renderChainReadout();renderSequencerGrid();commit(false);
    },i===APP.state.currentPattern?'active':'');b.dataset.pattern=String(i);if(APP.runtime.pendingPattern===i)b.classList.add('queued');
    const topLine=document.createElement('div');topLine.className='pat-top-line';topLine.append(textNode('b','P'+(i+1)),textNode('span',(patternTicks(p)/16)+'b'));
    const dots=document.createElement('div');dots.className='pat-dots';
    for(const t of ['bass','acid2','kick','snare','hat','clap']){const d=document.createElement('i');const c=({bass:'#b8ff00',acid2:'#ff4fd8',kick:'#ff7a45',snare:'#3fd0e6',hat:'#ffd166',clap:'#d08cff'})[t];d.style.background=c;d.style.color=c;if(p[t]?.some(st=>st.on&&!st.rest))d.className='on';dots.append(d);}
    b.replaceChildren(topLine,dots);
    b.addEventListener('contextmenu',e=>{e.preventDefault();showPatternMenu(i,e.clientX,e.clientY);});let timer;
    b.addEventListener('pointerdown',e=>{if(e.pointerType==='touch')timer=setTimeout(()=>{b.dataset.longPress='1';showPatternMenu(i,e.clientX,e.clientY);},550);});for(const ev of ['pointerup','pointercancel','pointerleave'])b.addEventListener(ev,()=>clearTimeout(timer));
    const input=document.createElement('input');input.className='pat-name-input';input.value=APP.state.patternNames[i];input.maxLength=24;input.placeholder=TRACKS.some(t=>p[t].some(st=>st.on))?'name':'empty';input.setAttribute('aria-label','Pattern '+(i+1)+' name');input.addEventListener('input',()=>{APP.state.patternNames[i]=input.value;saveStateDebounced();pushHistoryDebounced();});
    wrap.append(b,input);el.append(wrap);
  }
  $('btn-capture-pattern').textContent='CAPTURE P'+(APP.state.currentPattern+1);
}
function renderChainReadout(){$('chain-readout').textContent=APP.state.chain.map(i=>'P'+(i+1)).join(' → ');}
function showPatternMenu(i,x,y){_patMenuTarget=i;const m=$('pat-menu');m.hidden=false;m.style.left=Math.max(5,Math.min(x,innerWidth-180))+'px';m.style.top=Math.max(5,Math.min(y,innerHeight-210))+'px';}
function hidePatternMenu(){$('pat-menu').hidden=true;_patMenuTarget=-1;}
function renderMuteButtons(){const row=$('mute-row');row.replaceChildren(textNode('span','MIX:','small-note'));for(const t of trackOrderCfg()){const pair=document.createElement('div');pair.className='mute-solo-pair';const mute=button(t.label,()=>mutateState(()=>APP.state.mutes[t.id]=!APP.state.mutes[t.id],false),'mini');mute.dataset.mute=t.id;mute.id='mute-'+t.id;mute.title='Mute '+t.id;mute.addEventListener('click',syncMuteButtons);const solo=button('S',e=>{if(e.shiftKey)for(const id of TRACKS)APP.state.solos[id]=false;APP.state.solos[t.id]=!APP.state.solos[t.id];commit(false);syncMuteButtons();},'mini');solo.dataset.solo=t.id;solo.title='Solo '+t.id;pair.append(mute,solo);row.append(pair);}syncMuteButtons();}
function syncMuteButtons(){const eff=computeEffectiveMutes(),pm=APP.runtime.pendingMix;document.querySelectorAll('[data-mute]').forEach(b=>{b.classList.toggle('muted',eff[b.dataset.mute]);b.classList.toggle('ms-pending',!!pm&&b.dataset.mute in pm.mutes);});document.querySelectorAll('[data-solo]').forEach(b=>{b.classList.toggle('solo-on',APP.state.solos[b.dataset.solo]);b.classList.toggle('ms-pending',!!pm&&b.dataset.solo in pm.solos);});}
function renderSequencerGrid(){
  const p=APP.state.patterns[APP.state.currentPattern],ctrl=$('seq-controls');ctrl.replaceChildren(textNode('span','STEPS','small-note'));
  for(const count of [1,2,3,4,6,8,12,16,24,32])ctrl.append(button(String(count),()=>{p.stepCount=count;APP.runtime.editStep.idx=Math.min(APP.runtime.editStep.idx,count-1);commit();},'mini'+(p.stepCount===count?' active':'')));
  ctrl.append(textNode('span','RESO','small-note'));const rs=document.createElement('div');rs.className='reso-selector';for(const[v,label]of [[1,'1/16'],[2,'1/8'],[4,'1/4']])rs.append(button(label,()=>{p.reso=v;commit();},'mini'+(p.reso===v?' active':'')));ctrl.append(rs,textNode('span',(patternTicks(p)/16)+' bars / cycle','small-note'));
  const grid=$('seq-grid');NED.el=NED.el||$('note-editor');grid.replaceChildren();grid.dataset.size=SPACE.size;if(typeof buildSeqRuler==='function')grid.append(buildSeqRuler(p));
  for(const t of trackOrderCfg()){
    const row=document.createElement('div');row.className='track-lane '+t.cls+' t-'+t.id+(t.id==='bass'&&PR.active?' pr-mode':'');
    const head=document.createElement('div');head.className='track-header'+(APP.runtime.editStep.track===t.id?' selected':'');head.id='lbl-'+t.id;head.tabIndex=0;head.setAttribute('role','button');head.setAttribute('aria-label','Select '+t.id+' track');head.append(textNode('span',({kick:'Kick',snare:'Snare',hat:'Hats',clap:'Clap',acid2:'TB 2'})[t.id]||t.label,'th-label'));
    const loaded=APP.state.sampleRefs[t.id];if(!isAcidT(t.id)&&!loaded&&ACID_DRUM_MODELS[t.id]){const mb=button(drumModelName(t.id)+' ›',()=>drumModelStep(t.id,1),'th-model');mb.dataset.dmodel=t.id;mb.style.setProperty('--trk',TRACK_HUE[t.id]||'#3fd0e6');mb.title='Tap for the next '+t.id+' sound';head.append(mb);}else head.append(textNode('span',isAcidT(t.id)?'303 synth':loaded?'sample':'synth','th-sub'));head.addEventListener('click',e=>{if(e.target.closest('button'))return;trkTap(t.id,Math.min(APP.runtime.editStep.idx,p.stepCount-1));});head.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();selectStepForEdit(t.id,APP.runtime.editStep.idx);}});
    if(t.id==='bass'){const b=button(PR.active?'GRID':'NOTES',()=>{PR.active=!PR.active;renderSequencerGrid();},'mini');b.id='btn-pr-toggle';head.append(b);}else if(t.id==='acid2'){const b=button('TB',()=>{TB.target=2;tbOpen();},'mini');b.title='Program TB 2 in TB mode';head.append(b);}else head.append(button('LOAD',()=>$(t.inputId).click(),'mini'));
    {const ms=document.createElement('div');ms.className='th-ms';const m=button('M',()=>dockMS('mutes',t.id),'th-m');m.dataset.mute=t.id;m.setAttribute('aria-label','Mute '+(MIX_NAMES[t.id]||t.id));const so=button('S',()=>dockMS('solos',t.id),'th-s');so.dataset.solo=t.id;so.setAttribute('aria-label','Solo '+(MIX_NAMES[t.id]||t.id));ms.append(m,so);head.append(ms);}
    const wrap=document.createElement('div');wrap.className='pr-wrap';const mat=document.createElement('div');mat.className='step-matrix';
    for(let i=0;i<C.NS;i++){const b=document.createElement('button');b.className='step-btn';b.type='button';b.dataset.track=t.id;b.dataset.idx=i;b.setAttribute('aria-label',t.label+' step '+(i+1));b.title='Tap toggle. Shift select. Hold + fader to lock.';mat.append(b);}wrap.append(mat);
    if(t.id==='bass'){const cv=document.createElement('canvas');cv.id='pr-canvas';cv.setAttribute('aria-label','303 piano roll');wrap.append(cv);wirePianoCanvas(cv);}
    row.append(head,wrap);if(TRK.open===t.id)row.classList.add('trk-open');const ks=TRK.open===t.id?buildTrkStrip(t.id):null;if(MIXV.on){const card=document.createElement('section');card.className='lane-card t-'+t.id;card.setAttribute('aria-label',MIX_NAMES[t.id]+' track and mix');card.append(row);if(ks)card.append(ks);card.append(buildMixStrip(t.id));grid.append(card);}else{grid.append(row);if(ks)grid.append(ks);}
  }
  if(MIXV.on){const card=document.createElement('section');card.className='lane-card t-master';card.append(buildMasterStrip());grid.append(card);}
  placeNoteEditor();seqvApply();syncMuteButtons();
  updateGridUI();if(PR.active)requestAnimationFrame(prDraw);
}
function updateGridUI(){
  const p=APP.state.patterns[APP.state.currentPattern],ed=APP.runtime.editStep;
  document.querySelectorAll('.step-btn').forEach(b=>{
    const i=Number(b.dataset.idx),t=b.dataset.track,s=p[t][i];b.className='step-btn';b.setAttribute('aria-label',t+' step '+(i+1));b.disabled=i>=p.stepCount;b.setAttribute('aria-pressed',String(s.on));b.replaceChildren();
    if(i>=p.stepCount)b.classList.add('step-inactive');if(s.on)b.classList.add('state-on');if(s.a)b.classList.add('mod-accent');if(s.s)b.classList.add('mod-slide');if(s.t||s.len>1)b.classList.add('mod-tie');if(!s.x&&Object.keys(s.l).some(k=>k!=='vel'))b.classList.add('mod-lock');if(ed.track===t&&ed.idx===i)b.classList.add('is-cursor');
    if(s.on){b.append(textNode('span',isAcidT(t)?noteName(s.n):s.len>1?'×'+s.len:'','step-note'));if(isAcidT(t)){const bar=document.createElement('i');bar.className='step-gate-bar';bar.style.width=s.gate+'%';b.append(bar);}}
    if(s.on){if(s.r>1){const rt=document.createElement('span');rt.className='rat';for(let k=0;k<s.r;k++)rt.append(document.createElement('i'));b.append(rt);}
      if(s.p<1)b.classList.add('is-maybe');if(s.x)b.classList.add('is-added');if(!isAcidT(t)&&Number.isFinite(s.l.vel)&&s.l.vel<70)b.classList.add('is-soft');b.style.setProperty('--vel',String(!isAcidT(t)&&Number.isFinite(s.l.vel)?s.l.vel/100:1));
      if(s.offset){const nd=document.createElement('i');nd.className='nudge '+(s.offset>0?'late':'early');b.append(nd);}
      const bits=[];if(s.a)bits.push('accent');if(s.r>1)bits.push('ratchet ×'+s.r);if(s.p<1)bits.push(Math.round(s.p*100)+'% chance');if(Number.isFinite(s.l.vel))bits.push('velocity '+s.l.vel);if(s.offset)bits.push((s.offset>0?'+':'')+s.offset+' ms');if(s.x)bits.push('added ghost');
      if(bits.length)b.setAttribute('aria-label',t+' step '+(i+1)+', '+bits.join(', '));}
    if(s.rest&&!s.on)b.append(textNode('span','—','step-note'));
    if(s.cond!=='always')b.append(textNode('span',({every2:'÷2',every3:'÷3',every4:'÷4',first:'1×',not1st:'!1',rand25:'25',rand50:'50',rand75:'75'})[s.cond]||'','cond-badge'));
    if(APP.runtime.isPlaying&&APP.runtime.mode==='jam'&&i===APP.runtime.uiStep)b.classList.add('is-playing');
  });
  document.querySelectorAll('.track-header').forEach(el=>el.classList.toggle('selected',el.id==='lbl-'+ed.track));updateContextPanel();if(PR.active)prDraw();if(typeof syncEnhanceUI==='function')syncEnhanceUI();if(typeof syncStabUI==='function'&&$('stab-shapes')?.children.length)syncStabUI();if(typeof syncVocalUI==='function')syncVocalUI();if(typeof syncSoundUps==='function')syncSoundUps();if(typeof syncDock==='function')syncDock();if(typeof tbSync==='function'&&TB.open)tbSync();if(typeof jamBarSync==='function')jamBarSync();if(typeof playSync==='function'&&PLAY.inst.length)playStrips();if(typeof trkSync==='function')trkSync();
}
function currentStep(){const ed=APP.runtime.editStep;ed.idx=clamp(ed.idx,0,patStepCount(APP.state.patterns[APP.state.currentPattern])-1);return APP.state.patterns[APP.state.currentPattern][ed.track][ed.idx];}
function selectStepForEdit(track,idx){if(!TRACKS.includes(track))return;if(isAcidT(track)&&SYNT.cat!==(track==='acid2'?'syn2':'syn'))setSynTarget(track==='acid2'?'syn2':'syn');const max=patStepCount(APP.state.patterns[APP.state.currentPattern])-1;APP.runtime.editStep={track,idx:clamp(idx,0,max)};Object.assign(APP.runtime.stepMode,APP.runtime.editStep);if(!SEQV.all&&Math.floor(APP.runtime.editStep.idx/16)!==SEQV.pg)seqPage(Math.floor(APP.runtime.editStep.idx/16),true);updateGridUI();}
function moveStepCursor(delta){const ed=APP.runtime.editStep,sc=patStepCount(APP.state.patterns[APP.state.currentPattern]);selectStepForEdit(ed.track,(ed.idx+delta+sc)%sc);}
/* TRACE EDIT-02 / SRC: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/Remainder
 * IMPL: follow the displayed track order and wrap using its actual length, including TB 2. */
function moveTrackCursor(delta){const ed=APP.runtime.editStep,tracks=trackOrderCfg().map(t=>t.id),count=tracks.length;selectStepForEdit(tracks[((tracks.indexOf(ed.track)+delta)%count+count)%count],ed.idx);}
function extendStep(step,len,track,idx){const p=APP.state.patterns[APP.state.currentPattern];len=clamp(len,1,p.stepCount-idx);step.len=len;for(let i=idx+1;i<idx+len;i++)p[track][i]=createEmptyStep();}
const Editor={
  pitch(d){const s=currentStep();if(isAcidT(APP.runtime.editStep.track))s.n=C.snapToScale(clamp(s.n+d,-24,24),APP.state.params.scale);else s.l.tone=clamp((s.l.tone??APP.state.params.drm[APP.runtime.editStep.track].tone)+d*2,0,100);commit(false);updateGridUI();},
  octave(d){const s=currentStep();if(isAcidT(APP.runtime.editStep.track))s.n=clamp(s.n+d*12,-24,24);else s.l.tune=clamp((s.l.tune||0)+d,-24,24);commit(false);updateGridUI();},
  toggle(k){const s=currentStep();s[k]=!s[k];commit(false);updateGridUI();},
  ratchet(){const s=currentStep();s.r=s.r%4+1;commit(false);updateGridUI();},
  vel(){const s=currentStep(),values=[100,80,60,40],cur=Number.isFinite(s.l.vel)?s.l.vel:100,next=values.find(v=>v<cur)??100;if(next===100)delete s.l.vel;else s.l.vel=next;commit(false);updateGridUI();},
  prob(){const s=currentStep(),values=[1,.75,.5,.25];s.p=values[(values.indexOf(s.p)+1)%values.length];commit(false);updateGridUI();},
  tie(){const s=currentStep();s.t=!s.t;if(s.t)s.on=true;commit(false);updateGridUI();},
  gate(){const s=currentStep(),values=[25,50,75,100];s.gate=values[(values.indexOf(s.gate)+1)%values.length];commit(false);updateGridUI();},
  rest(){Object.assign(currentStep(),{on:false,rest:true,t:false});commit(false);moveStepCursor(1);},
  clearLocks(){currentStep().l={};commit(false);updateGridUI();},
  clear(){const ed=APP.runtime.editStep;APP.state.patterns[APP.state.currentPattern][ed.track][ed.idx]=createEmptyStep();commit(false);updateGridUI();}
};
async function setNoteForStep(note){const s=currentStep();s.on=true;s.rest=false;const t=APP.runtime.editStep.track;if(isAcidT(t))s.n=C.snapToScale(clamp(APP.state.stepOct*12+note,-24,24),APP.state.params.scale);else s.l.tone=note/11*100;const audition=clone(s);commit(false);updateGridUI();if(APP.runtime.stepMode.enabled)moveStepCursor(1);await ensureAudio();if(t==='bass')engine.trigger303(audition,engine.ctx.currentTime+.01,APP.state.params.syn,secondsPer16th());else if(t==='acid2')engine.trigger303b(audition,engine.ctx.currentTime+.01,APP.state.params.syn2,secondsPer16th());else engine.triggerDrum(t,audition,engine.ctx.currentTime+.01,APP.state.params.drm,secondsPer16th(),APP.state.kickBank.active);}
function clonePreviousStep(){const ed=APP.runtime.editStep,p=APP.state.patterns[APP.state.currentPattern],from=(ed.idx+p.stepCount-1)%p.stepCount;p[ed.track][ed.idx]=clone(p[ed.track][from]);commit(false);updateGridUI();}
function renderPianoRoll(){const el=$('piano-roll');el.replaceChildren();for(let i=0;i<12;i++){const name=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][i],b=document.createElement('button');b.className='piano-key'+(name.includes('#')?' black':'');b.textContent=name;b.title=name;b.setAttribute('aria-label','Enter note '+name);b.addEventListener('pointerdown',run(async e=>{e.preventDefault();await setNoteForStep(i);}));el.append(b);}}
function updateContextPanel(){placeNoteEditor();
  const s=currentStep(),ed=APP.runtime.editStep,panel=$('ctx-panel');panel.replaceChildren();$('editor-status').textContent=ed.track.toUpperCase()+' ['+(ed.idx+1)+']';$('editor-note').textContent=isAcidT(ed.track)?(s.on?noteName(s.n)+(s.len>1?' ×'+s.len:''):'REST / EMPTY'):'TONE '+Math.round(s.l.tone??APP.state.params.drm[ed.track].tone);
  $('btn-stepmode').classList.toggle('active',APP.runtime.stepMode.enabled);$('btn-stepmode').textContent=APP.runtime.stepMode.enabled?'STEP ON':'STEP OFF';
  const mk=(label,fn,on=false)=>button(label,fn,'mini'+(on?' active':''));
  const stepModeButton=mk(APP.runtime.stepMode.enabled?'STEP ON':'STEP OFF',()=>{APP.runtime.stepMode.enabled=!APP.runtime.stepMode.enabled;updateContextPanel();},APP.runtime.stepMode.enabled);stepModeButton.classList.add('mobile-step-mode');panel.append(stepModeButton);
  panel.append(mk(s.on?'ON':'PLACE',()=>{s.on=!s.on;s.rest=false;commit(false);updateGridUI();},s.on));panel.append(mk('ACCENT',()=>Editor.toggle('a'),s.a));
  if(isAcidT(ed.track)){panel.append(mk('SLIDE',()=>Editor.toggle('s'),s.s),mk('TIE',()=>Editor.tie(),s.t),mk('GATE '+s.gate+'%',()=>Editor.gate(),s.gate!==50));}
  panel.append(mk('RATCHET ×'+s.r,()=>Editor.ratchet(),s.r>1),mk('PROB '+Math.round(s.p*100)+'%',()=>Editor.prob(),s.p<1));
  if(!isAcidT(ed.track)){const v=Number.isFinite(s.l.vel)?s.l.vel:100;panel.append(mk('VEL '+v,()=>Editor.vel(),v<100));}
  panel.append(mk('LEN '+s.len,()=>{extendStep(s,s.len>=APP.state.patterns[APP.state.currentPattern].stepCount-ed.idx?1:s.len+1,ed.track,ed.idx);commit(false);updateGridUI();},s.len>1));
  panel.append(mk('REST',()=>Editor.rest()));const locked=APP.runtime.lockTarget&&APP.runtime.lockTarget.track===ed.track&&APP.runtime.lockTarget.idx===ed.idx;
  panel.append(mk('LOCK CONTROLS',()=>{APP.runtime.lockTarget=locked?null:{...ed};updateContextPanel();highlightPLockedFaders();trkStripRefresh();},!!locked));
  if(Object.keys(s.l).length)panel.append(mk('CLEAR LOCKS',()=>Editor.clearLocks()));
  panel.append(mk('ERASE',()=>Editor.clear()));
  const label=textNode('label','OFFSET','small-note'),input=document.createElement('input');input.type='number';input.min=-50;input.max=50;input.step=1;input.value=s.offset;input.setAttribute('aria-label','Step micro timing milliseconds');input.addEventListener('change',()=>{s.offset=C.integer(Number(input.value),-50,50,0);commit(false);});label.append(input,textNode('span','ms'));panel.append(label);
  $('cond-type').value=s.cond;
}
let stepDrag=null;
function wireStepPointers(){const grid=$('seq-grid');
  grid.addEventListener('pointerdown',e=>{
    const b=e.target.closest('.step-btn');if(!b||b.disabled||e.button!==0)return;e.preventDefault();const track=b.dataset.track,idx=Number(b.dataset.idx),s=APP.state.patterns[APP.state.currentPattern][track][idx];selectStepForEdit(track,idx);
    if(e.shiftKey||APP.runtime.shift){APP.runtime.shift=false;$('shift-btn').classList.remove('active');return;}
    APP.runtime.heldStep={track,idx,used:false};const mat=b.parentElement,rect=mat.getBoundingClientRect();stepDrag={track,idx,pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,started:performance.now(),original:clone(s),lane:clone(APP.state.patterns[APP.state.currentPattern][track]),moved:false,rect,vert:false,paint:false};b.setPointerCapture(e.pointerId);highlightPLockedFaders();if(TRK.open===track)trkStripRefresh();
  });
  grid.addEventListener('pointermove',e=>{
    if(!stepDrag||stepDrag.pointerId!==e.pointerId)return;const d=stepDrag,s=APP.state.patterns[APP.state.currentPattern][d.track][d.idx],dx=e.clientX-d.startX;
    if(gridGesture(d,s,e,dx,e.clientY-d.startY))return;
    if(!isAcidT(d.track)&&d.original.on&&Math.abs(dx)>7){const end=seqColAt(d.rect,e.clientX),ln=APP.state.patterns[APP.state.currentPattern][d.track];for(let i=d.idx+1;i<C.NS;i++)ln[i]=clone(d.lane[i]);extendStep(s,end-d.idx+1,d.track,d.idx);d.moved=true;updateGridUI();}
    else if(isAcidT(d.track)&&d.original.on&&performance.now()-d.started>280&&Math.abs(dx)>5){s.offset=clamp(d.original.offset+Math.round(dx*.8),-50,50);d.moved=true;updateGridUI();}
  });
  const finish=(e,cancel)=>{if(!stepDrag||stepDrag.pointerId!==e.pointerId)return;const d=stepDrag,s=APP.state.patterns[APP.state.currentPattern][d.track][d.idx];if(!cancel&&!d.moved&&!APP.runtime.heldStep?.used){if(performance.now()-d.started<280){s.on=!s.on;s.rest=false;}else{NED.lastTrack=d.track;nedShow();}}APP.runtime.heldStep=null;stepDrag=null;gestTip(null);commit(false);updateGridUI();highlightPLockedFaders();syncFadersFromState();if(TRK.open)trkStripRefresh();};
  grid.addEventListener('pointerup',e=>finish(e,false));grid.addEventListener('pointercancel',e=>finish(e,true));
  grid.addEventListener('contextmenu',e=>{const b=e.target.closest('.step-btn');if(!b)return;e.preventDefault();selectStepForEdit(b.dataset.track,Number(b.dataset.idx));Editor.clear();});
}
const FADER_DEFS={
  syn:[['cutoff','CUT'],['res','RES'],['env','ENV'],['decay','DEC'],['accent','ACC'],['lfoRate','RATE'],['lfoAmt','AMT'],['drive','DRV'],['porta','PRT'],['unison','UNI'],['detune','DET'],['sub','SUB'],['chorus','CHR'],['crush','CRU']],
  drm:[['kick','tune','PITCH'],['kick','decay','DECAY'],['kick','punch','PUNCH'],['kick','trans','TRANS'],['kick','tone','TONE'],['snare','snap','SNARE'],['hat','decay','HAT'],['clap','decay','CLAP']],
  fx:[['delay','DLY'],['verb','VRB'],['vol','MSTR'],['rave','RAVE'],['fb','FDBK'],['size','SIZE'],['glue','GLUE']],deck:[['vol','GAIN'],['speed','SPD'],['lo','LO-X'],['hi','HI-X']]
};
/* Horizontal parameter controls are implemented in touch.js. */
function prDraw(){const cv=$('pr-canvas');if(!cv||!PR.active)return;const w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;const dpr=Math.min(2,devicePixelRatio||1);if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);}const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);PR.rowH=h/PR.numVis;const p=APP.state.patterns[APP.state.currentPattern],W=prWin(p),sw=(w-PR.keyW)/W.cols;
  g.fillStyle='#050505';g.fillRect(0,0,w,h);
  for(let row=0;row<PR.numVis;row++){const n=PR.scrollSemi-row,y=row*PR.rowH,black=[1,3,6,8,10].includes((n%12+12)%12);g.fillStyle=black?'#090909':'#141414';g.fillRect(PR.keyW,y,w-PR.keyW,PR.rowH-1);g.fillStyle=black?'#171717':'#aaaaaa';g.fillRect(0,y,PR.keyW-2,PR.rowH-1);if((n%12+12)%12===0){g.fillStyle='#444';g.font='8px monospace';g.fillText(noteName(n),1,y+PR.rowH-1);}}
  for(let i=0;i<=W.cols;i++){const x=PR.keyW+i*sw;g.strokeStyle=i%4?'#262626':'#444';g.beginPath();g.moveTo(x,0);g.lineTo(x,h);g.stroke();}
  if(APP.runtime.isPlaying&&APP.runtime.mode==='jam'){g.fillStyle='rgba(184,255,0,.09)';if(APP.runtime.uiStep>=W.off&&APP.runtime.uiStep<W.off+W.cols)g.fillRect(PR.keyW+(APP.runtime.uiStep-W.off)*sw,0,sw,h);}
  for(let i=W.off;i<Math.min(p.stepCount,W.off+W.cols);i++){const s=p.bass[i];if(!s.on)continue;const row=PR.scrollSemi-s.n;if(row<0||row>=PR.numVis)continue;const x=PR.keyW+(i-W.off)*sw+1,y=row*PR.rowH+1,width=Math.min(s.len,p.stepCount-i)*sw-2;g.fillStyle=s.a?'#55741a':'#283d12';g.fillRect(x,y,width,PR.rowH-2);g.strokeStyle=s.t?'#00e87a':'#b8ff00';g.strokeRect(x,y,width,PR.rowH-2);if(s.s){g.fillStyle='#cc66ff';g.fillRect(x,y+PR.rowH-4,width,2);}g.fillStyle='#d0efa7';g.font='8px monospace';if(width>22)g.fillText(noteName(s.n),x+3,y+PR.rowH-2);g.fillRect(x+width-4,y+1,2,Math.max(1,PR.rowH-4));}
}
function prCoords(e,cv){const r=cv.getBoundingClientRect(),p=APP.state.patterns[APP.state.currentPattern],x=e.clientX-r.left,y=e.clientY-r.top;const W=prWin(p);return {x,y,off:W.off,idx:W.off+Math.floor((x-PR.keyW)/((r.width-PR.keyW)/W.cols)),n:clamp(PR.scrollSemi-Math.floor(y/PR.rowH),-24,24),sw:(r.width-PR.keyW)/W.cols};}
function wirePianoCanvas(cv){
  cv.addEventListener('pointerdown',e=>{e.preventDefault();const c=prCoords(e,cv),p=APP.state.patterns[APP.state.currentPattern];if(c.idx<0||c.idx>=p.stepCount)return;let hit=-1;for(let i=0;i<p.stepCount;i++){const s=p.bass[i];if(s.on&&c.idx>=i&&c.idx<i+s.len&&s.n===c.n){hit=i;break;}}
    if(e.button===2){if(hit>=0){p.bass[hit]=createEmptyStep();commit(false);updateGridUI();}return;}
    if(hit>=0){const s=p.bass[hit],right=PR.keyW+(hit-c.off+s.len)*c.sw;PR.drag={idx:hit,kind:c.x>=right-9?'resize':'pitch',pointerId:e.pointerId};selectStepForEdit('bass',hit);}else{const s=p.bass[c.idx];Object.assign(s,{on:true,rest:false,n:C.snapToScale(c.n,APP.state.params.scale),len:1});PR.drag={idx:c.idx,kind:'resize',pointerId:e.pointerId};selectStepForEdit('bass',c.idx);run(async()=>{await ensureAudio();engine.trigger303(clone(s),engine.ctx.currentTime+.01,APP.state.params.syn,secondsPer16th());})();}
    cv.setPointerCapture(e.pointerId);prDraw();
  });
  cv.addEventListener('pointermove',e=>{if(!PR.drag||e.pointerId!==PR.drag.pointerId)return;const c=prCoords(e,cv),s=APP.state.patterns[APP.state.currentPattern].bass[PR.drag.idx];if(PR.drag.kind==='pitch')s.n=C.snapToScale(c.n,APP.state.params.scale);else extendStep(s,c.idx-PR.drag.idx+1,'bass',PR.drag.idx);prDraw();});
  const end=()=>{if(PR.drag){PR.drag=null;commit(false);updateGridUI();}};cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);cv.addEventListener('contextmenu',e=>e.preventDefault());cv.addEventListener('wheel',e=>{e.preventDefault();PR.scrollSemi=clamp(PR.scrollSemi+(e.deltaY<0?2:-2),0,24);prDraw();},{passive:false});
}
function handleKeyboard(e){
  if(isTypingTarget(e))return;if(e.key==='Escape'){hidePatternMenu();$('help-modal').hidden=true;$('confirm-modal').hidden=true;releaseGrid();return;}
  const k=e.key.toLowerCase();
  if(e.ctrlKey||e.metaKey){
    if(['z','y','c','v','g'].includes(k)){e.preventDefault();e.stopPropagation();if(k==='z')e.shiftKey?redo():undo();if(k==='y')redo();if(k==='c'){_patternClipboard=clonePattern(APP.state.patterns[APP.state.currentPattern]);toast('PATTERN COPIED');}if(k==='v'&&_patternClipboard)mutateState(()=>APP.state.patterns[APP.state.currentPattern]=clonePattern(_patternClipboard));if(k==='g')COMPOSER.active?stopComposer():startComposer();}
    return;
  }
  if(e.altKey)return;
  if((k==='enter'||k===' ')&&e.target?.closest?.('button,summary'))return;
  if(k==='enter'){e.preventDefault();run(togglePlay)();return;}
  if(k==='?'||(k==='h'&&!APP.runtime.stepMode.enabled)){e.preventDefault();$('help-modal').hidden=!$('help-modal').hidden;return;}
  if(k===' '&&(!APP.runtime.stepMode.enabled||APP.runtime.view==='song')){e.preventDefault();run(togglePlay)();return;}
  if(!APP.runtime.stepMode.enabled||APP.runtime.view==='song')return;
  const nav={arrowleft:()=>moveStepCursor(-1),arrowright:()=>moveStepCursor(1),arrowup:()=>moveTrackCursor(-1),arrowdown:()=>moveTrackCursor(1)};
  if(nav[k]){e.preventDefault();nav[k]();return;}
  if(e.shiftKey&&k==='c'){e.preventDefault();clonePreviousStep();moveStepCursor(1);return;}
  if(e.shiftKey&&k==='g'){e.preventDefault();Editor.gate();return;}
  const actions={' ':()=>{const s=currentStep();s.on=!s.on;s.rest=false;commit(false);moveStepCursor(1);},backspace:()=>{Editor.clear();moveStepCursor(-1);},delete:()=>Editor.clear(),q:()=>Editor.toggle('a'),w:()=>Editor.toggle('s'),t:()=>Editor.tie(),e:()=>Editor.rest(),r:()=>Editor.ratchet(),p:()=>Editor.prob(),'-':()=>Editor.pitch(-1),'+':()=>Editor.pitch(1),'=':()=>Editor.pitch(1),'[':()=>Editor.octave(-1),']':()=>Editor.octave(1)};
  if(actions[k]){e.preventDefault();actions[k]();return;}
  const notes={z:0,s:1,x:2,d:3,c:4,v:5,g:6,b:7,h:8,n:9,j:10,m:11};if(notes[k]!==undefined&&!e.repeat){e.preventDefault();run(setNoteForStep)(notes[k]);}
}


/* TRACE SONG-01 / SRC: supplied ARCS, patterns, chain and user Song Builder brief.
 * IMPL: captured immutable source copies + independent section/lane placements.
 * These templates/guides are selectable suggestions, not enforced musical rules. */
'use strict';
function selectedSection(){return APP.state.song.sections.find(s=>s.id===APP.runtime.song.selected)||APP.state.song.sections[0]||null;}
function selectSection(id){APP.runtime.song.selected=id;APP.runtime.song.block=null;const s=selectedSection();if(s){$('place-start').value=1;$('place-bars').value=s.bars;}renderSong();}
function renderSongTotals(){const bars=C.totalBars(APP.state.song),secs=bars*240/APP.state.bpm;const el=$('song-total');el.replaceChildren(document.createTextNode(bars+' BARS'),textNode('small',Math.floor(secs/60).toString().padStart(2,'0')+':'+Math.floor(secs%60).toString().padStart(2,'0')+' AT '+APP.state.bpm+' BPM'));}
function captureClip(chain=false){
  if(APP.state.clips.length>=128)throw new Error('Loop library has reached its 128-clip limit.');const indices=chain?APP.state.chain:[APP.state.currentPattern];
  const names=indices.map(i=>APP.state.patternNames[i]||'P'+(i+1));const clip={id:uid(),name:chain?names.join(' → ').slice(0,32):names[0],patterns:indices.map(i=>{const q=clonePattern(APP.state.patterns[i]);delete q.enh;return q;}),params:clone(APP.state.params),sampleRefs:clone(APP.state.sampleRefs),kickId:APP.state.kickBank.active};
  APP.state.clips.push(clip);APP.runtime.song.clip=clip.id;commit(false);renderLibrary();toast('CAPTURED '+clip.name);return clip;
}
function renderLibrary(){
  const el=$('clip-library');el.replaceChildren();if(!APP.state.clips.length){el.append(textNode('div','Capture a pattern or chain to create your first arrangement loop.','empty-library'));return;}
  for(const clip of APP.state.clips){const card=document.createElement('div');card.className='clip-card'+(APP.runtime.song.clip===clip.id?' selected':'');card.draggable=true;card.tabIndex=0;card.setAttribute('role','button');card.setAttribute('aria-label','Select loop '+clip.name);card.dataset.clipId=clip.id;
    card.append(textNode('strong',clip.name),textNode('small',(C.clipTicks(clip)/16)+' bars · '+clip.patterns.length+' pattern'+(clip.patterns.length===1?'':'s')));
    card.addEventListener('click',e=>{if(e.target.closest('button'))return;APP.runtime.song.clip=clip.id;renderLibrary();});card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();APP.runtime.song.clip=clip.id;renderLibrary();}});
    card.addEventListener('dblclick',()=>promptAction('RENAME LOOP','Enter a name for this captured loop:',clip.name,name=>{if(name!==null){clip.name=name.slice(0,32)||clip.name;commit(false);renderLibrary();renderSongLanes();}}));
    card.addEventListener('dragstart',e=>{e.dataTransfer.setData('application/x-acid-clip',clip.id);e.dataTransfer.effectAllowed='copy';APP.runtime.song.clip=clip.id;});
    const actions=document.createElement('div');actions.className='row-inline';
    actions.append(button('OPEN',()=>{const openIdx=i=>{stopForEdit();APP.state.patterns[APP.state.currentPattern]=clonePattern(clip.patterns[i]);APP.state.params=clone(clip.params);APP.state.sampleRefs=clone(clip.sampleRefs);commit();setView('jam');toast('COPY OPENED IN P'+(APP.state.currentPattern+1));};if(clip.patterns.length>1)promptAction('OPEN CHAIN PATTERN','Pattern number in this captured chain (1–'+clip.patterns.length+'):','1',value=>{if(value===null)return;openIdx(C.integer(Number(value)-1,0,clip.patterns.length-1,0));});else openIdx(0);},'mini'));
    actions.append(button('×',()=>confirmAction('DELETE CAPTURED LOOP','Delete '+clip.name+' and its placements in this arrangement?',()=>{stopForEdit();APP.state.clips=APP.state.clips.filter(c=>c.id!==clip.id);for(const s of APP.state.song.sections)for(const t of TRACKS)s.lanes[t]=s.lanes[t].filter(b=>b.clipId!==clip.id);if(APP.runtime.song.clip===clip.id)APP.runtime.song.clip=null;commit();}),'mini warn'));card.append(actions);el.append(card);
  }
}
function renderSongStrip(){renderSongCards();}

function placementValues(section,startOverride){const start=startOverride??C.integer(Number($('place-start').value)-1,0,section.bars-1,0);const bars=C.integer(Number($('place-bars').value),1,section.bars-start,section.bars-start);return{start,bars};}
function placeSelected(track,clipId=APP.runtime.song.clip,startOverride){const s=selectedSection();if(!s)return;if(!APP.state.clips.some(c=>c.id===clipId))return toast('SELECT A CAPTURED LOOP FIRST');stopForEdit();const{start,bars}=placementValues(s,startOverride);C.placeClip(s,track,clipId,start,bars);APP.runtime.song.block=null;commit(false);renderSongLanes();toast('PLACED '+track.toUpperCase());}
function renderSongLanes(){
  const el=$('song-lanes'),s=selectedSection();el.replaceChildren();$('btn-remove-block').disabled=!APP.runtime.song.block;if(!s){el.append(textNode('p','Add a section to begin.','small-note'));return;}
  el.style.setProperty('--bars',s.bars);el.style.minWidth=Math.max(360,s.bars*28+106)+'px';
  const ruler=document.createElement('div');ruler.className='arr-lane ruler';ruler.append(textNode('span','BAR','arr-label'));const ticks=document.createElement('div');ticks.className='arr-ruler';for(let i=0;i<s.bars;i++)ticks.append(textNode('span',String(i+1)));ruler.append(ticks,textNode('span',''));el.append(ruler);
  for(const track of TRACK_CONFIG){
    const lane=document.createElement('div');lane.className='arr-lane';lane.dataset.lane=track.id;lane.append(textNode('span',track.label,'arr-label'));const cells=document.createElement('div');cells.className='arr-cells';cells.dataset.track=track.id;
    for(let i=0;i<s.bars;i++){const b=document.createElement('button');b.type='button';b.className='arr-cell';b.style.gridColumn=i+1;b.dataset.bar=i;b.setAttribute('aria-label',track.label+' bar '+(i+1));b.title='Place selected loop at bar '+(i+1);b.textContent='+';b.addEventListener('click',()=>placeSelected(track.id,undefined,i));cells.append(b);}
    for(const block of s.lanes[track.id]){const clip=APP.state.clips.find(c=>c.id===block.clipId),b=document.createElement('button');b.type='button';b.className='arr-block '+track.id+(APP.runtime.song.block?.id===block.id?' selected':'');b.style.gridColumn=(block.start+1)+' / span '+block.bars;b.dataset.blockId=block.id;b.dataset.bar=block.start;b.textContent=(clip?.name||'MISSING LOOP')+' ×'+block.bars;b.title=(clip?.name||'Missing')+' / bars '+(block.start+1)+'–'+(block.start+block.bars)+'; tap to edit placement';b.addEventListener('click',()=>{APP.runtime.song.block={track:track.id,id:block.id};APP.runtime.song.clip=block.clipId;$('place-start').value=block.start+1;$('place-bars').value=block.bars;renderSongLanes();renderLibrary();});cells.append(b);}
    cells.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('application/x-acid-clip')){e.preventDefault();cells.classList.add('drop-target');}});cells.addEventListener('dragleave',()=>cells.classList.remove('drop-target'));
    cells.addEventListener('drop',run(e=>{e.preventDefault();cells.classList.remove('drop-target');const id=e.dataTransfer.getData('application/x-acid-clip');if(!id)return;const rect=cells.getBoundingClientRect(),start=clamp(Math.floor((e.clientX-rect.left)/(rect.width/s.bars)),0,s.bars-1);placeSelected(track.id,id,start);}));
    lane.append(cells,button('+',()=>placeSelected(track.id),'mini'));el.append(lane);
  }
}
function renderGuide(){const el=$('song-guide'),s=selectedSection();el.replaceChildren();if(!s){el.append(textNode('p','Choose NEW TEMPLATE or + SECTION.'));return;}const guide=GUIDANCE[s.type]||GUIDANCE.groove;el.append(textNode('div',PHASE_LABELS[s.type]+' / SUGGESTIONS','guide-title'),textNode('p',guide.aim,'guide-aim'));
  for(const t of TRACKS){const row=document.createElement('div');row.className='guide-row';row.append(textNode('b',t==='bass'?'303 / BASS':t.toUpperCase()),textNode('span',guide[t]));el.append(row);}const row=document.createElement('div');row.className='guide-row';row.append(textNode('b','FX / TRANSITION'),textNode('span',guide.fx));el.append(row,textNode('p',GENRE_NOTES[APP.state.song.genre]+' All lengths and instrument choices are editable.','guide-foot'));
}
function renderSong(){
  $('song-title').value=APP.state.song.title;$('song-genre').value=APP.state.song.genre;$('song-loop').checked=APP.state.song.loop;renderSongTotals();renderSongStrip();
  const s=selectedSection();for(const id of ['section-name','section-type','section-bars','section-kick','btn-section-left','btn-section-right','btn-section-duplicate','btn-section-remove','btn-fill-section','btn-song-preview'])$(id).disabled=!s;
  if(s){APP.runtime.song.selected=s.id;$('section-name').value=s.name;$('section-type').value=s.type;$('section-bars').value=s.bars;$('section-kick').value=s.kickId;$('place-start').max=s.bars;$('place-bars').max=s.bars;$('place-start').value=clamp(Number($('place-start').value)||1,1,s.bars);$('place-bars').value=clamp(Number($('place-bars').value)||s.bars,1,s.bars);}
  renderSongLanes();renderGuide();renderLibrary();renderLoopSources();syncDirectControls();
}
function addSection(){if(APP.state.song.sections.length>=64)return toast('64 SECTION LIMIT');stopForEdit();const s=C.newSection('groove',8);APP.state.song.sections.push(s);APP.runtime.song.selected=s.id;commit();}
function moveSection(delta){const s=selectedSection();if(!s)return;const list=APP.state.song.sections,i=list.indexOf(s),j=clamp(i+delta,0,list.length-1);stopForEdit();list.splice(i,1);list.splice(j,0,s);commit();}
function updateSelectedBlock(){const s=selectedSection(),selected=APP.runtime.song.block;if(!s||!selected)return;const list=s.lanes[selected.track],block=list.find(b=>b.id===selected.id);if(!block)return;stopForEdit();s.lanes[selected.track]=list.filter(b=>b.id!==block.id);const{start,bars}=placementValues(s);C.placeClip(s,selected.track,block.clipId,start,bars);const placed=s.lanes[selected.track].find(b=>b.start===start);if(placed)placed.offset=block.offset||0;APP.runtime.song.block=null;commit(false);renderSongLanes();}
function demoSong(){
  stopForEdit();const g=$('song-genre').value||'acid';const base=AcidPresets.patternFromPreset(g==='dnb'?'DnB Roller':g==='dubstep'?'Dubstep Sub Wobble':g==='house'?'Acid House':'Hard Acid Techno');const params=clone(APP.state.params);params.syn={...params.syn,cutoff:48,res:76,env:63,decay:37,drive:28};params.fx={...params.fx,delay:20,verb:14};const clips={};
  for(const kind of ['intro','groove','build','break','drop']){
    const p=clonePattern(base);if(kind==='intro')for(let i=0;i<16;i++){p.bass[i].on=i%8===0;p.snare[i].on=false;p.clap[i].on=false;p.hat[i].on=i%4===2;}
    if(kind==='build'){for(let i=0;i<16;i++){p.bass[i].on=i%4===0;p.snare[i].on=i%2===0;p.snare[i].r=i>=12?2:1;p.clap[i].on=false;}}
    if(kind==='break'){for(let i=0;i<16;i++){for(const t of TRACKS.slice(1))p[t][i].on=false;p.bass[i].on=i%8===0;p.bass[i].len=4;p.bass[i].gate=100;}}
    if(kind==='drop'){p.kick[0].a=true;for(let i=0;i<16;i++)if(i%4===0)p.bass[i].a=true;}
    const cp=clone(params);if(kind==='intro'||kind==='break'){cp.syn.cutoff=25;cp.syn.res=58;}const clip={id:uid(),name:'DEMO '+kind.toUpperCase(),patterns:[p],params:cp,sampleRefs:{kick:null,snare:null,hat:null,clap:null},kickId:'original'};APP.state.clips.push(clip);clips[kind]=clip;
  }
  APP.state.song=C.newSong(g);APP.state.song.title='ACID-X / FIRST ARRANGEMENT';for(const s of APP.state.song.sections){let key=s.type==='intro'||s.type==='outro'?'intro':s.type==='build'||s.type==='rise'?'build':s.type==='break'?'break':s.type==='drop'||s.type==='peak'?'drop':'groove';for(const t of TRACKS)C.placeClip(s,t,clips[key].id,0,s.bars);if(s.type==='break')s.kickId='none';if(s.type==='drop')s.kickId='drop-B';}
  APP.runtime.song.selected=APP.state.song.sections[0].id;APP.runtime.song.clip=clips.groove.id;APP.state.kickBank.followSong=true;commit();toast('DEMO ARRANGEMENT CREATED. YOUR PATTERN BANK IS UNCHANGED.');
}
function wireSong(){
  setOptions($('song-genre'),['acid','techno'],['acid','techno'].includes(APP.state.song?.genre)?APP.state.song.genre:'acid');setOptions($('section-type'),PHASES.map(p=>[p,PHASE_LABELS[p]]));setOptions($('section-kick'),[['none','NO KICK'],['original','ORIGINAL KIT'],...KICK_PRESETS.map(k=>[k.id,k.role.toUpperCase()+' '+k.letter+' / '+k.name])]);
  $('song-title').addEventListener('input',()=>{APP.state.song.title=$('song-title').value;saveStateDebounced();pushHistoryDebounced();});$('song-genre').addEventListener('change',()=>{APP.state.song.genre=$('song-genre').value;renderGuide();commit(false);});$('song-loop').addEventListener('change',()=>{APP.state.song.loop=$('song-loop').checked;commit(false);});
  $('btn-song-template').onclick=()=>confirmAction('REPLACE SONG STRUCTURE','Replace the section layout with this genre template? Captured loops and the pattern bank stay intact.',()=>{stopForEdit();APP.state.song=C.newSong($('song-genre').value);APP.runtime.song.selected=APP.state.song.sections[0]?.id;APP.runtime.song.block=null;commit();});
  $('btn-song-add').onclick=run(addSection);$('btn-song-demo').onclick=()=>{if(APP.state.clips.length>122)return toast('Remove some captured loops before creating the demo.');const used=APP.state.song.sections.some(s=>TRACKS.some(t=>s.lanes[t].length));if(used)confirmAction('LOAD DEMO ARRANGEMENT','Replace the song layout with the demo? Your pattern bank and captured loops stay intact.',demoSong);else demoSong();};
  $('btn-song-play').onclick=run(()=>APP.runtime.isPlaying&&APP.runtime.mode==='song'?stopTransport():startTransport('song'));
  $('btn-song-preview').onclick=run(()=>startTransport('song',selectedSection()?.id));$('btn-capture-pattern').onclick=run(()=>captureClip());$('btn-capture-chain').onclick=run(()=>captureClip(true));
  $('section-name').addEventListener('change',()=>{const s=selectedSection();if(!s)return;s.name=$('section-name').value;commit(false);renderSongStrip();});
  $('section-type').addEventListener('change',()=>{const s=selectedSection();if(!s)return;s.type=$('section-type').value;commit(false);renderGuide();});
  $('section-bars').addEventListener('change',()=>{const s=selectedSection();if(!s)return;stopForEdit();C.resizeSection(s,Number($('section-bars').value));commit();});
  $('section-kick').addEventListener('change',()=>{const s=selectedSection();if(!s)return;s.kickId=$('section-kick').value;commit(false);renderSongStrip();});
  $('btn-section-left').onclick=()=>moveSection(-1);$('btn-section-right').onclick=()=>moveSection(1);
  $('btn-section-duplicate').onclick=()=>{const s=selectedSection();if(!s)return;if(APP.state.song.sections.length>=64)return toast('64 SECTION LIMIT');stopForEdit();const copy=clone(s);copy.id=uid();copy.name=(s.name+' II').slice(0,40);for(const t of TRACKS)for(const b of copy.lanes[t])b.id=uid();APP.state.song.sections.splice(APP.state.song.sections.indexOf(s)+1,0,copy);APP.runtime.song.selected=copy.id;commit();};
  $('btn-section-remove').onclick=()=>{const s=selectedSection();if(!s)return;confirmAction('DELETE SECTION','Remove '+s.name+' and its placements from the song?',()=>{stopForEdit();APP.state.song.sections=APP.state.song.sections.filter(x=>x.id!==s.id);APP.runtime.song.selected=APP.state.song.sections[0]?.id||null;commit();});};
  $('btn-fill-section').onclick=()=>{const s=selectedSection();if(!s)return;if(!APP.state.clips.some(c=>c.id===APP.runtime.song.clip))return toast('SELECT A CAPTURED LOOP FIRST');stopForEdit();const{start,bars}=placementValues(s);for(const t of TRACKS)C.placeClip(s,t,APP.runtime.song.clip,start,bars);commit(false);renderSongLanes();};
  $('btn-remove-block').onclick=()=>{const s=selectedSection(),b=APP.runtime.song.block;if(!s||!b)return;stopForEdit();s.lanes[b.track]=s.lanes[b.track].filter(x=>x.id!==b.id);APP.runtime.song.block=null;commit(false);renderSongLanes();};
  $('place-start').addEventListener('change',updateSelectedBlock);$('place-bars').addEventListener('change',updateSelectedBlock);
}


/* TRACE PERF-01 / SRC: supplied macros/Quick FX/XY/Scenes/Morph.
 * IMPL: sample-buffer roll replaces the former gain pulse; latch persists until
 * released, pointercancel is handled, and macro changes use the audio clock. */
'use strict';
/* TRACE GRID-UI-02 / SRC: user feedback; MDN setPointerCapture and process docs.
 * IMPL: effect pads perform on press; short taps last four beats. A sustained
 * press extends the effect until release. Pointer cancellation always releases.
 */
const GRID={active:false,pending:false,start:0,length:0,phase:0,map:[0,.25,0,.25],token:0,pointer:null,preset:'repeat',pressedAt:0,holdTimer:null};
const GRID_PRESETS={repeat:[0,1,0,1],reverse:[3,2,1,0],bounce:[2,2,3,3],stutter:Array(16).fill(3)};
const GRID_LABELS={repeat:['REPEAT','1 2 1 2'],reverse:['REORDER','4 3 2 1'],bounce:['BOUNCE','3 3 4 4'],stutter:['STUTTER','4 · 4 · 4 · 4']};
function beatMap(beats){return beats.map(b=>b/4);}
function gridClock(){
  if(!engine.ctx)return null;
  const r=APP.runtime,base=secondsPer16th(),now=engine.ctx.currentTime;
  const since=r.isPlaying?r.sched.originTime:engine.deck.isPlaying?engine.deck.anchor:null;
  if(since===null)return null;
  const origin=r.isPlaying?r.sched.nextNoteTime-r.sched.tick*base:engine.deck.anchor;
  return {now,base,bar:base*16,since:Math.max(since,r.gridResetTime||0),origin};
}
function gridAvailable(){const c=gridClock();return !!c&&c.now-c.since>=c.bar+.04;}
function onGridMessage(data){
  if(data.type==='started'){GRID.active=true;GRID.pending=false;GRID.start=data.frame;GRID.length=data.length;GRID.phase=data.phase||0;}
  else if(data.type==='stopped'){GRID.active=false;GRID.pending=false;}
  else if(data.type==='warming'){GRID.active=false;GRID.pending=false;toast('The four-beat buffer is filling. Try on the next bar.');}
  updateGridState();
}
function updateGridState(){
  const available=gridAvailable();
  for(const b of document.querySelectorAll('[data-grid-pad]')){
    b.disabled=!(available||GRID.active||GRID.pending);
    const chosen=b.dataset.gridPad===GRID.preset&&(GRID.active||GRID.pending);
    b.classList.toggle('active',chosen&&GRID.active);b.classList.toggle('queued',chosen&&GRID.pending);
    b.setAttribute('aria-pressed',String(chosen));
  }
  const release=$('btn-grid-release');if(release){release.disabled=!GRID.active&&!GRID.pending;release.hidden=!GRID.active&&!GRID.pending;}
  const el=$('grid-status');if(!el)return;
  if(GRID.active)el.textContent='RESEQUENCING · song keeps moving';
  else if(GRID.pending)el.textContent='Starting on the next sixteenth…';
  else if(available)el.textContent='Tap: four beats. Hold: until release.';
  else {const c=gridClock();el.textContent=c?'Buffering '+Math.min(4,Math.max(0,Math.floor((c.now-c.since)/(c.base*4))))+' / 4 beats…':'Press Play to use Beat Grid.';}
  if($('grid-backend'))$('grid-backend').textContent=engine.backend;
}
function renderGridEditor(){
  const el=$('grid-cells');if(!el)return;el.replaceChildren();const fine=GRID.map.length>4;el.classList.toggle('fine',fine);
  if(!fine){const labels=GRID.map.length===4?GRID.map.map(x=>Math.floor(x*4)+1):[4,4,4,4];
    for(let i=0;i<4;i++){const beat=textNode('div',String(labels[i]),'grid-cell');beat.setAttribute('aria-label','Output beat '+(i+1)+': source '+labels[i]);el.append(beat);}return;}
  for(let i=0;i<16;i++){const slot=Math.floor(i*GRID.map.length/16),src=GRID.map[slot],beat=Math.floor(src*4+1e-6)+1,r=GRID.rates?.[slot]??1,g=GRID.gains?.[slot]??1;
    const c=textNode('div',(r<0?'←':'')+beat+(Math.abs(r)>1.01?'↑':Math.abs(r)<.99?'↓':''),'grid-cell gb'+beat);c.style.opacity=String(.3+.7*Math.min(1,g));
    c.setAttribute('aria-label','Output sixteenth '+(i+1)+': beat '+beat+(r<0?', reversed':'')+(Math.abs(r)<.99?', slowed':Math.abs(r)>1.01?', pitched up':''));el.append(c);}
}
async function fireBeatGrid(options={}){
  const token=++GRID.token;await ensureAudio();if(GRID.token!==token)return;
  const c=gridClock();if(!c||!gridAvailable()){updateGridState();return;}
  const sr=engine.ctx.sampleRate,lead=engine.backend==='AudioWorklet'?.014:.035;
  const at=options.time??(c.origin+Math.ceil((c.now+lead-c.origin)/c.base)*c.base);
  const end=c.origin+Math.floor((at-c.origin+.00001)/c.bar)*c.bar;
  const length=Math.round(c.bar*sr),map=options.map||GRID.map;
  GRID.pending=true;
  if(options.rollDiv){GRID.map=Array.from({length:options.rollDiv},()=>.75);GRID.rates=GRID.gains=null;}
  else GRID.map=map;
  if(GRID.active&&!options.recapture){
    engine.gridCommand({type:'map',at:Math.round(at*sr),map:GRID.map,rates:GRID.rates||null,gains:GRID.gains||null});GRID.pending=false;
  }else{
    GRID.start=Math.round(at*sr);GRID.length=length;GRID.phase=Math.round((at-end)*sr);
    engine.gridCommand({type:'start',at:GRID.start,length,captureEnd:Math.round(end*sr),phase:GRID.phase,map:GRID.map,rates:GRID.rates||null,gains:GRID.gains||null,duration:options.duration==='hold'?undefined:length});
  }
  renderGridEditor();updateGridState();
}
function releaseGrid(){
  clearTimeout(GRID.holdTimer);GRID.token++;GRID.pointer=null;GRID.pending=false;GRID.active=false;
  if(engine.ctx)engine.gridCommand?.({type:'stop',at:Math.round(engine.ctx.currentTime*engine.ctx.sampleRate)});
  updateGridState();
}
/* TRACE GRID-VARY-01: each pad is a family, not a fixed order. A tap builds a fresh four-beat map in
 * 32nd-note slots (repeats, shuffles, reversed chunks, half-time/tape slowdowns, rolls with pitch rise and
 * accents). Holding evolves it every bar and pushes intensity up (shorter windows, faster rolls).
 * VARY off restores the classic fixed maps exactly. */
const GRIDV={vary:(()=>{try{return localStorage.getItem('acidx.gridVary')!=='0';}catch{return true;}})(),sig:'',lvl:0,nextAt:-1};
const GRID_VLABELS={repeat:['REPEAT','loops a piece'],reverse:['REORDER','shuffles · flips'],bounce:['BOUNCE','doubles · half-time'],stutter:['STUTTER','rolls · risers']};
function gRand(a){return a[Math.floor(Math.random()*a.length)];}
function gChance(p){return Math.random()<p;}
function gShuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function gTake(segs,n){const out=[];let t=0;for(const s of segs){if(t>=n)break;const k=Math.min(s.n,n-t);out.push({...s,n:k});t+=k;}return out;}
function gridExpand(segs){
  const map=[],rates=[],gains=[];
  for(const s of segs){const r=Math.abs(s.rate||1),g0=s.gain??1,g1=s.gainEnd??g0;
    for(let k=0;k<s.n;k++){const start=s.rev?s.src+s.n*r-k*r-.002:s.src+k*r;map.push((((start%32)+32)%32)/32);rates.push(s.rev?-r:r);gains.push(s.n>1?g0+(g1-g0)*k/(s.n-1):g0);}}
  while(map.length<32){map.push(map.length/32);rates.push(1);gains.push(1);}
  return {map:map.slice(0,32),rates:rates.slice(0,32),gains:gains.slice(0,32)};
}
const GRID_GEN={
  repeat(lv){
    const w=lv===0?gRand([16,8,8,4]):lv===1?gRand([8,4]):lv===2?gRand([4,2]):2,valid=[0,0,16,8,24,4,12,20,28,2,6].filter(s=>s+w<=32&&s%Math.min(w,8)===0);
    const a=gRand(valid);let segs=[];for(let t=0;t<32;t+=w)segs.push({n:w,src:a});
    if(segs.length>1&&gChance(.35)){const b=gRand(valid.filter(s=>s!==a));if(b!=null)segs[segs.length-(gChance(.5)?1:2)]={n:w,src:b};}
    if(segs.length>1&&gChance(.2))segs[segs.length-1].rev=true;
    if(gChance(lv>=2?.6:.4)){segs=gTake(segs,24);const f=gRand(['16ths','8th','gate','up']);
      if(f==='16ths')for(let i=0;i<4;i++)segs.push({n:2,src:a+Math.max(0,w-2)});
      else if(f==='8th')segs.push({n:4,src:a},{n:4,src:a});
      else if(f==='gate')for(let i=0;i<4;i++)segs.push({n:2,src:a,gain:i%2?.15:1});
      else for(let i=0;i<4;i++)segs.push({n:2,src:a,rate:Math.pow(2,(i+1)*2/12)});}
    return segs;
  },
  reverse(lv){
    const c=lv===0?gRand([8,8,4]):lv<3?gRand([4,4,8]):gRand([4,2]),cnt=32/c;let idx=[...Array(cnt).keys()];
    for(let t=0;t<8;t++){const keep=gChance(.7);const rest=gShuffle(idx.slice(keep?1:0));idx=keep?[0,...rest]:rest;if(idx.some((v,i)=>v!==i))break;}
    if(idx.every((v,i)=>v===i))idx.reverse();
    const segs=idx.map(i=>({n:c,src:i*c}));
    if(gChance(lv>0?.55:.35)){const j=1+Math.floor(Math.random()*(cnt-1));segs[j].rev=true;}
    if(gChance(.2)){const j=1+Math.floor(Math.random()*(cnt-1));segs[j]={...segs[j-1],rev:false};}
    return segs;
  },
  bounce(lv){
    const mode=gRand(lv>=2?['half','half','tape','double8','double']:['double','double','double','double8','half','tape']);
    if(mode==='double'){const [a,b]=gRand([[2,3],[2,3],[0,1],[0,2],[1,3],[0,0],[2,2],[3,3],[1,2],[0,3],[3,2]]),fa=gChance(.25),fb=gChance(.25);return [{n:8,src:a*8},{n:8,src:a*8,rev:fa},{n:8,src:b*8},{n:8,src:b*8,rev:fb}];}
    if(mode==='double8'){const s0=gRand([0,16,8]),flip=gChance(.3);const segs=[];for(let e=0;e<4;e++)segs.push({n:4,src:s0+e*4},{n:4,src:s0+e*4,rev:flip&&e%2===1});return segs;}
    if(mode==='half'){const v=gRand(['all','second','first']);if(v==='all')return [{n:32,src:gRand([0,8,16]),rate:.5}];if(v==='second')return [{n:16,src:0},{n:16,src:gRand([16,8,24]),rate:.5}];return [{n:16,src:gRand([0,16]),rate:.5},{n:16,src:16}];}
    const t0=gRand([0,8]),g=gRand([.15,.3]);return [{n:8,src:t0},{n:8,src:t0+8,rate:.75},{n:8,src:t0+14,rate:.5},{n:8,src:t0+18,rate:.25,gain:.9,gainEnd:g}];
  },
  stutter(lv){
    const src=lv===0?gRand([24,24,16,0,28]):gRand([24,0,16,28,12]);
    const divs=lv===0?gRand([[2,2,2,2],[4,4,2,2],[4,2,2,1],[2,2,2,1]]):lv===1?gRand([[4,2,2,1],[2,2,1,1],[4,4,2,1]]):lv===2?gRand([[2,2,1,1],[2,1,1,1]]):[1,1,1,1];
    const rise=gChance(lv>=1?.6:.3),cresc=gChance(.5),gate=!cresc&&gChance(.2),semis=[0,1,2,4].map(s=>s*(lv>=2?2:1));
    const segs=[];divs.forEach((d,b)=>{const r=rise?Math.pow(2,semis[b]/12):1;for(let k=0;k<8/d;k++)segs.push({n:d,src,rate:r,gain:gate?(k%2?.2:1):cresc?[.55,.7,.85,1][b]:1});});
    return segs;
  }
};
function gridChoose(key,lv=0){
  GRID.preset=key;
  if(!GRIDV.vary){GRID.map=beatMap(GRID_PRESETS[key]);GRID.rates=GRID.gains=null;return;}
  let out,sig,tries=0;
  do{out=gridExpand(GRID_GEN[key](lv));sig=key+out.map.map((m,i)=>Math.round(m*32)+':'+out.rates[i].toFixed(2)+':'+out.gains[i].toFixed(2)).join(',');}while(sig===GRIDV.sig&&++tries<8);
  GRIDV.sig=sig;GRID.map=out.map;GRID.rates=out.rates.every(r=>r===1)?null:out.rates;GRID.gains=out.gains.every(g=>g===1)?null:out.gains;
}
function gridEvolveTick(){
  if(!GRIDV.vary||!GRID.active||GRID.pointer===null||performance.now()-GRID.pressedAt<220||!engine.ctx||!GRID.length)return;
  const sr=engine.ctx.sampleRate,now=engine.ctx.currentTime*sr,base=GRID.start-GRID.phase,L=GRID.length;
  const at=base+(Math.floor((now-base)/L)+1)*L;if(at===GRIDV.nextAt||at-now>.3*sr)return;
  GRIDV.nextAt=at;GRIDV.lvl=Math.min(3,GRIDV.lvl+1);gridChoose(GRID.preset,GRIDV.lvl);
  engine.gridCommand?.({type:'map',at:Math.round(at),map:GRID.map,rates:GRID.rates||null,gains:GRID.gains||null});
  setTimeout(renderGridEditor,Math.max(0,(at-now)/sr*1000));
}
function gridLabelSync(){
  document.querySelectorAll('[data-grid-pad]').forEach(p=>{const L=(GRIDV.vary?GRID_VLABELS:GRID_LABELS)[p.dataset.gridPad];const s=p.querySelector('strong'),sp=p.querySelector('span');if(s)s.textContent=L[0];if(sp)sp.textContent=L[1];});
  document.querySelectorAll('[data-grid-vary]').forEach(b=>{b.classList.toggle('active',GRIDV.vary);b.setAttribute('aria-pressed',String(GRIDV.vary));b.textContent=GRIDV.vary?'VARY ON':'VARY OFF';});
}
function gridVaryToggle(){GRIDV.vary=!GRIDV.vary;GRIDV.sig='';try{localStorage.setItem('acidx.gridVary',GRIDV.vary?'1':'0');}catch{}gridLabelSync();toast(GRIDV.vary?'BEAT GRID VARIES EVERY TAP':'BEAT GRID: CLASSIC FIXED PATTERNS');}
function gridPadEvents(pad,key){
  pad.dataset.gridPad=key;
  const down=run(async e=>{
    if(e.button!==undefined&&e.button!==0)return;e.preventDefault();
    if(GRID.pointer!==null)return;
    GRID.pointer=e.pointerId??'keyboard';GRID.pressedAt=performance.now();
    if(e.pointerId!==undefined)pad.setPointerCapture(e.pointerId);
    GRIDV.lvl=0;GRIDV.nextAt=-1;gridChoose(key,0);
    // Fresh taps replace an existing one-shot with a new complete four-beat pass.
    const priorActive=GRID.active;
    if(priorActive)releaseGrid();
    GRID.pointer=e.pointerId??'keyboard';GRID.pressedAt=performance.now();
    await fireBeatGrid({duration:'one',recapture:true});
    if(GRID.pointer!==null){GRID.holdTimer=setTimeout(()=>{if(GRID.pointer!==null)engine.gridCommand?.({type:'sustain'});},220);}
  });
  const up=e=>{
    if(GRID.pointer!==e.pointerId&&GRID.pointer!=='keyboard')return;
    const held=performance.now()-GRID.pressedAt;clearTimeout(GRID.holdTimer);GRID.pointer=null;
    if(e.type==='pointercancel'||held>=220)releaseGrid();
  };
  pad.addEventListener('pointerdown',down);pad.addEventListener('pointerup',up);
  pad.addEventListener('pointercancel',()=>releaseGrid());
  pad.addEventListener('lostpointercapture',()=>{if(GRID.pointer!==null)releaseGrid();});
  pad.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.stopPropagation();down(e);}});
  pad.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();e.stopPropagation();up(e);}});
  pad.addEventListener('contextmenu',e=>e.preventDefault());
  // Assistive activation (no preceding pointer/key events).
  pad.addEventListener('click',run(e=>{if(e.detail===0&&GRID.pointer===null&&!GRID.active&&!GRID.pending){gridChoose(key,0);return fireBeatGrid({duration:'one'});}}));
}
function wireBeatGrid(){
  const container=$('grid-presets');container.replaceChildren();
  for(const key of Object.keys(GRID_PRESETS)){
    const pad=document.createElement('button');pad.type='button';pad.className='beat-effect-pad';
    pad.append(textNode('strong',GRID_LABELS[key][0]),textNode('span',GRID_LABELS[key][1]));
    pad.setAttribute('aria-label',GRID_LABELS[key][0]+' four beats');
    gridPadEvents(pad,key);container.append(pad);
  }
  const vb=button('VARY ON',gridVaryToggle,'mini');vb.id='btn-grid-vary';vb.dataset.gridVary='1';vb.title='On: every tap builds a new variation and holding evolves it each bar. Off: the classic fixed patterns.';
  $('btn-grid-release').before(vb);
  $('btn-grid-release').onclick=releaseGrid;
  window.addEventListener('blur',()=>releaseGrid());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseGrid();});
  gridLabelSync();renderGridEditor();updateGridState();setInterval(updateGridState,100);setInterval(gridEvolveTick,40);
}

function renderKickBanks(){
  let active=APP.state.kickBank.active;if(APP.runtime.isPlaying&&APP.runtime.mode==='song'&&APP.state.kickBank.followSong&&APP.runtime.song.position)active=APP.runtime.song.position.section.kickId;
  document.querySelectorAll('[data-kbid]').forEach(b=>{b.classList.toggle('active',b.dataset.kbid===active);b.classList.toggle('queued',APP.runtime.pendingKick===b.dataset.kbid);});
  if(typeof syncFadersFromState==='function')syncFadersFromState();
}
function kickBankTap(id){const kb=APP.state.kickBank,k=kb.patches.find(x=>x.id===id);APP.runtime.bankAuditionId=id;
  if(APP.runtime.isPlaying){APP.runtime.pendingKick=id;if(APP.runtime.mode==='song')kb.followSong=false;toast(id.toUpperCase()+' QUEUED FOR NEXT BEAT');}
  else{kb.active=id;run(auditionKick)();toast(k?id.toUpperCase()+' · '+k.desc:'ORIGINAL · THE KICK PICKED ABOVE',2400);}commit(false);renderKickBanks();}
function kickBankReset(){const id=APP.runtime.bankAuditionId||APP.state.kickBank.active;if(id==='original'){APP.state.sampleRefs.kick=null;APP.state.samplesMeta.kick=null;commit();return;}
  const i=APP.state.kickBank.patches.findIndex(k=>k.id===id);if(i<0)return;APP.state.kickBank.patches[i]={...KICK_PRESETS[i],sampleId:null};commit(false);renderKickBanks();toast('SYNTH PATCH RESTORED');}
async function auditionKick(){await ensureAudio();const id=APP.runtime.bankAuditionId||APP.state.kickBank.active;engine.triggerDrum('kick',{...createEmptyStep(),on:true},engine.ctx.currentTime+.01,APP.state.params.drm,secondsPer16th(),id);}
function wireKickBanks(){renderKickBanks();
  $('file-kick-bank')?.addEventListener('change',run(async e=>{const f=e.target.files[0];if(!f)return;const id=APP.runtime.bankAuditionId;const a=await addAudioFile(f,'sample');const k=APP.state.kickBank.patches.find(k=>k.id===id);if(k)k.sampleId=a.id;e.target.value='';commit(false);renderKickBanks();toast('SAMPLE ASSIGNED TO '+id.toUpperCase());}));}
/* TRACE MOVES-01: phrase moves. Each pad is a move that knows where the phrase is and plays itself a different way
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
function setMacroActive(name,time){APP.runtime.macro.active=name;engine.setMacro(name,time);if(APP.runtime.mode==='jam'&&(name==='BUILD'||name==='DROP')){const role=name==='BUILD'?'build':'drop';const last=APP.state.kickBank.patches.find(k=>k.id===APP.runtime.bankAuditionId&&k.role===role);APP.state.kickBank.active=last?.id||role+'-A';renderKickBanks();}document.querySelectorAll('[data-macro]').forEach(b=>{b.classList.toggle('active',b.dataset.macro===name);b.classList.remove('queued');});}
function toggleMacro(name){if(MACROS.includes(name))return moveTap(name);const next=APP.runtime.macro.active===name?null:name;if(APP.runtime.macroSync&&APP.runtime.isPlaying){APP.runtime.pendingMacro=next;document.querySelectorAll('[data-macro]').forEach(b=>b.classList.toggle('queued',b.dataset.macro===next));}else setMacroActive(next);}
function wireMacros(){for(const name of MACROS){const b=button(name,()=>toggleMacro(name),'macro');b.dataset.macro=name;b.id='macro-'+name.toLowerCase();$('macro-grid').append(b);}$('btn-macro-sync').onclick=moveAutoToggle;}
const _qfxLatch={1:false,2:false,3:false,4:false},_qfxActive={1:false,2:false,3:false,4:false};
function clearQuickFx(){for(let i=1;i<=4;i++){engine.qfxStop(i);_qfxActive[i]=false;$('qfx'+i+'-fire')?.classList.remove('active');}releaseGrid();}
async function beginQfx(slot){await ensureAudio();const type=$('qfx'+slot+'-type').value,div=Number($('qfx'+slot+'-div').value);if(type==='tapestop')return fireTapeStop(slot);if(type==='roll'||type==='slip'){for(let i=1;i<=4;i++)if(i!==slot&&['roll','slip'].includes($('qfx'+i+'-type').value)){_qfxActive[i]=false;$('qfx'+i+'-fire').classList.remove('active');}await fireBeatGrid({duration:'hold',rollDiv:div,quant:'now'});}else engine.qfxStart(slot,type,div);}
function stopQfx(slot){_qfxActive[slot]=false;$('qfx'+slot+'-fire').classList.remove('active');engine.qfxStop(slot);if(['roll','slip','tapestop'].includes($('qfx'+slot+'-type').value))releaseGrid();}
/* TRACE QFX-PUNCH-01: TAPE STOP. The grid player plays the bar it captured; from the pad press on, each 1/32 slot plays on from
 * where the last one ended at a falling speed (1 -> 0 over about 14 slots, a stepped tape-stop curve), then silence while held;
 * letting go hands the sound straight back. */
async function fireTapeStop(slot){const c=gridClock();if(!c||!gridAvailable())return;const N=32,lead=engine.backend==='AudioWorklet'?.014:.035,at=c.origin+Math.ceil((c.now+lead-c.origin)/c.base)*c.base;
  const k=Math.floor((((at-c.origin)%c.bar+c.bar)%c.bar)/c.bar*N)%N,map=[],rates=[],gains=[];let pos=k/N;
  for(let j=0;j<N;j++){const i=(k+j)%N,r=Math.max(0,Math.pow(Math.max(0,1-j/14),1.6));map[i]=((pos%1)+1)%1;rates[i]=Math.max(.001,r);gains[i]=r>.02?Math.min(1,.35+r):0;pos+=r/N;}
  for(let i=0;i<N;i++)if(map[i]===undefined){map[i]=i/N;rates[i]=1;gains[i]=0;}
  GRID.rates=rates;GRID.gains=gains;await fireBeatGrid({duration:'hold',map,quant:'now',time:at});
  // the map repeats every bar: once the stop has run its course, a silent map takes over for as long as the pad is held
  const sr=engine.ctx.sampleRate,stopAt=at+15*c.bar/N;engine.gridCommand({type:'map',at:Math.round(stopAt*sr),map:Array(N).fill(map[(k+14)%N]),rates:Array(N).fill(.001),gains:Array(N).fill(0)});}
function installQuickFx(){for(let i=1;i<=4;i++){const row=document.createElement('div');row.className='qfx-row';const type=document.createElement('select');type.id='qfx'+i+'-type';type.setAttribute('aria-label','Quick effect '+i);setOptions(type,['roll','tapestop','washout','crush','slip','gate','filter','reverb','delay','flange','phaser'],['roll','tapestop','washout','crush'][i-1]);const div=document.createElement('select');div.id='qfx'+i+'-div';div.setAttribute('aria-label','Effect division '+i);setOptions(div,[[4,'1/4'],[8,'1/8'],[16,'1/16'],[32,'1/32']],8);const latch=button('LTCH',()=>{_qfxLatch[i]=!_qfxLatch[i];latch.classList.toggle('active',_qfxLatch[i]);if(!_qfxLatch[i])stopQfx(i);},'mini');const fire=button('GO',null,'mini');fire.id='qfx'+i+'-fire';let pressed=0;
    fire.addEventListener('pointerdown',run(async e=>{e.preventDefault();fire.setPointerCapture(e.pointerId);if(_qfxLatch[i]&&_qfxActive[i]){stopQfx(i);return;}const request=++pressed;_qfxActive[i]=true;fire.classList.add('active');await beginQfx(i);if(request!==pressed||!_qfxActive[i])stopQfx(i);}));const up=()=>{if(!_qfxLatch[i]){pressed++;stopQfx(i);}};fire.addEventListener('pointerup',up);fire.addEventListener('pointercancel',up);type.addEventListener('change',()=>{stopQfx(i);clearQuickFx();});div.addEventListener('change',()=>stopQfx(i));row.append(type,div,latch,fire);$('qfx-slots').append(row);}
  $('btn-qfx-clear').onclick=clearQuickFx;$('btn-qfx-open').onclick=()=>{$('qfx-panel').hidden=!$('qfx-panel').hidden;};$('btn-qfx-close').onclick=()=>{$('qfx-panel').hidden=true;clearQuickFx();};}
const TILT={active:false,handler:null};
function applyXY(x,y){x=clamp(x,0,1);y=clamp(y,0,1);$('xy-pad-dot').style.left=x*100+'%';$('xy-pad-dot').style.top=y*100+'%';$('xy-read').textContent='X'+Math.round(x*100)+' Y'+Math.round(y*100);const p=APP.state.params,mode=$('xy-mode').value,n=engine.nodes,t=engine.ctx?.currentTime;
  {const y0=y;y=1-y0; // TRACE XY-UP-01: up = more (brighter / wetter), on the pad and on a joystick
  // TRACE XY-02: the pad was barely audible in the groove (corner to corner moved no band of the full mix more than 3 dB): KAOSS and
  // FILTER only moved the 303's cutoff (its change sits over 2 kHz, under the hats) and the 303's own sends. Now KAOSS and FILTER act
  // on the whole mix (the master filter ribbon, echo with feedback); ACID sweeps the 303 through the mids with its squelch.
  if(mode==='kaoss'){const lo=y<.45?(1-y/.45):0;engine.perfFilter?.(lo>0?-Math.round(12+lo*80):0,.9+x*5);engine.xyFilt=true;   // bottom half: the whole mix closes into a low-pass, X = its resonance
    p.syn.cutoff=15+y*80;p.syn.res=30+x*65;engine.updateParams();
    engine.fxHold('xy',{sendD:x*.85,fb:.25+x*.55,sendR:y>.5?(y-.5)*2*.7:0});}                                              // X = echo with more repeats, top half = space
  if(mode==='filter'){const f=Math.round((y-.5)*2*100);engine.perfFilter?.(Math.abs(f)<6?0:f,.7+x*9);engine.xyFilt=true;     // a DJ filter on the whole mix: down = low-pass, up = high-pass, X = resonance
    p.syn.res=20+x*70;engine.updateParams();}
  if(mode==='acid'){p.syn.cutoff=Math.round(4+y*92);p.syn.env=Math.round(35+y*55);p.syn.res=Math.round(45+x*50);p.syn.drive=Math.round(10+x*85);p.syn.accent=Math.round(55+x*40);engine.updateParams();if(engine.focus!=='bass'){engine.focus='bass';engine.xyFocus=true;engine.applyMixer?.();}}   // Y = cutoff + env mod, X = drive + reso + accent; the 303 comes forward (the other channels dip ~7 dB) while it's held
  if(mode==='break'&&engine.ctx){n.busDrum.gain.setTargetAtTime(.15+(1-y)*.65,t,.03);engine.fxHold('xy',{sendR:.1+y*.65,sendD:.1+x*.6});}}
  syncFadersFromState();saveStateDebounced();pushHistoryDebounced();
}
async function toggleTilt(){
  if(TILT.active){window.removeEventListener('deviceorientation',TILT.handler);TILT.active=false;$('btn-xy-tilt').classList.remove('active');$('tilt-status').textContent='FOUR-TOUCH CONTROL';return;}
  if(typeof DeviceOrientationEvent==='undefined')return toast('TILT NOT SUPPORTED');if(typeof DeviceOrientationEvent.requestPermission==='function'){const result=await DeviceOrientationEvent.requestPermission();if(result!=='granted')return toast('TILT PERMISSION DENIED');}
  let base=null;TILT.handler=e=>{if(e.gamma===null||e.beta===null)return;if(!base){base={g:e.gamma,b:e.beta};return;}applyXY(.5+(e.gamma-base.g)/60,.5+(e.beta-base.b)/60);};window.addEventListener('deviceorientation',TILT.handler);TILT.active=true;$('btn-xy-tilt').classList.add('active');$('tilt-status').textContent='TILT / CALIBRATED ON FIRST READING';
}
function installXYPad(){const pad=$('xy-pad'),touches=new Map();$('btn-xy-open').onclick=()=>{$('xy-pad-wrap').hidden=!$('xy-pad-wrap').hidden;};$('btn-xy-close').onclick=()=>{if(TILT.active)run(toggleTilt)();xyRelease();};$('btn-xy-tilt').onclick=run(toggleTilt);
  function apply(e){const touch=touches.get(e.pointerId);if(!touch)return;const r=pad.getBoundingClientRect(),x=clamp((e.clientX-r.left)/r.width,0,1),y=clamp((e.clientY-r.top)/r.height,0,1);if(touch.slot===1)applyXY(x,y);else{touch.dot.style.left=x*100+'%';touch.dot.style.top=y*100+'%';if(touch.slot===2){APP.state.params.syn.drive=x*100;APP.state.params.syn.lfoAmt=y*100;engine.updateParams();}if(touch.slot===3&&engine.ctx){engine.nodes.masterHPF.frequency.setTargetAtTime(20+x*1500,engine.ctx.currentTime,.03);engine.fxHold('xy3',{sendR:y*.85});}if(touch.slot===4){APP.state.params.syn.crush=x*100;APP.state.params.syn.chorus=y*100;engine.updateParams();}syncFadersFromState();saveStateDebounced();pushHistoryDebounced();}}
  pad.addEventListener('pointerdown',e=>{e.preventDefault();if(touches.size>=4)return;let slot=1;const used=new Set([...touches.values()].map(t=>t.slot));while(used.has(slot))slot++;const dot=slot===1?$('xy-pad-dot'):textNode('div','','xy-touch-dot t'+slot);if(slot!==1)pad.append(dot);touches.set(e.pointerId,{slot,dot});pad.setPointerCapture(e.pointerId);run(ensureAudio)();apply(e);});pad.addEventListener('pointermove',e=>{if(touches.has(e.pointerId)){e.preventDefault();apply(e);}});const end=e=>{const t=touches.get(e.pointerId);if(t&&t.slot!==1)t.dot.remove();touches.delete(e.pointerId);};pad.addEventListener('pointerup',end);pad.addEventListener('pointercancel',end);
}
const _morph={active:false,fromPat:null,toPat:null,barsElapsed:0,totalBars:4,slot:0};
function startMorph(){if(APP.runtime.mode==='song'&&APP.runtime.isPlaying)return toast('MORPH IS AVAILABLE IN JAM MODE');const target=Number($('morph-target-sel').value);if(target===APP.state.currentPattern)return toast('CHOOSE A DIFFERENT TARGET');Object.assign(_morph,{active:true,fromPat:clonePattern(APP.state.patterns[APP.state.currentPattern]),toPat:clonePattern(APP.state.patterns[target]),barsElapsed:0,totalBars:Number($('morph-bars-sel').value),slot:APP.state.currentPattern});$('btn-morph').classList.add('active');$('morph-label').textContent='0/'+_morph.totalBars;toast('MORPH ARMED; ADVANCES ON MUSICAL BARS');}
function tickMorph(){if(!_morph.active)return;_morph.barsElapsed++;const t=clamp(_morph.barsElapsed/_morph.totalBars,0,1),p=APP.state.patterns[_morph.slot];for(const track of TRACKS)for(let i=0;i<C.NS;i++){const from=_morph.fromPat[track][i],to=_morph.toPat[track][i];p[track][i]=clone(Math.random()<t?to:from);}p.stepCount=Math.round(_morph.fromPat.stepCount+(_morph.toPat.stepCount-_morph.fromPat.stepCount)*t);p.reso=t<.5?_morph.fromPat.reso:_morph.toPat.reso;$('morph-fill').style.width=t*100+'%';$('morph-label').textContent=_morph.barsElapsed+'/'+_morph.totalBars;if(t===1){APP.state.patterns[_morph.slot]=clonePattern(_morph.toPat);_morph.active=false;$('btn-morph').classList.remove('active');commit(false);}updateGridUI();}
function cancelMorph(){if(!_morph.active)return;APP.state.patterns[_morph.slot]=clonePattern(_morph.fromPat);_morph.active=false;$('btn-morph').classList.remove('active');$('morph-label').textContent='cancelled';$('morph-fill').style.width='0%';commit();}
let selectedScene=0;
function captureScene(name){return{name:name||'SCENE',ts:Date.now(),bpm:APP.state.bpm,currentPattern:APP.state.currentPattern,patterns:clone(APP.state.patterns),params:clone(APP.state.params),chain:clone(APP.state.chain),mutes:clone(APP.state.mutes),solos:clone(APP.state.solos),kickId:APP.state.kickBank.active};}
function applyScene(scene){if(!scene)return;stopForEdit();APP.state.bpm=scene.bpm;APP.state.currentPattern=scene.currentPattern;APP.state.patterns=scene.patterns.map(clonePattern);APP.state.params=C.cleanParams(scene.params);APP.state.chain=scene.chain?.length?clone(scene.chain):[scene.currentPattern];APP.state.chainIndex=0;Object.assign(APP.state.mutes,scene.mutes);Object.assign(APP.state.solos,scene.solos);APP.state.kickBank.active=scene.kickId||'original';APP.runtime.sched.patternTick=0;commit();}
function renderSceneGrid(){const el=$('scene-grid');el.replaceChildren();for(let i=0;i<8;i++){const cell=document.createElement('div');cell.className='scene-cell';const s=APP.state.scenes[i],b=document.createElement('button');b.className='scene-btn'+(s?' filled':'');b.textContent='S'+(i+1);b.title='Tap to load; hold to save.';const input=document.createElement('input');input.value=s?.name||'';input.placeholder='name';input.maxLength=24;input.setAttribute('aria-label','Scene '+(i+1)+' name');input.addEventListener('change',()=>{if(APP.state.scenes[i]){APP.state.scenes[i].name=input.value;commit(false);}});let timer=null,held=false;b.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();b.setPointerCapture(e.pointerId);selectedScene=i;held=false;b.classList.add('hold');timer=setTimeout(()=>{held=true;APP.state.scenes[i]=captureScene(input.value||'SCENE '+(i+1));commit(false);renderSceneGrid();toast('SCENE SAVED');},600);});b.addEventListener('pointerup',()=>{clearTimeout(timer);b.classList.remove('hold');if(!held){if(APP.state.scenes[i])applyScene(APP.state.scenes[i]);else toast('EMPTY SCENE; HOLD TO SAVE');}});b.addEventListener('pointercancel',()=>{clearTimeout(timer);b.classList.remove('hold');});b.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();selectedScene=i;applyScene(APP.state.scenes[i]);}});cell.append(b,input);el.append(cell);}}


/* TRACE INST-01 / SRC: supplied sample bin, deck, Euclidean/arp/poly, MIDI.
 * IMPL: asset persistence, sample-safe UI text, shared XY mapping, explicit MIDI opt-in. */
'use strict';
/* TRACE AUDIO-GUARD-01 (build 31): a file's length is read from its header BEFORE decoding (WAV and FLAC exactly, MP3 from its
 * first frame's bitrate, anything else at 96 kbps), and each use has its own cap: drum and pad samples 30 s, vocals 3 min,
 * DECK 12 min. It used to decode first and refuse after 30 min: a 64 MB MP3 could decode to over 1 GB of float32 first. */
function audioSecondsEstimate(buf){const u=new Uint8Array(buf),n=u.length,str=(o,l)=>String.fromCharCode(...u.subarray(o,o+l)),dv=new DataView(u.buffer,u.byteOffset,u.byteLength);
  try{if(n>44&&str(0,4)==='RIFF'&&str(8,4)==='WAVE'){let o=12,rate=0,ch=1,bits=16;while(o+8<=n){const id=str(o,4),len=dv.getUint32(o+4,true);if(id==='fmt '){ch=dv.getUint16(o+10,true);rate=dv.getUint32(o+12,true);bits=dv.getUint16(o+22,true);}if(id==='data'&&rate)return Math.min(len,n-o-8)/(rate*ch*bits/8);o+=8+len+(len&1);}}
    if(n>42&&str(0,4)==='fLaC'){const sr=(u[18]<<12)|(u[19]<<4)|(u[20]>>4),tot=((u[21]&15)*2**32)+((u[22]<<24)>>>0)+(u[23]<<16)+(u[24]<<8)+u[25];if(sr&&tot)return tot/sr;}
    let o=0;if(str(0,3)==='ID3')o=10+((u[6]&127)<<21|(u[7]&127)<<14|(u[8]&127)<<7|(u[9]&127));
    for(let i=o;i<Math.min(n-4,o+65536);i++)if(u[i]===255&&(u[i+1]&0xE0)===0xE0){const ver=(u[i+1]>>3)&3,lay=(u[i+1]>>1)&3,bi=u[i+2]>>4;if(lay===1&&bi>0&&bi<15){const T1=[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320],T2=[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];const kb=(ver===3?T1:T2)[bi];return (n-i)*8/(kb*1000);}}
  }catch{}return n*8/96000;}
/* TRACE MIC-TIDY-01 (build 31): a mic take (16-bit WAV) loses its leading silence (everything before the first 5 ms over -45 dBFS,
 * keeping 10 ms before it) and is normalized so its peak sits at -1 dBFS. Returns {bytes, trimmedMs, gainDb}. */
function micTidyWav(buf){const u=new Uint8Array(buf.buffer?buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength):buf),dv=new DataView(u.buffer),str=(o,l)=>String.fromCharCode(...u.subarray(o,o+l));
  if(u.length<44||str(0,4)!=='RIFF'||str(8,4)!=='WAVE')return {bytes:buf,trimmedMs:0,gainDb:0};
  let o=12,rate=48000,ch=1,bits=16,dOff=-1,dLen=0;while(o+8<=u.length){const id=str(o,4),len=dv.getUint32(o+4,true);if(id==='fmt '){ch=dv.getUint16(o+10,true);rate=dv.getUint32(o+12,true);bits=dv.getUint16(o+22,true);}if(id==='data'){dOff=o+8;dLen=Math.min(len,u.length-o-8);break;}o+=8+len+(len&1);}
  if(dOff<0||bits!==16)return {bytes:buf,trimmedMs:0,gainDb:0};
  const frames=Math.floor(dLen/(2*ch)),pcm=new Int16Array(u.buffer.slice(dOff,dOff+frames*2*ch)),win=Math.max(1,Math.round(rate*.005)),thr=32768*Math.pow(10,-45/20);
  let start=0;find:for(let f=0;f<frames;f+=win){let m=0;for(let k=f;k<Math.min(frames,f+win);k++)for(let c=0;c<ch;c++){const v=Math.abs(pcm[k*ch+c]);if(v>m)m=v;}if(m>thr){start=Math.max(0,f-Math.round(rate*.01));break find;}if(f+win>=frames)start=0;}
  let peak=0;for(let i=start*ch;i<pcm.length;i++){const v=Math.abs(pcm[i]);if(v>peak)peak=v;}
  const g=peak>0?Math.min(16,32767*Math.pow(10,-1/20)/peak):1,n=(frames-start)*ch,out=new Uint8Array(44+n*2),ov=new DataView(out.buffer);
  const w=(o,t)=>{for(let i=0;i<t.length;i++)out[o+i]=t.charCodeAt(i);};w(0,'RIFF');ov.setUint32(4,36+n*2,true);w(8,'WAVE');w(12,'fmt ');ov.setUint32(16,16,true);ov.setUint16(20,1,true);ov.setUint16(22,ch,true);ov.setUint32(24,rate,true);ov.setUint32(28,rate*ch*2,true);ov.setUint16(32,ch*2,true);ov.setUint16(34,16,true);w(36,'data');ov.setUint32(40,n*2,true);
  for(let i=0;i<n;i++)ov.setInt16(44+i*2,Math.max(-32768,Math.min(32767,Math.round(pcm[start*ch+i]*g))),true);
  return {bytes:out.buffer,trimmedMs:Math.round(start/rate*1000),gainDb:Math.round(20*Math.log10(g)*10)/10};}
const AUDIO_CAPS={sample:[30,'DRUM AND PAD SAMPLES UP TO 30 SECONDS'],vocal:[180,'VOCALS UP TO 3 MINUTES'],deck:[720,'DECK FILES UP TO 12 MINUTES']};
async function addAudioFile(file,use='deck'){
  if(file.size>64*1024*1024)throw new Error('Audio file exceeds 64 MB.');const id=uid(),bytes=await file.arrayBuffer(),cap=AUDIO_CAPS[use]||AUDIO_CAPS.deck,est=audioSecondsEstimate(bytes);
  if(est>cap[0]*1.08)throw new Error(cap[1]+' (THIS ONE IS ABOUT '+Math.round(est)+' S)');toast('DECODING '+file.name);const asset=await engine.addAsset(id,file.name,bytes,cap[0]);APP.runtime.ctx=engine.ctx;APP.runtime.nodes=engine.nodes;$('grid-backend').textContent=engine.backend;
  try{await dbWrite('assets',{id,name:file.name,bytes});}catch{toast('Audio loaded in memory; use SAVE JSON to keep it.',4500);}renderSampleBin();return asset;
}
function assignSampleToTrack(id,trackId){const a=engine.assets.get(id);if(!a)return;APP.state.sampleRefs[trackId]=id;APP.state.samplesMeta[trackId]={name:a.name,size:a.bytes.byteLength};APP.runtime.samples[trackId]=a.buffer;if(trackId==='kick'){APP.state.kickBank.active='original';APP.runtime.bankAuditionId='original';}commit();showMissingAssets();toast(trackId.toUpperCase()+' ASSIGNED');}
async function loadDrumSample(track,file){const asset=await addAudioFile(file,'sample');assignSampleToTrack(asset.id,track);}
function drawWaveform(canvas,buffer){if(!canvas||!buffer)return;const W=canvas.clientWidth,H=canvas.clientHeight;if(!W||!H)return;canvas.width=W;canvas.height=H;const g=canvas.getContext('2d'),a=buffer.getChannelData(0);g.fillStyle='#050505';g.fillRect(0,0,W,H);g.strokeStyle='#00afc9';g.beginPath();const step=Math.max(1,Math.ceil(a.length/W));for(let x=0;x<W;x++){let lo=0,hi=0;for(let i=x*step;i<Math.min((x+1)*step,a.length);i++){lo=Math.min(lo,a[i]);hi=Math.max(hi,a[i]);}g.moveTo(x,(1-hi*.9)*H/2);g.lineTo(x,(1-lo*.9)*H/2);}g.stroke();}
function renderSampleBin(){
  const el=$('sample-bin-list');el.replaceChildren();const list=[...engine.assets.values()];$('sample-bin-status').textContent=list.length+' loaded';if(!list.length){el.append(textNode('p','ADD your audio files, then preview and assign.','small-note'));return;}
  for(const a of list){const row=document.createElement('div');row.className='sample-row';const head=document.createElement('div');head.className='row-inline';head.append(button('▶',async()=>{await ensureAudio();engine.previewAsset(a.id);},'mini'),textNode('span',a.name,'sample-name'));const cv=document.createElement('canvas');cv.setAttribute('aria-label','Waveform '+a.name);row.append(head,cv);const actions=document.createElement('div');actions.className='sample-actions';for(const t of TRACK_CONFIG.filter(t=>t.type==='drum'))actions.append(button(t.label,()=>assignSampleToTrack(a.id,t.id),'mini'));actions.append(textNode('span',a.buffer?a.buffer.duration.toFixed(2)+'s':'on disk','small-note'));row.append(actions);el.append(row);requestAnimationFrame(()=>{if(a.buffer)drawWaveform(cv,a.buffer);});}
}
function analyzeBPM(buffer,fromSeconds=0){
  const sr=buffer.sampleRate,ch=buffer.getChannelData(0),start=clamp(Math.floor(fromSeconds*sr),0,ch.length-1),sliceLen=Math.min(ch.length-start,sr*10);if(sliceLen<sr*2)return null;
  const lp=new Float32Array(sliceLen);let prev=0,max=0;for(let i=0;i<sliceLen;i++){prev=prev*.95+ch[start+i]*.05;lp[i]=prev;max=Math.max(max,Math.abs(prev));}if(max<1e-5)return null;
  const peaks=[];for(let i=1;i<lp.length-1;i++){if(lp[i]>max*.6&&lp[i]>lp[i-1]&&lp[i]>lp[i+1]){peaks.push(i);i+=Math.floor(sr*.08);}}
  const bpms=[];for(let i=1;i<peaks.length;i++){let bpm=60*sr/(peaks[i]-peaks[i-1]);while(bpm<60)bpm*=2;while(bpm>200)bpm*=.5;if(bpm>=60&&bpm<=200)bpms.push(bpm);}if(!bpms.length)return null;bpms.sort((a,b)=>a-b);return Math.round(bpms[Math.floor(bpms.length/2)]);
}
function wireSamplesAndDeck(){
  for(const t of TRACK_CONFIG.filter(t=>t.type==='drum'))$(t.inputId).addEventListener('change',run(async e=>{const file=e.target.files[0];if(file)await loadDrumSample(t.id,file);e.target.value='';}));
  $('btn-sample-bin').onclick=()=>{$('mod-sample-bin').hidden=!$('mod-sample-bin').hidden;renderSampleBin();};$('btn-sample-add').onclick=()=>$('file-sample-bin').click();$('btn-sample-stop').onclick=()=>engine.stopPreview();
  $('file-sample-bin').addEventListener('change',run(async e=>{const failures=[];for(const f of Array.from(e.target.files)){try{await addAudioFile(f,'sample');}catch(err){failures.push(f.name+': '+err.message);}}e.target.value='';renderSampleBin();if(failures.length)throw new Error(failures.join('\n'));toast('SAMPLES ADDED');}));
  $('btn-deck-load').onclick=()=>$('file-deck').click();$('file-deck').addEventListener('change',run(async e=>{const file=e.target.files[0];if(!file)return;engine.stopDeck();const a=await addAudioFile(file);engine.deck.buffer=a.buffer;engine.deck.assetId=a.id;engine.deck.offset=0;$('deck-status').textContent=a.name;drawWaveform($('cv-deck'),a.buffer);e.target.value='';$('btn-deck-play').classList.remove('active');}));
  $('btn-deck-play').onclick=run(async()=>{await ensureAudio();if(!engine.deck.buffer)return toast('LOAD AN AUDIO FILE INTO THE DECK');if(engine.deck.isPlaying)engine.stopDeck();else engine.startDeck();$('btn-deck-play').classList.toggle('active',engine.deck.isPlaying);});
  $('btn-deck-rewind').onclick=()=>{const running=engine.deck.isPlaying;engine.stopDeck();engine.deck.offset=0;if(running)engine.startDeck();};
  $('btn-deck-bpm').onclick=()=>{const d=engine.deck;if(!d.buffer)return toast('NO DECK FILE');let from=engine.deckPosition();if(d.buffer.duration-from<2)from=0;const estimate=analyzeBPM(d.buffer,from);if(!estimate)return toast('NO STABLE BPM ESTIMATE');const adjusted=Math.round(estimate*APP.state.params.deck.speed/100);confirmAction('USE BPM ESTIMATE?',`Estimated source tempo: ${estimate} BPM. At the deck speed, use ${adjusted} BPM for the sequencer? Check by listening; this estimate can be half/double-time.`,()=>setBpm(adjusted));};
}
function buildEngineUI(){
  setOptions($('cond-type'),[['always','Always'],['every2','Every 2nd bar'],['every3','Every 3rd bar'],['every4','Every 4th bar'],['first','First bar only'],['not1st','Not first bar'],['rand25','25% chance'],['rand50','50% chance'],['rand75','75% chance']]);
  const ec=$('euclid-controls'),pc=$('poly-controls');ec.replaceChildren();pc.replaceChildren();
  for(const t of TRACK_CONFIG){const row=document.createElement('div');row.className='engine-row';row.append(textNode('span',t.label,'small-note'));const p=document.createElement('input'),s=document.createElement('input');for(const input of [p,s]){input.type='number';input.min=0;input.max=C.NS;}p.id='euclid-p-'+t.id;s.id='euclid-s-'+t.id;s.min=1;p.setAttribute('aria-label',t.label+' Euclidean pulses');s.setAttribute('aria-label',t.label+' Euclidean steps');const pl=textNode('label','PULSES'),sl=textNode('label','STEPS');pl.append(p);sl.append(s);const apply=button('SET',()=>{const pulses=C.integer(Number(p.value),0,C.NS,0),steps=C.integer(Number(s.value),1,C.NS,16),sequence=C.euclidean(pulses,steps),pat=APP.state.patterns[APP.state.currentPattern];APP.state.params.engine.euclid[t.id]={p:pulses,s:steps};for(let i=0;i<C.NS;i++){pat[t.id][i].on=i<steps&&sequence[i]===1;pat[t.id][i].rest=false;}pat.stepCount=steps;commit();toast('EUCLID '+t.label+' E('+pulses+','+steps+')');},'mini');row.append(pl,sl,apply);ec.append(row);
    const pr=document.createElement('div');pr.className='engine-row';const len=document.createElement('input');len.type='number';len.min=1;len.max=32;len.id='poly-len-'+t.id;len.setAttribute('aria-label',t.label+' independent cycle steps');const on=button('OFF',()=>{const eng=APP.state.params.engine;eng.poly[t.id]=eng.poly[t.id]?null:C.integer(Number(len.value),2,32,16);commit(false);syncEngineUI();},'mini');on.id='poly-toggle-'+t.id;pr.append(textNode('span',t.label,'small-note'),len,textNode('span','steps','small-note'),on);len.addEventListener('change',()=>{if(APP.state.params.engine.poly[t.id]){APP.state.params.engine.poly[t.id]=C.integer(Number(len.value),2,32,16);commit(false);}});pc.append(pr);
  }
  $('btn-cond-apply').onclick=()=>{currentStep().cond=$('cond-type').value;commit(false);updateGridUI();};$('btn-arp-toggle').onclick=()=>{APP.state.params.engine.arp.active=!APP.state.params.engine.arp.active;APP.runtime.arp.notes=[];commit(false);syncEngineUI();};
  $('btn-poly-toggle').onclick=()=>{const poly=APP.state.params.engine.poly,has=Object.values(poly).some(Boolean);for(const t of TRACKS)poly[t]=has?null:C.integer(Number($('poly-len-'+t).value),1,32,16);commit(false);syncEngineUI();};
  for(const param of ['mode','rate','octs','gate'])$('arp-'+param).addEventListener('change',()=>{APP.state.params.engine.arp[param]=param==='mode'?$('arp-'+param).value:Number($('arp-'+param).value);APP.runtime.arp.notes=[];commit(false);});
  setOptions($('scale-root'),['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'].map((n,i)=>[i,n]));setOptions($('scale-mode'),Object.keys(C.SCALE_INTERVALS));
  $('btn-scale-lock').onclick=()=>{APP.state.params.scale.lock=!APP.state.params.scale.lock;if(APP.state.params.scale.lock)snapPatternToScale();commit(false);syncEngineUI();updateGridUI();};for(const key of ['root','mode'])$('scale-'+key).addEventListener('change',()=>{APP.state.params.scale[key]=key==='root'?Number($('scale-'+key).value):$('scale-'+key).value;if(APP.state.params.scale.lock)snapPatternToScale();commit(false);updateGridUI();});syncEngineUI();
}
function snapPatternToScale(){for(const s of APP.state.patterns[APP.state.currentPattern].bass)if(s.on)s.n=C.snapToScale(s.n,APP.state.params.scale);}
function syncEngineUI(){const e=APP.state.params.engine;for(const t of TRACKS){if($('euclid-p-'+t))$('euclid-p-'+t).value=e.euclid[t].p;if($('euclid-s-'+t))$('euclid-s-'+t).value=e.euclid[t].s;if($('poly-len-'+t))$('poly-len-'+t).value=e.poly[t]||C.NS;const b=$('poly-toggle-'+t);if(b){b.textContent=e.poly[t]?'ON':'OFF';b.classList.toggle('active',!!e.poly[t]);}}$('btn-poly-toggle').classList.toggle('active',Object.values(e.poly).some(Boolean));$('btn-poly-toggle').textContent=Object.values(e.poly).some(Boolean)?'POLY ON':'POLY OFF';$('btn-arp-toggle').classList.toggle('active',e.arp.active);$('btn-arp-toggle').textContent=e.arp.active?'ARP ON':'ARP OFF';for(const k of ['mode','rate','octs','gate'])$('arp-'+k).value=e.arp[k];$('scale-root').value=APP.state.params.scale.root;$('scale-mode').value=APP.state.params.scale.mode;$('btn-scale-lock').textContent=APP.state.params.scale.lock?'LOCK ON':'OFF';$('btn-scale-lock').classList.toggle('active',APP.state.params.scale.lock);}
/* TRACE MIDI-01 / SRC: https://developer.mozilla.org/en-US/docs/Web/API/Navigator/requestMIDIAccess
 * IMPL: request non-sysex input on explicit CONNECT, map CCs, share global XY handler. */
const MIDI={access:null,learning:null,log:[]};
const MIDI_PARAM_OPTIONS=[['syn',null,'cutoff','CUT'],['syn',null,'res','RES'],['syn',null,'env','ENV'],['syn',null,'decay','DEC'],['syn',null,'drive','DRV'],['syn',null,'accent','ACC'],['syn',null,'lfoRate','LFO RATE'],['syn',null,'lfoAmt','LFO AMT'],['syn',null,'porta','PORTA'],['syn',null,'unison','UNISON'],['fx',null,'delay','DLY'],['fx',null,'verb','VRB'],['fx',null,'vol','VOLUME'],['xy',null,'x','XY X'],['xy',null,'y','XY Y'],['bpm',null,'bpm','BPM'],['drm','kick','tune','BD PITCH'],['drm','kick','decay','BD DEC'],['drm','snare','snap','SD SNAP'],['drm','hat','decay','CH DEC']].map(([cat,sub,param,label])=>({cat,sub,param,label}));
function midiDefaults(){return {74:MIDI_PARAM_OPTIONS[0],71:MIDI_PARAM_OPTIONS[1],73:MIDI_PARAM_OPTIONS[2],75:MIDI_PARAM_OPTIONS[3],70:MIDI_PARAM_OPTIONS[4],1:MIDI_PARAM_OPTIONS[13],2:MIDI_PARAM_OPTIONS[14],43:MIDI_PARAM_OPTIONS[0],44:MIDI_PARAM_OPTIONS[1]};}
async function setupMIDI(){if(!navigator.requestMIDIAccess){$('midi-status-text').textContent='WEB MIDI UNAVAILABLE IN THIS BROWSER';return;}try{MIDI.access=await navigator.requestMIDIAccess({sysex:false});const connect=()=>{const names=[];for(const input of MIDI.access.inputs.values()){if(input.state==='connected'){input.onmidimessage=handleMIDIMessage;names.push(input.name||'MIDI INPUT');}}$('midi-status-text').textContent=names.length?names.length+' INPUT(S) CONNECTED':'NO MIDI INPUTS';$('midi-device-list').textContent=names.join(' · ');};MIDI.access.onstatechange=connect;connect();}catch(e){$('midi-status-text').textContent='MIDI ACCESS NOT GRANTED';toast('MIDI: '+e.message,5000);}}
let midiXY={x:.5,y:.5};
function handleMIDIMessage(message){return midiIn(message);}
function handleMIDIMessageOld(message){const [status,d1,d2]=message.data||[],cmd=status&240;if(cmd===176){MIDI.log.unshift('CH'+((status&15)+1)+' CC'+d1+' = '+d2);MIDI.log=MIDI.log.slice(0,12);$('midi-sniffer-log').textContent=MIDI.log.join('\n');if(MIDI.learning){APP.state.midiMap[d1]={...MIDI.learning};MIDI.learning=null;renderMIDIMapRows();commit(false);toast('LEARNED CC'+d1);return;}const m=APP.state.midiMap[d1];if(!m)return;const allowed=MIDI_PARAM_OPTIONS.some(o=>o.cat===m.cat&&o.sub===m.sub&&o.param===m.param);if(!allowed)return;const v=d2/127*100;if(m.cat==='syn'){APP.state.params.syn[m.param]=v;engine.updateParams();}else if(m.cat==='fx'){APP.state.params.fx[m.param]=v;engine.updateParams();}else if(m.cat==='drm')APP.state.params.drm[m.sub][m.param]=v;else if(m.cat==='bpm')setBpm(60+d2*1.65);else if(m.cat==='xy'){midiXY[m.param]=d2/127;applyXY(midiXY.x,midiXY.y);}syncFadersFromState();saveStateDebounced();pushHistoryDebounced();}
  if(cmd===144&&d2>0){if(APP.runtime.stepMode.enabled){const semi=clamp(d1-36,-24,24);APP.state.stepOct=Math.floor(semi/12);run(setNoteForStep)((semi%12+12)%12);}else run(async()=>{await ensureAudio();engine.trigger303({...createEmptyStep(),on:true,n:clamp(d1-36,-24,24),a:d2>100},engine.ctx.currentTime+.01,APP.state.params.syn,secondsPer16th());})();}}
function renderMIDIMapRows(){const el=$('midi-map-rows');el.replaceChildren();APP.state.midiMap??=midiDefaults();for(const[cc,m]of Object.entries(APP.state.midiMap)){const row=document.createElement('div');row.className='midi-map-row';const sel=document.createElement('select');sel.setAttribute('aria-label','CC '+cc+' target');const ix=MIDI_PARAM_OPTIONS.findIndex(o=>o.cat===m.cat&&o.sub===m.sub&&o.param===m.param);setOptions(sel,MIDI_PARAM_OPTIONS.map((o,i)=>[i,o.label]),Math.max(0,ix));sel.addEventListener('change',()=>{APP.state.midiMap[cc]={...MIDI_PARAM_OPTIONS[Number(sel.value)]};commit(false);});const learn=button('LEARN',()=>{MIDI.learning={...MIDI_PARAM_OPTIONS[Number(sel.value)]};toast('MOVE A MIDI KNOB TO ASSIGN '+MIDI.learning.label);},'mini');row.append(textNode('span',cc,'small-note'),sel,learn,button('×',()=>{delete APP.state.midiMap[cc];commit(false);renderMIDIMapRows();},'mini warn'));el.append(row);}}
function wireMIDI(){APP.state.midiMap??=midiDefaults();renderMIDIMapRows();$('btn-midi-connect').onclick=()=>midiOpen();$('btn-midi-add').onclick=()=>{const cc=C.integer(Number($('new-midi-cc').value),0,127,0);APP.state.midiMap[cc]??={...MIDI_PARAM_OPTIONS[0]};commit(false);renderMIDIMapRows();};$('btn-midi-learn').onclick=()=>{MIDI.learning=null;toast('MIDI LEARN CANCELLED');};}


/* TRACE GEN-01 / SRC: supplied mutate functions, PHASE_MOVES, ARCS and Director.
 * IMPL: original genre/phase development retained; musical bars drive changes,
 * and automatic writers cannot mutate Song Builder's captured source clips. */
'use strict';
const COMPOSER={active:false,bar:0,section:0,arcBars:0,phase:'intro',genre:'acid',log:[]};
const PHASE_MOVES={intro:[['thin_out',8],['low_filter',6],['sparse_bass',5],['mute_drums',3],['hold',4]],build:[['open_filter',7],['add_step',8],['raise_res',5],['accent_push',4],['add_hat',5],['hold',2]],groove:[['mutate_light',6],['vary_accent',5],['slide_push',4],['swap_phrase',4],['hold',5],['add_step',3]],rise:[['open_filter',6],['raise_res',7],['add_step',5],['accent_push',6],['tension_up',5],['raise_drive',4]],peak:[['full_open',6],['squelch_hit',5],['mutate_hard',4],['accent_push',5],['raise_drive',4],['hold',3]],break:[['strip_down',9],['silence_drums',6],['low_filter',5],['mute_bass',3],['hold',4]],drop:[['full_open',7],['mutate_hard',6],['accent_push',5],['unmute_all',8],['raise_drive',4],['hold',2]],outro:[['close_filter',7],['thin_out',6],['lower_drive',4],['hold',5]]};
/* TRACE SCALE-DICE-01 (build 30): the key + dice pill (replaces SWING in the jam bar; top right of the JAM grid on the phone).
 * The key part opens the root / mode picker. The dice changes about 15-25 % of the TB line's sounding notes, slides and
 * accents, every new note in key (the picked key; with no key, the notes the line already uses). Holding the dice rolls a
 * whole fresh line in key and keeps the sound. Both go through UNDO. */
const NOTE_NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],MODE_SHORT={minor:'MIN',major:'MAJ',phrygian:'PHRYG',dorian:'DOR',pentatonic:'PENT',blues:'BLUES',whole:'WHOLE'};
function scaleLabel(){const sc=APP.state.params.scale;return sc.lock&&sc.mode!=='chromatic'?NOTE_NAMES[sc.root]+' '+(MODE_SHORT[sc.mode]||sc.mode.toUpperCase()):'KEY OFF';}
function diceLane(){const t=APP.runtime.editStep?.track;return t==='acid2'?'acid2':'bass';}
function riffPitchSet(lane){const sc=APP.state.params.scale,pc=n=>((n%12)+12)%12;
  if(sc.lock&&sc.mode!=='chromatic')return C.SCALE_INTERVALS[sc.mode].map(i=>(i+sc.root)%12);
  const used=[...new Set(lane.filter(s=>s.on&&!s.rest).map(s=>pc(s.n)))];return used.length>=3?used:C.SCALE_INTERVALS.minor.map(i=>(i+sc.root)%12);}
function nearestIn(n,set){const pc=x=>((x%12)+12)%12;for(let d=0;d<12;d++)for(const c of [n-d,n+d])if(set.includes(pc(c)))return c;return n;}
function stepInSet(n,dir,set,k){const pc=x=>((x%12)+12)%12;let x=n;for(let i=0;i<k;i++){x+=dir;let g=0;while(!set.includes(pc(x))&&g++<12)x+=dir;}return x;}
function setScale(root,mode){const sc=APP.state.params.scale;if(root!=null)sc.root=clamp(root,0,11);if(mode)sc.mode=mode;sc.lock=sc.mode!=='chromatic';
  if(sc.lock){const p=APP.state.patterns[APP.state.currentPattern];for(const t of ['bass','acid2'])for(const st of p[t]||[])if(st.on)st.n=C.snapToScale(st.n,sc);delete p.tbSig;delete p.tbSig2;}commit(false);}
function scaleOff(){APP.state.params.scale.lock=false;commit(false);}
function mutateRiff(){
  const t=diceLane(),p=APP.state.patterns[APP.state.currentPattern],lane=p[t],len=Math.min(C.NS,APP.state.params.engine.poly[t]||patStepCount(p)),act=[];
  for(let i=0;i<len;i++)if(lane[i].on&&!lane[i].rest)act.push(i);
  if(!act.length)return newRiff();
  const set=riffPitchSet(lane),k=Math.max(1,Math.round(act.length*(.15+Math.random()*.1))),pick=act.slice().sort(()=>Math.random()-.5).slice(0,k);
  for(const i of pick){const st=lane[i],r=Math.random();
    if(r<.55){const dir=Math.random()<.5?-1:1;let n=Math.random()<.18?st.n+dir*12:stepInSet(nearestIn(st.n,set),dir,set,Math.random()<.7?1:2);if(n>24||n<-24)n-=dir*12;st.n=nearestIn(clamp(n,-24,24),set);}
    else if(r<.8)st.s=!st.s;else st.a=!st.a;}
  if(t==='bass')delete p.tbSig;else delete p.tbSig2;commit(false);if(typeof updateGridUI==='function')updateGridUI();
  toast('DICE · '+k+' OF '+act.length+' '+(t==='acid2'?'TB 2':'303')+' NOTES CHANGED · '+scaleLabel());}
function newRiff(){const t=diceLane(),keep=clone(APP.state.params.syn),keep2=clone(APP.state.params.syn2),lp=APP.state.lastPresetType;
  applyMutate(currentMutateType(),{bassOnly:true,track:t});Object.assign(APP.state.params.syn,keep);Object.assign(APP.state.params.syn2,keep2);APP.state.lastPresetType=lp;engine.updateParams?.();commit(false);
  toast('NEW '+(t==='acid2'?'TB 2':'303')+' LINE · '+scaleLabel()+' · UNDO BRINGS THE OLD ONE BACK');}
function currentMutateType(){return $('mutate-genre')?.value||APP.state.lastPresetType||'techno';}
function randPick(a){return a[Math.floor(Math.random()*a.length)];}
function countOns(track){return track.reduce((n,s)=>n+(s.on?1:0),0);}
function clearTrack(track){for(let i=0;i<C.NS;i++)track[i]=createEmptyStep();}
function applyMutate(type=currentMutateType(),opts={}){
  const p=APP.state.patterns[APP.state.currentPattern],old=clonePattern(p),scale=C.SCALES[type]||C.SCALES.techno;
  for(const t of TRACKS)clearTrack(p[t]);
  const kick=type==='dnb'?[0,10]:type==='dubstep'?[0]:[0,4,8,12];for(const i of kick)p.kick[i].on=true;
  if(type==='dnb'){if(Math.random()<.45)p.kick[7].on=true;if(Math.random()<.35)p.kick[14].on=true;}
  if(type==='dubstep'){p.snare[8].on=true;if(Math.random()<.35)p.kick[12].on=true;}
  else if(type==='house'){p.clap[4].on=true;p.clap[12].on=true;}
  else{p.snare[4].on=true;p.snare[12].on=true;}
  for(let i=0;i<16;i++){
    p.hat[i].on=type==='house'?i%4===2:type==='dnb'?Math.random()<.8:(i%2===0||Math.random()<.25);p.hat[i].a=i%4===2&&Math.random()<.25;
    const density=type==='dnb'?.3:type==='house'?.48:type==='dubstep'?.45:.7;
    p.bass[i].on=i===0||Math.random()<density;p.bass[i].n=C.snapToScale(clamp((type==='dnb'||type==='dubstep'?-24:-12)+randPick(scale),-24,24),APP.state.params.scale);
    p.bass[i].a=Math.random()<.3;p.bass[i].s=type==='acid'&&Math.random()<.3;p.bass[i].r=Math.random()<.08?2:1;
    if(p.bass[i].on&&Math.random()<.25)p.bass[i].l.cutoff=30+Math.round(Math.random()*50);
  }
  C.loopFill(p);for(let i=24;i<C.NS;i++){const s=p.bass[i];if(Math.random()<.45){s.on=Math.random()<.75;s.n=C.snapToScale(clamp((type==='dnb'||type==='dubstep'?-24:-12)+randPick(scale),-24,24),APP.state.params.scale);s.a=Math.random()<.35;}}
  p.stepCount=old.stepCount;p.reso=old.reso;
  if(opts.bassOnly){const targetAcid=opts.track==='acid2'?'acid2':'bass';const genBass=clone(p.bass);for(const t of TRACKS)p[t]=old[t];p[targetAcid]=genBass;if(p.tbSig&&targetAcid==='bass')delete p.tbSig;if(p.tbSig2&&targetAcid==='acid2')delete p.tbSig2;}
  const ranges={acid:{cutoff:55,res:83,env:76,drive:44},techno:{cutoff:40,res:40,env:48,drive:40},house:{cutoff:38,res:38,env:44,drive:22},dnb:{cutoff:30,res:28,env:50,drive:50},dubstep:{cutoff:52,res:60,env:66,drive:54}};
  Object.assign(APP.state.params.syn,ranges[type]||ranges.techno);if(type==='dubstep'){APP.state.params.syn.lfoRate=75;APP.state.params.syn.lfoAmt=70;}
  APP.state.lastPresetType=type;commit();toast('MUTATED '+type.toUpperCase());
}
function applyVariation(type,intensity=.35){const p=APP.state.patterns[APP.state.currentPattern],scale=C.SCALES[type]||C.SCALES.techno,t=APP.runtime.editStep?.track==='acid2'?'acid2':'bass';for(let i=0;i<p.stepCount;i++){const s=p[t][i];if(s.on&&Math.random()<intensity*.4){s.n=C.snapToScale(clamp(s.n+randPick([-3,-2,2,3,7]),-24,24),APP.state.params.scale);s.a=!s.a;}if(!s.on&&Math.random()<intensity*.1){s.on=true;s.n=C.snapToScale(randPick(scale),APP.state.params.scale);}if(s.on&&Math.random()<intensity*.2)s.s=!s.s;}if(t==='bass')delete p.tbSig;else delete p.tbSig2;commit(false);updateGridUI();}
function growPatternOneMove(){const p=APP.state.patterns[APP.state.currentPattern],possible=[];for(const t of TRACKS)for(let i=0;i<p.stepCount;i++)if(!p[t][i].on&&(t==='bass'||t==='hat'||i%4===0))possible.push([t,i]);if(!possible.length)return false;const[t,i]=randPick(possible);p[t][i].on=true;if(t==='bass'){p[t][i].n=C.snapToScale(randPick(C.SCALES[currentMutateType()]),APP.state.params.scale);p[t][i].a=Math.random()<.3;p[t][i].s=Math.random()<.2;}return true;}
function composerWeightedPick(moves){let r=Math.random()*moves.reduce((n,a)=>n+a[1],0);for(const[m,w]of moves){r-=w;if(r<=0)return m;}return moves.at(-1)[0];}
function composerExecuteMove(move){const p=APP.state.params.syn,pat=APP.state.patterns[APP.state.currentPattern];
  switch(move){
    case'hold':return;
    case'thin_out':for(const s of pat.bass)if(Math.random()<.3)s.on=false;p.cutoff=clamp(p.cutoff-12,5,100);break;
    case'low_filter':p.cutoff=15+Math.random()*20;p.res=30+Math.random()*20;break;
    case'close_filter':p.cutoff=Math.max(8,p.cutoff-8);p.res=Math.max(10,p.res-5);break;
    case'open_filter':p.cutoff=clamp(p.cutoff+10+Math.random()*15,0,100);p.res=clamp(p.res+5,0,100);break;
    case'full_open':p.cutoff=70+Math.random()*25;p.res=75+Math.random()*20;break;
    case'raise_res':p.res=clamp(p.res+8+Math.random()*10,0,100);break;
    case'raise_drive':p.drive=clamp(p.drive+8+Math.random()*12,0,100);break;
    case'lower_drive':p.drive=Math.max(5,p.drive-10);break;
    case'sparse_bass':for(let i=0;i<C.NS;i++)if(i%4!==0&&Math.random()<.6)pat.bass[i].on=false;break;
    case'add_step':growPatternOneMove();break;
    case'mute_drums':APP.state.mutes.snare=true;if(Math.random()<.3)APP.state.mutes.hat=true;break;
    case'silence_drums':for(const t of ['snare','hat','clap'])APP.state.mutes[t]=true;break;
    case'mute_bass':APP.state.mutes.bass=true;break;
    case'unmute_all':for(const t of TRACKS)APP.state.mutes[t]=false;break;
    case'accent_push':for(let i=0;i<C.NS;i+=4)if(pat.bass[i].on)pat.bass[i].a=true;p.accent=clamp(p.accent+8,0,100);break;
    case'vary_accent':for(const s of pat.bass)if(s.on&&Math.random()<.3)s.a=!s.a;break;
    case'slide_push':for(let i=0;i<C.NS-1;i++)if(pat.bass[i].on&&pat.bass[i+1].on&&Math.random()<.4)pat.bass[i].s=true;break;
    case'add_hat':for(let i=0;i<C.NS;i+=2)if(Math.random()<.5)pat.hat[i].on=true;APP.state.mutes.hat=false;break;
    case'swap_phrase':applyPhrasePreset(randPick(Object.keys(PHRASE_PRESETS)));break;
    case'mutate_light':applyVariation(COMPOSER.genre,.4);break;
    case'mutate_hard':applyMutate(COMPOSER.genre);break;
    case'squelch_hit':p.res=88+Math.random()*10;p.env=80+Math.random()*15;p.drive=50+Math.random()*30;break;
    case'strip_down':APP.state.mutes.snare=true;APP.state.mutes.hat=true;p.cutoff*=.5;break;
    case'tension_up':for(const k of ['cutoff','res','env'])p[k]=clamp(p[k]+6,0,100);break;
  }
  COMPOSER.log.unshift(COMPOSER.phase+': '+move.replace(/_/g,' '));COMPOSER.log=COMPOSER.log.slice(0,5);refreshParamsToAudioAndUI();syncMuteButtons();updateGridUI();saveStateDebounced();updateComposerUI();
}
function composerTick(){if(!COMPOSER.active||APP.runtime.mode!=='jam')return;const arc=ARCS[COMPOSER.genre]||ARCS.acid;COMPOSER.bar++;COMPOSER.arcBars++;if(COMPOSER.arcBars>=arc[COMPOSER.section].bars){COMPOSER.arcBars=0;COMPOSER.section++;if(COMPOSER.section>=arc.length){const i=arc.findIndex(s=>s.phase==='groove');COMPOSER.section=i<0?0:i;}}const s=arc[COMPOSER.section];COMPOSER.phase=s.phase;const freq=['peak','drop'].includes(s.phase)?1:['rise','build'].includes(s.phase)?2:4;if(COMPOSER.arcBars%freq===0)composerExecuteMove(composerWeightedPick(PHASE_MOVES[s.phase]||PHASE_MOVES.groove));updateComposerUI();}
function updateComposerUI(){$('composer-phase').textContent=COMPOSER.active?COMPOSER.phase.toUpperCase()+' '+(COMPOSER.arcBars+1):'OFF';$('btn-composer-start').classList.toggle('active',COMPOSER.active);$('btn-composer-start').textContent=COMPOSER.active?'STOP':'START';$('composer-log').textContent=COMPOSER.log.join('\n')||'JAM only. Develops the current pattern through genre sections.';}
async function startComposer(){if(APP.runtime.isPlaying&&APP.runtime.mode==='song')stopTransport();COMPOSER.genre=$('composer-genre').value;Object.assign(COMPOSER,{active:true,bar:0,section:0,arcBars:0,phase:'intro',log:[]});APP.runtime.composerMuteSnapshot=clone(APP.state.mutes);APP.runtime.mode='jam';updateComposerUI();if(!APP.runtime.isPlaying)await startTransport('jam');}
function stopComposer(restore=true){if(COMPOSER.active&&restore&&APP.runtime.composerMuteSnapshot)APP.state.mutes=clone(APP.runtime.composerMuteSnapshot);COMPOSER.active=false;updateComposerUI();syncMuteButtons();}
function directorTick(){const d=APP.runtime.director;if(!d.enabled||APP.runtime.mode!=='jam')return;const p=APP.state.params.syn,t=APP.runtime.telemetry;d.mood=t.rms<.08?'sparse':t.rms<.2?'growing':'dense';p.cutoff=clamp(p.cutoff+(30+clamp(t.tension*4,0,1)*55-p.cutoff)*.12,0,100);if(Math.random()<.7)growPatternOneMove();updateGridUI();syncFadersFromState();saveStateDebounced();}
function wireGenerators(){setOptions($('mutate-genre'),['acid','techno'],['acid','techno'].includes(APP.state.lastPresetType)?APP.state.lastPresetType:'acid');setOptions($('composer-genre'),['acid','techno'],'acid');$('mutate-genre').addEventListener('change',()=>{APP.state.lastPresetType=$('mutate-genre').value;commit(false);});$('btn-mutate').onclick=run(e=>{if(e.shiftKey){const list=['acid','techno'],i=list.indexOf(currentMutateType());$('mutate-genre').value=list[(i+1)%list.length];APP.state.lastPresetType=$('mutate-genre').value;commit(false);}else applyMutate();});$('btn-composer-start').onclick=run(()=>COMPOSER.active?stopComposer():startComposer());$('btn-director-toggle').onclick=()=>{if(APP.runtime.mode==='song'&&APP.runtime.isPlaying)return toast('DIRECTOR IS AVAILABLE IN JAM MODE');APP.runtime.director.enabled=!APP.runtime.director.enabled;$('btn-director-toggle').classList.toggle('active',APP.runtime.director.enabled);$('btn-director-toggle').textContent=APP.runtime.director.enabled?'ON':'OFF';};}


/* TRACE UX-02: simplify the supplied working app without dropping its audio tools.
 * SRC: user feedback in this conversation; user-supplied Song Builder brief.
 * SRC: https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture
 * IMPL: loops go straight into section cards. Capture, duration and five-lane
 * placement are performed as one undoable edit, never as required setup steps.
 */
'use strict';
const DIRECT_LENGTHS={intro:8,build:8,drop:16,break:8,outro:8,groove:16,rise:8,peak:16};
const DIRECT_TIPS={
  intro:'Introduce the rhythm; try a light kick and hats with a little 303.',
  build:'Keep the lighter kick; add snare hits or hats before the drop.',
  drop:'Use a full kick and the complete bass phrase. Add the main drums.',
  break:'Try leaving the kick out and letting the 303 or delay continue.',
  outro:'Remove the bass or extra drums gradually, leaving a simple rhythm.',
  groove:'Let the main rhythm settle; a small variation can mark the next phrase.',
  rise:'Add rhythmic density while holding back the full drop kick.',
  peak:'Full kick, bass and drums. Keep enough contrast for the next section.'
};
const DIRECT_MASKS={intro:['snare','clap'],build:['clap'],drop:[],break:['kick','snare','hat','clap'],outro:['bass','snare','clap'],groove:[],rise:['clap'],peak:[]};
function sourceName(index){return 'P'+(index+1)+(APP.state.patternNames[index]?' · '+APP.state.patternNames[index]:'');}
function clipForSource(value){
  if(value.startsWith('c:')){const c=APP.state.clips.find(x=>x.id===value.slice(2));if(!c)throw new Error('This saved loop no longer exists.');return c;}
  const i=C.integer(Number(value.slice(2)),0,7,APP.state.currentPattern);
  const patterns=[clonePattern(APP.state.patterns[i])],muted=computeEffectiveMutes();
  for(const t of TRACKS)if(muted[t])for(const st of patterns[0][t])st.on=false;
  const data={name:sourceName(i),patterns,params:clone(APP.state.params),sampleRefs:clone(APP.state.sampleRefs),kickId:APP.state.kickBank.active};
  const key=JSON.stringify(data);
  const found=APP.state.clips.find(c=>JSON.stringify({name:c.name,patterns:c.patterns,params:c.params,sampleRefs:c.sampleRefs,kickId:c.kickId})===key);
  if(found)return found;
  if(APP.state.clips.length>=128)throw new Error('The loop library is full. Remove an unused saved loop in Individual instrument lanes.');
  const clip={id:uid(),...data};APP.state.clips.push(clip);return clip;
}
function putWholeLoop(section,clip){
  for(const t of TRACKS){section.lanes[t]=[];C.placeClip(section,t,clip.id,0,section.bars);}
}
function assignLoopToSection(id,value){
  const s=APP.state.song.sections.find(x=>x.id===id);if(!s||!value)return;
  const clip=clipForSource(value);stopForEdit();putWholeLoop(s,clip);
  APP.runtime.song.selected=s.id;APP.runtime.song.clip=clip.id;commit();
  toast(clip.name+' → '+s.name);
}
function nextDirectPhase(){
  const last=APP.state.song.sections.at(-1)?.type;
  return !last?'intro':last==='intro'?'build':last==='build'||last==='rise'||last==='break'?'drop':last==='drop'?'break':last==='outro'?'groove':'build';
}
function addDirectSection(source='p:'+APP.state.currentPattern,type=$('new-section-type').value){
  if(APP.state.song.sections.length>=64)throw new Error('This song already has 64 sections.');
  const clip=clipForSource(source);stopForEdit();const section=C.newSection(type,DIRECT_LENGTHS[type]||8);
  if(type==='break')section.kickId='none';putWholeLoop(section,clip);
  APP.state.song.sections.push(section);APP.runtime.song.selected=section.id;APP.runtime.song.clip=clip.id;
  commit();$('new-section-type').value=nextDirectPhase();syncDirectControls();
  toast(section.name+' added · '+section.bars+' bars');
  return section;
}
function wholeSectionClip(s){
  const blocks=TRACKS.flatMap(t=>s.lanes[t]);if(!blocks.length)return null;
  const id=blocks[0].clipId;
  return blocks.every(b=>b.clipId===id&&b.start===0&&b.bars===s.bars)?id:null;
}
function loopSelect(section){
  const select=document.createElement('select');select.className='section-loop-select';select.setAttribute('aria-label','Loop in '+section.name);
  const current=wholeSectionClip(section),has=TRACKS.some(t=>section.lanes[t].length);
  select.add(new Option(current?'Choose a different loop':has?'Layered section — edit below':'Choose a loop',''));
  const live=document.createElement('optgroup');live.label='Your editable loops';
  APP.state.patterns.forEach((p,i)=>{const opt=new Option(sourceName(i),'p:'+i);opt.disabled=!TRACKS.some(t=>p[t].some(st=>st.on));live.append(opt);});select.append(live);
  if(APP.state.clips.length){const group=document.createElement('optgroup');group.label='Saved copies';for(const c of APP.state.clips)group.append(new Option(c.name,'c:'+c.id));select.append(group);}
  if(current)select.value='c:'+current;
  select.addEventListener('change',run(()=>assignLoopToSection(section.id,select.value)));
  return select;
}
function moveDirectSection(id,to){
  const list=APP.state.song.sections,i=list.findIndex(s=>s.id===id);if(i<0)return;
  stopForEdit();const s=list.splice(i,1)[0];list.splice(clamp(to,0,list.length),0,s);commit();
}
function reorderBefore(from,to){const list=APP.state.song.sections,i=list.findIndex(s=>s.id===from),j=list.findIndex(s=>s.id===to);if(i<0||j<0||i===j)return;moveDirectSection(from,j);}
function wireDirectDrag(el,kind,value){
  el.draggable=true;
  el.addEventListener('dragstart',e=>{e.stopPropagation();e.dataTransfer.setData('application/x-acid-'+kind,value);e.dataTransfer.effectAllowed=kind==='source'?'copy':'move';});
  let drag=null;
  el.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch')return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,active:false,ghost:null};el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    if(!drag.active&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>10){drag.active=true;drag.ghost=textNode('div',el.textContent,'drag-ghost');document.body.append(drag.ghost);}
    if(!drag.active)return;e.preventDefault();drag.ghost.style.left=e.clientX+12+'px';drag.ghost.style.top=e.clientY-18+'px';
    document.querySelectorAll('.section-card.drop-target').forEach(x=>x.classList.remove('drop-target'));
    document.elementFromPoint(e.clientX,e.clientY)?.closest('.section-card')?.classList.add('drop-target');
  },{passive:false});
  el.addEventListener('pointerup',run(e=>{
    if(!drag||drag.id!==e.pointerId)return;
    if(drag.active){
      el.dataset.suppressClick='1';const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.section-card');
      drag.ghost?.remove();drag=null;
      if(target){if(kind==='source')assignLoopToSection(target.dataset.sectionId,value);else reorderBefore(value,target.dataset.sectionId);}
      setTimeout(()=>delete el.dataset.suppressClick,400);
    }else drag=null;
    document.querySelectorAll('.drop-target').forEach(x=>x.classList.remove('drop-target'));
  }));
  const cancel=()=>{drag?.ghost?.remove();drag=null;document.querySelectorAll('.drop-target').forEach(x=>x.classList.remove('drop-target'));};
  el.addEventListener('pointercancel',cancel);el.addEventListener('lostpointercapture',cancel);
}
function renderLoopSources(){
  const list=$('song-sources');list.replaceChildren();
  APP.state.patterns.forEach((p,i)=>{
    if(!TRACKS.some(t=>p[t].some(st=>st.on)))return;
    const b=button(sourceName(i),()=>{if(b.dataset.suppressClick)return;addDirectSection('p:'+i);},'source-chip');
    b.dataset.source='p:'+i;b.title='Tap to add a section using this loop; drag onto a section to replace its loop.';
    wireDirectDrag(b,'source','p:'+i);list.append(b);
  });
  if(!list.children.length)list.append(textNode('p','Your loop bank is empty. Make a loop in JAM first.','small-note'));
}
function renderSongCards(){
  const list=$('song-sections'),open=new Set([...list.querySelectorAll('details[open]')].map(d=>d.dataset.forSection));
  list.replaceChildren();let start=1;
  if(!APP.state.song.sections.length){const empty=textNode('div','','song-empty');empty.append(textNode('h3','Start with your current loop.'),textNode('p','Add Intro to make an 8-bar first section. The loop repeats automatically; then add Build or Drop.'));list.append(empty);return;}
  APP.state.song.sections.forEach((s,i)=>{
    s.mutes??=Object.fromEntries(TRACKS.map(t=>[t,false]));
    const card=document.createElement('article');card.className='section-card direct-card';card.dataset.sectionId=s.id;
    if(APP.runtime.song.position?.section.id===s.id&&APP.runtime.isPlaying)card.classList.add('playing');
    const top=document.createElement('div');top.className='direct-card-top';
    const handle=button('↕',null,'drag-handle');handle.title='Drag to reorder; use Up / Down while focused.';handle.setAttribute('aria-label','Reorder '+s.name);
    wireDirectDrag(handle,'section',s.id);handle.addEventListener('keydown',e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();moveDirectSection(s.id,i+(e.key==='ArrowUp'?-1:1));}});
    const title=document.createElement('div');title.className='direct-card-title';title.append(textNode('span',String(i+1).padStart(2,'0')+' · BARS '+start+'–'+(start+s.bars-1),'sc-index'),textNode('strong',s.name));if(s.mix)title.append(textNode('span','OWN MIX','sc-mix-badge'));
    const type=document.createElement('select');type.setAttribute('aria-label','Type of '+s.name);setOptions(type,PHASES.map(p=>[p,PHASE_LABELS[p]]),s.type);
    type.addEventListener('change',()=>{stopForEdit();const old=s.type;if(s.name===PHASE_LABELS[old])s.name=PHASE_LABELS[type.value];s.type=type.value;if(s.bars===DIRECT_LENGTHS[old])resizeDirectSection(s,DIRECT_LENGTHS[s.type]||8);s.kickId=['drop','peak'].includes(s.type)?'drop-A':s.type==='break'?'none':'build-A';APP.runtime.song.selected=s.id;commit();});
    const barLabel=textNode('label','BARS','bar-input-label'),bars=document.createElement('input');bars.type='number';bars.min=1;bars.max=128;bars.step=1;bars.value=s.bars;bars.setAttribute('aria-label','Bars in '+s.name);bars.addEventListener('change',()=>{stopForEdit();resizeDirectSection(s,Number(bars.value));APP.runtime.song.selected=s.id;commit();});barLabel.append(bars);
    top.append(handle,title,type,barLabel);card.append(top);
    const loopRow=document.createElement('div');loopRow.className='section-loop-row';loopRow.append(textNode('label','LOOP'),loopSelect(s));card.append(loopRow);
    const details=document.createElement('details');details.className='card-details';details.dataset.forSection=s.id;details.open=open.has(s.id);
    const summary=textNode('summary','Instruments & section options');details.append(summary,textNode('p',DIRECT_TIPS[s.type]||DIRECT_TIPS.groove,'section-tip'));
    const instruments=document.createElement('div');instruments.className='section-instruments';
    const names={bass:'303',kick:'Kick',snare:'Snare',hat:'Hats',clap:'Clap'};
    for(const t of TRACKS){const label=textNode('label',''),cb=document.createElement('input');cb.type='checkbox';cb.checked=!s.mutes[t];cb.setAttribute('aria-label',s.name+' '+names[t]);cb.addEventListener('change',()=>{s.mutes[t]=!cb.checked;commit(false);});label.append(cb,document.createTextNode(names[t]));instruments.append(label);}details.append(instruments);
    const kickLabel=textNode('label','KICK SOUND '),kick=document.createElement('select');kick.setAttribute('aria-label','Kick sound in '+s.name);setOptions(kick,[['none','No kick'],['original','Original kit'],...KICK_PRESETS.map(k=>[k.id,k.role.toUpperCase()+' '+k.letter+' · '+k.name])],s.kickId);kick.addEventListener('change',()=>{s.kickId=kick.value;APP.state.kickBank.followSong=true;commit(false);});kickLabel.append(kick);details.append(kickLabel);
    // TRACE MIXER-03: per-section mix.
    const mixRow=document.createElement('div');mixRow.className='section-mix-row';mixRow.append(textNode('span','MIX','sm-label'),textNode('span',s.mix?'This section has its own mix.':'Uses the jam mix.','small-note'));
    mixRow.append(button(s.mix?'SAVE CURRENT MIX AGAIN':'SAVE CURRENT MIX',()=>{s.mix=clone(APP.state.mixer);commit();toast('MIX SAVED TO '+s.name.toUpperCase());},'mini'));
    if(s.mix)mixRow.append(button('CLEAR',()=>{delete s.mix;if(engine.sectionMix&&APP.runtime.isPlaying)setSectionMix(null,null,engine.ctx.currentTime);commit();},'mini'));
    details.append(mixRow);
    const actions=document.createElement('div');actions.className='card-actions';
    actions.append(button('SUGGESTED LAYERS',()=>{const muted=DIRECT_MASKS[s.type]||[];s.mutes=Object.fromEntries(TRACKS.map(t=>[t,muted.includes(t)]));APP.runtime.song.selected=s.id;commit();},'mini'));
    actions.append(button('PREVIEW',()=>startTransport('song',s.id),'mini'));
    actions.append(button('RENAME',()=>promptAction('RENAME SECTION','Section name:',s.name,name=>{if(name!==null){s.name=name.slice(0,40)||PHASE_LABELS[s.type];commit();}}),'mini'));
    actions.append(button('↑',()=>moveDirectSection(s.id,i-1),'mini'),button('↓',()=>moveDirectSection(s.id,i+1),'mini'));
    actions.append(button('DUPLICATE',()=>{if(APP.state.song.sections.length>=64)return;stopForEdit();const copy=clone(s);copy.id=uid();for(const t of TRACKS)for(const b of copy.lanes[t])b.id=uid();APP.state.song.sections.splice(i+1,0,copy);commit();},'mini'));
    actions.append(button('DELETE',()=>confirmAction('Delete '+s.name+'?','The source loop remains in your project.',()=>{stopForEdit();APP.state.song.sections=APP.state.song.sections.filter(x=>x.id!==s.id);APP.runtime.song.selected=APP.state.song.sections[0]?.id||null;commit();}),'mini warn'));
    actions.append(button('EDIT LANES',()=>{selectSection(s.id);$('advanced-arrangement').open=true;$('advanced-arrangement').scrollIntoView({block:'start',behavior:'smooth'});},'mini'));
    details.append(actions);card.append(details);
    card.addEventListener('dragover',e=>{if([...e.dataTransfer.types].some(x=>x.startsWith('application/x-acid-'))){e.preventDefault();card.classList.add('drop-target');}});
    card.addEventListener('dragleave',e=>{if(!card.contains(e.relatedTarget))card.classList.remove('drop-target');});
    card.addEventListener('drop',run(e=>{e.preventDefault();card.classList.remove('drop-target');const source=e.dataTransfer.getData('application/x-acid-source'),oldClip=e.dataTransfer.getData('application/x-acid-clip'),from=e.dataTransfer.getData('application/x-acid-section');if(source||oldClip)assignLoopToSection(s.id,source||'c:'+oldClip);else if(from)reorderBefore(from,s.id);}));
    list.append(card);start+=s.bars;
  });
}
function resizeDirectSection(s,bars){
  const whole=wholeSectionClip(s);C.resizeSection(s,bars);
  // Whole-loop sections repeat to the new length. Detailed lane layouts keep
  // their independently edited boundaries rather than being silently flattened.
  if(whole){const clip=APP.state.clips.find(x=>x.id===whole);if(clip)putWholeLoop(s,clip);}
}
function showTools(group='sound'){
  $('sidebar').hidden=false;$('tool-shade').hidden=false;$('sidebar').classList.add('is-open');
  for(const el of document.querySelectorAll('[data-tool-group]'))el.hidden=el.dataset.toolGroup!==group;
  for(const b of document.querySelectorAll('[data-tool-tab]'))b.classList.toggle('active',b.dataset.toolTab===group);
  $('sidebar').dataset.group=group;$('btn-sidebar-close').focus();
}
function hideTools(){$('sidebar').hidden=true;$('tool-shade').hidden=true;$('sidebar').classList.remove('is-open');$('btn-mixer').focus();}
function syncDirectControls(){
  for(const key of ['cutoff','res','drive']){const input=$('quick-'+key);if(input&&!input.dataset.dragging)input.value=APP.state.params.syn[key];if(input)updateFaderVisual(input);}
  $('btn-song-play').disabled=!APP.state.song.sections.length||!APP.state.song.sections.some(s=>TRACKS.some(t=>s.lanes[t].length));
  $('btn-play').disabled=APP.runtime.view==='song'&&$('btn-song-play').disabled;
  $('btn-song-play').textContent=APP.runtime.isPlaying&&APP.runtime.mode==='song'?'STOP SONG':'PLAY SONG';
  if(!APP.runtime.isPlaying){$('song-now').textContent=APP.state.song.sections.length?'Ready to play':'Add a section to start.';$('song-next').textContent=APP.state.song.sections.length?'Sections play in order, then stop.':'Your current loop is copied into it automatically.';}
  $('btn-song-add').textContent='+ ADD '+(PHASE_LABELS[$('new-section-type').value]||'SECTION');
}
function wireDirectUI(){
  $('btn-mixer').onclick=()=>showTools();$('btn-sidebar-close').onclick=hideTools;$('tool-shade').onclick=hideTools;
  document.querySelectorAll('[data-tool-tab]').forEach(b=>b.onclick=()=>showTools(b.dataset.toolTab));
  $('new-section-type').onchange=syncDirectControls;
  $('btn-song-add').onclick=run(()=>addDirectSection());
  $('btn-add-loop-song').onclick=run(()=>{setView('song');$('new-section-type').value=nextDirectPhase();addDirectSection();});

  // A modal is a complete keyboard context: edits cannot leak into the sequencer.
  $('sidebar').addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hideTools();return;}
    if(e.key==='Tab'){
      const focusable=[...$('sidebar').querySelectorAll('button,input,select,summary,a[href]')].filter(x=>!x.disabled&&x.getClientRects().length);
      const first=focusable[0],last=focusable.at(-1);
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
    }
    if(e.key!=='Tab')e.stopPropagation();
  });
  $('new-section-type').value=nextDirectPhase();syncDirectControls();
}


/* TRACE TOUCH-01: replace rotated/invisible controls, contain browser gestures.
 * SRC: https://developer.mozilla.org/en-US/docs/Web/CSS/touch-action
 * SRC: https://developer.mozilla.org/en-US/docs/Web/CSS/overscroll-behavior
 * SRC: https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture
 * IMPL: visible native horizontal ranges with explicit pointer ownership,
 * numeric input and one-unit buttons. Scrolling is allowed outside the controls.
 */
'use strict';
const PARAM_LABELS = {
  syn: { cutoff:'Cutoff', res:'Resonance', env:'Envelope', decay:'Decay', accent:'Accent', drive:'Drive',
    lfoRate:'LFO speed', lfoAmt:'LFO depth', porta:'Glide time', unison:'Unison level', detune:'Unison detune',
    sub:'Sub oscillator', chorus:'Chorus', crush:'Bitcrush' },
  fx: { delay:'Delay send', verb:'Reverb send', vol:'Master volume' },
  deck: { vol:'Deck volume', speed:'Playback speed', lo:'Low cut', hi:'High cut' },
  drm: { tune:'Kick pitch', decay:'Kick decay', punch:'Kick punch', trans:'Kick attack', tone:'Kick tone', snap:'Snare snap' }
};
let soundPart = 'bass';
let bodyScrollBeforeTools = 0;
function controlLocks(cat, sub) {
  const held = APP.runtime.heldStep || APP.runtime.lockTarget;
  return held && ((cat === 'syn' && held.track === 'bass') || (cat === 'syn2' && held.track === 'acid2') || (cat === 'drm' && held.track === sub)) ? held : null;
}
function drumControlParams(sub) {
  if (sub === 'kick') return APP.state.kickBank.patches.find(p => p.id === APP.state.kickBank.active) || APP.state.params.drm.kick;
  return APP.state.params.drm[sub];
}
function controlValue(cat, sub, param) {
  let value = cat === 'drm' ? drumControlParams(sub)[param] : APP.state.params[cat][param];
  const locked = controlLocks(cat, sub);
  if (locked) value = APP.state.patterns[APP.state.currentPattern][locked.track][locked.idx].l[param] ?? value;
  return value;
}
function setControlValue(input) {
  const { cat, sub, param } = input.dataset;
  const value = Number(input.value), locked = controlLocks(cat, sub);
  if (locked) {
    APP.state.patterns[APP.state.currentPattern][locked.track][locked.idx].l[param] = value;
    if (APP.runtime.heldStep) APP.runtime.heldStep.used = true;
  } else if (cat === 'drm') drumControlParams(sub)[param] = value;
  else APP.state.params[cat][param] = value;
  if (!locked) engine.updateParams();
  updateFaderVisual(input);
  syncFadersFromState(); highlightPLockedFaders();
  saveStateDebounced();
  if (!input.dataset.dragging) pushHistoryDebounced();
}
function wireHorizontalRange(input) {
  if (input.dataset.pointerWired) return;
  input.dataset.pointerWired = 'true';
  let owner = null;
  const point = event => {
    const r = input.getBoundingClientRect(), margin = 14;
    const fraction = clamp((event.clientX - r.left - margin) / Math.max(1, r.width - margin * 2), 0, 1);
    const min = Number(input.min), max = Number(input.max), step = Number(input.step) || 1;
    const value = clamp(min + Math.round(fraction * (max - min) / step) * step, min, max);
    if (Number(input.value) !== value) {
      input.value = String(value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };
  input.addEventListener('pointerdown', event => {
    if (input.disabled || owner !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.preventDefault(); event.stopPropagation();
    owner = event.pointerId; input.dataset.dragging = 'true';
    clearTimeout(pushHistoryDebounced.timer); pushHistory();
    input.focus({ preventScroll: true }); input.setPointerCapture(owner);
    point(event);
  }, { passive: false });
  input.addEventListener('pointermove', event => {
    if (event.pointerId !== owner) return;
    event.preventDefault(); event.stopPropagation(); point(event);
  }, { passive: false });
  const finish = event => {
    if (owner === null || (event?.pointerId !== undefined && event.pointerId !== owner)) return;
    const id = owner; owner = null; delete input.dataset.dragging;
    if (input.hasPointerCapture(id)) input.releasePointerCapture(id);
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  input.addEventListener('pointerup', finish);
  input.addEventListener('pointercancel', finish);
  input.addEventListener('lostpointercapture', finish);
  window.addEventListener('blur', () => finish());
  // Scoped fallback; never suppress page scrolling outside a range.
  input.addEventListener('touchmove', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
}
function makeParameterControl(cat, param, sub = null, id = null, quick = false) {
  const col = document.createElement('div');
  col.className = 'fader-col param-control type-' + (cat === 'drm' ? 'drum' : cat) + (quick ? ' is-quick' : '');
  const labelText = cat === 'drm' && sub === 'hat' ? 'Hat decay' : cat === 'drm' && sub === 'clap' ? 'Clap decay' : PARAM_LABELS[cat]?.[param] || param;
  const input = document.createElement('input'); input.type = 'range';
  input.id = id || `range-${cat}-${sub ? sub + '-' : ''}${param}`;
  input.min = cat === 'deck' && param === 'speed' ? '50' : '0';
  input.max = cat === 'deck' && param === 'speed' ? '200' : param === 'detune' ? '50' : '100';
  input.step = '1'; input.dataset.cat = cat; input.dataset.param = param; input.dataset.orient = 'horizontal';
  if (sub) input.dataset.sub = sub;
  input.className = 'touch-range'; input.setAttribute('aria-label', labelText + (quick ? ' quick control' : ''));
  input.value = String(controlValue(cat, sub, param));
  const head = document.createElement('div'); head.className = 'param-head';
  const label = document.createElement('label'); label.htmlFor = input.id; label.textContent = labelText;
  const number = document.createElement('input'); number.type = 'number'; number.className = 'param-number';
  number.min = input.min; number.max = input.max; number.step = input.step; number.value = input.value;
  number.inputMode = 'numeric'; number.setAttribute('aria-label', labelText + ' value' + (quick ? ' quick control' : ''));
  head.append(label, number);
  const row = document.createElement('div'); row.className = 'param-slider-row';
  const emit = value => { input.value = String(clamp(value, Number(input.min), Number(input.max))); input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); };
  const minus = button('−', () => emit(Number(input.value) - 1), 'param-nudge');
  const plus = button('+', () => emit(Number(input.value) + 1), 'param-nudge');
  minus.setAttribute('aria-label', 'Decrease ' + labelText); plus.setAttribute('aria-label', 'Increase ' + labelText);
  row.append(minus, input, plus); col.append(head, row);
  number.addEventListener('change', () => { if (Number.isFinite(number.valueAsNumber)) emit(Math.round(number.valueAsNumber)); else number.value = input.value; });
  number.addEventListener('blur', () => { number.value = input.value; });
  number.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); number.blur(); } });
  input.addEventListener('input', () => setControlValue(input));
  input.addEventListener('change', () => { clearTimeout(pushHistoryDebounced.timer); pushHistory(); updateContextPanel(); });
  wireHorizontalRange(input);
  // TRACE VFADER-01
  col.classList.add('vmode');col.append(vskin(input,{label:VF_SHORT[labelText]||labelText,aria:labelText,def:(PARAM_DEFAULTS[cat]?.[param]??undefined)}));
  return col;
}
function setupFaders() {
  for (const [cat, defs] of Object.entries(FADER_DEFS)) {
    const parent = $(cat === 'drm' ? 'drum-faders' : cat + '-faders'); parent.replaceChildren();
    let more = null;
    if (cat === 'syn') {
      more = document.createElement('details'); more.className = 'sound-advanced'; more.id = 'sound-advanced';
      more.append(textNode('summary', 'Additional sound controls'));
      const grid = document.createElement('div'); grid.className = 'parameter-grid'; more.append(grid);
      const selectRow = document.createElement('div'); selectRow.className = 'sound-modes';
      // Existing waveform, filter and unison wiring is retained.
      selectRow.append($('btn-filter-type'), $('btn-unison-toggle'));
      more.insertBefore(selectRow, grid);
    }
    const basic = ['cutoff', 'res', 'env', 'decay', 'accent', 'drive'];
    const ordered = cat === 'syn' ? [...defs].sort((a, b) => (basic.includes(a[0]) ? basic.indexOf(a[0]) : 20) - (basic.includes(b[0]) ? basic.indexOf(b[0]) : 20)) : defs;
    for (const def of ordered) {
      const sub = cat === 'drm' ? def[0] : null, param = cat === 'drm' ? def[1] : def[0];
      const col = makeParameterControl(cat, param, sub);
      if (cat === 'syn' && !basic.includes(param)) more.querySelector('.parameter-grid').append(col);
      else parent.append(col);
    }
    if (more) parent.after(more);
  }

  syncFadersFromState();
}
function updateFaderVisual(input) {
  input._vf?.sync();
  const col = input.closest('.param-control'); if (!col) return;
  const pct = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min)) * 100;
  input.style.setProperty('--range-fill', pct + '%');
  const number = col.querySelector('.param-number');
  if (number && document.activeElement !== number) number.value = String(Math.round(Number(input.value)));
  input.setAttribute('aria-valuetext', String(Math.round(Number(input.value))));
}
function syncFadersFromState() {
  for (const input of document.querySelectorAll('input[type="range"][data-cat]')) {
    const { cat, sub, param } = input.dataset;
    if (!input.dataset.dragging) input.value = String(controlValue(cat, sub, param));
    updateFaderVisual(input);
  }
  syncSoundStatus();
}
function highlightPLockedFaders() {
  document.querySelectorAll('.param-control').forEach(col => {
    const input = col.querySelector('input[type="range"]'); if (!input) return;
    const { cat, sub, param } = input.dataset, held = controlLocks(cat, sub);
    const value = held ? APP.state.patterns[APP.state.currentPattern][held.track][held.idx].l[param] : undefined;
    col.classList.toggle('has-plock', value !== undefined);
  });
}
function syncSoundStatus() {
  const p = synObj();
  const el = $('acid-sound-status');
  if (el) el.textContent = `${p.wave === 'square' ? 'Square' : 'Saw'} · ${{lowpass:'Low-pass',bandpass:'Band-pass',highpass:'High-pass'}[p.filterType] || 'Low-pass'} · ${p.unison > 0 ? 'Unison' : 'Mono'}`;
  const drum = $('drum-edit-status');
  if (drum) {
    const patch = APP.state.kickBank.patches.find(k => k.id === APP.state.kickBank.active);
    drum.textContent = patch ? `Editing ${patch.role.toUpperCase()} ${patch.letter} · ${patch.name}. Other kick pads stay unchanged.` : 'Editing the original drum kit.';
    const select = $('drum-edit-kick'); if (select && document.activeElement !== select) select.value = APP.state.kickBank.active;
  }
  const lock = $('sound-lock-status'), held = APP.runtime.heldStep || APP.runtime.lockTarget;
  if (lock) { lock.hidden = !held; lock.textContent = held ? `Parameter locks: ${held.track.toUpperCase()}, step ${held.idx + 1}.` : ''; }
}
function showSoundPart(part) {
  soundPart = ['bass', 'drums', 'effects'].includes(part) ? part : 'bass';
  for (const [id, p] of [['mod-303', 'bass'], ['mod-808', 'drums'], ['mod-fx', 'effects']]) {
    $(id).hidden = soundPart !== p; $(id).classList.remove('collapsed');
  }
  document.querySelectorAll('[data-sound-part]').forEach(b => { const active = b.dataset.soundPart === soundPart; b.classList.toggle('active', active); b.setAttribute('aria-pressed', String(active)); });
  $('tools-scroll').scrollTop = 0; syncFadersFromState();
}
function resetAcidSound() {
  // Explicit sound-only reset. No pattern notes, drum patches, BPM, saved clips,
  // section layout or sample assignments are changed.
  if (SYNT.cat === 'syn2') APP.state.params.syn2 = { ...TB2_DEFAULT };
  else APP.state.params.syn = { ...AcidVoice.CLASSIC };
  refreshParamsToAudioAndUI(); syncDirectControls(); commit(false);
  toast((SYNT.cat === 'syn2' ? 'TB 2' : '303') + ' SOUND RESET · NOTES KEPT');
}
function wireTouchUI() {
  // The drawer consists of fixed chrome + one scrolling content area. It is
  // never a shrinking flex column of arbitrarily tall modules.
  const sidebar = $('sidebar'), header = sidebar.querySelector('.tools-header'), tabs = sidebar.querySelector('.tools-tabs');
  const chrome = document.createElement('div'); chrome.className = 'tools-chrome';
  chrome.append(header, tabs);
  const soundNav = document.createElement('nav'); soundNav.id = 'sound-nav'; soundNav.className = 'sound-nav'; soundNav.dataset.toolGroup = 'sound'; soundNav.setAttribute('aria-label', 'Sound category');
  for (const [part, name] of [['bass','303 Bass'], ['drums','Drums'], ['effects','Effects']]) {
    const b = button(name, () => showSoundPart(part)); b.dataset.soundPart = part; soundNav.append(b);
  }
  chrome.append(soundNav);
  const scroll = document.createElement('div'); scroll.id = 'tools-scroll'; scroll.className = 'tools-scroll';
  for (const child of [...sidebar.children]) scroll.append(child);
  sidebar.replaceChildren(chrome, scroll);
  $('mod-scale').dataset.toolGroup = 'tools';
  for (const id of ['mod-303', 'mod-808', 'mod-fx']) {
    $(id).classList.remove('collapsed');
    const collapse = $(id).querySelector('.collapse-toggle'); if (collapse) collapse.hidden = true;
  }
  const bassHead = $('mod-303').querySelector('.module-header');
  bassHead.querySelector('span').textContent = '303 BASS';
  const reset = button('ACID RESET', resetAcidSound); reset.id = 'btn-acid-reset';
  reset.title = 'Restore the mono saw / low-pass acid sound. Notes, drums and song sections are unchanged.';
  bassHead.querySelector('.row-inline').append(reset);
  const soundStatus = textNode('p', '', 'sound-status'); soundStatus.id = 'acid-sound-status'; bassHead.after(soundStatus);
  const lock = textNode('p', '', 'sound-lock-status'); lock.id = 'sound-lock-status'; lock.hidden = true; soundStatus.after(lock);
  const drumHead = $('mod-808').querySelector('.module-header'); drumHead.querySelector('span').textContent = 'DRUM SOUNDS';
  const kitRow = document.createElement('label'); kitRow.className = 'drum-edit-row'; kitRow.append(textNode('span','Kick sound'));
  const select = document.createElement('select'); select.id = 'drum-edit-kick'; select.setAttribute('aria-label','Kick sound to edit');
  setOptions(select, [['original','Original kick'],...APP.state.kickBank.patches.map(k=>[k.id,`${k.role.toUpperCase()} ${k.letter} · ${k.name}`])],APP.state.kickBank.active);
  select.addEventListener('change',()=>{APP.runtime.pendingKick=null;APP.state.kickBank.active=select.value;APP.runtime.bankAuditionId=select.value;renderKickBanks();syncFadersFromState();commit(false);});
  kitRow.append(select); drumHead.after(kitRow);
  const oldNote = [...$('mod-808').querySelectorAll('p')].find(p=>p.textContent.includes('These controls'));
  if (oldNote) oldNote.remove();
  const drumStatus=textNode('p','','sound-status');drumStatus.id='drum-edit-status';kitRow.after(drumStatus);
  $('mod-fx').querySelector('.module-header > span').textContent = 'EFFECTS & MIX';
  // Pattern generators belong with pattern tools, not the sound sliders.
  const generator = document.createElement('section'); generator.className = 'module'; generator.dataset.toolGroup='tools'; generator.id='pattern-generator';
  generator.append(textNode('h3','PATTERN GENERATOR','module-header'));
  const genActions=document.createElement('div');genActions.className='row-inline';
  genActions.append($('btn-mutate'));
  const genreRow=$('mutate-genre')?.closest('.row-inline');
  if(genreRow)genActions.append(genreRow);
  generator.append(genActions);
  const presets=$('preset-list'); if(presets)generator.append(presets);
  scroll.append(generator);
  const quick=document.querySelector('.quick-sound'); quick.replaceChildren();
  for(const key of ['cutoff','res','drive'])quick.append(makeParameterControl('syn',key,null,'quick-'+key,true));
  const open = button('303 SOUND',()=>{showTools('sound');showSoundPart('bass');});open.id='btn-sound-open';
  $('sequencer-matrix').querySelector('.module-header').append(open);
  const stockShow=showTools,stockHide=hideTools;
  showTools=function(group='sound'){
    if(sidebar.hidden)bodyScrollBeforeTools=window.scrollY;
    stockShow(group);
    document.documentElement.classList.add('tools-open');
    if(group==='sound')showSoundPart(soundPart);else scroll.scrollTop=0;
    sidebar.querySelectorAll('section[data-tool-group]').forEach(el=>{if(el.dataset.toolGroup!==group)el.hidden=true;});
    if(group!=='sound')soundNav.hidden=true;
  };
  hideTools=function(){stockHide();document.documentElement.classList.remove('tools-open');window.scrollTo(0,bodyScrollBeforeTools);};
  // Rebind controls that stored the earlier function reference.
  $('btn-sidebar-close').onclick=()=>hideTools();$('tool-shade').onclick=()=>hideTools();
  const help=$('help-modal').querySelector('.modal-box');
  const note=textNode('p','Sound controls: drag horizontally, type an exact value, or use − / +. Scroll in the space between controls. ACID RESET restores the mono low-pass sound without changing your notes.');
  help.insertBefore(note,$('help-keys'));
  document.querySelectorAll('input[type=range]').forEach(input=>{if(!input.dataset.cat)wireHorizontalRange(input);});
  syncSoundStatus();syncFadersFromState();
}



/* TRACE ENH-UI-01: Enhance strip under the sequencer. One lane (or All), one
 * Amount dial, one Feel, one primary action. Take metadata lives on the pattern
 * (pattern.enh[track] = {seed, amt, feel, base, out}) so it saves, undoes and
 * travels with copy/paste and scenes; captured song loops keep only the result.
 * If you edit an enhanced lane by hand, a per-step 3-way merge folds your edit
 * into the original, so the next take keeps it and nothing stacks. */
'use strict';
const Enhance=globalThis.AcidEnhance;
const ENH={target:null,amount:35,feel:'groove',summaries:{}};
const ENH_LANES=[['all','All'],['bass','303'],['acid2','TB 2'],['kick','Kick'],['snare','Snare'],['hat','Hats'],['clap','Clap']];
const enhKey=s=>JSON.stringify(C.migrateStep(s));
function enhPattern(){return APP.state.patterns[APP.state.currentPattern];}
function enhMeta(p,t){return p.enh?.[t]||null;}
function enhTargets(){return ENH.target==='all'?[...TRACKS]:[APP.runtime.editStep.track];}
function enhUntouched(p,t){const m=enhMeta(p,t);if(!m)return false;for(let i=0;i<C.NS;i++)if(enhKey(p[t][i])!==enhKey(C.unpackStep(m.out[i])))return false;return true;}
function enhBase(p,t){
  const m=enhMeta(p,t);
  if(!m)return p[t].map(s=>{const c=C.migrateStep(s);delete c.x;return c;});
  return Array.from({length:C.NS},(_,i)=>{
    const base=C.unpackStep(m.base[i]),out=C.unpackStep(m.out[i]),now=C.migrateStep(p[t][i]);
    if(enhKey(now)===enhKey(out))return base;
    if(out.x){ // an added ghost you touched: removed stays removed, edited becomes yours
      if(!now.on){const e=createEmptyStep();if(t!=='bass')e.rest=true;return e;}
      delete now.x;return now;
    }
    const res=C.migrateStep(base);
    for(const k of new Set([...Object.keys(now),...Object.keys(out)])){
      if(k==='l'||k==='x')continue;
      if(JSON.stringify(now[k])!==JSON.stringify(out[k])){if(now[k]===undefined)delete res[k];else res[k]=now[k];}
    }
    for(const k of new Set([...Object.keys(now.l),...Object.keys(out.l)])){
      if(now.l[k]!==out.l[k]){if(now.l[k]===undefined)delete res.l[k];else res.l[k]=now.l[k];}
    }
    delete res.x;return C.migrateStep(res);
  });
}
function enhHasHits(lane,n){for(let i=0;i<n;i++)if(lane[i].on&&!lane[i].rest)return true;return false;}
function enhLaneHasHits(p,t){return enhHasHits(enhMeta(p,t)?enhBase(p,t):p[t],patStepCount(p));}
function enhBusy(p){const map={};for(const t of TRACKS)map[t]=(enhMeta(p,t)?enhBase(p,t):p[t]).map(s=>!!s.on&&!s.rest&&!s.x);return map;}
function enhDrop(p,t,base){for(let i=0;i<C.NS;i++)p[t][i]=base[i];if(p.enh){delete p.enh[t];if(!Object.keys(p.enh).length)delete p.enh;}}
function enhRun(p,t,m,base,busy){return Enhance.enhanceLane({track:t,base,seed:m.seed,amount:m.amt,feel:m.feel,n:patStepCount(p),reso:p.reso||1,busy,params:APP.state.params});}
function enhApply(p,t,seed,busy){
  const base=enhBase(p,t);
  if(!enhHasHits(base,patStepCount(p))){if(enhMeta(p,t))enhDrop(p,t,base);return null;}
  const m={seed,amt:ENH.amount,feel:ENH.feel},res=enhRun(p,t,m,base,busy);
  for(let i=0;i<C.NS;i++)p[t][i]=res.lane[i];
  p.enh??={};p.enh[t]={...m,base:base.map(C.packStep),out:res.lane.map(C.packStep)};
  if(Object.keys(ENH.summaries).length>300)ENH.summaries={};
  ENH.summaries[t+':'+JSON.stringify(p.enh[t].out)]=res.summary;
  return res.summary;
}
function enhSummary(p,t){
  const m=enhMeta(p,t),key=t+':'+JSON.stringify(m.out);
  return ENH.summaries[key]??=enhRun(p,t,m,enhBase(p,t),enhBusy(p)).summary;
}
function enhNewSeed(){return 1+Math.floor(Math.random()*2147483000);}
function enhGo(){
  const p=enhPattern(),lanes=enhTargets().filter(t=>enhLaneHasHits(p,t));
  if(!lanes.length)return toast(ENH.target==='all'?'PLACE SOME HITS FIRST':'PLACE SOME '+(Enhance.LANE[lanes[0]||APP.runtime.editStep.track]||'303 / DRUM').toUpperCase()+' HITS FIRST');
  const fresh=lanes.every(t=>enhMeta(p,t)&&enhUntouched(p,t)),seed=enhNewSeed(),busy=enhBusy(p);
  for(const t of lanes){const m=enhMeta(p,t);enhApply(p,t,fresh||!m?seed:m.seed,busy);}
  commit(false);updateGridUI();
}
function enhRevert(){
  const p=enhPattern();let count=0;
  for(const t of enhTargets())if(enhMeta(p,t)){enhDrop(p,t,enhBase(p,t));count++;}
  if(!count)return;commit(false);updateGridUI();toast(count>1?'ORIGINAL LANES RESTORED':'ORIGINAL '+Enhance.LANE[enhTargets()[0]].toUpperCase()+' RESTORED');
}
// Amount / Feel re-derive enhanced lanes live from their originals.
function enhLive(){
  const p=enhPattern(),busy=enhBusy(p);let changed=false;
  for(const t of enhTargets()){const m=enhMeta(p,t);if(!m)continue;enhApply(p,t,m.seed,busy);changed=true;}
  if(changed)updateGridUI();else syncEnhanceUI();
  return changed;
}
function enhReadout(p,targets,withHits){
  const one=ENH.target!=='all',name=Enhance.LANE[targets[0]];
  if(!withHits.length)return one?`Place a few ${name} hits, then enhance. Nothing you place is ever removed.`:'Place some hits, then enhance. Nothing you place is ever removed.';
  const enhanced=targets.filter(t=>enhMeta(p,t));
  if(!enhanced.length)return 'Keeps every hit you placed and adds accents, ghosts, rolls and timing feel. Amount sets how far it goes.';
  if(one){const t=targets[0];return name+': '+Enhance.describe(enhSummary(p,t))+(enhUntouched(p,t)?'.':'. You edited this lane; ENHANCE folds your edits in.');}
  const tot={accent:0,ghost:0,ratchet:0,loose:0,feel:0,fill:false},pl=(n,a,b)=>n+' '+(n===1?a:b);
  for(const t of enhanced){const S=enhSummary(p,t);tot.accent+=S.accent;tot.ghost+=S.ghost+S.fill;tot.ratchet+=S.ratchet+(S.roll?1:0);tot.loose+=S.loose;tot.feel+=S.soft+S.nudge+S.gate+S.slide+S.tie+S.flam+(S.open>=0?1:0);tot.fill||=S.fill>0;}
  const parts=[];if(tot.accent)parts.push(pl(tot.accent,'accent','accents'));if(tot.feel)parts.push(pl(tot.feel,'dynamics or timing touch','dynamics and timing touches'));if(tot.ratchet)parts.push(pl(tot.ratchet,'ratchet or roll','ratchets and rolls'));if(tot.loose)parts.push(pl(tot.loose,'loosened hit','loosened hits'));if(tot.ghost)parts.push(pl(tot.ghost,'ghost note','ghost notes'));if(tot.fill)parts.push('fills on bar 4 of every 4');
  return enhanced.length+(enhanced.length===1?' lane':' lanes')+' enhanced'+(parts.length?': '+parts.join(', '):'')+'.';
}
function syncEnhanceUI(){
  const panel=$('enh-panel');if(!panel||!Enhance||!panel.dataset.ready)return;
  const p=enhPattern(),sel=APP.runtime.editStep.track,targets=enhTargets();
  panel.querySelectorAll('[data-enh-lane]').forEach(b=>{
    const id=b.dataset.enhLane,active=ENH.target==='all'?id==='all':id===sel;
    b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
    b.classList.toggle('has-enh',id==='all'?TRACKS.some(t=>enhMeta(p,t)):!!enhMeta(p,id));
  });
  document.querySelectorAll('.track-header').forEach(h=>h.classList.toggle('is-enhanced',!!enhMeta(p,h.id.slice(4))));
  const m=ENH.target==='all'?null:enhMeta(p,sel);
  if(m){ENH.amount=m.amt;ENH.feel=m.feel;}
  const input=$('enh-amount');if(input&&!input.dataset.dragging){input.value=String(ENH.amount);updateFaderVisual(input);}
  const feel=$('enh-feel');if(feel&&document.activeElement!==feel)feel.value=ENH.feel;
  const withHits=targets.filter(t=>enhLaneHasHits(p,t));
  const fresh=withHits.length>0&&withHits.every(t=>enhMeta(p,t)&&enhUntouched(p,t));
  const go=$('btn-enh-go');go.disabled=!withHits.length;
  go.textContent=(fresh?'NEW TAKE':'ENHANCE')+' '+(ENH.target==='all'?'ALL':(Enhance.LANE[sel]||'TB 2').toUpperCase());
  go.title=fresh?'Another interpretation of the same original':'Keep your hits, add the performance';
  $('btn-enh-revert').disabled=!targets.some(t=>enhMeta(p,t));
  $('enh-readout').textContent=enhReadout(p,targets,withHits);
}
function buildEnhanceAmount(){
  const col=document.createElement('div');col.className='param-control enh-amount';
  const input=document.createElement('input');Object.assign(input,{type:'range',id:'enh-amount',min:'0',max:'100',step:'1',className:'touch-range'});
  input.value=String(ENH.amount);input.setAttribute('aria-label','Enhance amount');
  const head=document.createElement('div');head.className='param-head';
  const label=document.createElement('label');label.htmlFor='enh-amount';label.textContent='Amount';
  const number=document.createElement('input');Object.assign(number,{type:'number',className:'param-number',min:'0',max:'100',step:'1',inputMode:'numeric'});number.value=input.value;number.setAttribute('aria-label','Enhance amount value');
  head.append(label,number);
  const emit=v=>{input.value=String(clamp(Math.round(v),0,100));input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));};
  const minus=button('−',()=>emit(Number(input.value)-5),'param-nudge'),plus=button('+',()=>emit(Number(input.value)+5),'param-nudge');
  minus.setAttribute('aria-label','Less enhancement');plus.setAttribute('aria-label','More enhancement');
  const row=document.createElement('div');row.className='param-slider-row';row.append(minus,input,plus);col.append(head,row);
  input.addEventListener('input',()=>{ENH.amount=Number(input.value);updateFaderVisual(input);enhLive();});
  input.addEventListener('change',()=>{ENH.amount=Number(input.value);if(enhTargets().some(t=>enhMeta(enhPattern(),t)))commit(false);});
  number.addEventListener('change',()=>{if(Number.isFinite(number.valueAsNumber))emit(number.valueAsNumber);else number.value=input.value;});
  number.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();number.blur();}});
  wireHorizontalRange(input);updateFaderVisual(input);
  return col;
}
function wireEnhance(){
  const panel=$('enh-panel');if(!panel||!Enhance)return;
  const lanes=$('enh-lanes');
  for(const[id,label]of ENH_LANES){
    const b=button(label,()=>{if(id==='all')ENH.target='all';else{ENH.target=null;selectStepForEdit(id,APP.runtime.editStep.idx);}syncEnhanceUI();},'mini');
    b.dataset.enhLane=id;b.setAttribute('aria-label',id==='all'?'Enhance all lanes':'Enhance '+label);lanes.append(b);
  }
  $('enh-amount-slot').replaceWith(buildEnhanceAmount());
  setOptions($('enh-feel'),Object.entries(Enhance.FEELS).map(([k,f])=>[k,f.label]),ENH.feel);
  $('enh-feel').addEventListener('change',()=>{ENH.feel=$('enh-feel').value;if(enhLive())commit(false);});
  $('btn-enh-go').onclick=run(enhGo);$('btn-enh-revert').onclick=run(enhRevert);
  const help=$('help-modal').querySelector('.modal-box');
  help.insertBefore(textNode('p','Enhance: place the hits you want, pick a lane (or All) and press ENHANCE. Your hits stay exactly where they are; it adds accents, softer secondary hits, laid-back timing, ratchets, rolls and quiet ghost notes, with fills on bar 4 of every 4. Amount only adds or removes detail from the same take; NEW TAKE gives a different interpretation of your original; ORIGINAL puts the lane back. Purple dashed cells are added ghosts, dashed cells may skip, ticks at the top are ratchets.'),$('help-keys'));
  panel.dataset.ready='1';syncEnhanceUI();
}


/* TRACE STAB-UI-01: Acid Stab pads. Four in-key notes; press = hit, hold = sustain,
 * drag sideways = pitch bend, drag up = open the filter. SNAP lands the hit on the
 * next 16th while playing; REC writes note, shape and held length into the loop
 * (pattern.stabs), which then plays on the 303 lane's clock, mute and song clips. */
'use strict';
const STAB={rec:false,held:null,warned:false};
const STAB_NAMES={0:'Root',1:'♭2',2:'2',3:'♭3',4:'3',5:'4',6:'♭5',7:'5',8:'♭6',9:'6',10:'♭7',11:'7',12:'Oct',14:'2 ↑',15:'♭3 ↑',16:'3 ↑',17:'4 ↑',19:'5 ↑'};
function stabRootPc(){
  const sc=APP.state.params.scale;if(sc.lock)return sc.root;
  const p=APP.state.patterns[APP.state.currentPattern],counts=new Array(12).fill(0);let first=true;
  for(let i=0;i<patStepCount(p);i++){const s=p.bass[i];if(!s.on||s.rest)continue;counts[((s.n%12)+12)%12]+=first?1.5:1;first=false;}
  const max=Math.max(...counts);return max>0?counts.indexOf(max):0;
}
function stabIntervals(){
  const sc=APP.state.params.scale,ints=sc.lock&&sc.mode!=='chromatic'?C.SCALE_INTERVALS[sc.mode]:null;
  // TRACE STAB-04: pads span an octave and a half (root, 5th, octave, octave + 3rd), all in key.
  if(!ints)return [0,7,12,15];
  const near=t=>ints.reduce((b,x)=>Math.abs(x-t)<Math.abs(b-t)?x:b,ints[0]);
  return [0,near(7),12,12+near(3.4)];
}
function stabNotes(){
  const pc=stabRootPc(),base=pc+APP.state.stab.oct*12; // root sits at C2–B2 (65–123 Hz) at octave 0
  return stabIntervals().map(i=>({n:clamp(base+i,-36,36),name:STAB_NAMES[i]||String(i)}));
}
function stabStepDur(){const p=APP.state.patterns[APP.state.currentPattern];return secondsPer16th()*(p.reso||1);}
function stabStartTime(){
  const ctx=engine.ctx,now=ctx.currentTime;
  if(!APP.state.stab.snap||!APP.runtime.isPlaying)return now;
  const s=APP.runtime.sched,beat=secondsPer16th(),origin=s.nextNoteTime-s.tick*beat;
  return origin+Math.ceil((now-origin)/beat)*beat;
}
function stabRecordIndex(t){
  const p=APP.state.patterns[APP.state.currentPattern],reso=p.reso||1,n=patStepCount(p),total=patternTicks(p),s=APP.runtime.sched;
  const ticks=s.patternTick-(s.nextNoteTime-t)/secondsPer16th(),pos=(((ticks%total)+total)%total)/reso;
  return Math.round(pos)%n;
}
function stabPadEl(i){return $('stab-pads')?.children[i]||null;}
function stabPadState(i,state,ring){
  const el=stabPadEl(i);if(!el)return;
  el.classList.remove('firing','ringing');void el.offsetWidth;
  if(state)el.classList.add(state);if(ring)el.style.setProperty('--ring',ring+'s');
}
function stabOutputDelay(){const cal=recLatency();if(cal!==null)return cal;const c=engine.ctx;return c?(c.outputLatency||0)+(c.baseLatency||0):0;}
function recLatency(){try{const v=localStorage.getItem('acidx.recLatency'+(engine.latencyMode==='playback'?'.stable':''));return v===null?null:clamp(Number(v)||0,0,.8);}catch{return null;}}
function stabLatencyNote(){
  const el=$('stab-latency');if(!el||!engine.ctx)return;const d=stabOutputDelay();
  el.hidden=d<0.06;if(!el.hidden)el.textContent=`This device reports ${Math.round(d*1000)} ms of audio output delay (Bluetooth adds the most). Hits you play by hand arrive that late; REC corrects for it when it places hits in the loop.`;
}
function stabDown(i,id,x,y){
  const prev=STAB.held;if(prev)prev.superseded=true;
  const h={i,id,x0:x,y0:y,started:false,released:false,superseded:false};STAB.held=h;
  const start=()=>{
    if(h.superseded)return;
    const note=stabNotes()[i].n,shape=APP.state.stab.shape,t=stabStartTime();
    engine.stabHeld=true;engine.stabDown(note,shape,t);Object.assign(h,{started:true,t0:t,note,shape});
    if(STAB.rec){
      if(APP.runtime.isPlaying&&APP.runtime.mode==='jam'){
        const heard=APP.state.stab.snap?t:engine.ctx.currentTime-stabOutputDelay();
        const p=APP.state.patterns[APP.state.currentPattern],idx=stabRecordIndex(heard);
        p.stabs??=Array(C.NS).fill(0);p.stabs[idx]={n:note,sh:shape,len:1};h.rec={p,idx};
        APP.runtime.stabSkip={idx,until:engine.ctx.currentTime+Math.max(.3,stabStepDur()*1.5)};renderStabStrip();
      }else if(!STAB.warned){STAB.warned=true;toast('PRESS PLAY TO RECORD STABS INTO THE LOOP');}
    }
    if(h.released)stabUp(h.id,true);
    stabLatencyNote();
  };
  // Sound first, screen second: with audio running, the hit is scheduled inside the input event itself.
  if(engine.ctx?.state==='running')start();else run(async()=>{await ensureAudio();start();})();
  requestAnimationFrame(()=>{if(prev&&prev.i!==i)stabPadState(prev.i,null);if(!h.released&&!h.superseded)stabPadState(i,'firing');});
}
function stabUp(id,force=false){
  const h=STAB.held;if(!h||h.id!==id||h.superseded)return;
  h.released=true;if(!h.started&&!force)return;
  engine.stabHeld=false;const now=engine.ctx.currentTime;engine.stabUp(now);
  const sh=AcidVoice.STABS[h.shape]||AcidVoice.STABS.bow;stabPadState(h.i,'ringing',sh.ring);
  if(h.rec){const len=clamp(Math.round((Math.max(now,h.t0)-h.t0)/stabStepDur()),1,C.NS),ev=h.rec.p.stabs?.[h.rec.idx];if(ev)ev.len=len;commit(false);renderStabStrip();}
  STAB.held=null;
}
function stabBendFrom(e){
  const h=STAB.held;if(!h||h.id!==e.pointerId||!h.started)return;
  const dx=e.clientX-h.x0,dy=h.y0-e.clientY,dz=v=>Math.sign(v)*Math.max(0,Math.abs(v)-8);
  engine.stabBend(clamp(dz(dx)/110*12,-12,12),clamp(dz(dy)*22,-3600,3600));
}
function renderStabPads(){
  const wrap=$('stab-pads');if(!wrap)return;const notes=stabNotes();
  if(wrap.children.length!==4){
    wrap.replaceChildren();
    notes.forEach((_,i)=>{
      const b=document.createElement('button');b.type='button';b.className='stab-pad';b.dataset.stab=i;
      b.append(document.createElement('b'),document.createElement('small'));
      b.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;e.preventDefault();b.setPointerCapture(e.pointerId);stabDown(i,e.pointerId,e.clientX,e.clientY);});
      b.addEventListener('pointermove',stabBendFrom);
      for(const ev of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,e=>stabUp(e.pointerId));
      b.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();e.stopPropagation();stabDown(i,'kb'+i,0,0);}});
      b.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();e.stopPropagation();stabUp('kb'+i);}});
      b.addEventListener('contextmenu',e=>e.preventDefault());
      wrap.append(b);
    });
  }
  notes.forEach((nt,i)=>{const b=wrap.children[i];b.children[0].textContent=noteName(nt.n);b.children[1].textContent=nt.name;b.setAttribute('aria-label','Stab '+noteName(nt.n)+', '+nt.name+' (key '+(i+1)+')');});
}
function renderStabStrip(){
  const box=$('stab-rec-row'),cells=$('stab-cells');if(!box||!cells)return;
  const p=APP.state.patterns[APP.state.currentPattern],n=patStepCount(p),has=!!p.stabs?.some(Boolean);
  box.hidden=!STAB.rec&&!has;if(box.hidden)return;
  if(cells.children.length!==C.NS){cells.replaceChildren();for(let i=0;i<C.NS;i++){const c=document.createElement('button');c.type='button';c.className='stab-cell';c.addEventListener('click',()=>{const q=APP.state.patterns[APP.state.currentPattern];if(!q.stabs?.[i])return;q.stabs[i]=0;if(!q.stabs.some(Boolean))delete q.stabs;commit(false);renderStabStrip();});cells.append(c);}}
  [...cells.children].forEach((c,i)=>{const ev=p.stabs?.[i];c.disabled=i>=n||!ev;c.classList.toggle('on',!!ev);c.classList.toggle('off-loop',i>=n);
    c.setAttribute('aria-label',ev?`Step ${i+1}: ${noteName(ev.n)} ${AcidVoice.STABS[ev.sh]?.label||''}, ${ev.len} step${ev.len>1?'s':''}. Tap to remove.`:`Step ${i+1}: empty`);
    c.style.setProperty('--len',ev?Math.min(ev.len,n-i):1);});
  $('btn-stab-clear').disabled=!has;
}
function syncStabUI(){
  const st=APP.state.stab;
  document.querySelectorAll('[data-stab-shape]').forEach(b=>{const on=b.dataset.stabShape===st.shape;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  $('btn-stab-snap').classList.toggle('active',st.snap);$('btn-stab-snap').setAttribute('aria-pressed',String(st.snap));
  $('btn-stab-rec').classList.toggle('rec-on',STAB.rec);$('btn-stab-rec').setAttribute('aria-pressed',String(STAB.rec));
  $('stab-oct').textContent='Octave '+(st.oct>0?'+':'')+st.oct;$('btn-stab-oct-down').disabled=st.oct<=-2;$('btn-stab-oct-up').disabled=st.oct>=1;
  renderStabPads();renderStabStrip();stabLatencyNote();
}
function wireStab(){
  if(!$('mod-stab'))return;
  const shapes=$('stab-shapes');
  for(const[id,sh]of Object.entries(AcidVoice.STABS)){const b=button(sh.label.toUpperCase(),()=>{APP.state.stab.shape=id;saveStateDebounced();syncStabUI();},'mini');b.dataset.stabShape=id;shapes.append(b);}
  $('btn-stab-snap').onclick=()=>{APP.state.stab.snap=!APP.state.stab.snap;saveStateDebounced();syncStabUI();};
  $('btn-stab-rec').onclick=()=>{STAB.rec=!STAB.rec;STAB.warned=false;syncStabUI();};
  $('btn-stab-oct-down').onclick=()=>{APP.state.stab.oct=clamp(APP.state.stab.oct-1,-2,1);saveStateDebounced();syncStabUI();};
  $('btn-stab-oct-up').onclick=()=>{APP.state.stab.oct=clamp(APP.state.stab.oct+1,-2,1);saveStateDebounced();syncStabUI();};
  $('stab-pane').prepend(buildPlaySurface('page'));$('tab-stab').textContent='PLAY';
  $('btn-stab-clear').onclick=()=>{const p=APP.state.patterns[APP.state.currentPattern];if(!p.stabs)return;delete p.stabs;commit(false);renderStabStrip();toast('RECORDED STABS CLEARED');};
  // Keys 1–4 play the pads (ignored while typing or inside the tools drawer).
  const held=new Set();
  document.addEventListener('keydown',e=>{
    if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||isTypingTarget(e)||APP.runtime.view!=='jam')return;
    const i=['1','2','3','4','5','6','7','8'].indexOf(e.key);if(i<0||held.has(i))return;if(VOC.tab==='vocal'&&i<4){e.preventDefault();vocPadDown(i);return;}held.add(i);e.preventDefault();keyDown(i,{pointerId:'key'+i,clientX:0,clientY:0},document.querySelector('.play-pad')||document.body);
  });
  document.addEventListener('keyup',e=>{const i=['1','2','3','4','5','6','7','8'].indexOf(e.key);if(i<0||!held.has(i))return;held.delete(i);keyUp({pointerId:'key'+i});});
  window.addEventListener('blur',()=>{for(const i of held)keyUp({pointerId:'key'+i});held.clear();});
  const help=$('help-modal').querySelector('.modal-box');
  help.insertBefore(textNode('p','PLAY › DRUMS: KICK, SNARE, CLAP, HAT, OPEN HAT pads (keys 1–5). Hit higher on a pad for a harder hit. REPEAT 1/8, 1/16 or 1/32: hold a pad for a roll locked to the beat. With REC on, every hit lands on the nearest step with its strength; UNDO TAKE puts all four drum rows back.'),$('help-keys'));help.insertBefore(textNode('p','On the step grid: tap a row name to open that track\u2019s knobs under the row (TONE or CUTOFF, DECAY, PITCH, DRIVE, FILTER, LEVEL in the same order on every track; RESO + ENV on the 303 lines, PUNCH on the kick, SNAP on the snare). Double-tap a row name to mute it. Drag up / down on a lit drum step = how hard it hits, keep going up for a roll ×2–×4; on a lit 303 / TB 2 step = its note. Drag across from an empty step to paint hits. The grid no longer scrolls the page: scroll from the row names or outside the steps.'),$('help-keys'));help.insertBefore(textNode('p','Recording held notes: with REC on, hold a 303 or TB 2 pad and the loop writes TIE steps for as long as you hold it, so it plays back as one long note. Hold one pad and press the next = slide.'),$('help-keys'));help.insertBefore(textNode('p','PLAY pads (dock PADS › PLAY, keys 1–8): one set of eight in-key pads for the stab, the 303, TB 2 or a vocal slice. STAB: hold to sustain, drag sideways to bend, drag up to open the filter. 303 / TB 2: top half = accent, hold one pad and press the next = slide. REC writes what you play into this loop; the strip under the pads shows it: tap a cell to delete one hit, CLEAR wipes that lane, UNDO TAKE puts the loop back to before you pressed REC. SYNC measures your phone + headphones delay once so recorded hits land where you heard them.'),$('help-keys'));help.insertBefore(textNode('p','Acid Stab (old): press a pad (or keys 1–4) for a one-off 303 hit on its own voice, so the bassline keeps running. Hold to sustain, drag sideways to bend pitch, drag up to open the filter. Bow drops in pitch, Rubber bounces, Squelch is all filter, Dub rings into the delay. SNAP lands hits on the next 16th; REC writes them into the loop while it plays.'),$('help-keys'));
  syncStabUI();
}

/* TRACE FILTER-VIEW-01: live 303 filter response. Draws the analytic response of
 * the active model (ladder: 4 one-pole stages, feedback with 150 Hz high-pass;
 * classic: resonant biquad into a Butterworth stage) at the cutoff the ladder
 * reports from the audio thread, so the peak rides the envelope as it plays. */
const FV={hz:'',model:''};
function fvComplex(re,im){return {re,im};}
function cMul(a,b){return {re:a.re*b.re-a.im*b.im,im:a.re*b.im+a.im*b.re};}
function cDiv(a,b){const d=b.re*b.re+b.im*b.im||1e-12;return {re:(a.re*b.re+a.im*b.im)/d,im:(a.im*b.re-a.re*b.im)/d};}
function cAdd(a,b){return {re:a.re+b.re,im:a.im+b.im};}
function cAbs(a){return Math.hypot(a.re,a.im);}
function fvResponse(f,fc,k,type,ladder,resDb,res=80){
  if(ladder){
    const one={re:1,im:0},G=cDiv(one,{re:1,im:f/fc}),G2=cMul(G,G),G4=cMul(G2,G2),HP=cDiv({re:0,im:f/30},{re:1,im:f/30});
    const u=cDiv(one,cAdd(one,cMul({re:k,im:0},cMul(HP,G4))));
    const oneMinus={re:1-G.re,im:-G.im},hp2=cMul(oneMinus,oneMinus);
    const y=type==='bandpass'?cMul({re:4,im:0},cMul(G2,hp2)):type==='highpass'?hp2:G4;
    return cAbs(cMul(y,u));
  }
  const Q=Math.pow(10,resDb/20),x=f/fc,x2=f/(fc*1.18);
  const bq=(xx,q)=>{const den={re:1-xx*xx,im:xx/q};return type==='highpass'?cAbs(cDiv({re:-xx*xx,im:0},den)):type==='bandpass'?cAbs(cDiv({re:0,im:xx/q},den)):1/cAbs(den);};
  return bq(x,type==='bandpass'?0.7+res*0.11:Q)*(type==='lowpass'?bq(x2,0.7071):1);
}
function fvHz(f){return f>=1000?(f/1000).toFixed(f>=10000?0:1)+' kHz':Math.round(f)+' Hz';}
function syncFilterModelUI(){
  const avail=engine.ladder!==false&&!!window.AudioWorkletNode,model=avail&&APP.state.params.syn.model==='ladder-v2'?'ladder':'classic';
  if(FV.model===model+avail)return;FV.model=model+avail;
  for(const id of ['btn-filter-model','btn-filter-model-2']){const b=$(id);if(!b)continue;b.textContent=model==='ladder'?'LADDER':'CLASSIC';b.classList.toggle('active',model==='ladder');
    b.disabled=!avail;b.title=avail?(model==='ladder'?'Ladder filter: darker, saturating. Tap for Classic, the original sound.':'Classic filter: the original sound. Tap to try the Ladder.'):'The ladder needs AudioWorklet, which this browser did not load.';}
}
function toggleFilterModel(){
  const syn=APP.state.params.syn;syn.model=syn.model==='ladder-v2'?'classic':'ladder-v2';
  commit(false);refreshParamsToAudioAndUI();syncFilterModelUI();toast(syn.model==='ladder-v2'?'LADDER FILTER':'CLASSIC FILTER (ORIGINAL SOUND)');
}
function drawFilterView(){
  syncFilterModelUI();
  const cv=$('filter-view');if(!cv||APP.runtime.view!=='jam'||!cv.offsetParent)return;
  const w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;
  const dpr=Math.min(2,window.devicePixelRatio||1);if(cv.width!==Math.round(w*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);}
  const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
  const syn=APP.state.params.syn,sr=engine.ctx?.sampleRate||48000,base=AcidVoice.settings(syn,{},sr);
  const ladder=engine.ladder!==false&&!!window.AudioWorkletNode&&syn.model==='ladder-v2';
  let voice=null,lvl=0;for(const v of [...(engine.nodes.voicePool||[]),engine.nodes.stabVoice].filter(Boolean)){const a=v.vca.gain.value;if(a>lvl){lvl=a;voice=v;}}
  const s=voice&&lvl>.003?voice.settings:base;
  let fc=s.cutoffHz;if(voice&&lvl>.003&&ladder&&voice.liveFc)fc=voice.liveFc;
  const type=s.filterType||'lowpass',k=s.ladderK,resDb=s.resonanceDb,res=s.res;
  const fmin=30,fmax=16000,lo=Math.log(fmin),span=Math.log(fmax)-lo,top=4,bottom=h-3,dbTop=24,dbBot=-48;
  const X=f=>(Math.log(f)-lo)/span*w,Y=db=>top+(dbTop-clamp(db,dbBot,dbTop))/(dbTop-dbBot)*(bottom-top);
  g.strokeStyle='rgba(255,255,255,.07)';g.lineWidth=1;g.beginPath();
  for(const f of [100,1000,10000]){g.moveTo(Math.round(X(f))+.5,0);g.lineTo(Math.round(X(f))+.5,h);}
  g.moveTo(0,Math.round(Y(0))+.5);g.lineTo(w,Math.round(Y(0))+.5);g.stroke();
  const ref=ladder?fvResponse(fmin,fc,k,type,true,resDb,res):1,pts=[];
  for(let i=0;i<=120;i++){const f=Math.exp(lo+span*i/120),m=fvResponse(f,fc,k,type,ladder,resDb,res)/(type==='lowpass'?ref:1);pts.push([X(f),Y(20*Math.log10(m+1e-9))]);}
  const live=Math.min(1,lvl/.5),alpha=.4+.6*live;
  const grad=g.createLinearGradient(0,top,0,bottom);grad.addColorStop(0,`rgba(184,255,0,${.30*alpha})`);grad.addColorStop(1,'rgba(184,255,0,0)');
  g.beginPath();g.moveTo(pts[0][0],bottom);for(const[x,y]of pts)g.lineTo(x,y);g.lineTo(pts.at(-1)[0],bottom);g.closePath();g.fillStyle=grad;g.fill();
  g.beginPath();for(let i=0;i<pts.length;i++){const[x,y]=pts[i];i?g.lineTo(x,y):g.moveTo(x,y);if(y>=bottom-.5)break;}g.strokeStyle=`rgba(200,255,90,${.55+.45*live})`;g.lineWidth=2;g.stroke();
  const px=X(clamp(fc,fmin,fmax)),py=Y(20*Math.log10(fvResponse(fc,fc,k,type,ladder,resDb,res)/(type==='lowpass'?ref:1)));
  g.beginPath();g.arc(px,py,3.5+2.5*live,0,Math.PI*2);g.fillStyle=`rgba(236,255,190,${.6+.4*live})`;g.fill();
  const hz=fvHz(fc);if(hz!==FV.hz){FV.hz=hz;const el=$('fv-hz');if(el)el.textContent=hz;}
}
function wireFilterView(){
  const quick=document.querySelector('.quick-sound');if(!quick)return;
  const wrap=document.createElement('div');wrap.className='filter-view';
  const head=document.createElement('div');head.className='fv-head';
  const label=textNode('span','Filter','fv-label'),hz=textNode('span','','fv-hz');hz.id='fv-hz';
  const toggle=button('LADDER',toggleFilterModel,'mini');toggle.id='btn-filter-model';
  head.append(label,hz,toggle);
  const cv=document.createElement('canvas');cv.id='filter-view';cv.setAttribute('role','img');cv.setAttribute('aria-label','Live 303 filter response. The peak moves with cutoff, envelope and accent.');
  wrap.append(head,cv);quick.prepend(wrap);
  const modes=document.querySelector('#sound-advanced .sound-modes')||document.querySelector('.sound-modes');
  if(modes){const b=button('LADDER',toggleFilterModel);b.id='btn-filter-model-2';modes.append(b);}
  syncFilterModelUI();drawFilterView();
}


/* TRACE VOCAL-UI-01: Vocal sampler. Clips come from ElevenLabs (text + a voice in
 * your account), the microphone, or a file, and are stored like every other sample
 * (IndexedDB + JSON export). The ElevenLabs API key lives only in this browser's
 * localStorage, outside APP.state, so it is never part of a project save, scene,
 * undo snapshot or export. Silence is trimmed, three onsets become chop points,
 * and the phrase can loop on bar lines every 1/2/4/8 bars while the transport runs.
 * API: POST /v1/text-to-speech/{voice_id}, GET /v1/voices, GET /v1/models, header xi-api-key. */
'use strict';
const VOC={tab:'stab',anchor:null,busy:false,rec:null,recTimer:null,src:'eleven',fxKey:'',fxCtx:null,waveKey:'',optKey:'',wired:false};
const EL_KEY='acidx.elevenlabs.key',EL_PREFS='acidx.elevenlabs.prefs',EL_API='https://api.elevenlabs.io';
const VOC_FX=[['filter','Filter',-100,100,v=>v<0?'Low-pass '+(-v):v>0?'High-pass '+v:'Open'],['pitch','Pitch',-12,12,v=>(v>0?'+':'')+v+' st'],['crush','Crush',0,100,v=>String(v)],['delay','Delay',0,100,v=>String(v)],['verb','Reverb',0,100,v=>String(v)],['level','Level',0,100,v=>String(v)]];
function elKey(){try{return localStorage.getItem(EL_KEY)||'';}catch{return '';}}
function elPrefs(){try{return JSON.parse(localStorage.getItem(EL_PREFS)||'{}')||{};}catch{return {};}}
function elSavePrefs(p){try{localStorage.setItem(EL_PREFS,JSON.stringify({...elPrefs(),...p}));}catch{}}
function vocStatus(text,warn=false){const el=$('voc-status');if(!el)return;el.textContent=text||'';el.classList.toggle('warn',!!warn);}
async function elFetch(path,opts={}){
  const key=elKey();if(!key)throw new Error('Add your ElevenLabs API key first.');
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),opts.timeoutMs||45000);let res;
  try{res=await fetch(EL_API+path,{...opts,headers:{'xi-api-key':key,...(opts.headers||{})},signal:ctrl.signal,credentials:'omit'});}
  catch(e){throw new Error(e.name==='AbortError'?'ElevenLabs took too long to answer. Try again.':'Could not reach ElevenLabs from this page (offline, or the browser refused the request). You can still make the line on elevenlabs.io, download it, and use IMPORT.');}
  finally{clearTimeout(timer);}
  if(!res.ok){
    let msg='';try{const j=await res.json(),d=j?.detail;msg=typeof d==='string'?d:d?.message||d?.status||j?.message||'';}catch{}
    const m=msg?': '+String(msg).replace(/[.\s]*$/,'.'):'.';
    if(res.status===401)throw new Error('ElevenLabs rejected the API key'+m+' Check the key or its permissions.');
    if(res.status===429)throw new Error('ElevenLabs is rate-limiting or the quota is used up'+m);
    throw new Error('ElevenLabs error '+res.status+m);
  }
  return res;
}
async function elLoadVoices(){
  vocStatus('Loading your voices…');
  const [vr,mr]=await Promise.allSettled([elFetch('/v1/voices').then(r=>r.json()),elFetch('/v1/models').then(r=>r.json())]);
  if(vr.status==='rejected')throw vr.reason;
  const voices=(Array.isArray(vr.value?.voices)?vr.value.voices:[]).filter(v=>typeof v?.voice_id==='string').map(v=>({id:v.voice_id.slice(0,64),name:C.safeText(v.name,'Voice',60),cat:C.safeText(v.category,'',24)}))
    .sort((a,b)=>(a.cat==='premade')-(b.cat==='premade')||a.name.localeCompare(b.name));
  const models=mr.status==='fulfilled'&&Array.isArray(mr.value)?mr.value.filter(m=>typeof m?.model_id==='string'&&m.can_do_text_to_speech!==false).map(m=>({id:m.model_id.slice(0,64),name:C.safeText(m.name,m.model_id,60)})):[];
  const p=elPrefs(),voiceId=voices.some(v=>v.id===p.voiceId)?p.voiceId:voices[0]?.id||'';
  const modelId=models.some(m=>m.id===p.modelId)?p.modelId:(models.find(m=>m.id==='eleven_multilingual_v2')||models[0])?.id||'eleven_multilingual_v2';
  elSavePrefs({voices,models,voiceId,modelId});renderElControls();
  vocStatus(voices.length?`${voices.length} voice${voices.length>1?'s':''} loaded. Your own voices are listed first.`:'No voices found on this account.',!voices.length);
}
async function elGenerate(){
  const text=$('voc-text').value.replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim().slice(0,2000);if(!text)throw new Error('Type the line you want spoken.');
  const p=elPrefs();if(!p.voiceId)throw new Error('Load your voices and pick one first.');
  const voice=(p.voices||[]).find(v=>v.id===p.voiceId),stability=clamp((p.stability??75)/100,0,1);
  VOC.busy=true;syncVocalUI();vocStatus('Generating…');
  try{
    const res=await elFetch(`/v1/text-to-speech/${encodeURIComponent(p.voiceId)}?output_format=mp3_44100_128`,{method:'POST',timeoutMs:45000+text.length*60,
      headers:{'Content-Type':'application/json',Accept:'audio/mpeg'},
      body:JSON.stringify({text,model_id:p.modelId||'eleven_multilingual_v2',voice_settings:{stability,similarity_boost:.75}})});
    const bytes=await res.arrayBuffer();if(bytes.byteLength<256)throw new Error('ElevenLabs returned no audio.');
    await vocalAddBytes(bytes,`${voice?.name||'Voice'}: ${text}`,'eleven','audio/mpeg');
    vocStatus(`Added. That line used ${text.length} characters of your ElevenLabs quota.`);
  }finally{VOC.busy=false;syncVocalUI();}
}
/* Trim leading/trailing silence, normalise the peak, and find three onsets to chop at. */
function vocalAnalyze(buffer){
  const sr=buffer.sampleRate,chs=Array.from({length:buffer.numberOfChannels},(_,c)=>buffer.getChannelData(c)),N=buffer.length,dur=buffer.duration;
  const hop=Math.max(1,Math.round(sr*.01)),frames=Math.max(1,Math.ceil(N/hop)),env=new Float32Array(frames);let peak=0,maxE=0;
  for(let f=0;f<frames;f++){let e=0;const a=f*hop,b=Math.min(N,a+hop);for(let i=a;i<b;i++){let s=0;for(const c of chs)s+=c[i];s/=chs.length;e+=s*s;const ab=Math.abs(s);if(ab>peak)peak=ab;}env[f]=Math.sqrt(e/Math.max(1,b-a));if(env[f]>maxE)maxE=env[f];}
  if(!(maxE>1e-5))return {start:0,end:dur,chops:[dur*.25,dur*.5,dur*.75],gain:1};
  const thr=maxE*.035;let first=0,last=frames-1;while(first<frames-1&&env[first]<thr)first++;while(last>first&&env[last]<thr)last--;
  const start=Math.max(0,first*hop/sr-.012),end=Math.min(dur,(last+1)*hop/sr+.08),len=end-start;
  const cands=[];for(let f=first+2;f<last;f++){if(env[f]<thr)continue;const flux=Math.log(env[f]+1e-4)-Math.log(env[f-2]+1e-4);if(flux>.35&&env[f]>=env[f-1]&&env[f]>=(env[f+1]??0)*.85)cands.push({t:f*hop/sr-.01,w:flux*Math.sqrt(env[f]/maxE)});}
  cands.sort((a,b)=>b.w-a.w);const chops=[],gap=Math.max(.08,len*.1);
  for(const c of cands){if(chops.length===3)break;if(c.t<start+len*.06||c.t>end-len*.08)continue;if(chops.every(x=>Math.abs(x-c.t)>=gap))chops.push(c.t);}
  while(chops.length<3){const pts=[start,...chops.slice().sort((a,b)=>a-b),end];let bi=0,bw=0;for(let i=0;i<pts.length-1;i++)if(pts[i+1]-pts[i]>bw){bw=pts[i+1]-pts[i];bi=i;}chops.push(pts[bi]+bw/2);}
  chops.sort((a,b)=>a-b);
  return {start,end,chops:chops.map(t=>Math.round(t*1000)/1000),gain:clamp(.89/Math.max(peak,1e-4),.1,8)};
}
async function vocalAddBytes(bytes,name,src,type){
  const ext=type.includes('mpeg')?'.mp3':type.includes('webm')?'.webm':type.includes('mp4')?'.m4a':type.includes('wav')?'.wav':'';
  const file=new File([bytes],name.replace(/[^\w .:'-]/g,'').slice(0,48).trim()+ext,{type:type.split(';')[0]||'audio/mpeg'});
  return vocalAddAsset(await addAudioFile(file,'vocal'),name,src);
}
function vocalAddAsset(asset,name,src){
  const a=vocalAnalyze(asset.buffer),v=APP.state.vocal;
  const clip={id:asset.id,name:C.safeText(name,'Vocal',60),src,start:+a.start.toFixed(3),end:+a.end.toFixed(3),chops:a.chops,gain:+a.gain.toFixed(3)};
  v.clips=[clip,...v.clips.filter(c=>c.id!==clip.id)].slice(0,24);v.active=clip.id;
  commit(false);if($('voc-new'))$('voc-new').open=false;syncVocalUI();return clip;
}
async function vocRecordToggle(){
  if(VOC.rec){VOC.rec.stop();return;}
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('This browser cannot record from the microphone.');
  let stream;
  try{stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:false,autoGainControl:false}});}
  catch(e){throw new Error(e.name==='NotAllowedError'?'Microphone access was blocked. Allow it for this page, then try again.':'No microphone available ('+e.message+').');}
  const type=['audio/webm;codecs=opus','audio/webm','audio/mp4'].find(t=>MediaRecorder.isTypeSupported?.(t))||'';
  const mr=new MediaRecorder(stream,type?{mimeType:type}:undefined),chunks=[],t0=performance.now();
  VOC.rec={stop:()=>{if(mr.state!=='inactive')mr.stop();}};
  mr.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
  mr.onstop=()=>run(async()=>{
    stream.getTracks().forEach(t=>t.stop());clearInterval(VOC.recTimer);VOC.rec=null;syncVocalUI();
    const blob=new Blob(chunks,{type:mr.mimeType||type||'audio/webm'});if(blob.size<800)throw new Error('The recording was empty.');
    await vocalAddBytes(await blob.arrayBuffer(),'Mic '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}),'mic',blob.type||'audio/webm');vocStatus('Recording added.');
  })();
  mr.start(250);$('voc-rec-time').textContent='0.0 s';
  VOC.recTimer=setInterval(()=>{const s=(performance.now()-t0)/1000;$('voc-rec-time').textContent=s.toFixed(1)+' s';if(s>=20)VOC.rec?.stop();},100);
  syncVocalUI();vocStatus('Recording… tap STOP when done (20 s max).');
}
function vocClip(){const v=APP.state.vocal;return v.clips.find(c=>c.id===v.active)||null;}
function vocBuffer(c){return c?engine.assets.get(c.id)?.buffer||null:null;}
function vocSlices(c){const pts=[c.start,...c.chops,c.end];return [0,1,2,3].map(i=>[pts[i],pts[i+1]]);}
function vocEnsureFx(){if(engine.ctx&&(VOC.fxCtx!==engine.ctx||VOC.fxKey!==JSON.stringify(APP.state.vocal.fx))){VOC.fxCtx=engine.ctx;VOC.fxKey=JSON.stringify(APP.state.vocal.fx);engine.vocalFx(APP.state.vocal.fx);}}
function vocPlay(which,time){
  const c=vocClip(),b=vocBuffer(c);if(!c||!b)return false;vocEnsureFx();
  const [from,to]=which==='phrase'?[c.start,c.end]:vocSlices(c)[which];
  engine.vocalPlay(b,from,to,time,Math.pow(2,APP.state.vocal.fx.pitch/12),c.gain);return true;
}
function vocFlash(which){const el=which==='phrase'?$('voc-phrase'):$('voc-chops')?.children[which];if(!el)return;el.classList.remove('hit');void el.offsetWidth;el.classList.add('hit');}
function vocPadDown(which){
  const go=()=>{if(!vocPlay(which,stabStartTime()))return toast('ADD A VOCAL FIRST');};
  if(engine.ctx?.state==='running')go();else run(async()=>{await ensureAudio();await vocDecode(vocClip());go();})();
  requestAnimationFrame(()=>vocFlash(which));
}
function vocalLoopTick(abs,time){
  const L=APP.state.vocal.loop;if(!L.on)return;if(VOC.anchor===null)VOC.anchor=abs;
  // TRACE VOCAL-LONG-01: bars 0 = FIT: start on a bar line only once the previous pass has finished, so long phrases are never cut.
  const due=L.bars===0?(!engine.vocalVoice||engine.vocalVoice.end<=time+.02):abs>=VOC.anchor&&(abs-VOC.anchor)%(16*L.bars)===0;
  if(due&&vocPlay('phrase',time))setTimeout(()=>vocFlash('phrase'),Math.max(0,(time-engine.ctx.currentTime)*1000));
}
async function vocDecode(c){
  const a=c?engine.assets.get(c.id):null;if(!a||a.buffer||!a.bytes)return;
  try{const ctx=engine.ctx||new OfflineAudioContext(1,1,44100);a.buffer=await ctx.decodeAudioData(a.bytes.slice(0));}catch(e){vocStatus('This clip could not be decoded: '+e.message,true);}
}
function drawVocalWave(){
  const cv=$('voc-wave'),c=vocClip(),b=vocBuffer(c);if(!cv||!cv.offsetParent)return;
  const key=[c?.id,c?.start,c?.end,c?.chops?.join(),!!b,cv.clientWidth].join('|');if(key===VOC.waveKey)return;VOC.waveKey=key;
  const W=cv.clientWidth,H=cv.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);if(!W||!H)return;cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);
  const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
  if(!c||!b){g.fillStyle='#8a7280';g.font='12px system-ui,sans-serif';g.textAlign='center';g.fillText(c?'Audio not loaded yet: tap a pad':'No vocal yet',W/2,H/2+4);if(c&&!b)vocDecode(c).then(()=>{VOC.waveKey='';drawVocalWave();});return;}
  const d=b.getChannelData(0),X=t=>t/b.duration*W,step=Math.max(1,Math.floor(d.length/W));
  g.fillStyle='rgba(255,122,160,.08)';g.fillRect(X(c.start),0,X(c.end)-X(c.start),H);
  for(let x=0;x<W;x++){let lo=0,hi=0;const a=Math.floor(x/W*d.length);for(let i=a;i<Math.min(d.length,a+step);i++){const v=d[i]*c.gain;if(v<lo)lo=v;if(v>hi)hi=v;}
    const t=x/W*b.duration,inside=t>=c.start&&t<=c.end;g.fillStyle=inside?'#ff8fb0':'#553543';g.fillRect(x,(1-clamp(hi,-1,1))*H/2,1,Math.max(1,(hi-lo)*H/2));}
  g.fillStyle='#ffd3e0';g.font='10px system-ui,sans-serif';g.textAlign='left';
  const pts=[c.start,...c.chops];pts.forEach((t,i)=>{const x=Math.round(X(t))+.5;g.fillRect(x,0,1,H);g.fillText(String(i+1),x+3,11);});
}
function syncVocalUI(){
  if(!VOC.wired)return;const v=APP.state.vocal,c=vocClip(),has=!!c,ok=has&&engine.assets.has(c.id);
  $('tab-stab').setAttribute('aria-selected',String(VOC.tab==='stab'));$('tab-vocal').setAttribute('aria-selected',String(VOC.tab==='vocal'));
  $('stab-pane').hidden=VOC.tab!=='stab';$('vocal-pane').hidden=VOC.tab!=='vocal';$('btn-stab-rec').hidden=VOC.tab!=='stab';
  const sel=$('voc-clip'),optKey=v.clips.map(x=>x.id+x.name+engine.assets.has(x.id)).join('|')+v.active;
  if(optKey!==VOC.optKey){VOC.optKey=optKey;sel.replaceChildren();if(!v.clips.length){const o=document.createElement('option');o.textContent='No vocals yet';o.value='';sel.append(o);}
    for(const x of v.clips){const o=document.createElement('option');o.value=x.id;o.textContent=(engine.assets.has(x.id)?'':'(audio missing) ')+x.name;sel.append(o);}}
  sel.value=v.active||'';sel.disabled=!v.clips.length;$('btn-voc-del').disabled=!has;
  $('voc-phrase').disabled=!ok;$('voc-throw').disabled=!ok;[...$('voc-chops').children].forEach(b=>b.disabled=!ok);
  $('btn-voc-loop').classList.toggle('active',v.loop.on);$('btn-voc-loop').setAttribute('aria-pressed',String(v.loop.on));$('btn-voc-loop').textContent=v.loop.on?'LOOP ON':'LOOP';
  document.querySelectorAll('[data-voc-bars]').forEach(b=>{const on=Number(b.dataset.vocBars)===v.loop.bars;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  for(const [k,,,,fmt] of VOC_FX){const input=$('voc-fx-'+k);if(!input)continue;if(!input.dataset.dragging&&Number(input.value)!==v.fx[k]){input.value=String(v.fx[k]);updateFaderVisual(input);}$('voc-fx-'+k+'-val').textContent=fmt(v.fx[k]);}
  if(!v.clips.length&&$('voc-new')&&!$('voc-new').dataset.touched)$('voc-new').open=true;
  document.querySelectorAll('[data-voc-src]').forEach(b=>{const on=b.dataset.vocSrc===VOC.src;b.classList.toggle('active',on);b.setAttribute('aria-selected',String(on));});
  for(const s of ['eleven','mic','file'])$('voc-src-'+s).hidden=VOC.src!==s;
  const key=!!elKey();$('voc-key-row').hidden=key;$('voc-key-saved').hidden=!key;
  $('btn-voc-gen').disabled=VOC.busy||!key;$('btn-voc-gen').textContent=VOC.busy?'GENERATING…':'GENERATE';$('btn-voc-voices').disabled=VOC.busy||!key;
  $('btn-voc-rec').textContent=VOC.rec?'■ STOP':'● RECORD';$('btn-voc-rec').classList.toggle('rec-on',!!VOC.rec);if(!VOC.rec)$('voc-rec-time').textContent='';
  $('voc-count').textContent=$('voc-text').value.trim().length+' / 2000 characters';
  vocEnsureFx();drawVocalWave();if(typeof syncDock==='function')syncDock();
}
function renderElControls(){
  const p=elPrefs(),vs=$('voc-voice'),ms=$('voc-model');vs.replaceChildren();ms.replaceChildren();
  if(!p.voices?.length){const o=document.createElement('option');o.value='';o.textContent='Tap LOAD VOICES';vs.append(o);}
  for(const v of p.voices||[]){const o=document.createElement('option');o.value=v.id;o.textContent=v.name+(v.cat&&v.cat!=='premade'?' (yours)':'');vs.append(o);}
  vs.value=p.voiceId||'';
  const models=p.models?.length?p.models:[{id:'eleven_multilingual_v2',name:'Eleven Multilingual v2'}];
  for(const m of models){const o=document.createElement('option');o.value=m.id;o.textContent=m.name;ms.append(o);}ms.value=p.modelId||models[0].id;
  const st=$('voc-stability');if(st&&!st.dataset.dragging){st.value=String(p.stability??75);updateFaderVisual(st);$('voc-stability-val').textContent=st.value;}
}
function vocMiniParam(id,label,min,max,value,fmt,onInput,onChange){
  const col=document.createElement('div');col.className='param-control voc-param';
  const head=document.createElement('div');head.className='param-head';const l=document.createElement('label');l.htmlFor=id;l.textContent=label;const val=textNode('span',fmt(value),'voc-val');val.id=id+'-val';head.append(l,val);
  const input=document.createElement('input');Object.assign(input,{type:'range',id,min:String(min),max:String(max),step:'1',className:'touch-range'});input.value=String(value);input.setAttribute('aria-label',label);
  input.addEventListener('input',()=>{const v=Number(input.value);val.textContent=fmt(v);updateFaderVisual(input);onInput(v);});
  input.addEventListener('change',()=>onChange(Number(input.value)));
  col.append(head,input);wireHorizontalRange(input);col.classList.add('vmode');col.append(vskin(input,{label,fmt}));updateFaderVisual(input);return col;
}
function wireVocal(){
  if(!$('vocal-pane'))return;
  $('tab-stab').onclick=()=>{VOC.tab='stab';syncVocalUI();};$('tab-vocal').onclick=()=>{VOC.tab='vocal';syncVocalUI();};
  for(const t of ['tab-stab','tab-vocal'])$(t).addEventListener('keydown',e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();VOC.tab=VOC.tab==='stab'?'vocal':'stab';syncVocalUI();$(VOC.tab==='stab'?'tab-stab':'tab-vocal').focus();}});
  $('voc-clip').addEventListener('change',()=>{APP.state.vocal.active=$('voc-clip').value||null;commit(false);syncVocalUI();});
  $('btn-voc-del').onclick=()=>{const v=APP.state.vocal,c=vocClip();if(!c)return;v.clips=v.clips.filter(x=>x.id!==c.id);v.active=v.clips[0]?.id||null;commit(false);syncVocalUI();toast('VOCAL REMOVED FROM THE LIST · UNDO BRINGS IT BACK');};
  const phrase=$('voc-phrase');phrase.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;e.preventDefault();vocPadDown('phrase');});
  phrase.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();e.stopPropagation();vocPadDown('phrase');}});
  const chops=$('voc-chops');
  for(let i=0;i<4;i++){const b=document.createElement('button');b.type='button';b.className='voc-pad';b.textContent=String(i+1);b.setAttribute('aria-label','Vocal chop '+(i+1)+' (key '+(i+1)+')');
    b.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;e.preventDefault();vocPadDown(i);});
    b.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();e.stopPropagation();vocPadDown(i);}});
    b.addEventListener('contextmenu',e=>e.preventDefault());chops.append(b);}
  const thr=$('voc-throw');let thrId=null;
  const thrOn=e=>{if(e.button!==0&&e.pointerType==='mouse')return;e.preventDefault();thrId=e.pointerId;thr.setPointerCapture(e.pointerId);thr.classList.add('held');run(async()=>{await ensureAudio();engine.vocalThrow(true);})();};
  const thrOff=e=>{if(thrId===null||(e&&e.pointerId!==undefined&&e.pointerId!==thrId))return;thrId=null;thr.classList.remove('held');engine.vocalThrow(false);};
  thr.addEventListener('pointerdown',thrOn);for(const ev of ['pointerup','pointercancel','lostpointercapture'])thr.addEventListener(ev,thrOff);
  thr.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();e.stopPropagation();thr.classList.add('held');run(async()=>{await ensureAudio();engine.vocalThrow(true);})();}});
  thr.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter'){thr.classList.remove('held');engine.vocalThrow(false);}});
  $('btn-voc-loop').onclick=()=>{const L=APP.state.vocal.loop;L.on=!L.on;VOC.anchor=null;commit(false);syncVocalUI();if(L.on&&!APP.runtime.isPlaying)toast('VOCAL LOOP ARMED · STARTS WITH PLAY');};
  document.querySelectorAll('[data-voc-bars]').forEach(b=>b.onclick=()=>{APP.state.vocal.loop.bars=Number(b.dataset.vocBars);VOC.anchor=null;commit(false);syncVocalUI();});
  const grid=$('voc-fx');
  for(const [k,label,min,max,fmt] of VOC_FX)grid.append(vocMiniParam('voc-fx-'+k,label,min,max,APP.state.vocal.fx[k],fmt,v=>{APP.state.vocal.fx[k]=v;vocEnsureFx();},()=>commit(false)));
  $('voc-new').addEventListener('toggle',()=>{$('voc-new').dataset.touched='1';});
  document.querySelectorAll('[data-voc-src]').forEach(b=>b.onclick=()=>{VOC.src=b.dataset.vocSrc;syncVocalUI();});
  $('btn-voc-key').onclick=run(async()=>{const k=$('voc-key').value.trim();if(k.length<16)throw new Error('That does not look like an ElevenLabs API key.');try{localStorage.setItem(EL_KEY,k);}catch{throw new Error('This browser would not store the key.');}$('voc-key').value='';syncVocalUI();await elLoadVoices();});
  $('btn-voc-forget').onclick=()=>{try{localStorage.removeItem(EL_KEY);}catch{}syncVocalUI();vocStatus('API key removed from this browser.');};
  $('btn-voc-voices').onclick=run(elLoadVoices);
  $('voc-voice').addEventListener('change',()=>elSavePrefs({voiceId:$('voc-voice').value}));
  $('voc-model').addEventListener('change',()=>elSavePrefs({modelId:$('voc-model').value}));
  $('voc-stab-slot').replaceWith(vocMiniParam('voc-stability','Stability (higher = flatter, deadpan)',0,100,elPrefs().stability??75,v=>String(v),()=>{},v=>elSavePrefs({stability:v})));
  $('voc-text').addEventListener('input',()=>{$('voc-count').textContent=$('voc-text').value.trim().length+' / 2000 characters';});
  $('voc-text').addEventListener('keydown',e=>e.stopPropagation());$('voc-key').addEventListener('keydown',e=>e.stopPropagation());
  $('btn-voc-gen').onclick=run(async()=>{try{await elGenerate();}catch(e){vocStatus(e.message,true);throw e;}});
  $('btn-voc-rec').onclick=run(async()=>{try{await vocRecordToggle();}catch(e){vocStatus(e.message,true);throw e;}});
  $('btn-voc-file').onclick=()=>$('file-voc').click();
  $('file-voc').addEventListener('change',run(async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;vocalAddAsset(await addAudioFile(f,'vocal'),f.name.replace(/\.[^.]+$/,''),'file');vocStatus('Imported '+f.name+'.');}));
  const help=$('help-modal').querySelector('.modal-box');
  help.insertBefore(textNode('p','Vocal: open the VOCAL tab next to Acid Stab. Make a line with ElevenLabs (your key stays in this browser and is never saved into projects or exports), record the mic, or import a file. Silence is trimmed; PHRASE plays it all, 1–4 play chops. LOOP repeats the phrase on the bar every 1, 2, 4 or 8 bars. Hold THROW to send it into the delay.'),$('help-keys'));
  VOC.wired=true;renderElControls();syncVocalUI();
}

/* TRACE SOUND-UI-03 / MIXER-UI-01: mix options live under their tracks. MIX (sequencer header)
 * shows a strip beneath every lane: voice switch (NEW/ORIG) where a track has an upgraded voice,
 * then Level / Tone / Drive / Pan. A master strip after the last lane holds the bus upgrades
 * (reverb low cut + soft clip, dub delay) and HEAR ORIGINAL, which flips all of it for an A/B. */
const MIXV={on:(()=>{try{return localStorage.getItem('acidx.mixView')==='1';}catch{return false;}})()};
const MIX_NAMES={bass:'303',acid2:'TB 2',kick:'Kick',snare:'Snare',hat:'Hats',clap:'Clap'};
const MIX_VOICE={kick:'Punchier synth kick: snap + body, held attack, firmer click',acid:'Real filter-envelope decay, light kick ducking, building accents, natural note decay',hat:'Metallic hat (808 method) instead of filtered noise',snare:'Tuned body with a pitch drop, less fizz',clap:'Four bursts plus a short room tail'};
function mixFmt(k){return k==='filter'?(v=>v===0?'Off':v<0?'LP '+(-v):'HP '+v):k==='pitch'?(v=>v===0?'0':(v>0?'+':'')+v+' st'):k==='decay'?(v=>v===0?'0':(v>0?'+':'')+v):k==='level'?(v=>v===80?'0 dB':v<=0?'Off':(v>80?'+':'')+(20*Math.log10(Math.pow(v/80,3.1))).toFixed(1)+' dB'):k==='pan'?(v=>v===0?'C':v<0?'L'+(-v):'R'+v):k==='tone'?(v=>v===0?'Flat':v<0?'Dark '+(-v):'Bright '+v):(v=>v===0?'Off':String(v));}
/* TRACE MIXER-03: while a song section with its own mix plays, the strips show and edit that mix. */
function activeMix(){return (APP.runtime.isPlaying&&APP.runtime.mode==='song'&&engine.sectionMix)||APP.state.mixer;}
function setSectionMix(mix,name,time){if(engine.sectionMix===mix)return;engine.sectionMix=mix;engine.applyMixer(null,time);APP.runtime.mixSection=mix?name:null;
  setTimeout(()=>{if(typeof syncSoundUps==='function')syncSoundUps();},Math.max(0,(time-(engine.ctx?.currentTime||0))*1000));}
function throwBtn(track,kind){
  const b=button(kind==='echo'?'ECHO':'SPACE',null,'mini mix-throw');b.title='Hold to throw '+MIX_NAMES[track]+' into the '+(kind==='echo'?'delay':'reverb')+'; double-tap to latch';b.setAttribute('aria-label',b.title);
  dockPadHold(b,()=>run(async()=>{await ensureAudio();if(b.classList.contains('held')||b.classList.contains('latched'))engine.throwSend(track,kind,true);})(),()=>engine.throwSend(track,kind,false),null,true);
  return b;
}
function mixParam(track,k,label,min,max){
  const id='mix-'+track+'-'+k,col=document.createElement('div');col.className='param-control mix-param p-'+k;const fmt=mixFmt(k),val0=activeMix()[track][k];
  const head=document.createElement('div');head.className='param-head';const l=document.createElement('label');l.htmlFor=id;l.textContent=label;const val=textNode('span',fmt(val0),'mix-val');head.append(l,val);
  const input=document.createElement('input');Object.assign(input,{type:'range',id,min:String(min),max:String(max),step:'1',className:'touch-range'});input.value=String(val0);input.setAttribute('aria-label',MIX_NAMES[track]+' '+label);
  input.addEventListener('input',()=>{const v=Number(input.value);activeMix()[track][k]=v;val.textContent=fmt(v);updateFaderVisual(input);engine.applyMixer?.();});
  input.addEventListener('change',()=>commit(false));
  input.addEventListener('dblclick',()=>{const def=MIX_DEFAULT(track,k);input.value=String(def);input.dispatchEvent(new Event('input',{bubbles:true}));commit(false);});
  col.append(head,input);wireHorizontalRange(input);col.classList.add('vmode');col.append(vskin(input,{label,aria:MIX_NAMES[track]+' '+label,fmt,def:MIX_DEFAULT(track,k)}));updateFaderVisual(input);return col;
}
function voiceChip(track){const fk='f'+track;const b=button('VOICE',()=>{const S=APP.state.sound;if(S[fk]){S[fk]=false;S[track]=true;}else if(S[track])S[track]=false;else{S[fk]=true;S[track]=true;}engine.abOriginal=false;commit(false);engine.applySound?.();syncSoundUps();toast(MIX_NAMES[track].toUpperCase()+': '+(S[fk]?'FORGE (DRUM_FORGE_X)':S[track]?'NEW':'ORIGINAL')+' SOUND');},'mini');b.dataset.voice=track;b.title='Tap to cycle: FORGE (DRUM_FORGE_X engine) → NEW → ORIGINAL';return b;}
function upChip(key,label,title){const b=button(label,()=>{APP.state.sound[key]=!APP.state.sound[key];engine.abOriginal=false;commit(false);engine.applySound?.();syncSoundUps();},'mini');b.dataset.up=key;b.dataset.label=label;b.title=title;return b;}
function buildMixStrip(track){
  const s=document.createElement('div');s.className='mix-strip t-'+track;s.setAttribute('role','group');s.setAttribute('aria-label',MIX_NAMES[track]+' mix');
  const top=document.createElement('div');top.className='mix-top';top.append(textNode('span',MIX_NAMES[track]+' mix','mix-name'));
  const up=track==='bass'?'acid':['kick','hat','snare','clap'].includes(track)?track:null;if(up)top.append(track==='bass'?upChip(up,'303',MIX_VOICE[up]):voiceChip(track));
  top.append(throwBtn(track,'echo'),throwBtn(track,'space'));
  const folded=mixFolded().includes(track);if(folded)s.classList.add('folded');
  const fb=button(folded?'MORE ▾':'LESS ▴',()=>{const f=mixFolded(),on=!f.includes(track),nf=on?[...f,track]:f.filter(x=>x!==track);try{localStorage.setItem('acidx.mixFold',JSON.stringify(nf));}catch{}s.classList.toggle('folded',on);fb.textContent=on?'MORE ▾':'LESS ▴';fb.setAttribute('aria-expanded',String(!on));},'mini mix-fold');
  fb.title='Show or hide Filter, Decay, Pitch, Drive, Tone, Pan, Echo and Space for this track';fb.setAttribute('aria-expanded',String(!folded));top.append(fb);
  const grid=document.createElement('div');grid.className='mix-grid';
  grid.append(mixParam(track,'level','Level',0,100),mixParam(track,'filter','Filter',-100,100));
  if(!isAcidT(track))grid.append(mixParam(track,'decay','Decay',-100,100));
  grid.append(mixParam(track,'pitch','Pitch',-12,12),mixParam(track,'drive','Drive',0,100),mixParam(track,'tone','Tone',-100,100),
    mixParam(track,'pan','Pan',-100,100),mixParam(track,'echo','Echo',0,100),mixParam(track,'space','Space',0,100));
  s.append(top,grid);return s;
}
function buildMasterStrip(){
  const s=document.createElement('div');s.className='mix-strip t-master';s.setAttribute('role','group');s.setAttribute('aria-label','Master');
  const top=document.createElement('div');top.className='mix-top';top.append(textNode('span','Master','mix-name'),upChip('mix','MIX','Reverb low cut (below 240 Hz) + soft clipping on the master'),upChip('dub','DELAY','Dub delay: repeats lose top and sub each pass'));
  const h=button('HEAR ORIGINAL',()=>{engine.abOriginal=!engine.abOriginal;engine.applySound?.();syncSoundUps();toast(engine.abOriginal?'ORIGINAL SOUND (NOT SAVED)':'NEW SOUND');},'mini');h.id='btn-hear-original';h.title='Every upgrade off and every strip neutral, for a quick A/B. Not saved.';top.append(h);
  const note=textNode('p','','mix-note');note.id='mix-section-note';
  s.append(top,note,textNode('p','Double-tap a slider to reset it. Hold ECHO or SPACE on a track to throw it. HEAR ORIGINAL is the previous sound with all strips neutral.','mix-note'));return s;
}
function syncSoundUps(){
  const ab=!!engine.abOriginal;
  document.querySelectorAll('[data-voice]').forEach(b=>{const S=APP.state.sound,t=b.dataset.voice,v=S['f'+t]?'FORGE':S[t]?'NEW':'ORIG';b.textContent='VOICE '+v;b.classList.toggle('active',v!=='ORIG'&&!ab);b.classList.toggle('forge',v==='FORGE'&&!ab);b.classList.toggle('dim',ab);});
  document.querySelectorAll('[data-up]').forEach(b=>{const on=!!APP.state.sound[b.dataset.up];b.classList.toggle('active',on&&!ab);b.classList.toggle('dim',ab);b.setAttribute('aria-pressed',String(on));b.textContent=b.dataset.label+(on?' NEW':' ORIG');});
  document.querySelectorAll('#perf-dock .hear-original').forEach(b=>{b.classList.toggle('ab-on',ab);b.textContent=ab?'BACK TO NEW':'HEAR ORIGINAL';});
  const h=$('btn-hear-original');if(h){h.classList.toggle('ab-on',ab);h.setAttribute('aria-pressed',String(ab));h.textContent=ab?'BACK TO NEW':'HEAR ORIGINAL';}
  const mv=$('btn-mix-view');if(mv){mv.classList.toggle('active',MIXV.on);mv.setAttribute('aria-pressed',String(MIXV.on));}
  const note=$('mix-section-note');if(note){const n=APP.runtime.isPlaying&&APP.runtime.mode==='song'&&engine.sectionMix?APP.runtime.mixSection:null;note.textContent=n?'Playing the mix saved with “'+n+'”. The sliders edit that section right now.':'The sliders edit the jam mix. Song sections can save their own (Song view, section options).';note.classList.toggle('on',!!n);}
  for(const[t,m]of Object.entries(activeMix()||{}))for(const[k,v]of Object.entries(m)){const input=$('mix-'+t+'-'+k);if(input&&!input.dataset.dragging&&Number(input.value)!==v){input.value=String(v);updateFaderVisual(input);const val=input.closest('.mix-param')?.querySelector('.mix-val');if(val)val.textContent=mixFmt(k)(v);}}
  const key=JSON.stringify(APP.state.sound)+JSON.stringify(APP.state.mixer)+JSON.stringify(engine.sectionMix)+ab;if(key!==syncSoundUps.key){syncSoundUps.key=key;engine.applySound?.();}
}
function wireSoundUps(){
  const mv=button('MIX',()=>{MIXV.on=!MIXV.on;try{localStorage.setItem('acidx.mixView',MIXV.on?'1':'0');}catch{}renderSequencerGrid();},'');mv.id='btn-mix-view';mv.title='Show mix options under each track';mv.setAttribute('aria-pressed','false');
  $('sequencer-matrix').querySelector('.module-header').append(mv);
  const help=$('help-modal').querySelector('.modal-box');
  help.insertBefore(textNode('p','Throws and section mixes: hold ECHO or SPACE on any track strip to push that send to full; let go and it returns to the slider. In the Song view, open a section\u2019s options and tap SAVE CURRENT MIX to give it its own mix; while it plays, the strips show and edit that section\u2019s mix.'),$('help-keys'));
  help.insertBefore(textNode('p','Mix: tap MIX in the sequencer header to show options under each track. Level, Tone (dark to bright), Drive, Pan, Echo (send to the delay) and Space (send to the reverb, low end cut) per drum; Level, Pan, Echo and Space for the 303. VOICE switches a drum between its new and original sound; 303 does the same for building accents and natural decay. The Master strip has MIX (reverb low cut and soft clipping), DELAY (dub repeats) and HEAR ORIGINAL, which plays everything as it was before, with strips neutral.'),$('help-keys'));
  syncSoundUps();if(MIXV.on)renderSequencerGrid();
}

/* TRACE PERFORM-DOCK-02: everything you play live, in five tabs at the bottom of the screen.
 * LOOPS: loop slots. MIX: per track level, mute, solo, echo/space throws. PADS: STAB | KEYS | VOICE.
 * TWEAK: six 303 faders with motion recording, or the XY pad; A/B crossfader underneath. FX: macros,
 * quick effects, HEAR ORIGINAL. Tap a tab to open it, tap it again to close it. Every control calls
 * the same code as its original, so the rest of the app stays in sync. Double-tap a hold button to latch it. */
const DOCK=(()=>{let p={};try{p=JSON.parse(localStorage.getItem('acidx.dock')||'{}')||{};}catch{}return {tab:null,pad:p.pad||'stab',tweak:p.tweak||'faders',fx:p.fx==='grid'?'grid':'macros',xySnap:p.xySnap!==false,motionRec:false,touching:{}};})();
function dockSavePrefs(){try{localStorage.setItem('acidx.dock',JSON.stringify({pad:DOCK.pad,tweak:DOCK.tweak,xySnap:DOCK.xySnap,fx:DOCK.fx}));}catch{}}
const MOTION_KEYS=[['cutoff','Cutoff'],['res','Resonance'],['env','Env mod'],['decay','Decay'],['accent','Accent'],['drive','Drive']];
const DOCK_NAMES={bass:'303',acid2:'TB 2',kick:'Kick',snare:'Snare',hat:'Hats',clap:'Clap'};
/* Hold helper. latch: double-tap keeps it on; the next press turns it off. */
/* TRACE LATENCY-05: a pad's size and position, measured after the hit (next frame) instead of before it, so a tap never waits
 * on the browser laying out the page. Re-measured after every tap and on resize. */
const PADR=new WeakMap();let padGen=0;addEventListener('resize',()=>padGen++);
function padRect(el){let c=PADR.get(el);if(!c||c.g!==padGen){c={r:el.getBoundingClientRect(),g:padGen};PADR.set(el,c);}
  requestAnimationFrame(()=>PADR.set(el,{r:el.getBoundingClientRect(),g:padGen}));return c.r;}
function dockPadHold(el,down,up,move,latch){
  let lastTap=0,latched=false,downAt=0;
  el.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;e.preventDefault();try{el.setPointerCapture(e.pointerId);}catch{}
    if(latched){latched=false;el.classList.remove('latched');up&&up(e);return;}
    downAt=performance.now();try{down(e);}finally{el.classList.add('held');hap(8);}});/* TRACE LATENCY-05: the hit is triggered before any page work */
  if(move)el.addEventListener('pointermove',move);
  const end=e=>{if(!el.classList.contains('held'))return;el.classList.remove('held');const now=performance.now(),short=now-downAt<260;
    if(latch&&short&&now-lastTap<380){latched=true;lastTap=0;el.classList.add('latched');return;}
    if(short)lastTap=now;up&&up(e);};
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(ev,end);
  el.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();e.stopPropagation();el.classList.add('held');down({pointerId:'k',clientX:0,clientY:0,offsetY:0});}});
  el.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();el.classList.remove('held');up&&up({pointerId:'k'});}});
  el.addEventListener('contextmenu',e=>e.preventDefault());
}
function dockSeg(items,get,set,cls){const g=document.createElement('div');g.className='pd-seg '+(cls||'');g.setAttribute('role','group');
  for(const [id,label] of items){const b=button(label,()=>{set(id);syncDock();},'mini');b.dataset.seg=id;g.append(b);}g.sync=()=>g.querySelectorAll('[data-seg]').forEach(b=>{const on=b.dataset.seg===get();b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});return g;}
function dockFader(label,min,max,get,set,commitFn,cls){
  const w=document.createElement('div');w.className='pd-fader '+(cls||'');const head=document.createElement('div');head.className='pd-fhead';
  const l=textNode('span',label,'pd-fname'),v=textNode('span','','pd-fval');head.append(l,v);
  const input=document.createElement('input');Object.assign(input,{type:'range',min:String(min),max:String(max),step:'1',className:'touch-range'});input.setAttribute('aria-label',label);
  w.append(head,input);w.input=input;w.val=v;w.name=l;
  const sk=vskin(input,{label:VF_SHORT[label]||label,aria:label,def:cls==='pd-level'?80:undefined});w.classList.add('vmode');w.append(sk);w.name=sk.name;w.skin=sk;
  input.addEventListener('input',()=>{set(Number(input.value));v.textContent=input.value;w.style.setProperty('--pos',((input.value-min)/(max-min)*100)+'%');});
  input.addEventListener('change',()=>commitFn&&commitFn(Number(input.value)));
  w.sync=()=>{if(input.dataset.dragging)return;const x=get();if(Number(input.value)!==x){input.value=String(x);}v.textContent=String(Math.round(x));w.style.setProperty('--pos',((x-min)/(max-min)*100)+'%');sk.sync();};
  return w;
}
/* ---------- KEYS: one keyboard, three voices ----------
 * STAB (default): the stab voice, so it never fights the running 303 line; REC writes stab events.
 * SLICE: the active vocal's phrase or a chop, pitched by key; REC writes vocal events (pattern.vox).
 * 303: the sequencer's own voice; REC writes notes into the 303 lane. */
const KEYS=(()=>{let p={};try{p=JSON.parse(localStorage.getItem('acidx.keys')||'{}')||{};}catch{}return {voice:['slice','bass','tb2','drums'].includes(p.voice)?p.voice:'bass',slice:p.slice??'phrase',rec:false,oct:0,held:new Map(),lastIdx:null,order:[],rep:0,drumLane:'kick'};})();
function keysSave(){try{localStorage.setItem('acidx.keys',JSON.stringify({voice:KEYS.voice,slice:KEYS.slice,rep:KEYS.rep}));}catch{}}
function keyNotes(){
  const sc=APP.state.params.scale,ints=(sc.lock&&sc.mode!=='chromatic'&&C.SCALE_INTERVALS[sc.mode])||[0,2,3,5,7,8,10];
  const root=stabRootPc(),base=(KEYS.voice==='bass'||KEYS.voice==='tb2'?root-12:root)+KEYS.oct*12,list=[...ints.slice(0,7),12];
  return list.map(i=>({n:clamp(base+i,-36,36),i:i+KEYS.oct*12}));
}
function voxSlice(c,sl){if(!c)return null;if(sl==='phrase')return [c.start,c.end];return vocSlices(c)[sl]||null;}
function voxPlayEvent(ev,time,sd){const c=APP.state.vocal.clips.find(x=>x.id===ev.id),b=vocBuffer(c);if(!c||!b)return;const r=voxSlice(c,ev.sl);if(!r)return;vocEnsureFx();engine.vocalPlay(b,r[0],r[1],time,Math.pow(2,(ev.st+APP.state.vocal.fx.pitch)/12),c.gain);}
function keyRecIndex(t){return stabRecordIndex(APP.state.stab.snap?t:engine.ctx.currentTime-stabOutputDelay());}
function keyDown(k,e,el){
  const go=()=>{
    const r=padRect(el),accent=e.midiVel!==undefined?e.midiVel>=100:(e.clientY||0)>0&&(e.clientY-r.top)<r.height*.45,note=e.midiNote!==undefined?{n:clamp(e.midiNote,-36,36),i:e.midiNote-12}:keyNotes()[k],t=stabStartTime(),rec=KEYS.rec&&APP.runtime.isPlaying&&APP.runtime.mode==='jam',p=APP.state.patterns[APP.state.currentPattern];
    if(KEYS.voice==='drums'){drumPadDown(k,e,el,rec);return;}
    const held={k,n:note.n,t,voice:KEYS.voice,rec:null,x0:e.clientX||0,y0:e.clientY||0};KEYS.held.set(e.pointerId,held);KEYS.order.push(e.pointerId);if(rec)playTakeDirty();
    if(KEYS.voice==='stab'){
      engine.stabHeld=true;engine.stabDown(note.n,APP.state.stab.shape,t);
      if(rec){const idx=keyRecIndex(t);p.stabs??=Array(C.NS).fill(0);p.stabs[idx]={n:note.n,sh:APP.state.stab.shape,len:1};held.rec={idx,kind:'stab'};APP.runtime.stabSkip={idx,until:engine.ctx.currentTime+Math.max(.3,stabStepDur()*1.5)};renderStabStrip();playStrips();}
    }else if(KEYS.voice==='slice'){
      const c=vocClip(),b=vocBuffer(c),range=voxSlice(c,KEYS.slice);if(!c||!b||!range){toast('ADD A VOCAL FIRST (PADS \u203a VOICE)');return;}
      vocEnsureFx();engine.vocalPlay(b,range[0],range[1],t,Math.pow(2,(note.i+APP.state.vocal.fx.pitch)/12),c.gain);
      if(rec){const idx=keyRecIndex(t);p.vox??=Array(C.NS).fill(0);p.vox[idx]={id:c.id,sl:KEYS.slice,st:note.i,len:1};held.rec={idx,kind:'vox'};APP.runtime.voxSkip={idx,until:engine.ctx.currentTime+Math.max(.3,stabStepDur()*1.5)};commit(false);playStrips();}
    }else{
      const two=KEYS.voice==='tb2',lane=two?'acid2':'bass',slide=KEYS.order.length>1,step={...C.createEmptyStep(),on:true,n:note.n,a:accent,gate:100};
      if(two){const L=engine.tb2||(engine.tb2={lastVoice:null,lastFreq:null,previousSlide:false,accentCharge:0,accentAt:-9});if(slide)L.previousSlide=true;engine.trigger303b(step,t,APP.state.params.syn2,2.4,{});}
      else{if(slide)engine.previousSlide=true;engine.trigger303(step,t,APP.state.params.syn,2.4,{});}
      if(rec){const idx=keyRecIndex(t);if(slide&&KEYS.lastIdx!==null&&p[lane][KEYS.lastIdx]?.on)p[lane][KEYS.lastIdx].s=true;p[lane][idx]={...C.createEmptyStep(),on:true,n:note.n,a:accent,gate:60};KEYS.recHold={pid:e.pointerId,lane,n:note.n,start:idx,ties:[],t0:t,pi:APP.state.currentPattern};keysHoldCatchUp(p);if(two)delete p.tbSig2;else delete p.tbSig;KEYS.lastIdx=idx;
        if(two)APP.runtime.key2Skip={idx,until:engine.ctx.currentTime+Math.max(.3,stabStepDur()*1.5)};else APP.runtime.keySkip={idx,until:engine.ctx.currentTime+Math.max(.3,stabStepDur()*1.5)};commit(false);updateGridUI();playStrips();}
    }
  };
  if(engine.ctx?.state==='running')go();else run(async()=>{await ensureAudio();await vocDecode(vocClip());go();})();
}
function keyUp(e){
  if(drumPadUp(e))return;
  const h=KEYS.held.get(e.pointerId);KEYS.held.delete(e.pointerId);KEYS.order=KEYS.order.filter(id=>id!==e.pointerId);if(!h||!engine.ctx)return;
  const now=engine.ctx.currentTime,p=APP.state.patterns[APP.state.currentPattern];
  if(h.voice==='stab'){if(!KEYS.held.size){engine.stabHeld=false;engine.stabUp(now);}
    if(h.rec){const ev=p.stabs?.[h.rec.idx];if(ev)ev.len=clamp(Math.round((Math.max(now,h.t)-h.t)/stabStepDur()),1,C.NS);commit(false);renderStabStrip();}}
  else if(h.voice==='slice'){if(h.rec){const ev=p.vox?.[h.rec.idx];if(ev)ev.len=clamp(Math.round((Math.max(now,h.t)-h.t)/stabStepDur()),1,C.NS);commit(false);}}
  if((h.voice==='bass'||h.voice==='tb2')&&KEYS.recHold&&KEYS.recHold.pid===e.pointerId)keysFinishHold(now);
  if(!KEYS.held.size&&(h.voice==='bass'||h.voice==='tb2')){if(h.voice==='tb2'){const v=engine.tb2?.lastVoice;if(v)AcidVoice.release(v,now);engine.breakLegato2?.();}else{const v=engine.lastVoice;if(v)AcidVoice.release(v,now);engine.breakLegato();}if(!KEYS.rec)KEYS.lastIdx=null;}
}
/* ---------- A/B crossfader ---------- */
const XF_SYN=['cutoff','res','env','decay','accent','drive','sub','lfoRate','lfoAmt','porta','unison','detune','chorus','crush'];
function xfSnapshot(){const p=APP.state.params,m=activeMix();return {syn:Object.fromEntries(XF_SYN.map(k=>[k,p.syn[k]])),fx:{delay:p.fx.delay,verb:p.fx.verb},mixer:JSON.parse(JSON.stringify(m))};}
function xfApply(pos){
  const X=APP.state.xfade,A=X.a,B=X.b;if(!A||!B)return;const lerp=(a,b)=>Number.isFinite(a)&&Number.isFinite(b)?a+(b-a)*pos:(pos<.5?a:b),p=APP.state.params;
  for(const k of XF_SYN)p.syn[k]=lerp(A.syn[k],B.syn[k]);
  const m=activeMix();for(const t of TRACKS)for(const k of Object.keys(m[t]))m[t][k]=Math.round(lerp(A.mixer[t]?.[k],B.mixer[t]?.[k]));
  engine.updateParams?.();engine.applyMixer?.();
  if(!xfApply.raf)xfApply.raf=requestAnimationFrame(()=>{xfApply.raf=0;syncFadersFromState();syncSoundUps();syncDock();});
}
/* ---------- build ---------- */
function buildDock(){
  if($('perf-dock'))return;
  APP.state.xfade??={a:null,b:null,pos:0};
  const dock=document.createElement('div');dock.id='perf-dock';dock.className='perf-dock';
  const sheet=document.createElement('div');sheet.className='pd-sheet';sheet.id='pd-sheet';sheet.hidden=true;
  const tabs=document.createElement('nav');tabs.className='pd-tabs';tabs.setAttribute('role','tablist');tabs.setAttribute('aria-label','Perform');
  const panes={};
  for(const [id,label] of [['loops','LOOPS'],['mix','MIX'],['pads','PADS'],['tweak','TWEAK'],['fx','FX']]){
    const t=button(label,()=>{DOCK.tab=DOCK.tab===id?null:id;if(DOCK.tab&&document.body.classList.contains('ned-open'))nedHide();syncDock();if(DOCK.tab)requestAnimationFrame(()=>requestAnimationFrame(keepEditInView));},'');t.dataset.tab=id;t.setAttribute('role','tab');t.setAttribute('aria-controls','pd-pane-'+id);tabs.append(t);
    const p=document.createElement('div');p.className='pd-pane';p.id='pd-pane-'+id;p.setAttribute('role','tabpanel');p.setAttribute('aria-label',label);p.hidden=true;panes[id]=p;sheet.append(p);
  }
  // LOOPS
  const lg=document.createElement('div');lg.className='pd-grid g8';
  for(let i=0;i<8;i++)lg.append(button('P'+(i+1),()=>{$('pattern-bank')?.children[i]?.querySelector('button')?.click();setTimeout(syncDock,0);},'pd-loop'));
  panes.loops.append(buildMoments(),textNode('div','Loops (a queued loop starts on the next bar)','pd-label'),lg);
  // MIX
  const mixRows=buildConsole();
  const msl=textNode('div','','pd-label pd-conbar');
  const msq=button('ON BAR',()=>{MOM.sync=!MOM.sync;try{localStorage.setItem('acidx.muteSync',MOM.sync?'1':'0');}catch{}if(!MOM.sync)momentFlushMix();syncDock();},'mini pd-msq');msq.id='pd-ms-sync';msq.title='ON BAR: while playing, mute and solo taps wait for the next bar line so they land together. NOW: instant.';const dry=button('DRY ALL',()=>{const m=activeMix();for(const t of TRACKS){m[t].echo=0;m[t].space=0;}engine.applyMixer?.();commit(false);conSync();toast('ALL ECHO AND SPACE OFF · UNDO BRINGS THEM BACK');},'mini');dry.title='Turn every channel\u2019s ECHO and SPACE off';msl.append(CON.focusBtn,dry,msq);
  panes.mix.append(msl,mixRows);
  // PADS: STAB | KEYS | VOICE
  const padSeg=dockSeg([['play','PLAY'],['voice','VOICE']],()=>DOCK.pad==='voice'?'voice':'play',v=>{DOCK.pad=v;dockSavePrefs();});padSeg.id='pd-pad-seg';
  const playBox=document.createElement('div');playBox.className='pd-sub';playBox.dataset.sub='play';playBox.append(buildPlaySurface('dock'));
  const vocBox=document.createElement('div');vocBox.className='pd-sub';vocBox.dataset.sub='voice';
  const vSel=document.createElement('select');vSel.id='pd-voc-clip';vSel.setAttribute('aria-label','Vocal clip');vSel.addEventListener('change',()=>{APP.state.vocal.active=vSel.value||null;commit(false);syncVocalUI();syncDock();});
  const vRec=button('● REC',run(async()=>{try{await vocRecordToggle();}catch(e){vocStatus(e.message,true);throw e;}syncDock();}),'mini pd-rec');vRec.id='pd-voc-rec';
  const vLab=document.createElement('div');vLab.className='pd-label pd-vocbar';vLab.append(vSel,vRec);
  const vg=document.createElement('div');vg.className='pd-grid gvoc';
  const phrase=document.createElement('button');phrase.type='button';phrase.className='pd-pad pd-voc wide';phrase.textContent='PHRASE';dockPadHold(phrase,()=>vocPadDown('phrase'));vg.append(phrase);
  for(let i=0;i<4;i++){const b=document.createElement('button');b.type='button';b.className='pd-pad pd-voc';b.textContent=String(i+1);b.setAttribute('aria-label','Vocal chop '+(i+1));dockPadHold(b,()=>vocPadDown(i));vg.append(b);}
  const vthrow=document.createElement('button');vthrow.type='button';vthrow.className='pd-pad pd-voc pd-vthrow';vthrow.textContent='THROW';vthrow.title='Hold to throw the vocal into the delay; double-tap to latch';
  dockPadHold(vthrow,()=>run(async()=>{await ensureAudio();engine.vocalThrow(true);})(),()=>engine.vocalThrow(false),null,true);vg.append(vthrow);
  vocBox.append(vLab,vg,textNode('div','','pd-label pd-voc-hint'));
  panes.pads.append(padSeg,playBox,vocBox);
  // TWEAK: FADERS | XY, motion rec, A/B
  const twSeg=dockSeg([['faders','FADERS'],['xy','XY PAD']],()=>DOCK.tweak,v=>{DOCK.tweak=v;dockSavePrefs();});twSeg.id='pd-tweak-seg';
  const mRec=button('● REC MOTION',()=>{DOCK.motionRec=!DOCK.motionRec;if(!DOCK.motionRec)commit(false);else if(!APP.runtime.isPlaying)toast('PRESS PLAY, THEN MOVE A FADER TO RECORD IT');syncDock();},'mini pd-rec');mRec.id='pd-motion-rec';
  const mClr=button('CLEAR',()=>{const p=APP.state.patterns[APP.state.currentPattern];if(!p.motion)return;delete p.motion;commit(false);syncDock();toast('MOTION CLEARED FROM THIS LOOP');},'mini');mClr.id='pd-motion-clear';
  twSeg.append(mRec,mClr);
  const fadersBox=document.createElement('div');fadersBox.className='pd-sub pd-tweaks';fadersBox.dataset.sub='faders';
  for(const [k,label] of MOTION_KEYS){
    const f=dockFader(label,0,100,()=>APP.state.params.syn[k],v=>{APP.state.params.syn[k]=v;engine.updateParams?.();if(!buildDock.fsync)buildDock.fsync=requestAnimationFrame(()=>{buildDock.fsync=0;syncFadersFromState();});},()=>commit(false),'pd-tw');f.dataset.k=k;
    f.input.addEventListener('vgrab',()=>{DOCK.touching[k]=true;});const off=()=>{if(DOCK.touching[k]){DOCK.touching[k]=false;if(DOCK.motionRec)commit(false);}};
    f.input.addEventListener('vrelease',off);
    f.name.addEventListener('click',()=>{const p=APP.state.patterns[APP.state.currentPattern];if(p.motion?.[k]){delete p.motion[k];if(!Object.keys(p.motion).length)delete p.motion;commit(false);syncDock();toast(label.toUpperCase()+' MOTION CLEARED');}});
    fadersBox.append(f);}
  const xyBox=document.createElement('div');xyBox.className='pd-sub';xyBox.dataset.sub='xy';
  const snap=button('SNAP BACK',()=>{DOCK.xySnap=!DOCK.xySnap;dockSavePrefs();syncDock();},'mini');snap.id='pd-xy-snap';snap.title='On: the sound returns to where it was when you let go. Off: it stays where you leave it.';
  const xyBar=textNode('div','','pd-label');xyBar.append(snap);xyBox.append(xyBar);
  const xyw=$('xy-pad-wrap');if(xyw){xyw.classList.add('in-dock');xyw.hidden=false;xyBox.append(xyw);xyBox.append(textNode('div','A KORG minilogue xd joystick plays this pad (MIDI). Pick the mode here or with its LFO WAVE switch.','pd-label xy-joy-note'));}
  const pad=xyw?.querySelector('#xy-pad')||$('xy-pad');if(pad){let n=0,snapState=null;
    (xyw||pad).addEventListener('pointerdown',e=>{if(!pad.contains(e.target))return;if(n++===0&&DOCK.xySnap)snapState={syn:{...APP.state.params.syn},fx:{...APP.state.params.fx},mb:{...activeMix().bass}};},true);
    const rel=()=>{n=Math.max(0,n-1);if(n===0&&snapState){Object.assign(APP.state.params.syn,snapState.syn);Object.assign(APP.state.params.fx,snapState.fx);if(snapState.mb)Object.assign(activeMix().bass,snapState.mb);engine.applyMixer?.();snapState=null;
      xyRelease();syncFadersFromState();saveStateDebounced();}};
    for(const ev of ['pointerup','pointercancel'])pad.addEventListener(ev,rel);}
  if($('btn-xy-open'))$('btn-xy-open').onclick=()=>{DOCK.tab='fx';syncDock();};
  const ab=document.createElement('div');ab.className='pd-ab';
  const saveA=button('SAVE A',()=>{APP.state.xfade.a=xfSnapshot();if(!APP.state.xfade.b)APP.state.xfade.pos=0;commit(false);syncDock();toast('SOUND A SAVED');},'mini'),saveB=button('SAVE B',()=>{APP.state.xfade.b=xfSnapshot();commit(false);syncDock();toast('SOUND B SAVED');},'mini');
  const xf=document.createElement('input');Object.assign(xf,{type:'range',min:'0',max:'100',step:'1',className:'touch-range',id:'pd-xfade'});xf.setAttribute('aria-label','Crossfade between sound A and sound B');
  xf.addEventListener('input',()=>{APP.state.xfade.pos=Number(xf.value)/100;xfApply(APP.state.xfade.pos);});xf.addEventListener('change',()=>commit(false));
  ab.append(saveA,xf,saveB);
  panes.tweak.append(twSeg,fadersBox,xyBox,textNode('div','A/B: save two sounds, then slide between them (303, delay/reverb and mix)','pd-label pd-ab-label'),ab);
  // FX
  const mg=document.createElement('div');mg.className='pd-grid g4';for(const name of MACROS){const b=button(name,()=>toggleMacro(name),'pd-macro');b.dataset.macro=name;mg.append(b);}
  const sync=button('AUTO',()=>{moveAutoToggle();syncDock();},'mini');sync.id='pd-macro-sync';sync.title='Plays moves by itself at phrase ends';
  const qg=document.createElement('div');qg.className='pd-grid g4';
  for(const i of [1,2,3,4]){const b=document.createElement('button');b.type='button';b.className='pd-pad pd-qfx';b.dataset.qfx=i;let pressed=0;
    dockPadHold(b,()=>run(async()=>{const req=++pressed;_qfxActive[i]=true;await beginQfx(i);if(req!==pressed||!_qfxActive[i])stopQfx(i);})(),()=>{pressed++;stopQfx(i);},null,true);qg.append(b);}
  const abBtn=button('HEAR ORIGINAL',()=>{engine.abOriginal=!engine.abOriginal;engine.applySound?.();syncSoundUps();toast(engine.abOriginal?'ORIGINAL SOUND (NOT SAVED)':'NEW SOUND');},'mini hear-original');
  const ml=textNode('div','Moves: every tap plays it a new way · tap again to stop','pd-label');ml.append(sync);const ql=textNode('div','Quick effects: hold, or double-tap to latch','pd-label');ql.append(abBtn);
  const fxSeg=dockSeg([['macros','MOVES'],['grid','BEAT GRID']],()=>DOCK.fx,v=>{DOCK.fx=v;dockSavePrefs();});fxSeg.id='pd-fx-seg';
  const macBox=document.createElement('div');macBox.className='pd-sub';macBox.dataset.sub='macros';macBox.append(ml,mg);
  const gridBox=document.createElement('div');gridBox.className='pd-sub';gridBox.dataset.sub='grid';
  const gl=textNode('div','Last bar, rearranged · tap = 4 beats · hold = evolves','pd-label');const gv=button('VARY ON',gridVaryToggle,'mini');gv.dataset.gridVary='1';gl.append(gv);
  const gg=document.createElement('div');gg.className='pd-grid g4';
  for(const key of Object.keys(GRID_PRESETS)){const b=document.createElement('button');b.type='button';b.className='pd-pad pd-gridpad';b.append(textNode('strong',GRID_LABELS[key][0]),textNode('span',GRID_LABELS[key][1]));b.setAttribute('aria-label',GRID_LABELS[key][0]+' four beats');gridPadEvents(b,key);gg.append(b);}
  gridBox.append(gl,gg);
  macBox.prepend(textNode('div','Echo and reverb amounts are on each channel (MIX tab). These are momentary or latched moves.','pd-label pd-fxnote'));
  panes.fx.append(macBox,gridBox,ql,qg,xyBox);xyBox.dataset.sub='xy';gridLabelSync();
  dock.append(sheet,tabs);document.body.append(dock);document.body.classList.add('has-dock');
  dock.segs=[padSeg,twSeg,fxSeg];
  new ResizeObserver(()=>document.documentElement.style.setProperty('--dock-h',dock.offsetHeight+'px')).observe(dock);
  const help=$('help-modal').querySelector('.modal-box');
  help.insertBefore(textNode('p','Perform dock (bottom of the screen): KEYS plays the stab voice by default (so it never fights the 303 line), or a vocal slice pitched by key, or the sequencer’s 303; REC writes what you play into the loop in each case. LOOPS switches loops. MIX has level, mute, solo and echo/space throws for every track. PADS has STAB, KEYS (play the 303 live; REC writes notes into the loop; top half of a key = accent, hold one key and press the next = slide) and VOICE (pick a clip, record a new one, play phrase and chops). TWEAK has six 303 faders (REC MOTION records your moves into the loop; tap a fader name to clear its motion) or the XY pad, plus an A/B crossfader. FX has the macros, quick effects and HEAR ORIGINAL. Double-tap any hold button to latch it.'),$('help-keys'));
  syncDock();syncMuteButtons();
}
function syncDock(){
  const dock=$('perf-dock');if(!dock)return;
  dock.querySelectorAll('.pd-tabs [data-tab]').forEach(t=>{const on=t.dataset.tab===DOCK.tab;t.classList.toggle('active',on);t.setAttribute('aria-selected',String(on));});
  $('pd-sheet').hidden=!DOCK.tab;dock.querySelectorAll('.pd-pane').forEach(p=>p.hidden=p.id!=='pd-pane-'+DOCK.tab);
  dock.segs?.forEach(s=>s.sync());
  dock.querySelectorAll('#pd-pane-pads .pd-sub').forEach(s=>s.hidden=s.dataset.sub!==(DOCK.pad==='voice'?'voice':'play'));
  dock.querySelectorAll('#pd-pane-tweak .pd-sub').forEach(s=>s.hidden=s.dataset.sub!==DOCK.tweak);
  dock.querySelectorAll('#pd-pane-fx .pd-sub').forEach(s=>s.hidden=false);if(DOCK.tab==='fx')gridLabelSync();
  if(DOCK.tab==='loops')dock.querySelectorAll('.pd-loop').forEach((b,i)=>{const p=APP.state.patterns[i],used=TRACKS.some(t=>p[t].some(s=>s.on));b.classList.toggle('active',APP.state.currentPattern===i);b.classList.toggle('queued',APP.runtime.pendingPattern===i);b.classList.toggle('empty',!used);});
  if(DOCK.tab==='loops')momentSync();
  if(DOCK.tab==='mix'){const q=$('pd-ms-sync');if(q){q.textContent=MOM.sync?'ON BAR':'NOW';q.classList.toggle('active',MOM.sync);q.setAttribute('aria-pressed',String(MOM.sync));}syncMuteButtons();}
  if(DOCK.tab==='mix')conSync();
  if(DOCK.tab==='pads'){
    if(DOCK.pad!=='voice')playSync();
    if(DOCK.pad==='voice'){const v=APP.state.vocal,sel=$('pd-voc-clip'),key=v.clips.map(c=>c.id+c.name).join('|')+v.active;
      if(sel.dataset.key!==key){sel.dataset.key=key;sel.replaceChildren();if(!v.clips.length){const o=document.createElement('option');o.value='';o.textContent='No vocals yet';sel.append(o);}for(const c of v.clips){const o=document.createElement('option');o.value=c.id;o.textContent=(engine.assets.has(c.id)?'':'(missing) ')+c.name;sel.append(o);}}
      sel.value=v.active||'';sel.disabled=!v.clips.length;const c=vocClip(),ok=!!c&&engine.assets.has(c.id);dock.querySelectorAll('.pd-voc').forEach(b=>b.disabled=!ok);
      const rec=$('pd-voc-rec');rec.textContent=VOC.rec?'■ STOP':'● REC';rec.classList.toggle('rec-on',!!VOC.rec);
      dock.querySelector('.pd-voc-hint').textContent=VOC.rec?'Recording… tap STOP (20 s max). Headphones keep the loop out of the mic.':ok?'':'Tap ● REC to record a vocal, or make one in the VOCAL tab.';}
  }
  if(DOCK.tab==='tweak'){
    const p=APP.state.patterns[APP.state.currentPattern];
    dock.querySelectorAll('.pd-tw').forEach(f=>{f.sync();const has=!!p.motion?.[f.dataset.k]?.some(x=>x!=null);f.classList.toggle('has-motion',has);f.name.title=has?'Tap to clear this fader\u2019s motion':'';});
    $('pd-motion-rec').hidden=$('pd-motion-clear').hidden=DOCK.tweak!=='faders';$('pd-motion-rec').classList.toggle('rec-on',DOCK.motionRec);$('pd-motion-rec').setAttribute('aria-pressed',String(DOCK.motionRec));$('pd-motion-clear').disabled=!p.motion;
    $('pd-xy-snap').classList.toggle('active',DOCK.xySnap);$('pd-xy-snap').setAttribute('aria-pressed',String(DOCK.xySnap));
    const xyw=$('xy-pad-wrap');if(xyw&&DOCK.tweak==='xy')xyw.hidden=false;
    const X=APP.state.xfade||{},xf=$('pd-xfade');xf.disabled=!(X.a&&X.b);if(!xf.dataset.dragging)xf.value=String(Math.round((X.pos||0)*100));
    dock.querySelector('.pd-ab').classList.toggle('ready',!!(X.a&&X.b));
  }
  if(DOCK.tab==='fx'){dock.querySelectorAll('.pd-qfx').forEach(b=>{const i=b.dataset.qfx,ty=$('qfx'+i+'-type')?.value||'',dv=$('qfx'+i+'-div')?.value||'';b.textContent=ty.toUpperCase()+(['roll','slip','gate'].includes(ty)?' 1/'+dv:'');});
    macroUiSync();}
  dock.querySelectorAll('.hear-original').forEach(b=>{b.classList.toggle('ab-on',!!engine.abOriginal);b.textContent=engine.abOriginal?'BACK TO NEW':'HEAR ORIGINAL';});
}
/* Motion: at each 303 step, a held fader (REC on) writes its value; recorded values play back as per-step locks. */
function motionStep(pat,idx,step,track='bass'){
  if(!pat)return step;
  const two=track==='acid2',mk=two?'motion2':'motion',sc=two?'syn2':'syn',mine=(SYNT.cat==='syn2')===two;
  if(DOCK.motionRec&&mine&&APP.runtime.mode==='jam'){for(const [k] of MOTION_KEYS)if(DOCK.touching[k]){pat[mk]??={};(pat[mk][k]??=Array(C.NS).fill(null))[idx]=Math.round(APP.state.params[sc][k]);}}
  const m=pat[mk];if(!m||!step)return step;const l={};let any=false;
  for(const [k] of MOTION_KEYS){const v=m[k]?.[idx];if(Number.isFinite(v)&&!(mine&&DOCK.touching[k])){l[k]=v;any=true;}}
  return any?{...step,l:{...l,...(step.l||{})}}:step;
}
function dockMotionTick(){
  if(DOCK.tab!=='tweak'||DOCK.tweak!=='faders')return;const p=APP.state.patterns[APP.state.currentPattern],i=APP.runtime.uiStep;
  document.querySelectorAll('#perf-dock .pd-tw').forEach(f=>{const v=APP.runtime.isPlaying&&Number.isFinite(i)?p.motion?.[f.dataset.k]?.[i]:null;f.classList.toggle('m-live',Number.isFinite(v));if(Number.isFinite(v))f.style.setProperty('--mf',String(v/100));});
}

/* TRACE SIMPLE-01: Simple mode hides the deep controls and keeps the loop, the grid, the three acid
 * sliders and the dock. PRO shows everything. One tap in the header; the choice is remembered. */
const SIMPLE={on:(()=>{try{const v=localStorage.getItem('acidx.simple');return v===null?true:v==='1';}catch{return true;}})()};
function applySimple(){document.body.classList.toggle('simple',SIMPLE.on);const b=$('btn-simple');if(b){b.textContent=SIMPLE.on?'PRO':'SIMPLE';b.title=SIMPLE.on?'Show every control':'Hide the deep controls';b.setAttribute('aria-pressed',String(!SIMPLE.on));}
  if(SIMPLE.on&&MIXV.on){MIXV.on=false;renderSequencerGrid();}}
function wireSimple(){
  const b=button('PRO',()=>{SIMPLE.on=!SIMPLE.on;try{localStorage.setItem('acidx.simple',SIMPLE.on?'1':'0');}catch{}applySimple();toast(SIMPLE.on?'SIMPLE MODE':'PRO MODE: EVERY CONTROL SHOWN');},'');b.id='btn-simple';
  const song=$('btn-song-view');if(song&&song.parentElement)song.after(b);else document.querySelector('header')?.append(b);
  // TRACE LATENCY-03: the AUDIO FAST/STABLE button is gone: audio always takes the fast path and the scheduler adapts by itself.
  const help=$('help-modal').querySelector('.modal-box');help.insertBefore(textNode('p','Simple mode (default) shows the loops, the jam bar (undo, redo, loop length, key + dice), the step grid, six sound knobs (303 or TB 2, whichever line you selected) and the dock at the bottom: LOOPS, MIX (the channel console: level, filter, decay, pitch, drive, echo, space, pan for every instrument + master), PADS (PLAY pads and VOICE), TWEAK and FX. PRO (under ⋮) adds Enhance, the per-track mix cards (MIX next to the grid), the stab/vocal page panel, Beat Grid on the page and the sound drawer button. Nothing you need to make or perform a track is PRO-only.'),$('help-keys'));
  applySimple();
}

/* TRACE TB-MODE-01: a TB-03-style front panel. PITCH: play the notes in order on the 13-key
 * keyboard (ACCENT / SLIDE / UP / DOWN mark the note you just entered). TIME: tap NOTE / TIE / REST
 * for steps 1-16. Like the 303, NOTE takes the next pitch, TIE holds the previous note, REST is
 * silent; if there are more NOTE steps than pitches, the pitches cycle. The result is written into
 * the normal 303 lane, so Song, Enhance, saving and the grid all keep working. The pitch/time
 * lists are kept on the pattern (pattern.tb); if the lane is edited elsewhere, they are re-read. */
const TB={target:1,open:false,mode:'pitch',pcur:0,tcur:0,oct:0,clearArm:0,haptic:(()=>{try{return localStorage.getItem('acidx.haptic')!=='0';}catch{return true;}})()};
const TB_KEYS=[['C',0,0],['C#',1,1],['D',2,0],['D#',3,1],['E',4,0],['F',5,0],['F#',6,1],['G',7,0],['G#',8,1],['A',9,0],['A#',10,1],['B',11,0],['C',12,0]];
function hap(ms=9){if(!TB.haptic||!navigator.vibrate)return;try{navigator.vibrate(ms);}catch{}}
function tbHash(x){const s=JSON.stringify(x);let h=5381;for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return (h>>>0).toString(36);}
function tbPattern(){return APP.state.patterns[APP.state.currentPattern];}
function tbFromLane(p){
  const time=[],pitch=[];let g=-1;
  for(let i=0;i<C.NS;i++){const s=p[tbL()][i];
    if(s?.on&&!s.rest){if(s.t&&i>0&&time[i-1]!=='rest'){time.push('tie');}else{pitch.push({n:s.n,a:!!s.a,s:false});g=pitch.length-1;time.push('note');}
      if(s.s&&g>=0)pitch[g].s=true;const len=Math.max(1,s.len||1);for(let k=1;k<len&&i+1<C.NS;k++){i++;time.push('tie');}}
    else time.push('rest');}
  return {pitch:pitch.slice(0,C.NS),time:time.slice(0,C.NS)};
}
function tbRender(p){
  const tb=p[tbK()],lane=Array.from({length:C.NS},()=>C.createEmptyStep());let pi=0,group=null;const groups=[];
  for(let i=0;i<C.NS;i++){const t=tb.time[i]||'rest';
    if(t==='note'&&tb.pitch.length){const e=tb.pitch[pi%tb.pitch.length];pi++;lane[i]={...C.createEmptyStep(),on:true,n:e.n,a:!!e.a,gate:60};group={e,last:i};groups.push(group);}
    else if(t==='tie'&&group&&group.last===i-1){lane[i]={...C.createEmptyStep(),on:true,n:group.e.n,t:true,gate:60};group.last=i;}
    else group=null;}
  for(const gr of groups)if(gr.e.s)lane[gr.last].s=true;
  p[tbL()]=lane;p[tbS()]=tbHash(lane.map(s=>C.migrateStep(s)));
}
function tbEnsure(){const p=tbPattern();if(!p[tbK()]||p[tbS()]!==tbHash(p[tbL()].map(s=>C.migrateStep(s)))){p[tbK()]=tbFromLane(p);p[tbS()]=tbHash(p[tbL()].map(s=>C.migrateStep(s)));TB.pcur=p[tbK()].pitch.length;TB.tcur=0;}return p;}
function tbCommit(){const p=tbPattern();tbRender(p);commit(false);updateGridUI();tbSync();}
function tbAudition(n,a){if(APP.runtime.isPlaying)return;run(async()=>{await ensureAudio();(TB.target===2?engine.trigger303b({...C.createEmptyStep(),on:true,n,a,gate:70},engine.ctx.currentTime+.005,APP.state.params.syn2,.18,{}):engine.trigger303({...C.createEmptyStep(),on:true,n,a,gate:70},engine.ctx.currentTime+.005,APP.state.params.syn,.18,{}));})();}
function tbTranspose(v){const r=APP.runtime;v=clamp(v,-12,12);if(r.isPlaying&&r.mode==='jam'){r.tbTrPending=v;}else{r.tbTr=v;r.tbTrPending=null;}tbSync();}
/* TRACE TB-DICE-01: re-roll the rhythm (keeps your notes) or the accents and slides. UNDO brings the last one back. */
function tbDiceTime(){hap(14);const p=tbEnsure(),t=[];
  for(let tries=0;tries<20;tries++){t.length=0;for(let i=0;i<C.NS;i++){if(i===0){t.push('note');continue;}const r=Math.random();
    if(t[i-1]!=='rest'&&r<.16)t.push('tie');else t.push(Math.random()<(i%4===0?.8:i%2===0?.6:.42)?'note':'rest');}
    if(t.filter(x=>x==='note').length>=5)break;}
  p[tbK()].time=t.slice();TB.tcur=0;tbCommit();toast('NEW RHYTHM, SAME NOTES (UNDO TO GO BACK)');}
function tbDiceMods(){hap(14);const p=tbEnsure();if(!p[tbK()].pitch.length)return toast('ENTER SOME NOTES FIRST');for(const e of p[tbK()].pitch){e.a=Math.random()<.32;e.s=Math.random()<.24;}tbCommit();toast('NEW ACCENTS AND SLIDES (UNDO TO GO BACK)');}
function tbKey(semi){
  if(TB.mode==='trans'){hap();tbTranspose(semi+TB.oct*12);return;}
  // TRACE ACID-OCT-01: the TB keys start at C2 (n 0), where acid lines sit; DOWN = C1, UP = C3 (before: C1 / C0 / C2)
  hap();const p=tbEnsure(),n=clamp(semi+TB.oct*12,-36,36),e={n,a:false,s:false};
  if(TB.pcur<p[tbK()].pitch.length)p[tbK()].pitch[TB.pcur]=Object.assign(p[tbK()].pitch[TB.pcur],{n});else if(p[tbK()].pitch.length<C.NS)p[tbK()].pitch.push(e);
  TB.pcur=Math.min(C.NS,TB.pcur+1);if(TB.mode!=='pitch')TB.mode='pitch';tbAudition(n,false);tbCommit();
}
function tbLastNote(){const p=tbEnsure(),i=TB.pcur-1;return i>=0?p[tbK()].pitch[i]:null;}
function tbMod(kind){
  hap();const e=tbLastNote();
  if((kind==='up'||kind==='down')&&TB.mode==='trans'){TB.oct=clamp(TB.oct+(kind==='up'?1:-1),-1,0);tbSync();return;}
  if(kind==='up'||kind==='down'){TB.oct=clamp(TB.oct+(kind==='up'?1:-1),-1,1);if(e){e.n=clamp(e.n+(kind==='up'?12:-12),-36,36);tbAudition(e.n,e.a);}tbCommit();return;}
  if(!e)return toast('ENTER A NOTE FIRST');e[kind]=!e[kind];tbCommit();
}
function tbTime(kind){hap();const p=tbEnsure();p[tbK()].time[TB.tcur]=kind;TB.tcur=(TB.tcur+1)%C.NS;if(TB.mode!=='time')TB.mode='time';tbCommit();}
function tbBack(){hap();if(TB.mode==='pitch')TB.pcur=Math.max(0,TB.pcur-1);else TB.tcur=(TB.tcur+C.NS-1)%C.NS;tbSync();}
function tbClear(){
  hap(14);const now=performance.now();if(now-TB.clearArm>2200){TB.clearArm=now;toast(TB.mode==='pitch'?'TAP CLEAR AGAIN TO CLEAR ALL NOTES':'TAP CLEAR AGAIN TO SET ALL STEPS TO REST');return;}
  TB.clearArm=0;const p=tbEnsure();if(TB.mode==='pitch'){p[tbK()].pitch=[];TB.pcur=0;}else{p[tbK()].time=Array(C.NS).fill('rest');TB.tcur=0;}tbCommit();
}
function tbKnob(label,get,set,{min=0,max=100,def,fmt=v=>String(Math.round(v)),done,reset}={}){
  const w=document.createElement('div');w.className='tb-knob';const dial=document.createElement('div');dial.className='tb-dial';dial.tabIndex=0;dial.setAttribute('role','slider');dial.setAttribute('aria-label',label);dial.setAttribute('aria-valuemin',min);dial.setAttribute('aria-valuemax',max);
  const lab=textNode('span',label,'tb-klabel'),val=textNode('span','','tb-kval');w.append(dial,lab,val);
  const draw=()=>{const v=get(),f=(v-min)/(max-min);dial.style.setProperty('--f',String(f));val.textContent=fmt(v);dial.setAttribute('aria-valuenow',String(Math.round(v)));};
  const put=v=>{set(clamp(v,min,max));draw();};
  let y0=0,v0=0,id=null,lastTap=0;
  dial.addEventListener('pointerdown',e=>{e.preventDefault();id=e.pointerId;try{dial.setPointerCapture(id);}catch{}y0=e.clientY;v0=get();dial.classList.add('turning');hap(6);
    const now=performance.now();if(now-lastTap<320&&(reset||def!==undefined)){if(reset){reset();w.draw?.();}else put(def);done&&done();lastTap=0;}else lastTap=now;});
  dial.addEventListener('pointermove',e=>{if(e.pointerId!==id)return;put(v0+(y0-e.clientY)*(max-min)/170);});
  const end=e=>{if(e.pointerId!==id)return;id=null;dial.classList.remove('turning');done&&done();};
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])dial.addEventListener(ev,end);
  dial.addEventListener('keydown',e=>{const step={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1,PageUp:10,PageDown:-10}[e.key];if(step){e.preventDefault();put(get()+step);done&&done();}});
  w.draw=draw;draw();return w;
}
function tbBtn(label,fn,cls){const b=button(label,()=>fn(),'tb-btn '+(cls||''));return b;}
function buildTB(){
  if($('tb-mode'))return;
  const root=document.createElement('section');root.id='tb-mode';root.className='tb-mode';root.hidden=true;root.setAttribute('aria-label','TB mode');
  // top bar: loops + haptic + close
  const top=document.createElement('div');top.className='tb-top';top.append(textNode('span','TB MODE','tb-title'));
  const tgt=document.createElement('div');tgt.className='tb-tgt';tgt.setAttribute('role','group');tgt.setAttribute('aria-label','Which TB line');for(const n of [1,2]){const b=button('TB '+n,()=>tbSetTarget(n),'mini');b.dataset.tbt=String(n);tgt.append(b);}
  const loops=document.createElement('div');loops.className='tb-loops';for(let i=0;i<8;i++){const b=button(String(i+1),()=>{hap();$('pattern-bank')?.children[i]?.querySelector('button')?.click();setTimeout(()=>{TB.pcur=0;TB.tcur=0;const p=tbEnsure();TB.pcur=p[tbK()].pitch.length;tbSync();},0);},'tb-loop');b.setAttribute('aria-label','Loop '+(i+1));loops.append(b);}
  const hb=button('',()=>{TB.haptic=!TB.haptic;try{localStorage.setItem('acidx.haptic',TB.haptic?'1':'0');}catch{}hap(20);tbSync();},'tb-small');hb.id='tb-haptic';if(!navigator.vibrate)hb.hidden=true;
  const close=button('✕',()=>tbClose(),'tb-small');close.setAttribute('aria-label','Close TB mode');top.append(tgt,hb,close);
  // knobs
  const S=()=>tbSyn(),live=()=>{engine.updateParams?.();if(!buildTB.raf)buildTB.raf=requestAnimationFrame(()=>{buildTB.raf=0;syncFadersFromState();});},save=()=>commit(false);
  const knobs=document.createElement('div');knobs.className='tb-knobs';
  for(const [k,label,def] of [['cutoff','CUTOFF',35],['res','RESO',82],['env','ENV MOD',64],['decay','DECAY',44],['accent','ACCENT',72],['drive','DRIVE',28]])knobs.append(tbKnob(label,()=>S()[k],v=>{S()[k]=v;live();},{def,done:save}));
  knobs.append(tbKnob('ECHO',()=>activeMix()[tbL()].echo||0,v=>{activeMix()[tbL()].echo=Math.round(v);engine.applyMixer?.();},{def:0,done:save}));
  knobs.append(tbKnob('SHIFT',()=>APP.state.params.engine.shift[tbL()]||0,v=>{APP.state.params.engine.shift[tbL()]=Math.round(v);},{min:-50,max:50,def:0,fmt:v=>shiftFmt(v),done:save}));
  knobs.append(tbKnob('LAST STEP',()=>APP.state.params.engine.poly[tbL()]||C.NS,v=>{const n=Math.round(v);APP.state.params.engine.poly[tbL()]=n>=C.NS?null:n;tbSync();},{min:1,max:C.NS,def:C.NS,fmt:v=>Math.round(v)>=C.NS?String(C.NS):String(Math.round(v)),done:save}));
  const wave=button('',()=>{hap();S().wave=S().wave==='square'?'sawtooth':'square';live();save();tbSync();},'tb-wave');wave.id='tb-wave';
  const wl=document.createElement('div');wl.className='tb-knob tb-wavebox';wl.append(wave,textNode('span','WAVE','tb-klabel'));knobs.append(wl);
  // mode row + run
  const modeRow=document.createElement('div');modeRow.className='tb-moderow';
  const pm=tbBtn('PITCH',()=>{hap();TB.mode='pitch';tbSync();},'tb-mode-btn');pm.id='tb-pitch-btn';
  const tm=tbBtn('TIME',()=>{hap();TB.mode='time';tbSync();},'tb-mode-btn');tm.id='tb-time-btn';
  const trb=tbBtn('TRANS',()=>{hap();TB.mode='trans';tbSync();},'tb-mode-btn');trb.id='tb-trans-btn';trb.title='Play the whole line in another key from the keyboard (next bar while running)';
  const runb=tbBtn('RUN',()=>{hap(14);if(APP.runtime.view!=='jam')setView('jam');$('btn-play').click();setTimeout(tbSync,50);},'tb-run');runb.id='tb-run';
  modeRow.append(pm,tm,trb,runb);
  // displays
  const res=document.createElement('div');res.className='tb-strip';res.id='tb-result';res.setAttribute('aria-label','Pattern: steps 1 to 32');
  for(let i=0;i<C.NS;i++){const c=document.createElement('button');c.type='button';c.className='tb-cell';c.addEventListener('click',()=>{hap();TB.tcur=i;TB.mode='time';tbSync();});res.append(c);}
  const pit=document.createElement('div');pit.className='tb-strip tb-pitches';pit.id='tb-pitches';pit.setAttribute('aria-label','Notes in order');
  for(let i=0;i<C.NS;i++){const c=document.createElement('button');c.type='button';c.className='tb-cell';c.addEventListener('click',()=>{hap();const p=tbEnsure();TB.pcur=Math.min(i,p[tbK()].pitch.length);TB.mode='pitch';tbSync();});pit.append(c);}
  // pitch controls + keyboard
  const pctl=document.createElement('div');pctl.className='tb-ctl';pctl.id='tb-pitch-ctl';
  const dn=tbBtn('DOWN',()=>tbMod('down')),up=tbBtn('UP',()=>tbMod('up')),acc=tbBtn('ACCENT',()=>tbMod('a'),'tb-acc'),sl=tbBtn('SLIDE',()=>tbMod('s'),'tb-sl');acc.id='tb-acc';sl.id='tb-sl';dn.id='tb-down';up.id='tb-up';
  pctl.append(dn,up,acc,sl,tbBtn('BACK',tbBack),tbBtn('CLEAR',tbClear,'tb-clear'));
  const kb=document.createElement('div');kb.className='tb-kb';kb.id='tb-kb';
  const whites=TB_KEYS.filter(k=>!k[2]).length;let wi=0;
  for(const [name,semi,black] of TB_KEYS){const b=document.createElement('button');b.type='button';b.className='tb-key '+(black?'black':'white');b.setAttribute('aria-label',name+(semi===12?' high':''));
    if(black)b.style.left=`calc(${(wi/whites)*100}% - ${(100/whites)*0.32}%)`;else{b.style.left=`${(wi/whites)*100}%`;wi++;}
    b.style.width=black?`${(100/whites)*0.64}%`:`${100/whites}%`;b.append(textNode('span',name,'tb-kname'));
    b.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;e.preventDefault();b.classList.add('down');tbKey(semi);});
    for(const ev of ['pointerup','pointercancel','pointerleave'])b.addEventListener(ev,()=>b.classList.remove('down'));
    b.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();tbKey(semi);}});kb.append(b);}
  // time controls
  const tctl=document.createElement('div');tctl.className='tb-ctl tb-timectl';tctl.id='tb-time-ctl';
  tctl.append(tbBtn('NOTE',()=>tbTime('note'),'tb-big tb-note'),tbBtn('TIE',()=>tbTime('tie'),'tb-big'),tbBtn('REST',()=>tbTime('rest'),'tb-big'),tbBtn('BACK',tbBack),tbBtn('CLEAR',tbClear,'tb-clear'));
  const dice=document.createElement('div');dice.className='tb-dice';dice.append(tbBtn('DICE RHYTHM',tbDiceTime),tbBtn('DICE ACC/SLIDE',tbDiceMods),tbBtn('UNDO',()=>{hap();undo();setTimeout(()=>{const p=tbPattern();p[tbK()]=tbFromLane(p);p[tbS()]=tbHash(p[tbL()].map(s=>C.migrateStep(s)));tbSync();},30);}));
  const trow=document.createElement('div');trow.className='tb-ctl tb-transctl';trow.id='tb-trans-ctl';const trv=textNode('span','','tb-trval');trv.id='tb-trval';
  trow.append(tbBtn('DOWN',()=>tbMod('down')),tbBtn('UP',()=>tbMod('up')),trv,tbBtn('RESET',()=>{hap();TB.oct=0;tbTranspose(0);}));
  const hint=textNode('p','','tb-hint');hint.id='tb-hint';
  const home=document.createElement('div');home.className='tb-home';const mg=document.createElement('div');mg.className='tb-moments';MOMENT_NAMES.forEach((n,i)=>mg.append(momentButton(i)));home.append(mg,buildDirStrip());
  root.append(top,home,knobs,modeRow,dice,res,pit,pctl,trow,kb,tctl,hint);document.body.append(root);
  root.knobs=[...knobs.querySelectorAll('.tb-knob')].filter(k=>k.draw);
  const open=button('TB',()=>TB.open?tbClose():tbOpen(),'');open.id='btn-tb';open.title='TB mode: program like the TB-03 (pitch, then time) with big knobs';
  const sim=$('btn-simple');if(sim)sim.after(open);else $('btn-song-view')?.after(open);
  document.addEventListener('keydown',e=>{if(TB.open&&e.key==='Escape'){e.preventDefault();tbClose();}});
  const help=$('help-modal').querySelector('.modal-box');
  help.insertBefore(textNode('p','TB extras: DICE RHYTHM re-rolls the steps and keeps your notes; DICE ACC/SLIDE re-rolls accents and slides; UNDO brings the last one back. TRANS turns the keyboard into a transpose for the whole line (switches on the next bar while running). SHIFT pushes the line early or late (up to 50 ms). LAST STEP shortens the 303 line (for example 13) so it drifts against the 16-step drums.'),$('help-keys'));
  help.insertBefore(textNode('p','TB mode (TB in the header): programs the 303 the way the TB-03 does. PITCH: play the notes in order on the keyboard; ACCENT, SLIDE, UP and DOWN change the note you just entered. TIME: tap NOTE, TIE or REST for steps 1 to 32. NOTE takes the next note, TIE holds the previous one, REST is silent; with fewer notes than NOTE steps, the notes repeat. Big knobs: drag up or down, double-tap to reset. RUN starts and stops. Phones that support it give a short vibration on each press.'),$('help-keys'));
}
function syncWorkspaceNav(){
  const tbOn=!!TB.open,view=APP.runtime.view;
  $('btn-tb')?.classList.toggle('active',tbOn);$('btn-tb')?.setAttribute('aria-pressed',String(tbOn));
  $('btn-jam-view')?.classList.toggle('active',!tbOn&&view==='jam');$('btn-jam-view')?.setAttribute('aria-pressed',String(!tbOn&&view==='jam'));
  $('btn-song-view')?.classList.toggle('active',!tbOn&&view==='song');$('btn-song-view')?.setAttribute('aria-pressed',String(!tbOn&&view==='song'));
}
function tbOpen(){try{localStorage.setItem('acidx.tbHome','1');}catch{}if(APP.runtime.view!=='jam')setView('jam',true);const hdr=document.querySelector('header');document.documentElement.style.setProperty('--tb-top',(hdr?hdr.getBoundingClientRect().height:60)+'px');
  TB.open=true;const p=tbEnsure();if(TB.pcur>p[tbK()].pitch.length)TB.pcur=p[tbK()].pitch.length;$('tb-mode').hidden=false;document.body.classList.add('tb-open');hap(12);syncWorkspaceNav();tbSync();}
function tbClose(){try{localStorage.setItem('acidx.tbHome','0');}catch{}TB.open=false;$('tb-mode').hidden=true;document.body.classList.remove('tb-open');syncWorkspaceNav();}
function tbSync(){
  const root=$('tb-mode');if(!root||!TB.open)return;if(typeof momentSync==='function')momentSync();dirSync();const p=tbEnsure(),tb=p[tbK()],lane=p[tbL()],play=tbPlayIdx();
  root.knobs.forEach(k=>k.draw());root.classList.toggle('tb2',TB.target===2);root.querySelectorAll('[data-tbt]').forEach(b=>{const on=Number(b.dataset.tbt)===TB.target;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});$('tb-wave').textContent=tbSyn().wave==='square'?'SQR':'SAW';
  root.querySelectorAll('.tb-loop').forEach((b,i)=>b.classList.toggle('active',APP.state.currentPattern===i));
  const hb=$('tb-haptic');hb.textContent=TB.haptic?'HAPTIC ON':'HAPTIC OFF';hb.classList.toggle('active',TB.haptic);
  $('tb-pitch-btn').classList.toggle('active',TB.mode==='pitch');$('tb-time-btn').classList.toggle('active',TB.mode==='time');$('tb-trans-btn').classList.toggle('active',TB.mode==='trans');
  const tr=APP.runtime.tbTr||0,pend=APP.runtime.tbTrPending;$('tb-trans-btn').textContent=tr||pend!=null?'TRANS '+(pend!=null?(pend>0?'+':'')+pend+'…':(tr>0?'+':'')+tr):'TRANS';
  $('tb-trval').textContent=(pend!=null?'Next bar: ':'')+((pend??tr)>0?'+':'')+(pend??tr)+' st'+(TB.mode==='trans'&&TB.oct<0?' (low)':'');
  $('tb-run').textContent=APP.runtime.isPlaying?'STOP':'RUN';$('tb-run').classList.toggle('running',!!APP.runtime.isPlaying);
  const lastStep=APP.state.params.engine.poly[tbL()]||patStepCount(tbPattern());
  [...$('tb-result').children].forEach((c,i)=>{const s=lane[i],t=tb.time[i];c.classList.toggle('off',i>=lastStep);c.textContent=t==='note'&&s?.on?noteName(s.n).replace(/(\d)$/,'$1'):t==='tie'&&s?.on?'—':'·';
    c.classList.toggle('acc',!!(s?.on&&s.a));c.classList.toggle('sld',!!(s?.on&&s.s));c.classList.toggle('rest',!s?.on);c.classList.toggle('cur',TB.mode==='time'&&TB.tcur===i);c.classList.toggle('play',play===i);});
  [...$('tb-pitches').children].forEach((c,i)=>{const e=tb.pitch[i];c.textContent=e?noteName(e.n):'';c.classList.toggle('acc',!!e?.a);c.classList.toggle('sld',!!e?.s);c.classList.toggle('empty',!e);c.classList.toggle('cur',TB.mode==='pitch'&&TB.pcur===i);c.hidden=i>Math.max(tb.pitch.length,TB.pcur)&&i>7;});
  const pitchMode=TB.mode==='pitch',trMode=TB.mode==='trans';$('tb-pitches').hidden=!pitchMode;$('tb-pitch-ctl').hidden=!pitchMode;$('tb-kb').hidden=!(pitchMode||trMode);$('tb-time-ctl').hidden=TB.mode!=='time';$('tb-trans-ctl').hidden=!trMode;
  const last=tbLastNote();$('tb-acc').classList.toggle('active',!!last?.a);$('tb-sl').classList.toggle('active',!!last?.s);$('tb-up').classList.toggle('active',TB.oct>0);$('tb-down').classList.toggle('active',TB.oct<0);
  const notes=tb.time.filter(t=>t==='note').length;
  $('tb-hint').textContent=trMode?'TRANS: tap a key to play the whole line in that key (C = as written). While running it switches on the next bar. RESET goes back.':pitchMode?(TB.pcur>=tb.pitch.length?`Next: note ${tb.pitch.length+1}. `:`Replacing note ${TB.pcur+1} of ${tb.pitch.length}. `)+'Play notes in order; ACCENT, SLIDE, UP and DOWN change the note you just played. Then switch to TIME.'
    :`Step ${TB.tcur+1}. ${notes} NOTE step${notes===1?'':'s'} use ${tb.pitch.length} note${tb.pitch.length===1?'':'s'}${tb.pitch.length&&notes>tb.pitch.length?' (they repeat)':''}. Tap a step above to jump to it.`;
}
function tbPlayIdx(){if(!APP.runtime.isPlaying)return -1;const poly=APP.state.params.engine.poly[tbL()],p=tbPattern(),reso=p.reso||1;return poly&&Number.isFinite(APP.runtime.uiTick)?Math.floor(APP.runtime.uiTick/reso)%poly:APP.runtime.uiStep;}
function tbTick(){if(!TB.open)return;const play=tbPlayIdx();if(play===tbTick.last&&APP.runtime.isPlaying===tbTick.run)return;tbTick.last=play;tbTick.run=APP.runtime.isPlaying;
  [...($('tb-result')?.children||[])].forEach((c,i)=>c.classList.toggle('play',play===i));const r=$('tb-run');if(r){r.textContent=APP.runtime.isPlaying?'STOP':'RUN';r.classList.toggle('running',!!APP.runtime.isPlaying);}}

/* TRACE SPACE-01: space optimisation, after the reference groovebox app.
 * One-row header on phones (JAM / SONG / TB, tempo, play, ⋮); PRO lives in the ⋮ drawer.
 * Edge-to-edge modules on phones. A step ruler with a ↕ lane-size toggle in its corner.
 * In Simple mode: no module titles, bare loop chips, six knobs instead of three tall sliders,
 * ADD TO SONG moved into the dock's LOOPS tab, and one-time "Got it" tips instead of permanent hint text. */
const SPACE={size:(()=>{const auto=innerWidth<=760&&innerHeight>=700?'l':'m';try{return localStorage.getItem('acidx.laneSize')||auto;}catch{return auto;}})()};
function buildSeqRuler(p){
  const row=document.createElement('div');row.className='track-lane seq-ruler';
  const head=document.createElement('div');head.className='track-header ruler-head';
  const pg=document.createElement('div');pg.className='seq-pages';pg.setAttribute('role','group');pg.setAttribute('aria-label','Which bar to show');
  for(const k of [0,1]){const b=button('BAR '+(k+1),()=>seqPage(k),'mini seq-pg');b.dataset.pg=String(k);b.setAttribute('aria-label','Show bar '+(k+1)+' (steps '+(k*16+1)+' to '+(k*16+16)+')');pg.append(b);}
  head.append(pg);
  const wrap=document.createElement('div');const m=document.createElement('div');m.className='step-matrix ruler-matrix';
  const n=patStepCount(p);for(let i=0;i<C.NS;i++){const c=document.createElement('span');c.className='ruler-cell'+(i%4===0?' beat':'')+(i%16===0?' bar':'')+(i>=n?' off':'');c.textContent=i%4===0?(Math.floor(i/16)+1)+'.'+(i%16/4+1):'';m.append(c);}
  wrap.append(m);row.append(head,wrap);return row;
}
function coach(id,title,rows){
  try{if(localStorage.getItem('acidx.coach.mute')==='1'||localStorage.getItem('acidx.coach.'+id))return;}catch{}
  document.querySelectorAll('.coach').forEach(el=>el.remove());
  const o=document.createElement('aside');o.className='coach';o.setAttribute('role','region');o.setAttribute('aria-label',title);
  const box=document.createElement('div');box.className='coach-box';box.append(textNode('h2',title,'coach-title'));
  for(const [h,t] of rows.slice(0,3)){box.append(textNode('p',h,'coach-h'),textNode('p',t,'coach-t'));}
  const actions=document.createElement('div');actions.className='coach-actions';
  const mute=button('Hide all tips',()=>{try{localStorage.setItem('acidx.coach.mute','1');}catch{}o.remove();},'coach-mute');
  const ok=button('Got it',()=>{try{localStorage.setItem('acidx.coach.'+id,'1');}catch{}o.remove();},'coach-ok');
  actions.append(mute,ok);box.append(actions);o.append(box);document.body.append(o);
  const autoClose=e=>{if(!o.contains(e.target)){o.remove();document.removeEventListener('pointerdown',autoClose,true);}};
  setTimeout(()=>document.addEventListener('pointerdown',autoClose,true),120);
}
function spaceTick(){const s=document.querySelector('.qs-knobs');if(!s||!s.offsetParent)return;s.querySelectorAll('.tb-knob').forEach(k=>{if(!k.querySelector('.turning'))k.draw?.();});}
function wireSpace(){
  // ⋮ instead of MORE on phones; PRO into the drawer header
  const more=$('btn-mixer');if(more){more.innerHTML='<span class="more-dots" aria-hidden="true">⋮</span><span class="more-text">MORE</span>';more.setAttribute('aria-label','More: sound, project and settings');}
  const pro=$('btn-simple'),th=document.querySelector('#sidebar .tools-header');if(pro&&th){th.prepend(pro);pro.classList.add('mini');const lb=$('btn-latency');if(lb){pro.after(lb);lb.classList.add('mini');}}
  // six knobs for the acid sound (Simple mode shows these instead of the three sliders)
  const qs=document.querySelector('.quick-sound');
  if(qs&&typeof tbKnob==='function'){const S=()=>synObj(),live=()=>{engine.updateParams?.();if(!wireSpace.raf)wireSpace.raf=requestAnimationFrame(()=>{wireSpace.raf=0;syncFadersFromState();});};
    const strip=document.createElement('div');strip.className='qs-knobs';strip.id='qs-knobs';strip.setAttribute('role','group');strip.setAttribute('aria-label','303 sound');
    for(const [k,label,def] of [['cutoff','CUTOFF',35],['res','RESO',82],['env','ENV MOD',64],['decay','DECAY',44],['accent','ACCENT',72],['drive','DRIVE',28]])strip.append(tbKnob(label,()=>S()[k],v=>{S()[k]=v;live();},{def,done:()=>commit(false)}));
    const fv=qs.querySelector('.filter-view');if(fv)fv.after(strip);else qs.prepend(strip);
    // TRACE FX-ONE-PLACE-01: motion recording moved here from the retired TWEAK tab
    const mr=button('● REC MOVES',()=>{DOCK.motionRec=!DOCK.motionRec;if(!DOCK.motionRec)commit(false);else if(!APP.runtime.isPlaying)toast('PRESS PLAY, THEN TURN A KNOB TO RECORD ITS MOVES');mr.classList.toggle('rec-on',DOCK.motionRec);mr.textContent=DOCK.motionRec?'● RECORDING':'● REC MOVES';},'mini qs-rec');
    const mc=button('CLEAR MOVES',()=>{const p=APP.state.patterns[APP.state.currentPattern],two=SYNT.cat==='syn2',mk=two?'motion2':'motion',nm=two?'TB 2':'303';if(!p[mk])return toast('NO RECORDED '+nm+' MOVES IN THIS LOOP');delete p[mk];commit(false);toast(nm+' MOVES CLEARED FROM THIS LOOP');},'mini qs-clr');
    mr.title='Turn a knob while the loop plays and REC MOVES is on: the move repeats every loop, on whichever line (303 or TB 2) the knobs are set to';strip.append(mr,mc);
    [...strip.querySelectorAll('.tb-knob')].forEach((kn,i)=>{const k=['cutoff','res','env','decay','accent','drive'][i],d=kn.querySelector('.tb-dial');if(!d||!k)return;
      d.addEventListener('pointerdown',()=>{DOCK.touching[k]=true;});const off=()=>{if(DOCK.touching[k]){DOCK.touching[k]=false;if(DOCK.motionRec)commit(false);}};
      for(const ev of ['pointerup','pointercancel','lostpointercapture'])d.addEventListener(ev,off);});}
  // ADD TO SONG also in the dock's LOOPS tab (the Loops header is hidden in Simple mode)
  const lp=$('pd-pane-loops'),add=$('btn-add-loop-song');if(lp&&add){const b=button('ADD THIS LOOP TO THE SONG',()=>{add.click();},'pd-add-song');lp.append(b);}
  const help=$('help-modal')?.querySelector('.modal-box');
  if(help)help.insertBefore(textNode('p','Layout: on a phone the header is one row (JAM, SONG, TB, tempo, play, ⋮). PRO/SIMPLE and everything else live under ⋮. The ↕ button at the top-left of the step grid switches lane height (compact, normal, tall).'),$('help-keys'));
  if(SIMPLE.on)setTimeout(()=>!TB.open&&coach('seq','Step grid',[['Tap a step','Adds or removes a hit or note.'],['Hold a step','Opens its options: note, accent, slide, length.'],['↕ at the top-left','Switches lane height: compact, normal, tall.'],['Bottom bar','LOOPS, MIX, PADS, TWEAK and FX: everything you play live.']]),600);
}

/* TRACE MOMENT-01: Moments. Four slots (INTRO, BUILD, DROP, BREAK) in the dock's LOOPS tab.
 * Hold a slot to save mutes, solos, the jam mix, the vocal loop, the kick and the loop.
 * Tap it while playing and everything changes together on the next bar (or next 4-bar line).
 * TRACE MUTE-Q-01: dock M/S taps wait for the bar line while playing so several land together. */
const MOMENT_NAMES=['INTRO','BUILD','DROP','BREAK','OUTRO'];
const MOM={rise:(()=>{try{return localStorage.getItem('acidx.momentRise')==='1';}catch{return false;}})(),gap:(()=>{try{return localStorage.getItem('acidx.momentGap')==='1';}catch{return false;}})(),q:(()=>{try{return localStorage.getItem('acidx.momentQ')==='64'?64:16;}catch{return 16;}})(),sync:(()=>{try{return localStorage.getItem('acidx.muteSync')!=='0';}catch{return true;}})(),coached:false,wake:null,wakeReq:false};
const TRACK_HUE={bass:'#b8ff00',acid2:'#ff4fd8',kick:'#ff7a45',snare:'#3fd0e6',hat:'#ffd166',clap:'#d08cff'};
function mixFolded(){try{const v=JSON.parse(localStorage.getItem('acidx.mixFold')||'[]');return Array.isArray(v)?v:[];}catch{return [];}}
function momentTargets(){const s=APP.state,pm=APP.runtime.pendingMix;
  return {mutes:Object.fromEntries(TRACKS.map(t=>[t,pm&&t in pm.mutes?pm.mutes[t]:!!s.mutes[t]])),solos:Object.fromEntries(TRACKS.map(t=>[t,pm&&t in pm.solos?pm.solos[t]:!!s.solos[t]]))};}
function momentSnapshot(){const s=APP.state,r=APP.runtime,tg=momentTargets();
  return {mutes:tg.mutes,solos:tg.solos,mixer:clone(s.mixer),vocal:!!s.vocal.loop.on,pattern:r.isPlaying&&r.pendingPattern!=null?r.pendingPattern:s.currentPattern,kick:s.kickBank.active||null};}
function momentMatches(m){if(!m)return false;const s=APP.state;
  return TRACKS.every(t=>!!s.mutes[t]===!!m.mutes[t]&&!!s.solos[t]===!!m.solos[t]&&JSON.stringify(s.mixer[t])===JSON.stringify(m.mixer[t]))&&!!s.vocal.loop.on===m.vocal&&(m.pattern==null||m.pattern===s.currentPattern)&&(!m.kick||m.kick===s.kickBank.active);}
function momentSave(i){
  APP.state.moments??=[null,null,null,null,null];if(APP.state.moments.length<5)APP.state.moments.push(...Array(5-APP.state.moments.length).fill(null));const old=APP.state.moments[i];if(!old){momentCreate(i);return;}
  // TRACE MOMENT-03: hold saves the sound (mutes, mix, vocal, kick). The loop stays this moment's own, unless you are
  // on a loop no other moment uses (then that loop becomes this moment's loop).
  const snap=momentSnapshot(),cur=snap.pattern;let kept=false;
  if(old.pattern!=null){snap.pattern=old.pattern;kept=snap.pattern!==cur;}
  APP.state.moments[i]=snap;commit(false);hap(30);renderPatternBank();
  toast(MOMENT_NAMES[i]+' SAVED'+(kept&&old.pattern!=null?' · KEPT ITS OWN LOOP P'+(old.pattern+1):snap.pattern!=null?' · LOOP P'+(snap.pattern+1):''));syncDock();}
function momentApply(m,time){
  const s=APP.state,r=APP.runtime,live=time!=null&&r.isPlaying;
  for(const t of TRACKS){s.mutes[t]=!!m.mutes[t];s.solos[t]=!!m.solos[t];if(m.mixer?.[t])Object.assign(s.mixer[t],m.mixer[t]);}
  if(engine.ctx)engine.applyMixer?.(null,live?time:engine.ctx.currentTime);
  const L=s.vocal.loop;if(!!m.vocal!==L.on){L.on=!!m.vocal;VOC.anchor=null;if(!L.on&&engine.ctx)engine.vocalStop?.(live?time:engine.ctx.currentTime);}
  if(m.kick&&m.kick!==s.kickBank.active)s.kickBank.active=m.kick;
  if(m.pattern!=null&&m.pattern!==s.currentPattern){if(live&&r.mode==='jam')r.pendingPattern=m.pattern;else{s.currentPattern=m.pattern;s.chain=[m.pattern];s.chainIndex=0;}}
}
function momentUI(){syncMuteButtons();if(typeof renderKickBanks==='function')renderKickBanks();if(typeof syncVocalUI==='function')syncVocalUI();if(typeof syncSoundUps==='function')syncSoundUps();
  if(!APP.runtime.isPlaying){renderPatternBank();renderChainReadout();renderSequencerGrid();}syncDock();}
function momentGo(i){
  let m=APP.state.moments?.[i];const r=APP.runtime,name=MOMENT_NAMES[i];if(!m){if(!momentCreate(i))return;m=APP.state.moments[i];}
  if(r.isPlaying&&r.mode==='song'){toast('MOMENTS WORK IN JAM MODE');return;}
  if(!r.isPlaying){r.pendingMix=null;momentApply(m,null);commit(false);momentUI();hap(12);toast(name+' SET');return;}
  if(r.pendingMoment?.i===i){r.pendingMoment=null;momentFxCancel();hap(8);toast(name+' CANCELLED');syncDock();return;}
  r.pendingMoment={i,q:MOM.q};if(m.pattern!=null)r.pendingPattern=null;hap(12);momentFxSchedule();
  toast(name+(MOM.q===64?' ON THE NEXT 4-BAR LINE':' ON THE NEXT BAR'));syncDock();renderPatternBank();
}
function momentBar(tick,time){
  const r=APP.runtime;let changed=false;
  if(r.pendingMix){const pm=r.pendingMix;r.pendingMix=null;for(const t of TRACKS){if(t in pm.mutes)APP.state.mutes[t]=pm.mutes[t];if(t in pm.solos)APP.state.solos[t]=pm.solos[t];}changed=true;}
  const pm=r.pendingMoment;
  if(pm&&r.mode==='jam'&&(pm.at!=null?tick>=pm.at:tick%pm.q===0)){r.pendingMoment=null;const m=APP.state.moments?.[pm.i];if(m){momentApply(m,time);r.lastMoment=pm.i;dirLanded(pm.i,tick);changed=true;
    setTimeout(()=>{document.querySelectorAll('.pd-moment[data-moment="'+pm.i+'"]').forEach(b=>{b.classList.remove('landed');void b.offsetWidth;b.classList.add('landed');});hap(18);},Math.max(0,(time-(engine.ctx?.currentTime||0))*1000));}}
  directorBar(tick,time);
  if(changed)setTimeout(()=>{commit(false);momentUI();},Math.max(0,(time-(engine.ctx?.currentTime||0))*1000));
}
function momentFlushMix(){const r=APP.runtime,pm=r.pendingMix;if(!pm)return;r.pendingMix=null;for(const t of TRACKS){if(t in pm.mutes)APP.state.mutes[t]=pm.mutes[t];if(t in pm.solos)APP.state.solos[t]=pm.solos[t];}commit(false);syncMuteButtons();}
function momentStop(){const r=APP.runtime;r.pendingMoment=null;momentFxCancel();DIR.cur=null;DIR.change=null;DIR.next=null;if(r.pendingMix)setTimeout(momentFlushMix,0);setTimeout(()=>{syncMuteButtons();syncDock();if(TB.open)tbSync();},0);wakeRelease();}
function dockMS(key,t){
  const r=APP.runtime;
  if(!(r.isPlaying&&MOM.sync)){if(r.pendingMix){delete r.pendingMix[key][t];}mutateState(()=>APP.state[key][t]=!APP.state[key][t],false);syncMuteButtons();return;}
  r.pendingMix??={mutes:{},solos:{}};const cur=!!APP.state[key][t],tgt=t in r.pendingMix[key]?r.pendingMix[key][t]:cur,next=!tgt;
  if(next===cur)delete r.pendingMix[key][t];else r.pendingMix[key][t]=next;
  if(!Object.keys(r.pendingMix.mutes).length&&!Object.keys(r.pendingMix.solos).length)r.pendingMix=null;
  hap(8);syncMuteButtons();
}
function buildMoments(){
  const box=document.createElement('div');box.className='pd-moments';
  const lab=textNode('div','Moments · tap to switch · hold for save / reset / clear','pd-label');
  const opt=textNode('div','On the','pd-label pd-moopts');
  const mkT=(key,label,title,on,off)=>{const b=button(label,()=>{MOM[key]=!MOM[key];try{localStorage.setItem('acidx.moment'+key[0].toUpperCase()+key.slice(1),MOM[key]?'1':'0');}catch{}toast(MOM[key]?on:off);momentFxSchedule();syncDock();},'mini pd-motog');b.dataset.momTog=key;b.title=title;return b;};
  const rise=mkT('rise','RISE','A noise riser and a high-pass sweep build while a moment counts down.','RISE ON: A RISER BUILDS WHILE A MOMENT COUNTS DOWN','RISE OFF');
  const gap=mkT('gap','GAP','One beat of silence right before a moment lands.','GAP ON: ONE BEAT OF SILENCE BEFORE A MOMENT LANDS','GAP OFF');
  const q=dockSeg([['16','BAR'],['64','4 BARS']],()=>String(MOM.q),v=>{MOM.q=Number(v);try{localStorage.setItem('acidx.momentQ',String(MOM.q));}catch{}if(APP.runtime.pendingMoment){APP.runtime.pendingMoment.q=MOM.q;momentFxSchedule();}},'pd-momq');q.id='pd-moment-q';lab.append(q);
  const g=document.createElement('div');g.className='pd-grid g5';
  MOMENT_NAMES.forEach((name,i)=>g.append(momentButton(i)));
  q.remove();opt.append(q,rise,gap);box.append(lab,opt,g,buildDirStrip());return box;
}
function momentSync(){
  const r=APP.runtime,ms=APP.state.moments||[];$('pd-moment-q')?.sync?.();document.querySelectorAll('[data-mom-tog]').forEach(b=>{const on=!!MOM[b.dataset.momTog];b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  document.querySelectorAll('.pd-moment').forEach(b=>{const i=Number(b.dataset.moment);const m=ms[i],pend=r.pendingMoment?.i===i,dots=b.querySelector('.mo-dots'),sm=b.querySelector('small');
    b.classList.toggle('empty',!m);b.classList.toggle('queued',pend);b.classList.toggle('live',!!m&&!pend&&momentMatches(m));
    b.setAttribute('aria-label',MOMENT_NAMES[i]+(m?(pend?', queued':''):', empty: tap or hold to save'));
    const key=m?JSON.stringify([m.mutes,m.solos,m.vocal,m.pattern]):'';
    if(dots.dataset.key!==key){dots.dataset.key=key;dots.replaceChildren();
      if(m){const anySolo=TRACKS.some(t=>m.solos[t]);for(const t of TRACKS){const d=document.createElement('i');d.style.background=TRACK_HUE[t];if(anySolo?!m.solos[t]:m.mutes[t])d.className='off';d.title=MIX_NAMES[t];dots.append(d);}
        if(m.vocal){const v=document.createElement('i');v.className='vox';v.textContent='V';dots.append(v);}}}
    if(!pend)sm.textContent=m?(m.pattern!=null?'P'+(m.pattern+1):''):'empty';});
  dirSync();
  if(!MOM.coached&&DOCK.tab==='loops'){MOM.coached=true;setTimeout(()=>coach('moments','Moments: intro to drop in one tap',[
    ['Save','Set up your intro (vocal loop on, kick muted, whatever you like), then hold INTRO until it flashes. Set up the drop the same way and hold DROP.'],
    ['Switch','While playing, tap a moment: mutes, track levels, the vocal loop, the kick and the loop all change together on the next bar. Pick 4 BARS to land on the next phrase instead. Tap it again to cancel.'],
    ['Mutes','In MIX, M and S now wait for the bar line while playing, so a few taps land as one move. Tap ON BAR to switch to NOW for instant mutes.']]),60);}
}
function momentTick(ev){
  const r=APP.runtime;wakeEnsure();
  dirTick(ev);const pm=r.pendingMoment;if(!pm||(DOCK.tab!=='loops'&&!TB.open))return;
  const left=pm.at!=null?Math.max(1,pm.at-ev.tick):pm.q-(ev.tick%pm.q),beats=Math.ceil(left/4),txt=beats>4?'in '+Math.ceil(beats/4)+' bars':'in '+beats;
  document.querySelectorAll('.pd-moment[data-moment="'+pm.i+'"] small').forEach(s=>s.textContent=txt);
}
/* TRACE WAKE-01: keep the screen on while the transport runs (Screen Wake Lock API; ignored where unsupported). */
function wakeEnsure(){if(MOM.wake||MOM.wakeReq||!APP.runtime.isPlaying||document.visibilityState!=='visible'||!navigator.wakeLock?.request)return;MOM.wakeReq=true;
  navigator.wakeLock.request('screen').then(l=>{MOM.wakeReq=false;if(!APP.runtime.isPlaying){l.release().catch(()=>{});return;}MOM.wake=l;l.addEventListener('release',()=>{if(MOM.wake===l)MOM.wake=null;});}).catch(()=>{MOM.wakeReq=false;MOM.wakeFail=true;});}
function wireMomentsHelp(){const help=$('help-modal')?.querySelector('.modal-box');if(!help)return;help.insertBefore(textNode('p','Note editor: tap an instrument name (303, TB 2, Kick…) or hold a step and one editor slides up above the dock: the same keyboard and step controls for every instrument, always in the same spot. Tap the name again or ✕ to close.'),$('help-keys'));help.insertBefore(textNode('p','Audio dot on PLAY: green = the phone keeps up; amber = it is getting busy; red = notes went out late or the audio glitched (close other apps). Every drum hit is synthesized live. Moments: hold one for SAVE SOUND, RESET PART (back to the starter part, UNDO restores) and CLEAR.'),$('help-keys'));help.insertBefore(textNode('p','RISE and GAP (Moments row): RISE builds a noise riser and a high-pass sweep while a queued moment counts down; GAP drops one beat of silence right before it lands. Beat Grid (PRO panel, or dock FX → BEAT GRID): with VARY ON every tap builds a new variation of its family (REPEAT loops a piece, REORDER shuffles and flips beats, BOUNCE doubles or goes half-time, STUTTER rolls and rises); holding evolves it every bar and gets more intense. VARY OFF plays the classic fixed patterns.'),$('help-keys'));help.insertBefore(textNode('p','Moments (dock, LOOPS tab): four slots, INTRO, BUILD, DROP and BREAK. Hold one to save the current mutes, solos, track mix, vocal loop, kick and loop; tap an empty one to save it too. While playing, tap a moment and all of it changes together on the next bar, or on the next 4-bar line with 4 BARS selected; tap it again to cancel. The lit moment is the one you are in. In the dock MIX tab, M and S wait for the next bar while playing (ON BAR); tap ON BAR to switch to NOW. The screen stays awake while playing.'),$('help-keys'));}
function wakeRelease(){const l=MOM.wake;MOM.wake=null;if(l)l.release().catch(()=>{});}

/* TRACE MOMENT-FX-01: RISE = band-passed noise plus a rising saw, and a master high-pass sweep, from the tap
 * until the landing (or until the gap). GAP = the master gate closes for the last beat and opens on the
 * landing downbeat. Both are scheduled on the audio clock and cancelled cleanly on cancel/stop. */
const RISE={nodes:null,hpf:false,gate:false};
function mHold(p,t){if(typeof p.cancelAndHoldAtTime==='function')p.cancelAndHoldAtTime(t);else{const v=p.value;p.cancelScheduledValues(t);p.setValueAtTime(v,t);}}
function momentLandTime(q){const s=APP.runtime.sched,base=secondsPer16th(),pm=APP.runtime.pendingMoment,T=pm?.at!=null?pm.at:Math.ceil(s.tick/q)*q;return {tick:T,time:s.nextNoteTime+(T-s.tick)*base};}
function momentFxCancel(){
  const ctx=engine.ctx,n=engine.nodes;if(!ctx)return;const t=ctx.currentTime,R=RISE.nodes;RISE.nodes=null;
  if(R){try{mHold(R.g.gain,t);R.g.gain.setTargetAtTime(0,t,.025);R.src.stop(t+.25);R.osc.stop(t+.25);}catch{}}
  if(RISE.gate){RISE.gate=false;const g=n.masterGate.gain;mHold(g,t);g.setTargetAtTime(1,t,.004);}
  if(RISE.hpf){RISE.hpf=false;const f=n.masterHPF.frequency;mHold(f,t);if(!engine.macro&&!engine.qfxSlots?.size)f.setTargetAtTime(20,t,.03);}
}
function momentFxSchedule(){
  momentFxCancel();const r=APP.runtime,pm=r.pendingMoment,ctx=engine.ctx,n=engine.nodes;
  if(!pm||!ctx||!r.isPlaying||r.mode!=='jam'||(!MOM.rise&&!MOM.gap))return;
  const t1=momentLandTime(pm.q).time,now=ctx.currentTime+.03,beat=secondsPer16th()*4;if(t1-now<.12)return;
  const gapAt=MOM.gap?Math.max(now,t1-beat):t1;
  if(MOM.rise&&gapAt-now>.15){
    const src=ctx.createBufferSource();src.buffer=engine.getNoiseBuffer();src.loop=true;
    const bp=ctx.createBiquadFilter();bp.type='bandpass';bp.Q.value=1.4;
    const osc=ctx.createOscillator();osc.type='sawtooth';const olp=ctx.createBiquadFilter();olp.type='lowpass';olp.frequency.value=2600;const og=ctx.createGain();og.gain.value=.16;
    const g=ctx.createGain(),vs=ctx.createGain();vs.gain.value=.45;
    src.connect(bp);bp.connect(g);osc.connect(olp);olp.connect(og);og.connect(g);g.connect(n.macroHighShelf);g.connect(vs);vs.connect(n.reverb);
    bp.frequency.setValueAtTime(300,now);bp.frequency.exponentialRampToValueAtTime(9500,gapAt);
    osc.frequency.setValueAtTime(110,now);osc.frequency.exponentialRampToValueAtTime(1320,gapAt);
    g.gain.setValueAtTime(0,now);g.gain.linearRampToValueAtTime(.03,now+.05);g.gain.exponentialRampToValueAtTime(.5,Math.max(now+.08,gapAt-.012));g.gain.linearRampToValueAtTime(0,gapAt+.006);
    src.start(now);osc.start(now);src.stop(gapAt+.08);osc.stop(gapAt+.08);
    src.onended=()=>{for(const x of [src,bp,osc,olp,og,g,vs])try{x.disconnect();}catch{}};
    RISE.nodes={src,osc,g};
    if(!engine.macro&&!engine.qfxSlots?.size){const f=n.masterHPF.frequency;mHold(f,now);f.setValueAtTime(20,now);f.exponentialRampToValueAtTime(420,gapAt);f.setValueAtTime(20,t1);RISE.hpf=true;}
  }
  if(MOM.gap&&t1-gapAt>.05&&engine.macro!=='STUTTER'){const gg=n.masterGate.gain;mHold(gg,gapAt);gg.setValueAtTime(1,gapAt);gg.linearRampToValueAtTime(.0001,gapAt+.01);gg.setValueAtTime(.0001,t1-.004);gg.linearRampToValueAtTime(1,t1);RISE.gate=true;}
  setTimeout(()=>{if(!APP.runtime.pendingMoment){RISE.hpf=RISE.gate=false;}},Math.max(0,(t1-ctx.currentTime)*1000+60));
}

/* TRACE TB2-01: helpers for the second TB-03 line. */
const TRACK_ORDER=['bass','acid2','kick','snare','hat','clap'];
function trackOrderCfg(){return TRACK_ORDER.map(id=>TRACK_CONFIG.find(t=>t.id===id)).filter(Boolean);}
function isAcidT(t){return t==='bass'||t==='acid2';}
function tbL(){return TB.target===2?'acid2':'bass';}
function tbK(){return TB.target===2?'tb2':'tb';}
function tbS(){return TB.target===2?'tbSig2':'tbSig';}
function tbSyn(){return APP.state.params[TB.target===2?'syn2':'syn'];}
function tbSetTarget(n){if(TB.target===n)return;TB.target=n;TB.pcur=0;TB.tcur=0;const p=tbEnsure();TB.pcur=p[tbK()].pitch.length;hap(12);tbSync();toast(n===2?'TB 2: SECOND LINE':'TB 1: MAIN 303');}

/* TRACE MOMENT-02: one moment button, used in the dock and on the TB home screen. Hold = save, tap = go. */
function momentButton(i){
  const b=document.createElement('button');b.type='button';b.className='pd-pad pd-moment';b.dataset.moment=String(i);
  const nm=document.createElement('b');nm.textContent=MOMENT_NAMES[i];const dots=document.createElement('span');dots.className='mo-dots';const sm=document.createElement('small');b.append(nm,dots,sm);
  let timer=0,held=false,pid=null;
  b.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;e.preventDefault();pid=e.pointerId;try{b.setPointerCapture(e.pointerId);}catch{}held=false;b.classList.add('holding');
    timer=setTimeout(()=>{held=true;b.classList.remove('holding');if(APP.state.moments?.[i]){hap(20);momentMenu(i,b);}else{momentCreate(i);document.querySelectorAll('.pd-moment[data-moment="'+i+'"]').forEach(x=>{x.classList.remove('saved');void x.offsetWidth;x.classList.add('saved');});}},500);});
  const end=e=>{if(pid===null)return;const tap=e.type==='pointerup'&&!held;pid=null;clearTimeout(timer);b.classList.remove('holding');if(tap)run(async()=>{momentGo(i);})();};
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,end);
  b.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(e.shiftKey)momentSave(i);else momentGo(i);}});
  b.addEventListener('contextmenu',e=>e.preventDefault());
  return b;
}

/* TRACE DIRECTOR-02: Director, reworked as a one-line autopilot for your Moments.
 * HINT: shows which moment comes next and flashes it when the phrase is nearly up; you tap it.
 * AUTO: queues the next moment itself so it lands on the phrase line (with RISE/GAP if they are on),
 *       and drops a Beat Grid fill into the last bar of each 8-bar phrase.
 * Arc: INTRO -> BUILD -> DROP -> BREAK -> BUILD -> DROP ... using only the moments you saved.
 * LEN: how long INTRO and DROP last (BUILD and BREAK get half). Your own taps always win. */
const DIR={mode:(()=>{try{const v=localStorage.getItem('acidx.director');return ['off','hint','auto'].includes(v)?v:'off';}catch{return 'off';}})(),
  len:(()=>{try{const v=Number(localStorage.getItem('acidx.dirLen'));return [8,16,32].includes(v)?v:16;}catch{return 16;}})(),cur:null,since:0,change:null,next:null,filledAt:-1};
const DIR_SUCC={0:[1,2,3],1:[2,3,0],2:[3,1,0],3:[1,2,0],4:[0,1,2]};
function dirSaved(i){return !!APP.state.moments?.[i];}
function dirSucc(i){for(const j of DIR_SUCC[i]||[0,1,2,3])if(j!==i&&dirSaved(j))return j;return null;}
function dirBars(i){return i===1||i===3?Math.max(4,DIR.len/2):DIR.len;}
function dirLanded(i,tick){DIR.cur=i;DIR.since=tick;DIR.change=null;}
function directorBar(tick,time){
  const r=APP.runtime;if(DIR.mode==='off'||r.mode!=='jam')return;
  if(DIR.cur==null){const m=(APP.state.moments||[]).findIndex(x=>x&&momentMatches(x));DIR.cur=m>=0?m:-1;DIR.since=tick;}
  const next=DIR.cur<0?[0,1,2,3].find(dirSaved)??null:dirSucc(DIR.cur);DIR.next=next;
  if(next==null){DIR.change=null;return;}
  const dur=(DIR.cur<0?Math.min(8,DIR.len):dirBars(DIR.cur))*16;let change=DIR.since+dur;if(change<=tick)change=tick+16;DIR.change=change;
  if(DIR.mode==='auto'){
    const pm=r.pendingMoment,lead=(MOM.rise?Math.min(4,dur/16):1)*16;
    if(!pm&&change-tick<=lead){r.pendingMoment={i:next,q:16,at:change,dir:true};if(next===2||MOM.rise||MOM.gap)momentFxSchedule();setTimeout(()=>{syncDock();if(TB.open)tbSync();},0);}
    const pos=(tick-DIR.since)/16;const landingNext=change===tick+16;
    if(pos%8===7&&DIR.filledAt!==tick&&!(landingNext&&(MOM.rise||MOM.gap))&&gridAvailable()&&!GRID.active&&GRID.pointer===null){
      DIR.filledAt=tick;const key=gRand(landingNext?['stutter','stutter','repeat']:['repeat','reverse','stutter','bounce']);
      gridChoose(key,landingNext?2:1);run(()=>fireBeatGrid({duration:'one',recapture:true,time}))();}
  }
}
/* TRACE DIRECTOR-03: the strip's state as data (dirInfo), mode and length as functions, so N's panels draw the same director. */
function dirInfo(tick){
  const r=APP.runtime;tick=tick??r.uiTick??0;let txt,hint=null;
  if(DIR.mode==='off')txt='Off: tap HINT or AUTO';
  else if(!(APP.state.moments||[]).some(Boolean))txt='Save some moments first';
  else if(!r.isPlaying)txt='Starts with PLAY';
  else if(r.mode!=='jam')txt='Jam mode only';
  else{const cur=DIR.cur!=null&&DIR.cur>=0?MOMENT_NAMES[DIR.cur]:'—',bar=Math.max(1,Math.floor((tick-DIR.since)/16)+1),dur=DIR.cur!=null&&DIR.cur>=0?dirBars(DIR.cur):Math.min(8,DIR.len);
    const left=DIR.change!=null?Math.ceil((DIR.change-tick)/16):null;
    txt=cur+' '+Math.min(bar,dur)+'/'+dur+(DIR.next!=null?' → '+MOMENT_NAMES[DIR.next]+(left!=null&&left<=4?' in '+left:''):'');
    if(DIR.mode==='hint'&&DIR.next!=null&&left!=null&&left<=2&&!r.pendingMoment)hint=DIR.next;}
  return {txt,hint};
}
function dirSetMode(m){
  DIR.mode=m;try{localStorage.setItem('acidx.director',m);}catch{}
  if(m==='off'&&APP.runtime.pendingMoment?.dir){APP.runtime.pendingMoment=null;momentFxCancel();}
  DIR.cur=null;dirSync();syncDock();
  toast(m==='auto'?'DIRECTOR AUTO: MOVES THROUGH YOUR MOMENTS ON THE PHRASE LINES':m==='hint'?'DIRECTOR HINT: FLASHES THE NEXT MOMENT':'DIRECTOR OFF');
}
function dirCycleLen(){DIR.len=DIR.len===8?16:DIR.len===16?32:8;try{localStorage.setItem('acidx.dirLen',String(DIR.len));}catch{}dirSync();toast('INTRO/DROP '+DIR.len+' BARS · BUILD/BREAK '+Math.max(4,DIR.len/2));}
function dirTick(ev){
  document.querySelectorAll('.pd-moment.dir-hint').forEach(b=>{if(DIR.mode==='off'||Number(b.dataset.moment)!==DIR.next)b.classList.remove('dir-hint');});
  const els=document.querySelectorAll('.dir-info');if(!els.length)return;const {txt,hint}=dirInfo(ev?.tick);
  if(hint!=null)document.querySelectorAll('.pd-moment[data-moment="'+hint+'"]').forEach(b=>b.classList.add('dir-hint'));
  els.forEach(e=>{if(e.textContent!==txt)e.textContent=txt;});
}
function buildDirStrip(){
  const s=document.createElement('div');s.className='dir-strip';
  const lab=textNode('span','DIRECTOR','dir-lab');
  const seg=document.createElement('div');seg.className='dir-seg';
  for(const [m,l] of [['off','OFF'],['hint','HINT'],['auto','AUTO']]){const b=button(l,()=>dirSetMode(m),'mini');b.dataset.dir=m;seg.append(b);}
  const info=textNode('span','','dir-info');
  const len=button('',dirCycleLen,'mini dir-len');len.title='How long INTRO and DROP last (BUILD and BREAK get half)';
  s.append(lab,seg,info,len);dirSync(s);return s;
}
function dirSync(root){
  (root?[root]:document.querySelectorAll('.dir-strip')).forEach(s=>{s.querySelectorAll('[data-dir]').forEach(b=>{const on=b.dataset.dir===DIR.mode;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});const l=s.querySelector('.dir-len');if(l)l.textContent=DIR.len+' BARS';s.classList.toggle('on',DIR.mode!=='off');});
  dirTick();
}

/* TRACE HOME-01: in Simple mode the app opens on TB mode (TB 1 / TB 2, Moments, Director, knobs). The dock stays at the bottom. */
function homeBoot(){try{momentsSeparate();}catch(e){console.warn(e);}
  let home=true;try{home=localStorage.getItem('acidx.tbHome')!=='0';}catch{}
  if(SIMPLE.on&&home){const h=TB.haptic;TB.haptic=false;tbOpen();TB.haptic=h;tbSync();setTimeout(()=>coach('home','Your home screen',[
    ['TB 1 / TB 2','Two TB-03 lines. Pick one at the top and program it with PITCH and TIME, same as before. TB 2 has its own sound, knobs and mix.'],
    ['Moments','INTRO, BUILD, DROP, BREAK, OUTRO right here. Tap an empty one to make it (its own loop, with a starter part); tap to switch on the next bar; hold for SAVE SOUND, RESET PART and CLEAR.'],
    ['Director','HINT flashes the moment to go to next; AUTO moves through your moments on the phrase lines and drops fills. LEN sets how long each lasts.'],
    ['Everything else','The dock at the bottom has LOOPS, MIX, PADS, TWEAK and FX. ✕ goes to the step grid.']]),400);}
}

/* TRACE NOTE-ED-01: the note editor follows what you are editing: directly under the step grid, or, with MIX
 * expanded, directly under the selected track's card. Open by default; open/closed is remembered. */
const NED={el:null,wired:false};
function placeNoteEditor(){
  const ed=NED.el||(NED.el=$('note-editor'));if(!ed)return;
  if(!NED.wired){NED.wired=true;ed.open=true;ed.classList.add('ned-pop');document.body.append(ed);
    const bar=document.createElement('div');bar.className='ned-bar';const ttl=textNode('span','','ned-title');ttl.id='ned-title';
    const x=button('✕',()=>nedHide(),'mini ned-x');x.setAttribute('aria-label','Close the note editor');bar.append(ttl,x);ed.prepend(bar);
    ed.addEventListener('toggle',()=>{if(!ed.open)ed.open=true;});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&document.body.classList.contains('ned-open')){nedHide();}});
    new ResizeObserver(()=>document.documentElement.style.setProperty('--ned-h',(document.body.classList.contains('ned-open')?ed.offsetHeight:0)+'px')).observe(ed);}
  const t=APP.runtime.editStep.track,ttl=$('ned-title');if(ttl)ttl.textContent=(MIX_NAMES[t]||t).toUpperCase()+' · STEP '+(APP.runtime.editStep.idx+1);
  ed.style.setProperty('--ned-c',TRACK_HUE[t]||'#b8ff00');
}
function nedShow(){if(typeof DOCK==='object'&&DOCK.tab){DOCK.tab=null;syncDock();}placeNoteEditor();document.body.classList.add('ned-open');NED.el&&document.documentElement.style.setProperty('--ned-h',NED.el.offsetHeight+'px');requestAnimationFrame(()=>requestAnimationFrame(keepEditInView));}
function nedHide(){document.body.classList.remove('ned-open');document.documentElement.style.setProperty('--ned-h','0px');}
function nedToggleFor(track){const open=document.body.classList.contains('ned-open');if(open&&NED.lastTrack===track){nedHide();}else nedShow();NED.lastTrack=track;}

/* TRACE MOMENT-03: every moment owns its own loop, so building on DROP never touches INTRO.
 * Tapping an empty moment makes it: if the loop you are on is not used by another moment and has notes, the moment
 * takes that loop (your own pattern). Otherwise it gets the next free loop slot, filled with a standard part for that
 * section (drums by section, your 303 / TB 2 lines carried over and thinned or extended to fit). Then it switches to it. */
const MOMENT_KIND=['intro','build','drop','break','outro'];
function patUsed(p){return !!p&&(TRACKS.some(t=>p[t]?.some(s=>s.on))||(p.stabs||[]).some(Boolean)||(p.vox||[]).some(Boolean));}
function momentOwners(){const o={};(APP.state.moments||[]).forEach((m,i)=>{if(m&&m.pattern!=null)(o[m.pattern]??=[]).push(i);});return o;}
function momentPickSlot(i){
  const own=momentOwners(),free=k=>!(own[k]||[]).some(j=>j!==i),cur=APP.state.currentPattern;
  if(free(cur)&&patUsed(APP.state.patterns[cur]))return {idx:cur,fresh:false};
  for(const k of [cur,i,i+4,0,1,2,3,4,5,6,7])if(k>=0&&k<8&&free(k)&&!patUsed(APP.state.patterns[k]))return {idx:k,fresh:true};
  return null;
}
const DEFAULT_ACID=[[0,0,1,0],[2,12,0,1],[3,0,0,0],[6,0,1,0],[8,3,0,0],[10,0,0,1],[11,12,1,0],[14,-2,0,0]];
function momentTemplate(kind,src){
  const p=C.createEmptyPattern(16),on=(t,i,x={})=>{Object.assign(p[t][i],{on:true,rest:false},x);},vel=v=>({l:{vel:v}});
  // the 303 line: yours if the current loop has one, otherwise a starter line
  let line=src&&src.bass.some(s=>s.on)?src.bass.map(s=>C.migrateStep(s)):null;
  if(!line){line=Array.from({length:C.NS},()=>C.createEmptyStep());for(const [i,n,a,s] of DEFAULT_ACID)Object.assign(line[i],{on:true,n,a:!!a,s:!!s});}
  const two=src&&src.acid2?.some(s=>s.on)?src.acid2.map(s=>C.migrateStep(s)):null;
  for(const i of [0,4,8,12])if(kind!=='break')on('kick',i,kind==='drop'&&i===0?{a:true}:{});
  if(kind==='intro'){for(const i of [2,6,10,14])on('hat',i,vel(70));
    line.forEach((s,i)=>{if(s.on&&!s.t&&i%2===0)p.bass[i]={...s};});}
  if(kind==='build'){for(let i=0;i<16;i++)on('hat',i,i%2?vel(45):vel(80));for(const i of [4,12])on('snare',i);for(const i of [13,14,15])on('snare',i,{r:i===15?3:2,...vel(60+i*2)});
    p.bass=line.map(s=>({...s}));if(two)p.acid2=two.map(s=>({...s}));}
  if(kind==='drop'){for(const i of [4,12])on('clap',i);for(const i of [2,6,10,14])on('hat',i);on('hat',15,vel(50));for(const i of [7,15])on('snare',i,vel(40));
    p.bass=line.map((s,i)=>({...s,a:s.on&&i%4===0?true:s.a}));if(two)p.acid2=two.map(s=>({...s}));}
  if(kind==='outro'){for(const i of [2,10])on('hat',i,vel(60));line.forEach((s,i)=>{if(s.on&&!s.t&&i%4===0)p.bass[i]={...s,a:false};});}
  if(kind==='break'){for(const i of [2,10])on('hat',i,vel(55));on('clap',12,vel(70));
    const first=line.filter(s=>s.on);[0,8].forEach((i,k)=>{const s=first[k%Math.max(1,first.length)];if(s)p.bass[i]={...C.createEmptyStep(),on:true,n:s.n,len:4,gate:100};});}
  return C.loopFill(p);
}
function momentCreate(i){
  APP.state.moments??=[null,null,null,null,null];if(APP.state.moments.length<5)APP.state.moments.push(...Array(5-APP.state.moments.length).fill(null));const slot=momentPickSlot(i),kind=MOMENT_KIND[i];
  if(!slot){toast('NO FREE LOOP SLOT FOR '+MOMENT_NAMES[i]+': CLEAR A LOOP FIRST',3500);return false;}
  const src=APP.state.patterns[APP.state.currentPattern];
  if(slot.fresh){APP.state.patterns[slot.idx]=momentTemplate(kind,src);if(!APP.state.patternNames[slot.idx])APP.state.patternNames[slot.idx]=MOMENT_NAMES[i];}
  const snap=momentSnapshot();snap.pattern=slot.idx;
  if(slot.fresh){for(const t of TRACKS){snap.mutes[t]=false;snap.solos[t]=false;}snap.kick=kind==='drop'?'drop-A':kind==='break'?snap.kick:'build-A';}
  APP.state.moments[i]=snap;commit(false);hap(30);renderPatternBank();syncDock();
  toast(slot.fresh?MOMENT_NAMES[i]+': NEW LOOP P'+(slot.idx+1)+' WITH A STANDARD '+MOMENT_NAMES[i]+' PART · BUILD ON IT':MOMENT_NAMES[i]+' USES YOUR LOOP P'+(slot.idx+1),3200);
  return true;
}
/* Saves from 5.0/5.1: moments that shared one loop each get their own loop with the standard part for their section (your 303 / TB 2 lines carried over); a moment whose loop is empty gets the standard part. */
function momentsSeparate(){
  const ms=APP.state.moments||[];let changed=false;const seen=new Set();
  ms.forEach((m,i)=>{if(!m||m.pattern==null)return;
    if(seen.has(m.pattern)){const own=momentOwners();let k=-1;for(const c of [i,i+4,0,1,2,3,4,5,6,7])if(c<8&&!own[c]&&!patUsed(APP.state.patterns[c])){k=c;break;}
      if(k>=0){APP.state.patterns[k]=momentTemplate(MOMENT_KIND[i],APP.state.patterns[m.pattern]);if(!APP.state.patternNames[k])APP.state.patternNames[k]=MOMENT_NAMES[i];m.pattern=k;changed=true;}}
    if(!patUsed(APP.state.patterns[m.pattern])){APP.state.patterns[m.pattern]=momentTemplate(MOMENT_KIND[i],null);changed=true;}
    seen.add(m.pattern);});
  if(changed){commit(false);renderPatternBank();toast('MOMENTS NOW EACH HAVE THEIR OWN LOOP',3000);}
}

/* TRACE MOMENT-04: hold a moment for its menu. SAVE SOUND = current mutes, mix, vocal and kick into this moment
 * (its loop stays its own). RESET PART = its loop back to the starter part for its section (your 303 / TB 2 lines
 * kept; UNDO brings the old one back). CLEAR = empty the slot (the loop stays in the loop bank). */
function closeMoMenu(){document.querySelectorAll('.mo-menu').forEach(m=>m.remove());document.removeEventListener('pointerdown',closeMoMenu.out,true);}
function momentMenu(i,anchor){
  closeMoMenu();const m=APP.state.moments?.[i];if(!m)return;
  const d=document.createElement('div');d.className='mo-menu';d.setAttribute('role','menu');d.setAttribute('aria-label',MOMENT_NAMES[i]+' options');
  d.append(textNode('div',MOMENT_NAMES[i]+(m.pattern!=null?' · LOOP P'+(m.pattern+1):''),'mo-mtitle'));
  const mk=(label,title,fn,cls)=>{const b=button(label,()=>{closeMoMenu();fn();},'mo-mi '+(cls||''));b.title=title;b.setAttribute('role','menuitem');return b;};
  d.append(mk('SAVE SOUND','Save the current mutes, mix, vocal and kick into this moment',()=>momentSave(i)),
    ...(()=>{const cur=APP.runtime.isPlaying&&APP.runtime.pendingPattern!=null?APP.runtime.pendingPattern:APP.state.currentPattern,own=momentOwners();return cur!==m.pattern&&!(own[cur]||[]).some(j=>j!==i)&&patUsed(APP.state.patterns[cur])?[mk('USE LOOP P'+(cur+1),'Make the loop you are on ('+'P'+(cur+1)+') this moment\'s loop',()=>momentUseLoop(i,cur))]:[];})(),
    mk('RESET PART','Restore the starter '+MOMENT_NAMES[i]+' drums (both TB lines and loop timing are kept)',()=>momentReset(i)),
    mk('CLEAR','Empty this moment (its loop stays in the loop bank)',()=>momentClear(i),'warn'));
  document.body.append(d);const r=anchor.getBoundingClientRect(),w=d.offsetWidth,h=d.offsetHeight;
  d.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+r.width/2-w/2))+'px';d.style.top=(r.bottom+h+8<innerHeight?r.bottom+6:Math.max(8,r.top-h-6))+'px';
  closeMoMenu.out=e=>{if(!d.contains(e.target))closeMoMenu();};setTimeout(()=>document.addEventListener('pointerdown',closeMoMenu.out,true),0);
  d.querySelector('.mo-mi')?.focus();
}
function momentUseLoop(i,k){const m=APP.state.moments?.[i];if(!m)return;m.pattern=k;commit(false);renderPatternBank();syncDock();if(TB.open)tbSync();hap(20);toast(MOMENT_NAMES[i]+' NOW USES LOOP P'+(k+1));}
function momentReset(i){
  const m=APP.state.moments?.[i];if(!m||m.pattern==null)return;
  /* TRACE MOMENT-04 / SRC: supplied pattern schema, momentTemplate and RESET PART promise;
   * https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/JSON/stringify
   * IMPL: copy the saved loop, replace only drum lanes, and discard only their obsolete Enhance takes.
   * Both TB lanes, pitch/time lists, signatures, locks, motion, stabs, vocals and loop timing stay intact. */
  const src=APP.state.patterns[m.pattern],starter=momentTemplate(MOMENT_KIND[i],src),next=clone(src);
  for(const t of TRACKS){if(isAcidT(t))continue;next[t]=starter[t];if(next.enh)delete next.enh[t];}
  if(next.enh&&!Object.keys(next.enh).length)delete next.enh;
  APP.state.patterns[m.pattern]=next;commit();renderPatternBank();if(TB.open)tbSync();
  hap(20);toast(MOMENT_NAMES[i]+' LOOP P'+(m.pattern+1)+' DRUMS RESET · TB LINES AND TIMING KEPT · UNDO BRINGS IT BACK',4000);
}
function momentClear(i){
  const m=APP.state.moments?.[i];if(!m)return;const r=APP.runtime;if(r.pendingMoment?.i===i){r.pendingMoment=null;momentFxCancel();}
  APP.state.moments[i]=null;if(DIR.cur===i)DIR.cur=null;commit(false);syncDock();if(TB.open)tbSync();
  toast(MOMENT_NAMES[i]+' CLEARED'+(m.pattern!=null?' · LOOP P'+(m.pattern+1)+' IS STILL IN THE LOOP BANK':''),3000);
}

/* TRACE HEALTH-01: a dot on PLAY shows how the phone is keeping up. Green: fine. Amber: the scheduler had less than a
 * third of its safety margin left (the phone is busy). Red: notes went out late, or the browser reported glitched audio. */
const AH={level:0,until:0,warned:false,glitch:null};
function audioHealthSample(slack,ahead){
  const now=performance.now();let lvl=slack<0?2:slack<ahead*.33?1:0;
  const ctx=engine.ctx,st=ctx&&(ctx.playoutStats||ctx.playbackStats);const g=st?(st.fallbackFramesEvents??st.underrunEvents??null):null;
  if(Number.isFinite(g)){if(AH.glitch!=null&&g>AH.glitch)lvl=2;AH.glitch=g;}
  if(lvl>=AH.level||now>AH.until){if(lvl>AH.level||now>AH.until){AH.level=lvl;AH.until=now+(lvl===2?4000:lvl===1?2000:0);}}
  if(lvl===2&&!AH.warned){AH.warned=true;toast('AUDIO HICCUP (RED DOT ON PLAY): THE PHONE IS BUSY. CLOSE OTHER APPS',5000);}
  const b=$('btn-play');if(b){b.classList.toggle('ah-warn',AH.level===1);b.classList.toggle('ah-bad',AH.level===2);b.classList.add('ah-on');}
}

/* TRACE VFADER-01: vertical faders. A vertical skin drives an existing range input, so every listener, sync, p-lock,
 * MIDI and undo path that already works on the input keeps working. Drag up/down (relative, no jump when you grab
 * the cap; touching the track elsewhere jumps there first), double-tap = default, arrow keys = 1 step.
 * The skin sends 'vgrab' / 'vrelease' events on the input for code that needs to know a finger is on it. */
function vskin(input,o={}){
  if(input._vf)return input._vf;
  const min=()=>Number(input.min),max=()=>Number(input.max),step=()=>Number(input.step)||1;
  const w=document.createElement('div');w.className='vf'+(o.cls?' '+o.cls:'');w.tabIndex=0;w.setAttribute('role','slider');w.setAttribute('aria-orientation','vertical');
  w.setAttribute('aria-label',o.aria||input.getAttribute('aria-label')||o.label||'');
  const val=textNode('span','','vf-val'),tr=document.createElement('div');tr.className='vf-track';const fill=document.createElement('i');fill.className='vf-fill';const cap=document.createElement('b');cap.className='vf-cap';tr.append(fill,cap);
  const name=textNode('span',o.label||'','vf-name');w.append(val,tr,name);w.val=val;w.name=name;w.track=tr;
  const fmt=o.fmt||(v=>String(Math.round(v)));
  const sync=()=>{const lo=min(),hi=max(),v=Number(input.value),f=(v-lo)/Math.max(1e-9,hi-lo),z=lo<0&&hi>0?(0-lo)/(hi-lo):0;
    w.style.setProperty('--vf',f.toFixed(4));fill.style.bottom=(Math.min(f,z)*100)+'%';fill.style.height=(Math.abs(f-z)*100)+'%';
    val.textContent=fmt(v);w.setAttribute('aria-valuemin',String(lo));w.setAttribute('aria-valuemax',String(hi));w.setAttribute('aria-valuenow',String(v));w.setAttribute('aria-valuetext',fmt(v));
    w.classList.toggle('vf-off',Math.abs(v-(w._def??o.def??lo))<1e-9);};
  const setV=v=>{const s=step(),x=clamp(Math.round(v/s)*s,min(),max());if(Number(input.value)!==x){input.value=String(x);input.dispatchEvent(new Event('input',{bubbles:true}));}sync();};
  let drag=null,lastTap=0;
  tr.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;e.preventDefault();e.stopPropagation();
    const now=performance.now(),dv=w._def??o.def;if(now-lastTap<320&&dv!==undefined){lastTap=0;setV(dv);input.dispatchEvent(new Event('change',{bubbles:true}));return;}lastTap=now;
    try{tr.setPointerCapture(e.pointerId);}catch{}
    const r=tr.getBoundingClientRect(),capY=r.bottom-Number(w.style.getPropertyValue('--vf')||0)*r.height;
    if(input.dataset.cat){clearTimeout(pushHistoryDebounced.timer);pushHistory();}
    input.dataset.dragging='true';w.classList.add('vf-held');input.dispatchEvent(new Event('vgrab'));o.onGrab?.();
    if(Math.abs(e.clientY-capY)>22){setV(min()+(r.bottom-e.clientY)/r.height*(max()-min()));}
    drag={id:e.pointerId,y:e.clientY,v:Number(input.value),h:r.height,moved:false};},{passive:false});
  tr.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;e.preventDefault();const dy=drag.y-e.clientY;if(Math.abs(dy)>2)drag.moved=true;setV(drag.v+dy/drag.h*(max()-min()));},{passive:false});
  const end=e=>{if(!drag||(e&&e.pointerId!==undefined&&e.pointerId!==drag.id))return;if(drag.moved)lastTap=0;drag=null;delete input.dataset.dragging;w.classList.remove('vf-held');input.dispatchEvent(new Event('vrelease'));o.onRelease?.();input.dispatchEvent(new Event('change',{bubbles:true}));};
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])tr.addEventListener(ev,end);
  tr.addEventListener('touchmove',e=>{if(e.cancelable)e.preventDefault();},{passive:false});
  w.addEventListener('keydown',e=>{const k={ArrowUp:1,ArrowRight:1,ArrowDown:-1,ArrowLeft:-1,PageUp:10,PageDown:-10}[e.key];if(!k)return;e.preventDefault();setV(Number(input.value)+k*step()*(e.shiftKey?10:1));input.dispatchEvent(new Event('change',{bubbles:true}));});
  w.sync=sync;input._vf=w;input.classList.add('vf-src');input.addEventListener('input',sync);sync();return w;
}

const VF_SHORT={'Resonance':'Reso','Envelope':'Env','Accent':'Accent','LFO speed':'LFO spd','LFO depth':'LFO amt','Glide time':'Glide','Unison level':'Unison','Unison detune':'Detune','Sub oscillator':'Sub','Bitcrush':'Crush','Kick pitch':'Pitch','Kick decay':'Decay','Kick punch':'Punch','Kick attack':'Attack','Kick tone':'Tone','Snare snap':'Snap','Hat decay':'Decay','Clap decay':'Decay','Delay send':'Delay','Reverb send':'Reverb','Master volume':'Master','Deck volume':'Volume','Playback speed':'Speed'};
const PARAM_DEFAULTS={syn:{cutoff:35,res:82,env:64,decay:44,accent:72,drive:28}};

function MIX_DEFAULT(track,k){return k==='level'?80:k==='pan'?(track==='hat'?20:track==='clap'?-15:0):0;}

/* TRACE CONSOLE-01: the MIX tab is a console. Pick what the faders control (LEVEL, FILTER, DECAY, PITCH, DRIVE,
 * ECHO, SPACE, PAN); the six vertical channel faders then set it for every instrument side by side, with M / S and
 * hold-to-throw ECHO / SPACE under each, and MASTER on the right. FILTER: down = low-pass, up = high-pass, centre off.
 * DECAY: drums shorter/longer (303 and TB 2: their own Decay). PITCH: semitones (drums retune, 303 / TB 2 transpose).
 * FOCUS: while a finger is on a channel fader, every other channel dips ~7 dB so you hear the change in the mix. */
const CON={page:(()=>{try{return localStorage.getItem('acidx.conPage')||'level';}catch{return 'level';}})(),focus:(()=>{try{return localStorage.getItem('acidx.conFocus')==='1';}catch{return false;}})(),strips:[],chips:[]};
const CON_PAGES=[['level','LEVEL'],['filter','FILTER'],['decay','DECAY'],['pitch','PITCH'],['drive','DRIVE'],['echo','ECHO'],['space','SPACE'],['pan','PAN']];
function conSpec(t,page){
  const m=()=>activeMix()[t],acid=isAcidT(t),syn=t==='bass'?'syn':'syn2';
  if(page==='decay'&&acid)return {min:0,max:100,def:DEFAULT_SYN_DECAY,get:()=>APP.state.params[syn].decay,set:v=>{APP.state.params[syn].decay=v;engine.updateParams?.();conFaderSync();},fmt:v=>String(v)};
  const R={level:[0,100],filter:[-100,100],decay:[-100,100],pitch:[-12,12],drive:[0,100],echo:[0,100],space:[0,100],pan:[-100,100]}[page];
  return {min:R[0],max:R[1],def:MIX_DEFAULT(t,page),get:()=>m()[page]??MIX_DEFAULT(t,page),set:v=>{m()[page]=v;engine.applyMixer?.();},fmt:mixFmt(page)};
}
const DEFAULT_SYN_DECAY=44;
function conFaderSync(){if(!conFaderSync.raf)conFaderSync.raf=requestAnimationFrame(()=>{conFaderSync.raf=0;syncFadersFromState();});}
function conFader(label,cls,hue){
  const w=document.createElement('div');w.className='con-strip '+(cls||'');if(hue)w.style.setProperty('--control-color',hue);
  const input=document.createElement('input');Object.assign(input,{type:'range',min:'0',max:'100',step:'1'});
  let spec=null;const sk=vskin(input,{label,aria:label,fmt:v=>spec?spec.fmt(v):String(v)});
  input.addEventListener('input',()=>spec&&spec.set(Number(input.value)));input.addEventListener('change',()=>commit(false));
  w.bind=s=>{spec=s;input.min=String(s.min);input.max=String(s.max);input.step='1';input.value=String(s.get());sk._def=s.def;sk.sync();};
  w.sync=()=>{if(!spec||input.dataset.dragging)return;const x=spec.get();if(Number(input.value)!==x)input.value=String(x);sk.sync();};
  w.input=input;w.skin=sk;w.append(sk);return w;
}
function buildConsole(){
  const box=document.createElement('div');box.className='pd-console';box.id='pd-console';
  const chips=document.createElement('div');chips.className='con-pages';chips.setAttribute('role','group');chips.setAttribute('aria-label','What the faders control');
  for(const [id,label] of CON_PAGES){const b=button(label,()=>{CON.page=id;try{localStorage.setItem('acidx.conPage',id);}catch{}conBind();},'mini con-page');b.dataset.page=id;chips.append(b);CON.chips.push(b);}
  const row=document.createElement('div');row.className='con-row';CON.strips=[];
  for(const t of TRACK_ORDER){
    const s=conFader(DOCK_NAMES[t],'t-'+t,TRACK_HUE[t]);s.dataset.track=t;
    s.skin.track.addEventListener('pointerdown',()=>{if(CON.focus&&engine.ctx){engine.focus=t;engine.applyMixer?.();s.classList.add('focus');}},true);
    s.input.addEventListener('vrelease',()=>{if(engine.focus){engine.focus=null;engine.applyMixer?.();}s.classList.remove('focus');});
    const ms=document.createElement('div');ms.className='con-ms';
    const m=button('M',()=>dockMS('mutes',t),'pd-mute');m.dataset.mute=t;m.title='Mute '+DOCK_NAMES[t];m.setAttribute('aria-label','Mute '+DOCK_NAMES[t]);
    const so=button('S',()=>dockMS('solos',t),'pd-solo');so.dataset.solo=t;so.title='Solo '+DOCK_NAMES[t];so.setAttribute('aria-label','Solo '+DOCK_NAMES[t]);
    ms.append(m,so);const th=sendKnobs(t,'con-sends');
    s.append(ms,th);row.append(s);CON.strips.push(s);
  }
  const mst=conFader('Master','t-master','#ffb347');mst.bind({min:0,max:100,def:70,get:()=>APP.state.params.fx.vol,set:v=>{APP.state.params.fx.vol=v;engine.updateParams?.();conFaderSync();},fmt:v=>String(v)});
  mst.append(textNode('div','OUT','con-out'));row.append(mst);CON.master=mst;
  const fb=button('FOCUS',()=>{CON.focus=!CON.focus;try{localStorage.setItem('acidx.conFocus',CON.focus?'1':'0');}catch{}conSync();toast(CON.focus?'FOCUS ON: HOLDING A FADER DIPS THE OTHER CHANNELS SO YOU HEAR IT':'FOCUS OFF');},'mini con-focus');
  fb.title='While your finger is on a channel fader, the other channels drop about 7 dB so you can hear what you are changing. Let go and they come back.';CON.focusBtn=fb;
  CON.page='level';box.append(row,textNode('div','Fader = level · ECHO / SPACE = how much goes to the delay / reverb · hold an ECHO or SPACE knob to throw it','pd-label con-hint'));conBind(box);return box;
}
const SENDK=[];
const CON_HINT={level:'Volume. Double-tap a fader to reset.',filter:'Down = low-pass (darker), up = high-pass (thinner). Centre = off.',decay:'Drums: shorter / longer. 303 and TB 2: their own Decay.',pitch:'Semitones. Drums retune, 303 and TB 2 transpose.',drive:'Saturation per channel.',echo:'How much goes to the delay. Hold ECHO under a channel to throw it.',space:'How much goes to the reverb. Hold SPC to throw it.',pan:'Left / right. Centre = middle.'};
function conBind(root){
  for(const s of CON.strips)s.bind(conSpec(s.dataset.track,CON.page));
  CON.chips.forEach(b=>{const on=b.dataset.page===CON.page;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  const h=(root||document).querySelector('.con-hint');if(h)h.textContent=CON_HINT[CON.page]||'';conSync();
}
function conSync(){for(let i=SENDK.length-1;i>=0;i--){if(!SENDK[i].isConnected)SENDK.splice(i,1);else SENDK[i].draw?.();}for(const s of CON.strips)s.sync();CON.master?.sync();if(CON.focusBtn){CON.focusBtn.classList.toggle('active',CON.focus);CON.focusBtn.setAttribute('aria-pressed',String(CON.focus));}
  for(const s of CON.strips){const t=s.dataset.track,sp=conSpec(t,CON.page),v=sp.get();s.classList.toggle('moved',v!==sp.def);}}

/* TRACE PLAY-01: STAB and KEYS merged into one PLAY surface (dock PADS › PLAY, and the page panel in Pro).
 * Eight in-key pads. Voice: STAB (hold = sustain, drag sideways = bend ±12, drag up/down = filter), 303, TB 2 (top half =
 * accent, hold + next pad = slide) or SLICE (vocal). REC writes into this loop. The strip under the pads always shows what
 * is recorded in the lane this voice writes to: tap a cell = delete it, CLEAR = wipe that lane, UNDO TAKE = the loop as it
 * was when you pressed REC. SYNC: tap along to 12 clicks once; the measured delay places recorded hits where you heard them. */
const PLAY={inst:[],take:null};
const PLAY_VOICES=[['drums','DRUMS'],['bass','303'],['tb2','TB 2'],['slice','SLICE']];
function playLane(){return KEYS.voice==='drums'?KEYS.drumLane:KEYS.voice==='stab'?'stabs':KEYS.voice==='slice'?'vox':KEYS.voice==='tb2'?'acid2':'bass';}
function playLaneName(l){return {stabs:'STABS',vox:'VOCAL HITS',bass:'303 NOTES',acid2:'TB 2 NOTES',kick:'KICK HITS',snare:'SNARE HITS',clap:'CLAP HITS',hat:'HAT HITS'}[l];}
function playEvents(p,l){const n=patStepCount(p);return Array.from({length:C.NS},(_,i)=>{if(i>=n)return null;if(l==='stabs'||l==='vox'){const e=p[l]?.[i];return e||null;}const s=p[l][i];return s.on&&!s.rest?s:null;});}
function playTakeStart(){const p=APP.state.patterns[APP.state.currentPattern],l=playLane();if(KEYS.voice==='drums'){PLAY.take={pi:APP.state.currentPattern,lane:'drums',before:Object.fromEntries(DRUM_LANES.map(t=>[t,clone(p[t])])),dirty:false};return;}PLAY.take={pi:APP.state.currentPattern,lane:l,before:clone(p[l]??null),dirty:false};}
function playTakeDirty(){if(PLAY.take&&PLAY.take.pi===APP.state.currentPattern&&PLAY.take.lane===(KEYS.voice==='drums'?'drums':playLane()))PLAY.take.dirty=true;}
function playUndoTake(){const T=PLAY.take;if(!T)return;const p=APP.state.patterns[T.pi];if(T.lane==='drums'){for(const t of DRUM_LANES)p[t]=clone(T.before[t]);}else if(T.before===null)delete p[T.lane];else p[T.lane]=clone(T.before);if(T.lane==='bass')delete p.tbSig;if(T.lane==='acid2')delete p.tbSig2;
  PLAY.take={...T,dirty:false};commit();renderStabStrip();toast('TAKE UNDONE · '+playLaneName(T.lane)+' BACK TO BEFORE REC');playSync();}
function playClear(){const p=APP.state.patterns[APP.state.currentPattern],l=playLane(),n=playEvents(p,l).filter(Boolean).length;if(!n)return;
  if(l==='stabs'||l==='vox')delete p[l];else{for(let i=0;i<C.NS;i++)p[l][i]=C.createEmptyStep();if(l==='bass')delete p.tbSig;else delete p.tbSig2;}
  commit();renderStabStrip();toast(playLaneName(l)+' CLEARED FROM P'+(APP.state.currentPattern+1)+' · UNDO BRINGS THEM BACK',3200);playSync();}
function playDeleteAt(i){const p=APP.state.patterns[APP.state.currentPattern],l=playLane();
  if(l==='stabs'||l==='vox'){if(!p[l]?.[i])return;p[l][i]=0;if(!p[l].some(Boolean))delete p[l];}else{if(!p[l][i].on)return;p[l][i]=C.createEmptyStep();if(l==='bass')delete p.tbSig;else delete p.tbSig2;}
  commit(false);renderStabStrip();playSync();}
function playMove(e){const h=KEYS.held.get(e.pointerId);if(!h||h.voice!=='stab'||!engine.ctx)return;
  const dx=(e.clientX||0)-h.x0,dy=h.y0-(e.clientY||0),dz=v=>Math.sign(v)*Math.max(0,Math.abs(v)-8);
  engine.stabBend(clamp(dz(dx)/110*12,-12,12),clamp(dz(dy)*22,-3600,3600));}
function buildPlaySurface(where){
  const box=document.createElement('div');box.className='play-surface';box.dataset.where=where;
  const vs=document.createElement('div');vs.className='play-voices';vs.setAttribute('role','group');vs.setAttribute('aria-label','What the pads play');
  for(const [id,label] of PLAY_VOICES){const b=button(label,()=>{KEYS.voice=id;KEYS.lastIdx=null;keysSave();if(KEYS.rec)playTakeStart();playSync();},'mini');b.dataset.pvoice=id;vs.append(b);}
  const shape=document.createElement('select');shape.className='play-shape';shape.setAttribute('aria-label','Stab shape');setOptions(shape,Object.entries(AcidVoice.STABS).map(([k,v])=>[k,v.label]),APP.state.stab.shape);
  shape.addEventListener('change',()=>{APP.state.stab.shape=shape.value;saveStateDebounced();syncStabUI?.();playSync();});
  const slice=document.createElement('select');slice.className='play-slice';slice.setAttribute('aria-label','Vocal slice');setOptions(slice,[['phrase','Phrase'],[0,'Chop 1'],[1,'Chop 2'],[2,'Chop 3'],[3,'Chop 4']],String(KEYS.slice));
  slice.addEventListener('change',()=>{KEYS.slice=slice.value==='phrase'?'phrase':Number(slice.value);keysSave();});
  vs.append(shape,slice);
  const bar=document.createElement('div');bar.className='play-bar';
  const dn=button('−',()=>{KEYS.oct=clamp(KEYS.oct-1,-1,2);playSync();},'mini'),up=button('+',()=>{KEYS.oct=clamp(KEYS.oct+1,-1,2);playSync();},'mini');dn.setAttribute('aria-label','Octave down');up.setAttribute('aria-label','Octave up');
  const oct=textNode('span','','play-oct');
  const snap=button('SNAP',()=>{APP.state.stab.snap=!APP.state.stab.snap;saveStateDebounced();syncStabUI?.();playSync();},'mini play-snap');snap.title='On: what you play lands exactly on the next 16th (sounds up to one 16th later). Off: plays instantly; REC still places it on the nearest step.';
  const sync=button('SYNC',()=>playCalibrate(),'mini play-sync');sync.title='Measure the delay of this phone + headphones once so recorded hits land where you heard them';
  const rec=button('● REC',()=>{KEYS.rec=!KEYS.rec;KEYS.lastIdx=null;if(KEYS.rec){playTakeStart();if(!APP.runtime.isPlaying)toast('PRESS PLAY, THEN PLAY THE PADS TO RECORD');}playSync();},'mini pd-rec play-rec');
  dn.classList.add('oct-ctl');oct.classList.add('oct-ctl');up.classList.add('oct-ctl');bar.append(dn,oct,up,snap,sync,rec);
  const rep=document.createElement('div');rep.className='play-rep';rep.setAttribute('role','group');rep.setAttribute('aria-label','Note repeat');rep.append(textNode('span','REPEAT','play-rep-l'));
  for(const [v2,l2] of [[0,'OFF'],[8,'1/8'],[16,'1/16'],[32,'1/32']]){const b=button(l2,()=>{KEYS.rep=v2;keysSave();playSync();},'mini');b.dataset.rep=v2;rep.append(b);}

  const dpk=document.createElement('div');dpk.className='play-dpitch';dpk.append(textNode('span','PITCH','play-rep-l'));
  for(const t of DRUM_LANES){const kn=tbKnob(DOCK_NAMES[t]||t,()=>dmoShown(t)??(activeMix()[t].pitch??0),v=>{activeMix()[t].pitch=Math.round(v);engine.applyMixer?.();},{min:-12,max:12,def:0,fmt:v=>{v=Math.round(v);return v?(v>0?'+':'')+v:'0';},done:()=>commit(false)});kn.dataset.dpitch=t;dpk.append(kn);}
  const dclr=button('CLEAR PITCH MOVES',()=>{const q=APP.state.patterns[APP.state.currentPattern];if(!q.dmotion)return toast('NO PITCH MOVES RECORDED IN THIS LOOP');mutateState(()=>{delete q.dmotion;});dmoSync();toast('DRUM PITCH MOVES CLEARED · UNDO BRINGS THEM BACK');},'mini warn play-dclr');dpk.append(dclr);
  const pads=document.createElement('div');pads.className='play-pads';
  for(let k=0;k<8;k++){const b=document.createElement('button');b.type='button';b.className='play-pad pd-key';b.append(document.createElement('b'),document.createElement('small'));
    dockPadHold(b,e=>keyDown(k,e,b),e=>{keyUp(e);if(KEYS.voice==='stab'){const sh=AcidVoice.STABS[APP.state.stab.shape];b.style.setProperty('--ring',(sh?.ring||1)+'s');b.classList.remove('ringing');void b.offsetWidth;b.classList.add('ringing');}},playMove);pads.append(b);}
  const lane=document.createElement('div');lane.className='play-lane';
  const lh=document.createElement('div');lh.className='play-lane-head';const lt=textNode('span','','play-lane-title');
  const undo=button('UNDO TAKE',()=>playUndoTake(),'mini play-undo');undo.title='Put this lane back to how it was when you pressed REC';
  const clr=button('CLEAR',()=>playClear(),'mini warn play-clear');lh.append(lt,undo,clr);
  const cells=document.createElement('div');cells.className='play-cells';
  for(let i=0;i<C.NS;i++){const c=document.createElement('button');c.type='button';c.className='play-cell';c.addEventListener('click',()=>playDeleteAt(i));cells.append(c);}
  lane.append(lh,cells);
  const hint=textNode('div','','pd-label play-hint');
  box.append(vs,bar,rep,dpk,pads,lane,hint);PLAY.inst.push(box);playSyncOne(box);return box;
}
function playStrips(){for(const b of PLAY.inst)playStripOne(b);}
function playStripOne(box){
  const p=APP.state.patterns[APP.state.currentPattern],l=playLane(),ev=playEvents(p,l),n=ev.filter(Boolean).length,steps=patStepCount(p);
  box.querySelector('.play-lane-title').textContent=playLaneName(l)+' IN P'+(APP.state.currentPattern+1)+(n?' · '+n:' · none yet');
  const clr=box.querySelector('.play-clear');clr.disabled=!n;clr.textContent=n?'CLEAR '+playLaneName(l):'CLEAR';
  const T=PLAY.take,u=box.querySelector('.play-undo');u.hidden=!(T&&T.dirty&&T.pi===APP.state.currentPattern&&T.lane===(KEYS.voice==='drums'?'drums':l));
  [...box.querySelector('.play-cells').children].forEach((c,i)=>{const e=ev[i];c.disabled=!e;c.classList.toggle('on',!!e);c.classList.toggle('off-loop',i>=steps);
    const dl=DRUM_LANES.includes(l);c.textContent=e?(dl?(e.r>1?'×'+e.r:e.len>1?'O':''):l==='vox'?(e.st>0?'+':'')+e.st:noteName(e.n).replace(/\d+$/,'')):'';c.style.setProperty('--pc',dl?TRACK_HUE[l]:'');c.style.opacity=e&&dl&&Number.isFinite(e.l?.vel)?String(.4+.6*e.l.vel/100):'';c.classList.toggle('drum',dl);c.setAttribute('aria-label',e?'Step '+(i+1)+': '+(l==='vox'?'vocal':noteName(e.n))+'. Tap to delete.':'Step '+(i+1)+': empty');});
}
function playSyncOne(box){
  const ks=keyNotes(),sl=KEYS.voice==='slice',v=KEYS.voice;
  box.querySelectorAll('.play-voices [data-pvoice]').forEach(b=>{const on=b.dataset.pvoice===v;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  const sh=box.querySelector('.play-shape');sh.hidden=v!=='stab';if(document.activeElement!==sh)sh.value=APP.state.stab.shape;
  const si=box.querySelector('.play-slice');si.hidden=!sl;if(document.activeElement!==si)si.value=String(KEYS.slice);
  const dr=v==='drums';box.classList.toggle('drum-mode',dr);box.querySelectorAll('.play-pad').forEach((b,i)=>{b.hidden=dr&&i>=DRUM_PADS.length;b.classList.toggle('k-drum',dr);if(dr){const d=DRUM_PADS[i];if(!d)return;b.children[0].textContent=d.label;b.children[1].textContent=KEYS.rep?'HOLD = ROLL 1/'+KEYS.rep:d.sub;b.classList.toggle('rep-on',!!KEYS.rep);b.style.setProperty('--pc',TRACK_HUE[d.t]||'#3fd0e6');return;}b.style.removeProperty('--pc');b.children[0].textContent=sl?(ks[i].i>0?'+':'')+ks[i].i:noteName(ks[i].n);b.children[1].textContent=sl?(ks[i].i%12===0?'':'st'):(STAB_NAMES[ks[i].i-KEYS.oct*12]||'');b.classList.toggle('k-slice',sl);b.classList.toggle('k-stab',v==='stab');});
  box.querySelector('.play-oct').textContent='Oct '+(KEYS.oct>0?'+':'')+KEYS.oct;
  const snap=box.querySelector('.play-snap');snap.classList.toggle('active',APP.state.stab.snap);snap.setAttribute('aria-pressed',String(APP.state.stab.snap));
  const rec=box.querySelector('.play-rec');rec.classList.toggle('rec-on',KEYS.rec);rec.setAttribute('aria-pressed',String(KEYS.rec));rec.textContent=KEYS.rec?'● REC ON':'● REC';
  const sy=box.querySelector('.play-sync');const cal=recLatency();sy.textContent=cal===null?'SYNC':'SYNC '+Math.round(cal*1000);sy.classList.toggle('active',cal!==null);
  box.querySelector('.play-rep').hidden=!dr;{const dp=box.querySelector('.play-dpitch');if(dp)dp.hidden=!dr;}dmoSync();box.querySelectorAll('.play-rep [data-rep]').forEach(b=>{const on=Number(b.dataset.rep)===KEYS.rep;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});box.querySelectorAll('.play-bar .oct-ctl').forEach(x=>x.hidden=dr);
  const c=vocClip();box.querySelector('.play-hint').textContent=dr?'Hit higher on a pad = harder. REPEAT on + hold = rolls locked to the beat. REC writes the hits into the loop; the strip shows the drum you hit last.':v==='stab'?'Hold = sustain · drag sideways = bend · drag up = open the filter.':sl?(c?'Playing “'+c.name+'”, pitched by pad.':'No vocal yet: record one under VOICE.'):'Top half = accent · hold one pad and press the next = slide · writes into the '+(v==='tb2'?'TB 2':'303')+' lane.';
  playStripOne(box);
}
function playSync(){for(const b of PLAY.inst)playSyncOne(b);}
/* SYNC: 12 clicks at 100 BPM; tap on each. Offsets of the last 8 taps (median) = how late you hear + react.
 * Recording subtracts it, so a hit lands on the step you heard. Stored per audio mode (FAST / STABLE). */
function playCalibrate(){
  run(async()=>{await ensureAudio();if(APP.runtime.isPlaying)stopTransport();
    const ctx=engine.ctx,beat=.6,start=ctx.currentTime+.8,N=12,clicks=[];
    for(let i=0;i<N;i++){const t=start+i*beat,o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=i<4?1500:1000;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.5,t+.002);g.gain.exponentialRampToValueAtTime(.0001,t+.06);o.connect(g);g.connect(engine.nodes.master||ctx.destination);o.start(t);o.stop(t+.08);clicks.push(t);}
    const ov=document.createElement('div');ov.className='play-cal';ov.setAttribute('role','dialog');ov.setAttribute('aria-label','Recording delay test');
    const box=document.createElement('div');box.className='play-cal-box';const msg=textNode('p','Listen through the speakers or headphones you play on. Four high clicks count in, then tap the big pad exactly on every click.','play-cal-msg');
    const pad=button('TAP ON EACH CLICK',null,'play-cal-pad');const cnt=textNode('p','','play-cal-cnt');const x=button('CANCEL',()=>{done=true;ov.remove();},'mini');
    box.append(textNode('h3','RECORDING DELAY TEST'),msg,pad,cnt,x);ov.append(box);document.body.append(ov);
    const taps=[];let done=false;
    pad.addEventListener('pointerdown',e=>{e.preventDefault();if(done)return;const now=ctx.currentTime;taps.push(now);cnt.textContent='Taps: '+taps.length;pad.classList.remove('hit');void pad.offsetWidth;pad.classList.add('hit');});
    await new Promise(r=>setTimeout(r,(start+N*beat-ctx.currentTime+.5)*1000));if(done)return;done=true;
    const offs=[];for(const t of taps){let best=null;for(const c of clicks.slice(4))if(best===null||Math.abs(t-c)<Math.abs(t-best))best=c;if(best!==null&&t-best>-.15&&t-best<.8)offs.push(t-best);}
    if(offs.length<5){msg.textContent='Not enough taps landed near the clicks ('+offs.length+'). Try again.';pad.disabled=true;x.textContent='CLOSE';return;}
    offs.sort((a,b)=>a-b);const med=clamp(offs[Math.floor(offs.length/2)],0,.8),spread=offs[offs.length-1]-offs[0];
    try{localStorage.setItem('acidx.recLatency'+(engine.latencyMode==='playback'?'.stable':''),med.toFixed(4));}catch{}
    msg.textContent='Measured '+Math.round(med*1000)+' ms (spread '+Math.round(spread*1000)+' ms). Recorded hits are now placed '+Math.round(med*1000)+' ms earlier, where you heard them. Run it again if you change headphones or speakers.';
    pad.disabled=true;x.textContent='DONE';playSync();})();
}

/* TRACE SYN-TARGET-01 (from the 5.4 review): the 303 sound panel and the six quick knobs edit TB 1 or TB 2. They follow the
 * line you select in the grid (tap a 303 or TB 2 step / name), or use the TB 1 / TB 2 switch in the sound panel. */
const SYNT={cat:'syn'};
const TB2_DEFAULT={cutoff:58,res:72,env:62,decay:30,accent:60,drive:30,wave:'square',sub:0,lfoRate:40,lfoAmt:0,porta:0,unison:0,detune:8,chorus:0,crush:0,filterType:'lowpass',model:'classic'};
function synObj(){return APP.state.params[SYNT.cat]||APP.state.params.syn;}
function setSynTarget(cat){
  SYNT.cat=cat==='syn2'?'syn2':'syn';
  document.querySelectorAll('#syn-faders input[type="range"], #sound-advanced input[type="range"], .quick-sound input[type="range"]').forEach(i=>{if(i.dataset.cat==='syn'||i.dataset.cat==='syn2')i.dataset.cat=SYNT.cat;});
  document.querySelectorAll('[data-syn-target]').forEach(b=>{const on=b.dataset.synTarget===SYNT.cat;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  const two=SYNT.cat==='syn2',h=$('mod-303')?.querySelector('.module-header>span');if(h)h.textContent=two?'TB 2 BASS':'303 BASS';
  $('mod-303')?.classList.toggle('tb2-target',two);document.querySelector('.quick-sound')?.classList.toggle('tb2-target',two);
  const q=$('qs-knobs');if(q)q.setAttribute('aria-label',two?'TB 2 sound':'303 sound');
  const ql=$('qs-target');if(ql)ql.textContent=two?'TB 2':'303';
  try{$('btn-wave').textContent=synObj().wave==='square'?'SQUARE':'SAW';$('btn-filter-type').textContent={lowpass:'LOW-PASS',bandpass:'BAND-PASS',highpass:'HIGH-PASS'}[synObj().filterType];$('btn-unison-toggle').classList.toggle('active',synObj().unison>0);}catch{}
  syncFadersFromState();document.querySelectorAll('#qs-knobs .tb-knob').forEach(k=>k.draw?.());
}
function wireSynTarget(){
  const head=$('mod-303')?.querySelector('.module-header .row-inline');if(head){const sw=document.createElement('div');sw.className='syn-target-switch';sw.setAttribute('role','group');sw.setAttribute('aria-label','Which bassline the sound controls edit');
    for(const [cat,lbl] of [['syn','TB 1'],['syn2','TB 2']]){const b=button(lbl,()=>setSynTarget(cat),'mini');b.dataset.synTarget=cat;sw.append(b);}head.prepend(sw);}
  const q=$('qs-knobs');if(q){const t=textNode('span','303','qs-target');t.id='qs-target';t.title='These knobs edit the line you last selected: 303 or TB 2';q.prepend(t);}
  setSynTarget(APP.runtime.editStep?.track==='acid2'?'syn2':'syn');
}

/* TRACE JAM-BAR-01: the controls that were buried under ⋮: UNDO / REDO, SWING and KEY sit right above the grid. */
function shiftFmt(v){v=Math.round(v);return v?(v>0?'+':'')+v+' MS':'0';}
function jamPop(anchor,build){
  document.querySelectorAll('.jam-pop').forEach(x=>x.remove());
  const pop=document.createElement('div');pop.className='jam-pop';pop.setAttribute('role','dialog');build(pop);document.body.append(pop);
  const r=anchor.getBoundingClientRect(),w=Math.min(innerWidth-16,320);pop.style.width=w+'px';pop.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left))+'px';pop.style.top=(r.bottom+6+scrollY)+'px';
  const close=e=>{if(e&&(pop.contains(e.target)||anchor.contains(e.target)))return;pop.remove();document.removeEventListener('pointerdown',close,true);jamBarSync();};
  setTimeout(()=>document.addEventListener('pointerdown',close,true),0);return pop;
}
function wireJamBar(){
  const sm=$('sequencer-matrix'),grid=$('seq-grid');if(!sm||!grid||$('jam-bar'))return;
  const bar=document.createElement('div');bar.id='jam-bar';bar.className='jam-bar';
  const u=button('↶',()=>undo(),'mini');u.id='jb-undo';u.title='Undo (Ctrl/Cmd+Z)';u.setAttribute('aria-label','Undo');
  const r=button('↷',()=>redo(),'mini');r.id='jb-redo';r.title='Redo (Ctrl/Cmd+Shift+Z)';r.setAttribute('aria-label','Redo');

  const key=button('KEY',()=>jamPop(key,pop=>{
    const sc=APP.state.params.scale;pop.append(textNode('div','KEY','jam-pop-title'));
    const roots=document.createElement('div');roots.className='jam-pop-roots';
    ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'].forEach((n,i)=>{const b=button(n,()=>{const s=$('scale-root');if(s){s.value=String(i);s.dispatchEvent(new Event('change',{bubbles:true}));}else sc.root=i;if(!APP.state.params.scale.lock)$('btn-scale-lock')?.click();pop.remove();jamBarSync();},'mini');b.classList.toggle('active',sc.lock&&sc.root===i);roots.append(b);});
    const modes=document.createElement('div');modes.className='jam-pop-row';
    for(const m of Object.keys(C.SCALE_INTERVALS).filter(m=>m!=='chromatic')){const b=button(m.toUpperCase(),()=>{const s=$('scale-mode');if(s){s.value=m;s.dispatchEvent(new Event('change',{bubbles:true}));}else sc.mode=m;if(!APP.state.params.scale.lock)$('btn-scale-lock')?.click();jamBarSync();pop.querySelectorAll('.jp-mode').forEach(x=>x.classList.toggle('active',x.dataset.m===APP.state.params.scale.mode));},'mini jp-mode');b.dataset.m=m;b.classList.toggle('active',sc.mode===m);modes.append(b);}
    const off=button('KEY OFF',()=>{if(APP.state.params.scale.lock)$('btn-scale-lock')?.click();pop.remove();jamBarSync();},'mini');
    pop.append(modes,roots,off,textNode('p','Picking a key turns Scale Lock on: new notes, the PLAY pads and the stabs stay in key, and notes already off-key move into it (UNDO puts them back).','jam-pop-note'));}),'mini');key.id='jb-key';
  const len=button('LEN',()=>jamPop(len,pop=>{
    const p=APP.state.patterns[APP.state.currentPattern];pop.append(textNode('div','LOOP LENGTH · P'+(APP.state.currentPattern+1),'jam-pop-title'));
    const st=document.createElement('div');st.className='jam-pop-row';
    for(const c of [4,8,12,16,24,32]){const b=button(String(c),()=>{const q=APP.state.patterns[APP.state.currentPattern];q.stepCount=c;APP.runtime.editStep.idx=Math.min(APP.runtime.editStep.idx,c-1);commit();st.querySelectorAll('.btn').forEach(x=>x.classList.toggle('active',Number(x.textContent)===c));jamBarSync();},'mini');b.classList.toggle('active',p.stepCount===c);st.append(b);}
    const rs=document.createElement('div');rs.className='jam-pop-row';
    for(const [v,l] of [[1,'1/16'],[2,'1/8 · 2× LONGER'],[4,'1/4 · 4× LONGER']]){const b=button(l,()=>{const q=APP.state.patterns[APP.state.currentPattern];q.reso=v;commit();rs.querySelectorAll('.btn').forEach(x=>x.classList.toggle('active',x.dataset.v===String(v)));jamBarSync();},'mini');b.dataset.v=v;b.classList.toggle('active',(p.reso||1)===v);rs.append(b);}
    pop.append(textNode('div','Steps','jam-pop-note'),st,textNode('div','Step size','jam-pop-note'),rs,textNode('p','Fewer steps = a shorter loop that repeats against the others. A bigger step size stretches the steps over more bars.','jam-pop-note'));
    const ex=document.createElement('div');ex.className='jam-pop-row';
    ex.append(button('COPY BAR 1 → BAR 2',()=>{const q=APP.state.patterns[APP.state.currentPattern];mutateState(()=>{for(const t of TRACKS)for(let i=16;i<C.NS;i++)q[t][i]=clone(q[t][i-16]);for(const k of ['stabs','vox'])if(Array.isArray(q[k]))for(let i=16;i<C.NS;i++)q[k][i]=q[k][i-16]?clone(q[k][i-16]):0;for(const mk of ['motion','motion2','dmotion'])if(q[mk])for(const a of Object.values(q[mk]))for(let i=16;i<C.NS;i++)a[i]=a[i-16];q.stepCount=C.NS;delete q.tbSig;delete q.tbSig2;});jamBarSync();toast('BAR 2 IS NOW A COPY OF BAR 1 · UNDO PUTS IT BACK');},'mini'),
      button('LANE HEIGHT',()=>{SPACE.size={s:'m',m:'l',l:'s'}[SPACE.size]||'m';try{localStorage.setItem('acidx.laneSize',SPACE.size);}catch{}$('seq-grid').dataset.size=SPACE.size;toast({s:'COMPACT LANES',m:'NORMAL LANES',l:'TALL LANES'}[SPACE.size]);},'mini'));
    pop.append(ex);}),'mini');len.id='jb-len';
  const mb=button('MIDI',()=>midiOpen(),'mini midi-btn');mb.id='jb-midi';mb.title='Plug in a MIDI controller: knobs, faders, pads, keys';
  const dice=button('🎲',null,'mini jb-dice');dice.id='jb-dice';dice.title='Tap: change 15-25 % of the line in key · hold: a fresh line';let dT=0,dLong=false;
  dice.addEventListener('pointerdown',()=>{dLong=false;clearTimeout(dT);dT=setTimeout(()=>{dLong=true;newRiff();},450);});dice.addEventListener('pointerup',()=>{clearTimeout(dT);if(!dLong)mutateRiff();});dice.addEventListener('pointerleave',()=>clearTimeout(dT));
  const pill=document.createElement('span');pill.className='jb-pill';pill.append(key,dice);
  const snp=button('SNAP',()=>tempSave(),'mini');snp.title='Keep the loop and its sound as it is now';const bk=button('BACK',()=>tempBack(),'mini');bk.id='jb-back';bk.title='Return to the snapshot on the next bar';
  bar.append(u,r,len,pill,snp,bk,mb);sm.insertBefore(bar,grid);jamBarSync();
}
function jamBarSync(){
  const mb=$('jb-midi');if(mb){const on=!!MX.names?.length;mb.classList.toggle('on',on);mb.textContent=on?'MIDI ●':'MIDI';}
  const ln=$('jb-len');if(ln){const p=APP.state.patterns[APP.state.currentPattern];ln.textContent='LEN '+p.stepCount+((p.reso||1)>1?' ×'+p.reso:'');ln.classList.toggle('on',p.stepCount!==C.NS||(p.reso||1)>1);}
  const k=$('jb-key');if(k){const sc=APP.state.params.scale;k.textContent=scaleLabel();k.title=sc.lock?'Key: '+['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][sc.root]+' '+sc.mode:'Scale lock off';k.classList.toggle('on',!!sc.lock);}
}

/* TRACE PERFORM-01: one fixed screen for playing. Turn the phone sideways (or tap PERF) and everything a live set
 * needs is in one place that never scrolls or changes: PLAY, tempo, the five Moments, eight loops, six channel faders
 * (page: LEVEL / FILTER / DECAY / PITCH / DRIVE / ECHO / SPACE / PAN) with mute and solo, the six 303 knobs (TB 1 or
 * TB 2), eight hold pads (Beat Grid REPEAT / REORDER / BOUNCE / STUTTER, KILL LOW, KILL HIGH, ECHO and SPACE throws;
 * double-tap a kill or throw to latch it) and the FILTER ribbon (drag down = low-pass, up = high-pass, it springs back
 * to centre when you let go). Nothing on this screen stops the music. */
const PF={open:false,auto:false,page:(()=>{try{return localStorage.getItem('acidx.pfPage')||'level';}catch{return 'level';}})(),
  autoRotate:(()=>{try{return localStorage.getItem('acidx.pfAuto')!=='0';}catch{return true;}})(),strips:[],knobs:[],timer:0};
const PF_PAGES=[['level','LEVEL'],['filter','FILTER'],['echo','ECHO'],['space','SPACE']];
const PF_THROWS={echo:['bass','acid2'],space:['snare','clap','hat']};
function pfOpen(auto=false){
  if(!$('pf-mode'))buildPerform();if(TB.open)tbClose();if(APP.runtime.view!=='jam')setView('jam',true);
  PF.open=true;PF.auto=auto;$('pf-mode').hidden=false;document.body.classList.add('pf-open');if(typeof nedHide==='function')nedHide();
  if(typeof DOCK==='object'&&DOCK.tab){DOCK.tab=null;syncDock();}
  pfLayout();clearInterval(PF.timer);PF.timer=setInterval(pfSync,150);pfBind();pfSync();hap(12);
}
function pfLayout(){const r=$('pf-mode');if(!r)return;const w=innerWidth,h=innerHeight,q=w/Math.max(1,h);r.dataset.lay=q>=1.45&&h<560?'wide':q>=.78?'square':'tall';}
addEventListener('resize',()=>{if(PF.open)pfLayout();});
function pfClose(){PF.open=false;PF.auto=false;$('pf-mode')&&($('pf-mode').hidden=true);document.body.classList.remove('pf-open');clearInterval(PF.timer);pfReleaseAll();}
function pfReleaseAll(){engine.perfKill?.('lo',false);engine.perfKill?.('hi',false);engine.perfFilter?.(0);for(const [k,ts] of Object.entries(PF_THROWS))for(const t of ts)engine.throwSend?.(t,k,false);
  document.querySelectorAll('#pf-mode .latched,#pf-mode .held').forEach(x=>x.classList.remove('latched','held'));const rb=$('pf-ribbon');if(rb)rb.style.setProperty('--rv','0');}
function pfBind(){for(const s of PF.strips)s.bind(conSpec(s.dataset.track,PF.page));
  document.querySelectorAll('#pf-mode .pf-page').forEach(b=>{const on=b.dataset.page===PF.page;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});}
function pfSync(){
  const root=$('pf-mode');if(!root||!PF.open)return;const r=APP.runtime;
  const pb=$('pf-play');pb.textContent=r.isPlaying?'STOP':'PLAY';pb.classList.toggle('active',r.isPlaying);
  $('pf-bpm').textContent=String(APP.state.bpm);
  root.querySelectorAll('.pf-loop').forEach((b,i)=>{const p=APP.state.patterns[i],used=TRACKS.some(t=>p[t].some(s=>s.on));b.classList.toggle('active',APP.state.currentPattern===i);b.classList.toggle('queued',r.pendingPattern===i);b.classList.toggle('empty',!used);});
  if(typeof momentSync==='function')momentSync();syncMuteButtons();
  for(const s of PF.strips)s.sync();for(const k of PF.knobs)k.draw();
  root.querySelectorAll('[data-pf-syn]').forEach(b=>{const on=b.dataset.pfSyn===SYNT.cat;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
  root.classList.toggle('tb2',SYNT.cat==='syn2');
  const pos=r.isPlaying?Math.floor(r.sched.tick/4)%4:-1;root.querySelectorAll('.pf-beat i').forEach((d,i)=>d.classList.toggle('on',i===pos));
}
function buildPerform(){
  if($('pf-mode'))return;
  const root=document.createElement('section');root.id='pf-mode';root.className='pf-mode';root.hidden=true;root.setAttribute('aria-label','Perform');
  // top bar
  const top=document.createElement('div');top.className='pf-top';
  const x=button('✕',()=>pfClose(),'pf-x');x.setAttribute('aria-label','Leave PERFORM');x.title='Leave PERFORM (Esc)';
  const play=button('PLAY',()=>run(togglePlay)(),'pf-play');play.id='pf-play';
  const bpm=document.createElement('div');bpm.className='pf-bpmbox';const dn=button('−',()=>setBpm(APP.state.bpm-1),'pf-nudge'),up=button('+',()=>setBpm(APP.state.bpm+1),'pf-nudge');dn.setAttribute('aria-label','Tempo down');up.setAttribute('aria-label','Tempo up');
  const bv=textNode('b','','pf-bpm');bv.id='pf-bpm';const beat=document.createElement('span');beat.className='pf-beat';for(let i=0;i<4;i++)beat.append(document.createElement('i'));bpm.append(dn,bv,up,beat);
  const moms=document.createElement('div');moms.className='pf-moments';MOMENT_NAMES.forEach((n,i)=>moms.append(momentButton(i)));
  const auto=button('AUTO',()=>{PF.autoRotate=!PF.autoRotate;try{localStorage.setItem('acidx.pfAuto',PF.autoRotate?'1':'0');}catch{}auto.classList.toggle('active',PF.autoRotate);toast(PF.autoRotate?'TURN THE PHONE SIDEWAYS TO OPEN PERFORM':'PERFORM ONLY FROM THE PERF BUTTON');},'pf-auto');auto.title='Open PERFORM automatically when the phone is turned sideways';auto.classList.toggle('active',PF.autoRotate);
  const pm=button('MIDI',()=>midiOpen(),'pf-auto midi-btn');top.append(x,play,bpm,moms,pm,auto);
  // channels
  const ch=document.createElement('div');ch.className='pf-ch';
  const pages=document.createElement('div');pages.className='pf-pages';
  if(!PF_PAGES.some(x=>x[0]===PF.page))PF.page='level';for(const [id,label] of PF_PAGES){const b=button(label,()=>{PF.page=id;try{localStorage.setItem('acidx.pfPage',id);}catch{}pfBind();},'pf-page');b.dataset.page=id;pages.append(b);}
  const row=document.createElement('div');row.className='pf-strips';PF.strips=[];
  const SHORT={bass:'303',acid2:'TB2',kick:'KICK',snare:'SNR',hat:'HAT',clap:'CLAP'};
  for(const t of TRACK_ORDER){const s=conFader(SHORT[t]||DOCK_NAMES[t],'t-'+t,TRACK_HUE[t]);s.dataset.track=t;
    const ms=document.createElement('div');ms.className='con-ms';const m=button('M',()=>dockMS('mutes',t),'pd-mute');m.dataset.mute=t;m.setAttribute('aria-label','Mute '+DOCK_NAMES[t]);const so=button('S',()=>dockMS('solos',t),'pd-solo');so.dataset.solo=t;so.setAttribute('aria-label','Solo '+DOCK_NAMES[t]);ms.append(m,so);s.append(ms);row.append(s);PF.strips.push(s);}
  ch.append(pages,row);
  // 303 knobs
  const kn=document.createElement('div');kn.className='pf-knobs';const kt=document.createElement('div');kt.className='pf-ktarget';
  for(const [cat,lbl] of [['syn','TB 1'],['syn2','TB 2']]){const b=button(lbl,()=>{setSynTarget(cat);pfSync();},'pf-kt');b.dataset.pfSyn=cat;kt.append(b);}
  const kg=document.createElement('div');kg.className='pf-kgrid';PF.knobs=[];
  const S=()=>synObj(),live=()=>{engine.updateParams?.();if(!pfSync.raf)pfSync.raf=requestAnimationFrame(()=>{pfSync.raf=0;syncFadersFromState();});};
  for(const [k,label,def] of [['cutoff','CUTOFF',35],['res','RESO',82],['env','ENV MOD',64],['decay','DECAY',44],['accent','ACCENT',72],['drive','DRIVE',28]]){const w=tbKnob(label,()=>S()[k],v=>{S()[k]=v;live();},{def,done:()=>commit(false)});kg.append(w);PF.knobs.push(w);}
  kn.append(kt,kg);
  // loops + hold pads
  const pads=document.createElement('div');pads.className='pf-pads';
  const loops=document.createElement('div');loops.className='pf-loops';
  for(let i=0;i<8;i++){const b=button('P'+(i+1),()=>{$('pattern-bank')?.children[i]?.querySelector('button')?.click();setTimeout(pfSync,0);},'pf-loop');b.setAttribute('aria-label','Loop P'+(i+1)+' (starts on the next bar)');loops.append(b);}
  const hp=document.createElement('div');hp.className='pf-holds';
  for(const key of ['repeat','reverse','bounce','stutter']){const b=document.createElement('button');b.type='button';b.className='pf-hold pf-grid';b.append(textNode('strong',GRID_LABELS[key][0]),textNode('span',GRID_LABELS[key][1]));gridPadEvents(b,key);hp.append(b);}
  const holdBtn=(label,sub,down,up,cls)=>{const b=document.createElement('button');b.type='button';b.className='pf-hold '+cls;b.append(textNode('b',label),textNode('small',sub));dockPadHold(b,()=>run(async()=>{await ensureAudio();down();})(),up,null,true);return b;};
  hp.append(holdBtn('KILL LOW','hold · 2× latch',()=>engine.perfKill('lo',true),()=>engine.perfKill('lo',false),'pf-kill'),
    holdBtn('KILL HIGH','hold · 2× latch',()=>engine.perfKill('hi',true),()=>engine.perfKill('hi',false),'pf-kill'),
    holdBtn('ECHO','303 + TB 2',()=>PF_THROWS.echo.forEach(t=>engine.throwSend(t,'echo',true)),()=>PF_THROWS.echo.forEach(t=>engine.throwSend(t,'echo',false)),'pf-throw'),
    holdBtn('SPACE','snare clap hats',()=>PF_THROWS.space.forEach(t=>engine.throwSend(t,'space',true)),()=>PF_THROWS.space.forEach(t=>engine.throwSend(t,'space',false)),'pf-throw'));
  pads.append(loops,hp);
  // filter ribbon (springs back)
  const rib=document.createElement('div');rib.className='pf-ribbon';rib.id='pf-ribbon';rib.setAttribute('role','slider');rib.setAttribute('aria-label','Master filter: drag down for low-pass, up for high-pass; springs back');rib.tabIndex=0;
  rib.append(textNode('span','HP','pf-rib-hp'),document.createElement('i'),textNode('span','LP','pf-rib-lp'),textNode('b','FILTER','pf-rib-name'));
  let rid=null;const rset=e=>{const r=rib.getBoundingClientRect(),f=clamp((r.top+r.height/2-e.clientY)/(r.height/2-14),-1,1),v=Math.abs(f)<.06?0:Math.round(f*100);rib.style.setProperty('--rv',String(v/100));engine.perfFilter(v);};
  rib.addEventListener('pointerdown',e=>{e.preventDefault();rid=e.pointerId;try{rib.setPointerCapture(rid);}catch{}rib.classList.add('held');run(async()=>{await ensureAudio();rset(e);})();});
  rib.addEventListener('pointermove',e=>{if(e.pointerId===rid)rset(e);});
  const rup=e=>{if(e.pointerId!==rid)return;rid=null;rib.classList.remove('held');rib.style.setProperty('--rv','0');engine.perfFilter(0);};
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])rib.addEventListener(ev,rup);
  rib.addEventListener('touchmove',e=>{if(e.cancelable)e.preventDefault();},{passive:false});
  root.append(top,ch,kn,pads,rib);document.body.append(root);if(typeof gridLabelSync==='function')gridLabelSync();
  document.addEventListener('keydown',e=>{if(PF.open&&e.key==='Escape'){e.preventDefault();pfClose();}});
}
function wirePerform(){
  const b=button('PERF',()=>PF.open?pfClose():pfOpen(false),'');b.id='btn-perf';b.title='PERFORM: one fixed screen for playing live (or turn the phone sideways)';
  const tb=$('btn-tb');if(tb)tb.after(b);else $('btn-song-view')?.after(b);
  const mq=matchMedia('(orientation: landscape) and (max-height: 520px)');
  const onRot=()=>{if(!PF.autoRotate)return;if(mq.matches&&!PF.open)pfOpen(true);else if(!mq.matches&&PF.open&&PF.auto)pfClose();};
  mq.addEventListener?.('change',onRot);setTimeout(onRot,300);
  window.addEventListener('blur',()=>{if(PF.open)pfReleaseAll();});
  const help=$('help-modal')?.querySelector('.modal-box');
  if(help)help.insertBefore(textNode('p','PERFORM (PERF button, or turn the phone sideways): one fixed screen for playing. PLAY and tempo, the five Moments, loops P1–P8 (start on the next bar), six channel faders with a page switch (LEVEL, FILTER, DECAY, PITCH, DRIVE, ECHO, SPACE, PAN) and M / S, the six 303 knobs for TB 1 or TB 2, hold pads (Beat Grid REPEAT / REORDER / BOUNCE / STUTTER, KILL LOW / HIGH, ECHO and SPACE throws; double-tap a kill or throw to latch it) and the FILTER ribbon on the right: drag down for low-pass, up for high-pass, it springs back when you let go. Nothing in PERFORM stops the music. AUTO: open it whenever the phone is sideways.'),$('help-keys'));
}

/* TRACE KEYS-TIE-01: while REC is on and a 303 / TB 2 pad is held, every step the loop passes is written as a TIE of
 * that note (the live note keeps sounding, the sequencer does not retrigger it). Letting go trims the ties to how long
 * you actually held it (the look-ahead writes up to one step early). A held note becomes note + ties, so it plays back
 * as one long note, like TIE on the TB-03. Press the next pad while holding = slide into it. */
function keysHoldStep(lane,idx,pat){
  const H=KEYS.recHold;if(!H||H.lane!==lane||!KEYS.rec||H.pi!==APP.state.currentPattern)return false;
  if(idx===H.start){if(H.ties.length){H.done=true;}return false;}
  if(H.done||H.ties.length>=patStepCount(pat)-1)return false;
  pat[lane][idx]={...C.createEmptyStep(),on:true,n:H.n,t:true,gate:100};pat[lane][H.start].gate=100;H.ties.push(idx);KEYS.lastIdx=idx;
  if(lane==='bass')delete pat.tbSig;else delete pat.tbSig2;
  requestAnimationFrame(()=>{updateGridUI();playStrips?.();});return true;
}
function keysHoldCatchUp(pat){
  // steps between the note and the sequencer's look-ahead were already sent before the press reached us: tie them now
  const H=KEYS.recHold,s=APP.runtime.sched;if(!H||!APP.runtime.isPlaying)return;const reso=pat.reso||1,n=patStepCount(pat),next=Math.floor(s.patternTick/reso)%n;
  for(let i=(H.start+1)%n,k=0;i!==next&&k<n-1;i=(i+1)%n,k++)keysHoldStep(H.lane,i,pat);
}
function keysFinishHold(now){
  const H=KEYS.recHold;KEYS.recHold=null;if(!H)return;const p=APP.state.patterns[H.pi];if(!p)return;
  const held=Math.max(1,Math.round((now-H.t0)/stabStepDur()));
  H.ties.forEach((i,k)=>{if(k+2>held){p[H.lane][i]=C.createEmptyStep();}});
  const kept=H.ties.slice(0,Math.max(0,held-1));p[H.lane][H.start].gate=kept.length?100:60;KEYS.lastIdx=kept.length?kept[kept.length-1]:H.start;
  if(H.lane==='bass')delete p.tbSig;else delete p.tbSig2;commit(false);updateGridUI();playStrips?.();
}

/* TRACE GRID-GESTURES-01: play the grid directly.
 * - Drag UP / DOWN on a lit drum step: how hard it hits (soft 10 ... full 100), keep going up for a roll ×2, ×3, ×4.
 * - Drag UP / DOWN on a lit 303 / TB 2 step: its note, in key (you hear it while stopped).
 * - Drag ACROSS from an empty step: paints hits along the row (303 / TB 2 use the note before it).
 * - Drag sideways on a lit drum step: its length (open hat), as before. Hold a lit 303 step and drag sideways: timing nudge.
 * The step grid no longer scrolls the page; scroll from the row names or anywhere outside the steps. */
function gestTip(text,e){let el=$('gest-tip');if(!text){if(el)el.hidden=true;return;}if(!el){el=document.createElement('div');el.id='gest-tip';el.className='gest-tip';document.body.append(el);}
  el.hidden=false;el.textContent=text;el.style.left=clamp(e.clientX-40,6,innerWidth-90)+'px';el.style.top=Math.max(6,e.clientY-58)+'px';}
function gridGesture(d,s,e,dx,dy){
  const p=APP.state.patterns[APP.state.currentPattern],n=patStepCount(p);
  if(!d.vert&&!d.paint&&!d.moved){
    if(d.original.on&&Math.abs(dy)>9&&Math.abs(dy)>Math.abs(dx)*1.2)d.vert=true;
    else if(!d.original.on&&Math.abs(dx)>10&&Math.abs(dx)>Math.abs(dy))d.paint=true;
    else return false;
  }
  if(d.vert){
    d.moved=true;APP.runtime.heldStep&&(APP.runtime.heldStep.used=true);
    if(isAcidT(d.track)){const n2=C.snapToScale(clamp(d.original.n+Math.round(-dy/14),-24,24),APP.state.params.scale);
      if(n2!==s.n){s.n=n2;if(d.track==='bass')delete p.tbSig;else delete p.tbSig2;updateGridUI();
        if(!APP.runtime.isPlaying)run(async()=>{await ensureAudio();const st={...s,on:true,t:false,s:false};if(d.track==='acid2')engine.trigger303b(st,engine.ctx.currentTime+.01,APP.state.params.syn2,.14);else engine.trigger303(st,engine.ctx.currentTime+.01,APP.state.params.syn,.14);})();}
      gestTip(noteName(s.n),e);}
    else{const v0=Number.isFinite(d.original.l?.vel)?d.original.l.vel:100,I0=v0+((d.original.r||1)-1)*20,I=clamp(I0-dy*.6,10,160);
      if(I<=100){s.l.vel=Math.round(I);s.r=1;}else{s.l.vel=100;s.r=Math.min(4,1+Math.ceil((I-100)/20));}
      if(p.enh?.[d.track]){delete p.enh[d.track];if(!Object.keys(p.enh).length)delete p.enh;}
      updateGridUI();gestTip(s.r>1?'ROLL ×'+s.r:'HIT '+s.l.vel,e);}
    return true;
  }
  if(d.paint){
    d.moved=true;const cur=clamp(seqColAt(d.rect,e.clientX),0,n-1),a=Math.min(d.idx,cur),b=Math.max(d.idx,cur);
    const lane=p[d.track];let note=0;if(isAcidT(d.track)){for(let k=d.idx-1;k>=0;k--)if(lane[k].on&&!lane[k].t){note=lane[k].n;break;}}
    for(let i=a;i<=b;i++){if(!lane[i].on){lane[i].on=true;lane[i].rest=false;lane[i].t=false;if(isAcidT(d.track))lane[i].n=note;}}
    if(d.track==='bass')delete p.tbSig;else if(d.track==='acid2')delete p.tbSig2;
    updateGridUI();gestTip('PAINT '+(b-a+1),e);return true;
  }
  return false;
}

/* TRACE TRACK-KNOBS-01: tap a row name: that track's knobs open directly under its row (one track at a time).
 * Same order on every track: TONE (303: CUTOFF) · DECAY · PITCH · DRIVE · FILTER · LEVEL, then RESO + ENV on the 303 lines,
 * PUNCH on the kick, SNAP on the snare. Double-tap a row name = mute / unmute it (on the next bar while playing).
 * KEYS opens the note keyboard; holding a step still opens it too. */
const TRK={open:(()=>{try{return localStorage.getItem('acidx.trkOpen')||null;}catch{return null;}})(),last:{t:null,at:0,prev:null},knobs:[]};
function trkSave(){try{if(TRK.open)localStorage.setItem('acidx.trkOpen',TRK.open);else localStorage.removeItem('acidx.trkOpen');}catch{}}
function trkTap(t,idx){
  const now=performance.now();
  if(TRK.last.t===t&&now-TRK.last.at<320){TRK.open=TRK.last.prev;TRK.last.t=null;trkSave();dockMS('mutes',t);
    const r=APP.runtime,pend=r.isPlaying&&MOM.sync;toast((DOCK_NAMES[t]||t).toUpperCase()+(pend?' MUTE ON THE NEXT BAR':APP.state.mutes[t]?' MUTED':' UNMUTED'));renderSequencerGrid();return;}
  TRK.last={t,at:now,prev:TRK.open};TRK.open=TRK.open===t?null:t;trkSave();selectStepForEdit(t,idx);renderSequencerGrid();
}
/* TRACE GROOVE-TRACK-01: every lane's own groove, in its knobs: SHIFT pushes the lane early (-) or late (+) up to 50 ms; LENGTH
 * is how many steps the lane loops over (1-32; shorter than the pattern = a polymeter against the others). The global swing is gone. */
function grooveSpecs(t){const E=()=>APP.state.params.engine,pl=()=>patStepCount(APP.state.patterns[APP.state.currentPattern]);
  return [{label:'SHIFT',groove:'shift',min:-50,max:50,def:0,get:()=>E().shift[t]||0,set:v=>{E().shift[t]=Math.round(v);saveStateDebounced();},fmt:v=>shiftFmt(v)},
    {label:'LENGTH',groove:'len',min:1,max:32,def:16,get:()=>E().poly[t]||pl(),set:v=>{const n=Math.round(v);E().poly[t]=n===pl()?null:n;saveStateDebounced();},fmt:v=>String(Math.round(v))+(E().poly[t]?'':' ·')}];}
/* TRACE PLOCK-02 (build 30): a held (or latched) step turns a lane's knobs into that step's knobs, tinted amber: PROB (0-100 %)
 * and RATCHET (1-4 hits) first, then every knob that can be locked to the step. Turning one writes it into the step's locks
 * (step.l) and switches the step on; a double-tap clears that lock. The lane's own value shows until a lock is set. */
const LOCK_AMBER='#ffb347';
function laneLockTarget(t){const h=APP.runtime.heldStep||APP.runtime.lockTarget;return h&&h.track===t?h:null;}
function lockKeyFor(t,sp){const id={to:v=>v,from:v=>v};
  if(isAcidT(t)){const k={CUTOFF:'cutoff',DECAY:'decay',RESO:'res','ENV MOD':'env',ACCENT:'accent',DRIVE:'drive'}[sp.label];return k&&sp.min===0&&sp.max===100?{key:k,...id}:null;}
  if(sp.label==='TONE')return {key:'tone',...id};if(sp.label==='PUNCH')return {key:'punch',...id};if(sp.label==='SNAP')return {key:'snap',...id};
  if(sp.label==='LEVEL')return {key:'vel',...id,spec:{label:'VELOCITY',min:0,max:100,def:100,fmt:v=>Math.round(v)+'%'},base:()=>100};   // a step's level is its velocity
  if(sp.label==='PITCH'){const lp=()=>activeMix()[t].pitch||0;return {key:'pt',to:v=>v-lp(),from:v=>v+lp()};}
  if(sp.label==='DECAY'){const base=()=>drumControlParams(t).decay??50,ch=()=>activeMix()[t].decay||0;return {key:'decay',to:v=>clamp(base()+(v-ch())*.5,0,100),from:v=>(v-base())*2+ch()};}
  return null;}
function trkSpecsLive(t){
  const h=laneLockTarget(t);if(!h)return trkSpecs(t);
  const S=trkSpecs(t),st=()=>APP.state.patterns[APP.state.currentPattern][t][h.idx],save=()=>{saveStateDebounced();if(typeof updateGridUI==='function')updateGridUI();};
  const arm=()=>{const s=st();if(!s.on||s.rest){s.on=true;s.rest=false;}if(APP.runtime.heldStep)APP.runtime.heldStep.used=true;};
  const step=[{label:'PROB',min:0,max:100,def:100,get:()=>Math.round((st().p??1)*100),set:v=>{arm();st().p=clamp(Math.round(v),0,100)/100;save();},fmt:v=>Math.round(v)+'%',locked:()=>(st().p??1)<1,clear:()=>{st().p=1;save();}},
    {label:'RATCHET',min:1,max:4,def:1,get:()=>st().r||1,set:v=>{arm();st().r=clamp(Math.round(v),1,4);save();},fmt:v=>Math.round(v)+'×',locked:()=>(st().r||1)>1,clear:()=>{st().r=1;save();}}];
  const locks=[...S.main,...S.extra].map(sp=>{const L=lockKeyFor(t,sp);if(!L)return null;
    return {...sp,...(L.spec||{}),lock:L.key,get:()=>{const v=st().l?.[L.key];return Number.isFinite(v)?L.from(v):L.base?L.base():sp.get();},set:v=>{arm();(st().l??={})[L.key]=Math.round(L.to(v));save();},
      locked:()=>Number.isFinite(st().l?.[L.key]),clear:()=>{if(st().l)delete st().l[L.key];save();}};}).filter(Boolean);
  return {main:step,extra:locks,held:h};
}
/* TRACE MOTION-03 (build 31): motion per track. hasMotion / clearMotion work on one lane: the 303's knob moves (motion), TB 2's
 * (motion2), a drum lane's pitch moves (dmotion[lane]). The lane strip has its own REC MOVES toggle and CLEAR MOVES. */
function hasMotion(t,p=APP.state.patterns[APP.state.currentPattern]){return t==='bass'?!!p.motion:t==='acid2'?!!p.motion2:!!p.dmotion?.[t];}
function clearMotion(t){const p=APP.state.patterns[APP.state.currentPattern];if(!hasMotion(t,p))return false;
  if(t==='bass')delete p.motion;else if(t==='acid2')delete p.motion2;else{delete p.dmotion[t];if(!Object.keys(p.dmotion).length)delete p.dmotion;}
  commit(false);if(typeof dmoSync==='function')dmoSync();toast((DOCK_NAMES[t]||t).toUpperCase()+' MOVES CLEARED');return true;}
/* TRACE TEMP-01 (build 31): SNAP keeps the loop as it is now (its steps, every sound knob, the mix, the kick choice); BACK
 * returns to it on the next bar while playing (at once when stopped), so you can mangle it live and land clean on the drop.
 * One slot, in memory, not saved with the project. */
const TEMP={snap:null,pending:false};
function tempSave(){const S=APP.state;TEMP.snap=clone({idx:S.currentPattern,pattern:S.patterns[S.currentPattern],params:{syn:S.params.syn,syn2:S.params.syn2,drm:S.params.drm,fx:S.params.fx,engine:S.params.engine},mix:activeMix(),kick:S.kickBank.active});TEMP.pending=false;toast('SNAPSHOT TAKEN · BACK RETURNS TO IT ON THE NEXT BAR');}
function tempApply(){const s=TEMP.snap;if(!s)return;const S=APP.state;TEMP.pending=false;
  if(s.idx<S.patterns.length){S.currentPattern=s.idx;S.patterns[s.idx]=clone(s.pattern);}
  for(const k of Object.keys(s.params))S.params[k]=clone(s.params[k]);
  const m=activeMix();for(const t of Object.keys(s.mix))m[t]=clone(s.mix[t]);S.kickBank.active=s.kick;
  engine.updateParams?.();engine.applyMixer?.();commit(false);}
function tempBack(){if(!TEMP.snap)return toast('TAKE A SNAPSHOT FIRST (SNAP)');if(APP.runtime.isPlaying){TEMP.pending=true;toast('BACK TO THE SNAPSHOT ON THE NEXT BAR');}else{tempApply();toast('BACK TO THE SNAPSHOT');}}
function trkStripRefresh(){const el=document.querySelector('.trk-strip');if(el&&TRK.open)el.replaceWith(buildTrkStrip(TRK.open));}
function trkSpecs(t){
  const mix=k=>({label:{decay:'DECAY',pitch:'PITCH',drive:'DRIVE',filter:'FILTER',level:'LEVEL',pan:'PAN'}[k],min:{pitch:-12,filter:-100,decay:-100,pan:-100}[k]??0,max:{pitch:12}[k]??100,def:MIX_DEFAULT(t,k),get:()=>activeMix()[t][k]??MIX_DEFAULT(t,k),set:v=>{activeMix()[t][k]=v;engine.applyMixer?.();},fmt:mixFmt(k)});
  if(isAcidT(t)){const cat=t==='acid2'?'syn2':'syn',D=t==='acid2'?TB2_DEFAULT:AcidVoice.CLASSIC,syn=(k,label)=>({label,min:0,max:100,def:D[k],get:()=>APP.state.params[cat][k],set:v=>{APP.state.params[cat][k]=v;engine.updateParams?.();conFaderSync();},fmt:v=>String(Math.round(v))});
    return {main:[syn('cutoff','CUTOFF'),syn('decay','DECAY'),mix('pitch'),mix('filter'),mix('level')],extra:[syn('res','RESO'),syn('env','ENV MOD'),syn('accent','ACCENT'),syn('drive','DRIVE'),mix('pan'),...grooveSpecs(t)]};}
  const dp=()=>drumControlParams(t),drm=(k,label,def)=>({label,min:0,max:100,def,get:()=>dp()[k]??def,set:v=>{dp()[k]=v;saveStateDebounced();conFaderSync();},fmt:v=>String(Math.round(v))});
  const ex=[];if(t==='kick')ex.push(drm('punch','PUNCH',60));if(t==='snare')ex.push(drm('snap','SNAP',70));ex.push(mix('drive'),mix('pan'),...grooveSpecs(t));
  return {main:[drm('tone','TONE',70),mix('decay'),{...mix('pitch'),dpitch:true,get:()=>dmoShown(t)??(activeMix()[t].pitch??0)},mix('filter'),mix('level')],extra:ex};
}
function buildTrkStrip(t){
  const box=document.createElement('div');box.className='trk-strip t-'+t;box.style.setProperty('--trk',TRACK_HUE[t]||'#b8ff00');box.setAttribute('role','group');box.setAttribute('aria-label',(DOCK_NAMES[t]||t)+' knobs');
  const head=document.createElement('div');head.className='trk-head';
  const m=button('M',()=>dockMS('mutes',t),'mini pd-mute');m.dataset.mute=t;m.setAttribute('aria-label','Mute '+DOCK_NAMES[t]);
  const s=button('S',()=>dockMS('solos',t),'mini pd-solo');s.dataset.solo=t;s.setAttribute('aria-label','Solo '+DOCK_NAMES[t]);
  const keys=button('KEYS',()=>{NED.lastTrack=t;nedShow();},'mini');keys.title='Open the note keyboard and step controls for this track';
  const clr=button('CLEAR ROW',()=>{const p=APP.state.patterns[APP.state.currentPattern];for(let i=0;i<C.NS;i++)p[t][i]=C.createEmptyStep();if(t==='bass')delete p.tbSig;if(t==='acid2')delete p.tbSig2;if(p.enh?.[t]){delete p.enh[t];if(!Object.keys(p.enh).length)delete p.enh;}commit();toast((DOCK_NAMES[t]||t).toUpperCase()+' CLEARED · UNDO BRINGS IT BACK');},'mini warn');
  const x=button('✕',()=>{TRK.open=null;trkSave();renderSequencerGrid();},'mini trk-x');x.setAttribute('aria-label','Close the knobs');
  const rec=button(DOCK.motionRec?'● REC MOVES':'REC MOVES',()=>{DOCK.motionRec=!DOCK.motionRec;if(!DOCK.motionRec)commit(false);else if(!APP.runtime.isPlaying)toast('PRESS PLAY, THEN TURN A KNOB TO RECORD ITS MOVES');trkStripRefresh();},'mini trk-rec'+(DOCK.motionRec?' active':''));rec.title='Record knob moves into the loop while it plays';
  const mclr=button('CLEAR MOVES',()=>{if(!clearMotion(t))toast('NO MOVES ON '+(DOCK_NAMES[t]||t).toUpperCase());trkStripRefresh();},'mini'+(hasMotion(t)?'':' dim'));
  head.append(textNode('span',(DOCK_NAMES[t]||t).toUpperCase(),'trk-name'),m,s,keys,rec,mclr,clr,x);/* TRACE THROW-01: hold THROW and this TB line goes into the echo and the reverb; let go and the tail rings out. */if(isAcidT(t)){const th=button('THROW',null,'mini trk-throw');th.title='Hold: send this line into the echo and the reverb';const on=v=>{if(!engine.ctx)return;engine.throwSend(t,'echo',v);engine.throwSend(t,'space',v);th.classList.toggle('active',v);};th.addEventListener('pointerdown',e=>{e.preventDefault();th.setPointerCapture?.(e.pointerId);on(true);});for(const ev of ['pointerup','pointercancel','lostpointercapture'])th.addEventListener(ev,()=>on(false));x.before(th);}
  const row=document.createElement('div');row.className='trk-knobs';TRK.knobs=[];const SP=trkSpecsLive(t),specs=SP.main;row.style.gridTemplateColumns='repeat(7,minmax(0,1fr))';if(SP.held){box.classList.add('plock');box.style.setProperty('--trk',LOCK_AMBER);head.append(textNode('span','STEP '+(SP.held.idx+1)+' LOCKS · double-tap a knob to clear it','trk-lockhint'));}
  const row2=document.createElement('div');row2.className='trk-knobs trk-extra';row2.style.gridTemplateColumns='repeat(7,minmax(0,1fr))';
  for(const sp of SP.extra){const k=tbKnob(sp.label,sp.get,v=>sp.set(Math.round(v)),{min:sp.min,max:sp.max,def:sp.def,fmt:sp.fmt,done:()=>commit(false),reset:sp.clear});if(sp.locked?.())k.classList.add('locked');row2.append(k);TRK.knobs.push(k);}
  for(const sp of specs){const k=tbKnob(sp.label,sp.get,v=>sp.set(Math.round(v)),{min:sp.min,max:sp.max,def:sp.def,fmt:sp.fmt,done:()=>commit(false),reset:sp.clear});if(sp.dpitch)k.dataset.dpitch=t;if(sp.locked?.())k.classList.add('locked');row.append(k);TRK.knobs.push(k);}
  if(!SP.held)for(const k of [...sendKnobs(t,'trk-sends').children]){row.append(k);TRK.knobs.push(k);}
  const mrow=ACID_DRUM_MODELS[t]&&!APP.state.sampleRefs[t]?drumModelRow(t):null;
  if(mrow)box.append(head,mrow,row,row2);else box.append(head,row,row2);setTimeout(()=>{syncMuteButtons();},0);return box;
}

/* TRACE DRUM-MODELS-02: picking a lane's sound. Tap the name under the lane (KICK › 909 ›) for the next one, or tap any
 * sound in the lane's knob strip. With the transport stopped you hear the new sound at once. */
function drumModelName(t){const id=acidDrumModel(t,APP.state.params.drm);return (ACID_DRUM_MODELS[t].find(m=>m.id===id)||ACID_DRUM_MODELS[t][0]).name;}
function drumModelSet(t,id){
  const L=ACID_DRUM_MODELS[t],m=L.find(x=>x.id===id)||L[0];APP.state.params.drm[t].model=m.id;commit(false);
  document.querySelectorAll('[data-dmodel="'+t+'"]').forEach(b=>b.textContent=m.name+' ›');
  document.querySelectorAll('[data-dmrow="'+t+'"] button').forEach(b=>b.classList.toggle('active',b.dataset.mid===m.id));
  toast((DOCK_NAMES[t]||t).toUpperCase()+': '+m.name+' · '+m.desc,1800);
  if(!APP.runtime.isPlaying)run(async()=>{await ensureAudio();const st={...C.createEmptyStep(),on:true,l:{vel:100}};engine.triggerDrum(t,st,engine.ctx.currentTime+.01,APP.state.params.drm,secondsPer16th(),APP.state.kickBank.active);})();
}
function drumModelStep(t,dir){const L=ACID_DRUM_MODELS[t],i=L.findIndex(m=>m.id===acidDrumModel(t,APP.state.params.drm));drumModelSet(t,L[(i+dir+L.length)%L.length].id);}
function drumModelRow(t){const row=document.createElement('div');row.className='trk-models';row.dataset.dmrow=t;row.setAttribute('role','group');row.setAttribute('aria-label',(DOCK_NAMES[t]||t)+' sound');
  const cur=acidDrumModel(t,APP.state.params.drm);
  let grp=null;for(const m of ACID_DRUM_MODELS[t]){if(m.grp&&m.grp!==grp){grp=m.grp;row.append(textNode('span',grp,'trk-grp'));}const b=button(m.name,()=>drumModelSet(t,m.id),'mini'+(m.id===cur?' active':''));b.dataset.mid=m.id;b.title=m.desc;row.append(b);}
  /* TRACE KICK-FORGE-UNIFY-01: the BUILD / DROP kicks (the kick bank) are a group in the kick selector, with their pad samples; the separate bank panel is gone. */
  if(t==='kick'){row.append(textNode('span','BUILD · DROP','trk-grp'));const pads=[['original','ORIGINAL',null],...APP.state.kickBank.patches.map(k=>[k.id,k.role.toUpperCase()+' '+k.letter,k])];
    for(const [id,label,k] of pads){const b=button(label+(k&&k.sampleId?' *':''),()=>kickBankTap(id),'mini kbank');b.dataset.kbid=id;b.title=k?k.name+' · '+k.desc:'The kick picked above, as you set it';row.append(b);}
    row.append(button('PAD SAMPLE',()=>{const id=APP.runtime.bankAuditionId||APP.state.kickBank.active;if(id==='original')return $('load-kick').click();$('file-kick-bank').click();},'mini'),button('RESET PAD',kickBankReset,'mini warn'));
    setTimeout(renderKickBanks,0);}
  return row;}
function trkSync(){if(!TRK.open)return;for(const k of TRK.knobs)if(!k.querySelector('.turning'))k.draw?.();}

/* TRACE DRUM-PADS-01: PLAY › DRUMS. Five pads: KICK, SNARE, CLAP, HAT, OPEN HAT. Where you hit the pad sets how hard
 * (top = full, bottom = soft). REPEAT 1/8, 1/16 or 1/32: hold a pad and it rolls locked to the beat (the first hit is
 * instant). REC writes each hit onto the nearest step with its strength; open hat = a long hat step, 1/32 rolls = ×2.
 * A hit you just played is not played again by the sequencer on that step. */
const DRUM_LANES=['kick','snare','clap','hat'];
const DRUM_PADS=[{t:'kick',label:'KICK',sub:'1'},{t:'snare',label:'SNARE',sub:'2'},{t:'clap',label:'CLAP',sub:'3'},{t:'hat',label:'HAT',sub:'4'},{t:'hat',open:true,label:'OPEN HAT',sub:'5'}];
const DRUMREP=new Map();
function drumHit(d,vel,time,rec,exact,ratch){
  const st={...C.createEmptyStep(),on:true,len:d.open?2:1,l:{vel}};engine.triggerDrum(d.t,st,time,APP.state.params.drm,secondsPer16th(),APP.state.kickBank.active);
  if(!rec)return;const p=APP.state.patterns[APP.state.currentPattern],idx=exact?stabRecordIndex(time):keyRecIndex(time),s=p[d.t][idx];
  Object.assign(s,{on:true,rest:false,len:d.open?2:1});s.l={...(s.l||{}),vel};if(ratch)s.r=Math.max(s.r||1,2);
  if(p.enh?.[d.t]){delete p.enh[d.t];if(!Object.keys(p.enh).length)delete p.enh;}
  APP.runtime.drumSkip??={};APP.runtime.drumSkip[d.t]={idx,until:engine.ctx.currentTime+Math.max(.3,stabStepDur()*1.5)};
  KEYS.drumLane=d.t;playTakeDirty();clearTimeout(drumHit.t);drumHit.t=setTimeout(()=>{commit(false);updateGridUI();playSync();},60);
}
function drumPadDown(k,e,el,rec){
  const d=DRUM_PADS[k];if(!d||!engine.ctx)return;const r=padRect(el),y=e.clientY?clamp((e.clientY-r.top)/r.height,0,1):0,vel=Math.round(100-y*45);
  const now=engine.ctx.currentTime,t0=stabStartTime();KEYS.drumLane=d.t;drumHit(d,vel,t0,rec,APP.state.stab.snap&&APP.runtime.isPlaying,false);
  if(!KEYS.rep){playSync();return;}
  const div=secondsPer16th()*16/KEYS.rep,ratch=KEYS.rep===32,pid=e.pointerId;
  // TRACE DRUM-HOLD-01: a normal tap is ONE hit. The roll only starts once the pad has been held for ROLL_HOLD seconds.
  const st={d,vel,div,rec,ratch};DRUMREP.set(pid,st);
  st.wait=setTimeout(()=>{if(DRUMREP.get(pid)!==st||!engine.ctx)return;const t1=engine.ctx.currentTime+.01;let next;
    if(APP.runtime.isPlaying){const s=APP.runtime.sched,origin=s.nextNoteTime-s.tick*secondsPer16th();next=origin+Math.ceil((t1-origin)/div)*div;}else next=t1;
    st.next=next;st.timer=setInterval(()=>{if(!engine.ctx)return;const lim=engine.ctx.currentTime+.12;while(st.next<lim){drumHit(st.d,Math.max(35,st.vel-6),st.next,st.rec&&APP.runtime.isPlaying,true,st.ratch);st.next+=st.div;}},15);},ROLL_HOLD*1000);
  playSync();
}
const ROLL_HOLD=.28;
function drumPadUp(e){const st=DRUMREP.get(e.pointerId);if(st){clearTimeout(st.wait);clearInterval(st.timer);DRUMREP.delete(e.pointerId);}return KEYS.voice==='drums';}

/* TRACE MIDI-PLUG-01: plug in any class-compliant USB MIDI controller (phone: a USB-OTG adapter).
 * Tap MIDI once to allow it (the browser asks); after that it reconnects by itself, also when you replug.
 * Knobs / faders: with AUTO on, each control you move for the first time takes the next job in this order:
 *   CUTOFF, RESO, ENV MOD, DECAY, ACCENT, DRIVE (the selected 303 line), then the six channel LEVELs, then MASTER FILTER
 *   (centre = off, springs nothing: it stays where the knob is), DELAY, REVERB, SWING, MASTER. LEARN reassigns any job.
 * Notes: channel 10, or with PLAY › DRUMS selected: General MIDI drum notes (36 kick, 38/40 snare, 39 clap, 42/44 hat,
 *   46 open hat; other notes cycle the five drums), velocity = how hard. Any other note plays the PLAY voice (303, TB 2,
 *   stab, slice) at that pitch (MIDI 36 = C2), velocity 100+ = accent, note-off releases, REC records it (ties too).
 * Program change 1-8 = loops P1-P8 (next bar). Start / Continue / Stop from the controller = PLAY / STOP.
 * The map is saved on this device (not in the project). */
const MIDI_TARGETS=[
  ...[['cutoff','CUTOFF'],['res','RESO'],['env','ENV MOD'],['decay','DECAY'],['accent','ACCENT'],['drive','DRIVE']].map(([k,l])=>({id:'syn.'+k,label:l,group:'303 / TB 2 (selected line)',apply:v=>{synObj()[k]=Math.round(v*100);engine.updateParams?.();midiUiSync();}})),
  ...TRACK_ORDER.map(t=>({id:'lvl.'+t,label:(DOCK_NAMES[t]||t).toUpperCase()+' LEVEL',group:'Channel levels',apply:v=>{activeMix()[t].level=Math.round(v*100);engine.applyMixer?.();midiUiSync();}})),
  {id:'mfilter',label:'MASTER FILTER',group:'Performance',apply:v=>{const f=Math.round((v-.5)*200);engine.perfFilter?.(Math.abs(f)<8?0:f);}},
  {id:'fx.delay',label:'303 ECHO',group:'Performance',apply:v=>{activeMix().bass.echo=Math.round(v*100);engine.applyMixer?.();midiUiSync();}},
  {id:'fx.verb',label:'303 SPACE',group:'Performance',apply:v=>{activeMix().bass.space=Math.round(v*100);engine.applyMixer?.();midiUiSync();}},
  {id:'fx.vol',label:'MASTER',group:'Performance',apply:v=>{APP.state.params.fx.vol=Math.round(v*100);engine.updateParams?.();midiUiSync();}},
  {id:'joy.up',label:'JOYSTICK UP → XY PAD',group:'Joystick = XY pad (FX tab)',live:true,apply:v=>{JOY.up=v;joyXY();}},
  {id:'joy.down',label:'JOYSTICK DOWN → XY PAD',group:'Joystick = XY pad (FX tab)',live:true,apply:v=>{JOY.down=v;joyXY();}},
  {id:'xy.mode',label:'XY PAD MODE (3-way switch)',group:'Joystick = XY pad (FX tab)',live:true,apply:v=>xyModeFromCC(v)},
  {id:'sel.synth',label:'PICK 303 / TB 2',group:'Selected channel',live:true,apply:v=>midiSelect(v<.5?'bass':'acid2')},
  {id:'sel.drum',label:'PICK KICK / SNARE / HATS / CLAP',group:'Selected channel',live:true,apply:v=>midiSelect(['kick','snare','hat','clap'][Math.min(3,Math.floor(v*4))])},
  {id:'sel.pitch',label:'PITCH OF SELECTED CHANNEL',group:'Selected channel',apply:v=>midiSelPitch(v)}];
const JOY={x:0,up:0,down:0,on:false,snap:null};
const MX={access:null,names:[],learn:null,last:0,
  map:(()=>{try{const m=JSON.parse(localStorage.getItem('acidx.midiMap2')||'null');if(m&&typeof m==='object')return m;}catch{}return {};})(),
  auto:(()=>{try{return localStorage.getItem('acidx.midiAuto')!=='0';}catch{return true;}})(),
  profile:(()=>{try{return localStorage.getItem('acidx.midiProfile')||'';}catch{return '';}})()};
function midiSave(){try{localStorage.setItem('acidx.midiMap2',JSON.stringify(MX.map));localStorage.setItem('acidx.midiAuto',MX.auto?'1':'0');localStorage.setItem('acidx.midiProfile',MX.profile||'');}catch{}}
function midiUiSync(){if(midiUiSync.raf)return;midiUiSync.raf=requestAnimationFrame(()=>{midiUiSync.raf=0;document.querySelectorAll('[data-dpitch]').forEach(k=>k.draw?.());syncFadersFromState();if(typeof conSync==='function')conSync();if(typeof pfSync==='function')pfSync();if(typeof trkSync==='function')trkSync();document.querySelectorAll('#qs-knobs .tb-knob').forEach(k=>k.draw?.());jamBarSync?.();});}
function midiCcFor(id){return Object.keys(MX.map).find(cc=>MX.map[cc]===id)??null;}
async function midiConnect(ask=true){
  if(!navigator.requestMIDIAccess){toast('THIS BROWSER HAS NO WEB MIDI (USE CHROME)',4000);return false;}
  try{MX.access=MX.access||await navigator.requestMIDIAccess({sysex:false});}catch(e){if(ask)toast('MIDI NOT ALLOWED: '+(e.message||e.name),5000);midiSheetSync();return false;}
  const hook=()=>{MX.names=[];for(const i of MX.access.inputs.values()){if(i.state==='connected'){i.onmidimessage=midiIn;MX.names.push(i.name||'MIDI input');}}midiAutoProfile();midiSheetSync();jamBarSync?.();};
  MX.access.onstatechange=e=>{hook();if(e.port?.type==='input')toast(e.port.state==='connected'?'MIDI: '+(e.port.name||'CONTROLLER')+' CONNECTED':'MIDI: '+(e.port.name||'CONTROLLER')+' UNPLUGGED',2500);};
  hook();try{localStorage.setItem('acidx.midiOn','1');}catch{}return true;
}
const MIDI_GM={35:0,36:0,37:1,38:1,40:1,39:2,42:3,44:3,46:4};
function midiIn(message){
  const d=message.data||[],st=d[0]??0,cmd=st&0xF0,ch=st&15,d1=d[1]??0,d2=d[2]??0;MX.last=performance.now();{const m=midiMon(d);if(m)MX.mon=m;}
  const dot=$('jb-midi');if(dot){dot.classList.remove('rx');void dot.offsetWidth;dot.classList.add('rx');}
  if(st===0xFA||st===0xFB||st===0xFC){midiTransport(st);return;}
  if(st===0xF2){MSYNC.spp=(d2<<7)|d1;return;}
  if(st>=0xF0)return;
  if(cmd===0xB0){
    MIDI.log.unshift('CH'+(ch+1)+' CC'+d1+' = '+d2);MIDI.log=MIDI.log.slice(0,12);const lg=$('midi-sniffer-log');if(lg)lg.textContent=MIDI.log.join('\n');
    const cc=String(d1);
    const key=(ch+1)+':'+d1;
    if(MX.learn){if(MIDI_NOLEARN(d1))return;for(const k of Object.keys(MX.map))if(MX.map[k]===MX.learn||k===key||k===cc)delete MX.map[k];MX.map[key]=MX.learn;const t=MIDI_TARGETS.find(x=>x.id===MX.learn);toast('MIDI: CC '+d1+' (CH '+(ch+1)+') → '+(t?.label||MX.learn),2200);MX.learn=null;midiSave();midiSheetSync();return;}
    let id=MX.map[key]??MX.map[cc];
    if(!id&&MX.auto&&midiSheetOpen()&&!MIDI_NOLEARN(d1)){const used=new Set(Object.values(MX.map));const nt=MIDI_TARGETS.find(x=>!used.has(x.id));if(nt){MX.map[key]=nt.id;id=nt.id;midiSave();toast('MIDI: CC '+d1+' → '+nt.label+' (tap MIDI to change)',2600);midiSheetSync();}}
    const tg=id&&MIDI_TARGETS.find(x=>x.id===id);if(tg){tg.apply(d2/127);if(!tg.live)saveStateDebounced();}
    return;
  }
  const prof=midiProfileOf(message.currentTarget||message.target);
  if(cmd===0xC0){if(prof?.noPC)return;if(d1<8){$('pattern-bank')?.children[d1]?.querySelector('button')?.click();toast('MIDI: LOOP P'+(d1+1)+(APP.runtime.isPlaying?' ON THE NEXT BAR':''),1600);}return;}
  if(cmd===0xE0){const bend=((d2<<7)|d1)-8192;if(!engine.ctx)return;if(prof?.joyXY){JOY.x=bend/8192;joyXY();return;}if(KEYS.voice==='stab')engine.stabBend(bend/8192*2,0);else{const f=Math.round(bend/8192*100);engine.perfFilter?.(Math.abs(f)<6?0:clamp(f,-100,100));}return;}
  if((cmd===0x90||cmd===0x80)&&midiIsMpc(prof))return mpcNote(cmd===0x90&&d2>0,ch,d1,d2);
  if(cmd===0x90&&d2>0)return midiNoteOn(ch,d1,d2);
  if(cmd===0x80||(cmd===0x90&&d2===0))return midiNoteOff(ch,d1);
}
function midiNoteOn(ch,note,vel){
  run(async()=>{await ensureAudio();
    const drums=ch===9||KEYS.voice==='drums';
    if(!drums&&midiStepWriteOn())return midiStepNote(note,vel);
    if(drums){const k=MIDI_GM[note]??(((note%5)+5)%5),d=DRUM_PADS[k],v=Math.round(35+vel/127*65),rec=KEYS.rec&&APP.runtime.isPlaying&&APP.runtime.mode==='jam';
      KEYS.drumLane=d.t;drumHit(d,v,stabStartTime(),rec,APP.state.stab.snap&&APP.runtime.isPlaying,false);playSync();return;}
    keyDown(0,{pointerId:'midi'+note,clientX:0,clientY:0,midiNote:note-(typeof midiKeyBase==='function'?midiKeyBase():36),midiVel:vel},document.querySelector('.play-pad')||document.body);
  })();
}
function midiNoteOff(ch,note){if(ch===9||KEYS.voice==='drums')return;MSTEP.held.delete(note);keyUp({pointerId:'midi'+note});}
function midiOpen(){
  let m=$('midi-sheet');if(!m){m=document.createElement('div');m.id='midi-sheet';m.className='midi-sheet';m.setAttribute('role','dialog');m.setAttribute('aria-label','MIDI controller');document.body.append(m);
    m.addEventListener('pointerdown',e=>{if(e.target===m)midiClose();});}
  m.hidden=false;document.body.classList.add('midi-open');midiSheetSync();
  if(!MX.access)run(()=>midiConnect(true))();
}
function midiClose(){const m=$('midi-sheet');if(m)m.hidden=true;document.body.classList.remove('midi-open');MX.learn=null;}
function midiSheetSync(){
  const m=$('midi-sheet');if(!m||m.hidden)return;m.replaceChildren();const box=document.createElement('div');box.className='midi-box';
  const head=document.createElement('div');head.className='midi-head';head.append(textNode('h3','MIDI CONTROLLER'),button('✕',midiClose,'mini'));
  const stat=textNode('p',!navigator.requestMIDIAccess?'This browser has no Web MIDI. Use Chrome.':!MX.access?'Not connected yet. Tap CONNECT and allow MIDI when the browser asks.':MX.names.length?'Connected: '+MX.names.join(' · '):'Allowed, but no controller is plugged in. Plug it in (phone: USB-OTG adapter); it connects by itself.','midi-stat');
  const row=document.createElement('div');row.className='midi-row';
  if(!MX.access)row.append(button('CONNECT',()=>run(()=>midiConnect(true))(),'mini active'));
  const au=button(MX.auto?'AUTO ON':'AUTO OFF',()=>{MX.auto=!MX.auto;midiSave();midiSheetSync();},'mini'+(MX.auto?' active':''));au.title='On: the first time you move a knob or fader it takes the next job in the list';
  const rs=button('RESET MAP',()=>{MX.map={};midiSave();midiSheetSync();toast('MIDI MAP RESET');},'mini warn');
  const xd=button(MX.profile==='mlxd2'?'MINILOGUE XD MAP ✓':'USE MINILOGUE XD MAP',()=>{midiUseProfile(MIDI_PROFILES[0]);},'mini'+(MX.profile==='mlxd2'?' active':''));xd.title='Load the fixed map for a KORG minilogue xd';
  const mk=button(MX.profile==='mpck37'?'MPC KEY 37 MAP ✓':'USE MPC KEY 37 MAP',()=>midiUseProfile(MIDI_PROFILES.find(x=>x.id==='mpck37')),'mini'+(MX.profile==='mpck37'?' active':''));mk.title='Keys = 303, pads = drums / transport / moves, follows the MPC clock';
  row.append(xd,mk,au,rs);
  const pr=MIDI_PROFILES.find(x=>x.id===MX.profile);
  const note=textNode('p',(pr?pr.name+' map is loaded and stays put. '+pr.help+' ':'')+(MX.auto?'AUTO: while this screen is open, each new knob you move takes the next free job below. Close it and the map is locked: nothing gets reassigned while you play.':'Locked: nothing gets reassigned. LEARN gives a job to the next knob you move.'),'midi-note');
  const list=document.createElement('div');list.className='midi-list';let grp='';
  for(const t of MIDI_TARGETS){if(t.group!==grp){grp=t.group;list.append(textNode('div',grp,'midi-grp'));}
    const r=document.createElement('div');r.className='midi-map'+(MX.learn===t.id?' learning':'');const cc=midiCcFor(t.id);
    r.append(textNode('span',t.label,'midi-tl'),textNode('span',midiCcLabel(cc),'midi-cc'+(cc===null?' none':'')),
      button(MX.learn===t.id?'MOVE A KNOB…':'LEARN',()=>{MX.learn=MX.learn===t.id?null:t.id;midiSheetSync();},'mini'),
      button('✕',()=>{if(cc!==null){delete MX.map[cc];midiSave();midiSheetSync();}},'mini'+(cc===null?' dim':'')));list.append(r);}
  const info=textNode('p','Pads: channel 10, or PLAY › DRUMS selected: kick 36, snare 38/40, clap 39, hat 42/44, open hat 46, velocity = how hard. Keys: play the PLAY voice (303, TB 2, stab, slice) at the note you press; 100+ velocity = accent; REC records them. Program change 1–8 = loops'+(MIDI_PROFILES.find(x=>x.id===MX.profile)?.noPC?' (ignored for this synth, so changing its patch does not jump loops)':'')+'. Start / Stop on the controller = PLAY / STOP. Pitch bend / joystick left-right = MASTER FILTER sweep (left = low-pass, right = high-pass, centre = off); with PLAY › STAB it bends the stab.','midi-note');
  const mon=textNode('p','LAST MESSAGE: '+(MX.mon||'— (play a key, a pad or move a knob)'),'midi-note');box.append(head,stat,row);
  if(MX.profile==='mpck37'){const r2=document.createElement('div');r2.className='midi-row';
    r2.append(button(MSYNC.on?'SYNC ON':'SYNC OFF',midiSyncToggle,'mini'+(MSYNC.on?' active':'')),button('NUDGE −',()=>midiNudge(-2),'mini'),button((MSYNC.nudge>0?'+':'')+MSYNC.nudge+' ms',()=>{MSYNC.nudge=0;midiNudge(0);},'mini'),button('NUDGE +',()=>midiNudge(2),'mini'),
      button('PAD NOTES: '+(MX.padNotes==='c-2'?'CHROMATIC C-2':'CHROMATIC C1'),midiPadNotes,'mini'));
    const lay=[12,8,4,0].map(r=>[0,1,2,3].map(c=>mpcLabel(MPC_A[r+c])).join(' · ')).join('  /  ');
    box.append(r2,textNode('p',midiSyncState(),'midi-stat'),textNode('p','PADS (bank A, top row first): '+lay+'. Bank B: P1-P8 · KEYS→303 · KEYS→TB 2 · AUTO MOVES · BACK · MUTE KICK / SNARE / HATS / CLAP.','midi-note'),textNode('p',MPC_SETUP.join(' '),'midi-note'));}
  box.append(mon,note,list,info);m.append(box);
}
function wireMidiPlug(){
  try{if(localStorage.getItem('acidx.midiOn')==='1'&&navigator.requestMIDIAccess)setTimeout(()=>run(()=>midiConnect(false))(),400);}catch{}
  const help=$('help-modal')?.querySelector('.modal-box');
  if(help)help.insertBefore(textNode('p','MIDI (button above the grid and in PERFORM): plug in a USB MIDI controller and tap MIDI once to allow it. Knobs and faders take jobs in order the first time you move them (303 knobs, channel levels, master filter, delay, reverb, swing, master); LEARN reassigns. Drum pads play the drums, keys play the PLAY voice, REC records both. Program change 1–8 = loops; Start/Stop = PLAY/STOP.'),$('help-keys'));
}

/* TRACE ONE-PANEL-01: the note editor and the dock sheets (MIX, PADS, TWEAK, FX, LOOPS) used to open on top of each
 * other and cover the whole grid, pushing the editor's title and ✕ off the screen. Now only one is open at a time, each
 * is capped so part of the grid always shows, and the step you are editing is scrolled into the visible part. */
function keepEditInView(){
  const b=document.querySelector('.step-btn.is-cursor')||document.querySelector('.track-header.selected');if(!b||!b.offsetParent)return;
  const r=b.getBoundingClientRect(),hdr=document.querySelector('header')?.getBoundingClientRect().bottom||0,dock=$('perf-dock')?.getBoundingClientRect().top??innerHeight,
    ned=document.body.classList.contains('ned-open')&&NED.el?NED.el.getBoundingClientRect().top:innerHeight,bottom=Math.min(dock,ned)-10;
  if(r.bottom>bottom)window.scrollBy({top:r.bottom-bottom,behavior:'smooth'});else if(r.top<hdr+6)window.scrollBy({top:r.top-hdr-6,behavior:'smooth'});
}

/* TRACE FX-ONE-PLACE-01: ECHO and SPACE knobs for a channel. Turn = amount. Hold still = throw it into the
 * delay / reverb for as long as you hold. Used in MIX (every channel side by side) and under each track row. */
function sendKnobs(t,cls){
  const box=document.createElement('div');box.className=cls||'send-knobs';
  for(const [k,label] of [['echo','ECHO'],['space','SPACE']]){
    const kn=tbKnob(label,()=>activeMix()[t][k]??0,v=>{activeMix()[t][k]=Math.round(v);engine.applyMixer?.();},{min:0,max:100,def:0,fmt:v=>v?String(Math.round(v)):'OFF',done:()=>commit(false)});
    kn.classList.add('send-knob','sk-'+k);attachThrow(kn,t,k);box.append(kn);SENDK.push(kn);}
  return box;
}
function attachThrow(kn,t,kind){
  const dial=kn.querySelector('.tb-dial');let timer=0,on=false,y0=0,x0=0;
  dial.addEventListener('pointerdown',e=>{y0=e.clientY;x0=e.clientX;clearTimeout(timer);timer=setTimeout(()=>{on=true;kn.classList.add('throwing');run(async()=>{await ensureAudio();engine.throwSend(t,kind,true);})();hap(10);},380);});
  dial.addEventListener('pointermove',e=>{if(!on&&(Math.abs(e.clientY-y0)>4||Math.abs(e.clientX-x0)>4))clearTimeout(timer);});
  const end=()=>{clearTimeout(timer);if(on){on=false;kn.classList.remove('throwing');engine.throwSend(t,kind,false);}};
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])dial.addEventListener(ev,end);
}
function fxWireOnePlace(){
  if(C.fxMigrated){C.fxMigrated=false;setTimeout(()=>toast('THE HIDDEN MASTER DELAY / REVERB IS NOW SHOWN AS ECHO / SPACE ON EACH CHANNEL (MIX TAB) · DRY ALL TURNS IT OFF',6500),1200);}
  MIXV.on=false;
}

/* TRACE STEPS32-02: the grid shows one bar (16 steps) at a time on small screens, both bars when there is room. */
const SEQV={pg:0,all:false};
function seqvApply(){const g=$('seq-grid');if(!g)return;const p=APP.state.patterns[APP.state.currentPattern],n=patStepCount(p);
  const w=g.clientWidth||innerWidth;SEQV.all=w>=860;if(n<=16)SEQV.pg=0;
  g.dataset.pg=SEQV.all?'all':String(SEQV.pg);g.dataset.len=n>16?'2':'1';
  g.querySelectorAll('.seq-pg').forEach(b=>{const k=Number(b.dataset.pg);b.classList.toggle('active',!SEQV.all&&k===SEQV.pg);b.disabled=k===1&&n<=16;});}
function seqPage(k,quiet){SEQV.pg=k?1:0;seqvApply();if(PR.active)prDraw();if(!quiet)hap(6);}
function seqColAt(rect,x){const pg=$('seq-grid')?.dataset.pg,cols=pg==='all'?C.NS:16,off=pg==='1'?16:0;return off+Math.floor((x-rect.left)/(rect.width/cols));}
function seqPlayingBar(step){const k=Number.isFinite(step)?Math.floor(step/16):-1;document.querySelectorAll('#seq-grid .seq-pg').forEach(b=>b.classList.toggle('playing',Number(b.dataset.pg)===k));}
function prWin(p){const pg=$('seq-grid')?.dataset.pg;if(pg==='all'||p.stepCount<=16)return {off:0,cols:Math.max(1,p.stepCount)};return {off:pg==='1'?16:0,cols:16};}
addEventListener('resize',()=>{const was=SEQV.all;seqvApply();if(was!==SEQV.all&&PR.active)prDraw();});

/* TRACE DRUM-PITCH-REC-01: turn a drum's PITCH knob (DRUMS pads, or the drum's row knobs) while the loop plays with
 * REC (pads) or REC MOVES on, and the pitch at every step is written into the loop. It plays back each time round;
 * grabbing the knob again takes over from where the recording is. CLEAR PITCH MOVES (or UNDO) removes it. */
const DMO={touch:{},dirty:false};
function dmoRecOn(){return APP.runtime.isPlaying&&APP.runtime.mode==='jam'&&(KEYS.rec||DOCK.motionRec);}
function drumMotionStep(pat,t,idx,step){
  if(dmoRecOn()&&DMO.touch[t]){pat.dmotion??={};(pat.dmotion[t]??=Array(C.NS).fill(null))[idx]=Math.round(activeMix()[t].pitch||0);DMO.dirty=true;}
  const v=pat.dmotion?.[t]?.[idx];if(Number.isFinite(v)&&!DMO.touch[t]&&step)return {...step,cp:v};return step;
}
function dmoShown(t){if(DMO.touch[t]||!APP.runtime.isPlaying)return null;const p=APP.state.patterns[APP.state.currentPattern],i=APP.runtime.uiStep;const v=Number.isFinite(i)?p.dmotion?.[t]?.[i]:null;return Number.isFinite(v)?v:null;}
function dmoSync(){const p=APP.state.patterns[APP.state.currentPattern];document.querySelectorAll('[data-dpitch]').forEach(k=>{k.classList.toggle('has-moves',!!p.dmotion?.[k.dataset.dpitch]);k.draw?.();});document.querySelectorAll('.play-dclr').forEach(b=>b.hidden=!p.dmotion);}
function dmoTick(){if(!APP.state.patterns[APP.state.currentPattern].dmotion)return;document.querySelectorAll('[data-dpitch]').forEach(k=>k.draw?.());}
document.addEventListener('pointerdown',e=>{const k=e.target.closest?.('[data-dpitch] .tb-dial');if(!k)return;const t=k.parentElement.dataset.dpitch,v=dmoShown(t);if(v!==null){activeMix()[t].pitch=v;engine.applyMixer?.();}DMO.touch[t]=true;
  if(dmoRecOn())toast((DOCK_NAMES[t]||t).toUpperCase()+' PITCH · RECORDING',1200);},true);
const dmoUp=()=>{if(!Object.values(DMO.touch).some(Boolean))return;DMO.touch={};if(DMO.dirty){DMO.dirty=false;commit(false);}dmoSync();};
for(const ev of ['pointerup','pointercancel'])document.addEventListener(ev,dmoUp,true);

/* TRACE MIDI-XD-01: KORG minilogue xd preset. CC numbers from the minilogue xd MIDI chart (midi.guide / pencilresearch).
 * Loaded automatically the first time a device named "minilogue xd" connects, or with USE MINILOGUE XD MAP.
 * After that it is kept on this device; LEARN changes stick. Program changes from the synth are ignored. */
const MIDI_PROFILES=[{id:'mlxd2',name:'KORG minilogue xd',match:/minilogue\s*-?\s*xd/i,noPC:true,
  joyXY:true,
  map:{'43':'syn.cutoff','44':'syn.res','22':'syn.env','21':'syn.decay','20':'syn.accent','84':'syn.drive',
       '16':'lvl.kick','17':'lvl.snare','18':'lvl.hat','19':'lvl.clap','39':'lvl.bass','40':'lvl.acid2','33':'fx.vol',
       '106':'fx.delay','107':'fx.delay','109':'fx.verb','110':'fx.verb','1':'joy.up','2':'joy.down',
       '48':'sel.synth','49':'sel.drum','34':'sel.pitch','35':'sel.pitch','57':'xy.mode'},
  help:'FILTER: CUTOFF, RESONANCE, DRIVE switch → the 303 (selected line). EG: ATTACK → ACCENT, DECAY → DECAY, INT → ENV MOD. AMP EG A/D/S/R → KICK / SNARE / HATS / CLAP levels. MIXER: VCO 1 → 303 level, VCO 2 → TB 2 level, MULTI → master. DELAY depth → 303 ECHO, REVERB depth → 303 SPACE. SELECTED CHANNEL: VCO 1 OCTAVE picks 303 (16′/8′) or TB 2 (4′/2′); VCO 2 OCTAVE picks KICK / SNARE / HATS / CLAP (16′ / 8′ / 4′ / 2′); the row lights up in the grid (tapping a row name selects it too). VCO 1 or VCO 2 PITCH = that channel\'s pitch (±12, centre = 0); with REC on, drum pitch moves are recorded. JOYSTICK = the XY pad in the FX tab, in every direction: push it anywhere and the sound moves like a finger on the pad, let go and it snaps back. LFO WAVE switch picks the XY mode: KAOSS / FILTER / ACID. Keys play the PLAY voice.'}];
function midiProfileOf(port){const n=port?.name||'';return MIDI_PROFILES.find(x=>x.match.test(n))||null;}
function midiSheetOpen(){const m=$('midi-sheet');return !!m&&!m.hidden;}
function midiUseProfile(pr,auto){MX.map={...pr.map};MX.auto=false;MX.profile=pr.id;MX.learn=null;midiSave();midiSheetSync();
  if(pr.toast){toast('MIDI: '+pr.name.toUpperCase()+(auto?' FOUND':' MAP ON')+' · '+pr.toast,5000);return;}
  toast('MIDI: '+pr.name.toUpperCase()+' MAP '+(auto?'LOADED':'ON')+' · JOYSTICK = XY PAD · OCTAVE SWITCHES PICK THE CHANNEL · PITCH = ITS PITCH',5000);}
function midiAutoProfile(){for(const n of MX.names){const pr=MIDI_PROFILES.find(x=>x.match.test(n));if(pr&&MX.profile!==pr.id){midiUseProfile(pr,true);return;}}}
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
/* END MPC-KEY37-01 */
function joyPush_unused(v){JOY.v=v;
  if(v<=.02){if(JOY.push){Object.assign(JOY.push.o,JOY.push.base);JOY.push=null;engine.updateParams?.();midiUiSync();saveStateDebounced();}return;}
  if(!JOY.push){const o=synObj();JOY.push={o,base:{cutoff:o.cutoff,env:o.env,res:o.res}};}
  const {o,base:b}=JOY.push;o.cutoff=Math.round(b.cutoff+(100-b.cutoff)*v*.85);o.env=Math.round(b.env+(100-b.env)*v);o.res=Math.round(Math.max(b.res,b.res+(90-b.res)*v*.6));
  engine.updateParams?.();midiUiSync();}
function joyThrow(v){const on=v>.12;if(on===JOY.thr||!engine.ctx)return;JOY.thr=on;for(const t of ['bass','acid2'])engine.throwSend?.(t,'echo',on);}

/* TRACE MIDI-XD-02: joystick = XY pad. X (pitch bend) and Y (CC 1 up / CC 2 down) place a virtual finger on the
 * XY pad at (centre + joystick); out of the centre the pad's current mode plays exactly as if touched, back in the
 * centre it lets go and the sound snaps back to where it was. */
function joyXY(){const dz=.05,x=Math.abs(JOY.x)<dz?0:JOY.x,u=JOY.up<dz?0:JOY.up,d=JOY.down<dz?0:JOY.down,active=x!==0||u>0||d>0;
  if(active){if(!JOY.on){JOY.on=true;JOY.snap={syn:{...APP.state.params.syn},fx:{...APP.state.params.fx},mb:{...activeMix().bass}};run(ensureAudio)();
      if(!joyXY.told){joyXY.told=1;toast('JOYSTICK → XY PAD · '+($('xy-mode')?.value||'kaoss').toUpperCase()+' · LET GO = SNAP BACK',2200);}}
    applyXY(.5+x/2,.5-u/2+d/2);return;}
  if(JOY.on){JOY.on=false;const s=JOY.snap;JOY.snap=null;if(s){Object.assign(APP.state.params.syn,s.syn);Object.assign(APP.state.params.fx,s.fx);Object.assign(activeMix().bass,s.mb);engine.applyMixer?.();}
    xyRelease();
    const dot=$('xy-pad-dot');if(dot){dot.style.left='50%';dot.style.top='50%';}syncFadersFromState();midiUiSync();saveStateDebounced();}}
function xyModeFromCC(v){const m=['kaoss','filter','acid'][Math.min(2,Math.floor(v*3))],sel=$('xy-mode');if(!sel||sel.value===m)return;sel.value=m;toast('XY PAD: '+m.toUpperCase(),1400);}
const XDSEL={t:null};
function midiSelect(t){if(XDSEL.t===t&&APP.runtime.editStep?.track===t)return;XDSEL.t=t;selectStepForEdit(t,APP.runtime.editStep?.idx||0);
  document.querySelectorAll('#seq-grid .track-header').forEach(h=>h.classList.toggle('selected',h.id==='lbl-'+t));
  const p=activeMix()[t]?.pitch||0;toast('MIDI: '+(DOCK_NAMES[t]||t).toUpperCase()+' SELECTED · PITCH '+(p>0?'+':'')+p,1500);midiUiSync();}
function midiSelPitch(v){const t=APP.runtime.editStep?.track||'bass',m=activeMix()[t];if(!m)return;const st=Math.abs(v-.5)<.02?0:clamp(Math.round((v-.5)*24),-12,12);
  if(DRUM_LANES.includes(t)){DMO.touch[t]=true;clearTimeout(midiSelPitch.t);midiSelPitch.t=setTimeout(()=>dmoUp(),350);}
  if(m.pitch===st)return;m.pitch=st;engine.applyMixer?.();midiUiSync();toast((DOCK_NAMES[t]||t).toUpperCase()+' PITCH '+(st>0?'+':'')+st,900);}

/* the XY pad (finger, joystick or tilt) lets go: drums back to full, its sends released, the master low-cut back to off
 * unless a macro / quick FX / riser is still using it */
function xyRelease(){if(!engine.ctx)return;const n=engine.nodes,t=engine.ctx.currentTime;n.busDrum.gain.setTargetAtTime(.8,t,.03);engine.fxHold('xy',null);engine.fxHold('xy3',null);if(engine.xyFilt){engine.xyFilt=false;engine.perfFilter?.(0);}if(engine.xyFocus){engine.xyFocus=false;if(engine.focus==='bass'){engine.focus=null;engine.applyMixer?.();}}
  if(n.masterHPF&&!engine.macro&&!engine.qfxSlots?.size&&!(typeof RISE==='object'&&RISE.hpf))n.masterHPF.frequency.setTargetAtTime(20,t,.03);engine.updateParams();}

'use strict';
function renderPresetList(){const el=$('preset-list');el.replaceChildren();
  // TRACE DECLUTTER-01: acid and techno presets up front; other genres folded away (the 303 is not a wobble bass).
  const mk=name=>{const b=document.createElement('button');b.type='button';b.className='preset-item';b.textContent=name;b.addEventListener('click',()=>loadPreset(name));return b;};
  const core=n=>['acid','techno'].includes(PRESET_DATA[n].type)||n==='Acid House',names=Object.keys(PRESET_DATA),more=names.filter(n=>!core(n));
  for(const n of names.filter(core))el.append(mk(n));
  if(more.length){const d=document.createElement('details');d.className='preset-more';const s=document.createElement('summary');s.textContent='Other genres ('+more.length+')';const g=document.createElement('div');g.className='preset-grid';for(const n of more)g.append(mk(n));d.append(s,g);el.append(d);}const phrases=$('phrase-preset-list');phrases.replaceChildren();for(const name of Object.keys(PHRASE_PRESETS))phrases.append(button(name,()=>applyPhrasePreset(name),'mini'));}
function refreshUI(){
  renderPatternBank();renderChainReadout();renderSequencerGrid();syncMuteButtons();refreshParamsToAudioAndUI();renderKickBanks();dmoSync();renderSceneGrid();syncEngineUI();renderSampleBin();renderMIDIMapRows();showMissingAssets();syncDirectControls();
}
function setView(view,keepTB=false){
  if(!keepTB&&typeof TB==='object'&&TB.open)tbClose();
  const next='jam'; // TRACE NO-SONG-01: the song builder is gone; JAM is the only workspace
  const keepPlaying=APP.runtime.isPlaying&&APP.runtime.mode!==next;
  APP.runtime.view=next;if(!keepPlaying)APP.runtime.mode=next;document.body.dataset.view=next;
  if(keepPlaying)toast(APP.runtime.mode==='jam'?'THE JAM KEEPS PLAYING · PLAY SONG STARTS THE ARRANGEMENT':'THE SONG KEEPS PLAYING · STOP, THEN PLAY TO JAM',3200);
  document.body.classList.remove('perf-mode');
  $('mod-song').hidden=next!=='song';$('jam-surface').hidden=next!=='jam';
  if(typeof syncWorkspaceNav==='function')syncWorkspaceNav();
  else{$('btn-song-view').classList.toggle('active',next==='song');$('btn-jam-view').classList.toggle('active',next==='jam');}
  $('transport-mode-label').textContent=APP.runtime.mode==='song'?'SONG TRANSPORT':'JAM TRANSPORT';
  if(next==='song')renderSong();syncDirectControls();
  requestAnimationFrame(()=>{if(PR.active)prDraw();});
}

function initCollapsibleModules(){let closed={};try{closed=JSON.parse(localStorage.getItem('acid-x-song-collapsed')||'{}');}catch{}
  // TRACE DECLUTTER-01: Scenes and Auto-Composer start collapsed and sit at the end of their group (once; your later choice sticks).
  try{if(!localStorage.getItem('acidx.declutter.v1')){closed['mod-scenes']=true;closed['mod-composer']=true;localStorage.setItem('acid-x-song-collapsed',JSON.stringify(closed));localStorage.setItem('acidx.declutter.v1','1');}}catch{}
  for(const id of ['mod-scenes','mod-composer']){const m=$(id);if(m&&m.parentElement)m.parentElement.append(m);}for(const m of document.querySelectorAll('aside.sidebar .module')){if(['mod-303','mod-808','mod-fx'].includes(m.id)){m.classList.remove('collapsed');continue;}const h=m.querySelector(':scope > .module-header');if(!h)continue;if(closed[m.id]!==undefined)m.classList.toggle('collapsed',closed[m.id]);const b=document.createElement('button');b.className='collapse-toggle';b.textContent='▾';b.setAttribute('aria-label','Expand or collapse '+m.id);h.prepend(b);const toggle=()=>{m.classList.toggle('collapsed');closed[m.id]=m.classList.contains('collapsed');try{localStorage.setItem('acid-x-song-collapsed',JSON.stringify(closed));}catch{}if(m.id==='mod-deck')requestAnimationFrame(()=>drawWaveform($('cv-deck'),engine.deck.buffer));};b.onclick=toggle;h.addEventListener('click',e=>{if(!e.target.closest('button,input,select'))toggle();});}
  $('btn-expand-all').onclick=()=>document.querySelectorAll('aside.sidebar .module').forEach(m=>m.classList.remove('collapsed'));$('btn-collapse-all').onclick=()=>document.querySelectorAll('aside.sidebar .module').forEach(m=>m.classList.add('collapsed'));
}
function wireGeneralUI(){
  $('btn-play').onclick=run(togglePlay);$('btn-tap').onclick=tapTempo;$('lcd-bpm').addEventListener('change',()=>setBpm(Number($('lcd-bpm').value)));$('lcd-bpm').addEventListener('wheel',e=>{e.preventDefault();setBpm(APP.state.bpm+(e.deltaY<0?1:-1));},{passive:false});
  $('btn-save').onclick=run(async()=>{if(await saveState())toast('PROJECT SAVED LOCALLY');});$('btn-json-export').onclick=run(exportProjectJSON);$('btn-json-import').onclick=()=>$('file-json-import').click();$('file-json-import').addEventListener('change',run(async e=>{const f=e.target.files[0];if(f)await importProjectJSON(f);e.target.value='';}));
  $('btn-mixer').onclick=()=>{if(innerWidth<=1000)$('sidebar').classList.toggle('is-open');else $('workspace').classList.toggle('sidebar-off');};$('btn-sidebar-close').onclick=()=>$('sidebar').classList.remove('is-open');
  $('btn-song-view').onclick=()=>setView('song');$('btn-jam-view').onclick=()=>setView('jam');
  $('btn-help').onclick=()=>{$('help-modal').hidden=false;};$('help-close-btn').onclick=()=>{$('help-modal').hidden=true;};$('help-modal').addEventListener('click',e=>{if(e.target===$('help-modal'))$('help-modal').hidden=true;});
  $('btn-stepmode').onclick=()=>{APP.runtime.stepMode.enabled=!APP.runtime.stepMode.enabled;updateContextPanel();};$('btn-pitch-down').onclick=()=>Editor.pitch(-1);$('btn-pitch-up').onclick=()=>Editor.pitch(1);$('btn-oct-down').onclick=()=>{APP.state.stepOct=clamp(APP.state.stepOct-1,-2,2);commit(false);toast('ENTRY OCTAVE '+APP.state.stepOct);};$('btn-oct-up').onclick=()=>{APP.state.stepOct=clamp(APP.state.stepOct+1,-2,2);commit(false);toast('ENTRY OCTAVE '+APP.state.stepOct);};
  $('btn-wave').onclick=()=>{const s=synObj();s.wave=s.wave==='sawtooth'?'square':'sawtooth';commit(false);refreshParamsToAudioAndUI();};$('btn-filter-type').onclick=()=>{const s=synObj(),types=['lowpass','bandpass','highpass'];s.filterType=types[(types.indexOf(s.filterType)+1)%3];commit(false);refreshParamsToAudioAndUI();};$('btn-unison-toggle').onclick=()=>{const s=synObj();s.unison=s.unison>0?0:80;commit(false);refreshParamsToAudioAndUI();};
  $('btn-copy-pat').onclick=()=>{_patternClipboard=clonePattern(APP.state.patterns[APP.state.currentPattern]);toast('PATTERN COPIED');};$('btn-paste-pat').onclick=()=>{if(!_patternClipboard)return toast('NOTHING TO PASTE');APP.state.patterns[APP.state.currentPattern]=clonePattern(_patternClipboard);commit();};$('btn-clear-chain').onclick=()=>{APP.state.chain=[APP.state.currentPattern];APP.state.chainIndex=0;commit(false);renderChainReadout();};$('shift-btn').onclick=()=>{APP.runtime.shift=!APP.runtime.shift;$('shift-btn').classList.toggle('active',APP.runtime.shift);};
  $('btn-wipe').onclick=()=>confirmAction('CLEAR PATTERN BANK','Clear all eight editable patterns? Song Builder’s captured loops and arrangements are retained.',()=>{stopTransport();APP.state.patterns=Array.from({length:8},()=>createEmptyPattern());APP.state.patternNames=Array(8).fill('');APP.state.chain=[APP.state.currentPattern];APP.state.chainIndex=0;commit();});
  $('btn-undo').onclick=undo;$('btn-redo').onclick=redo;
  setOptions($('morph-target-sel'),Array.from({length:8},(_,i)=>[i,'P'+(i+1)]),1);$('btn-morph').onclick=startMorph;$('btn-morph-cancel').onclick=cancelMorph;
  $('btn-scene-save').onclick=()=>{APP.state.scenes[selectedScene]=captureScene(APP.state.scenes[selectedScene]?.name||'SCENE '+(selectedScene+1));commit(false);renderSceneGrid();toast('SCENE S'+(selectedScene+1)+' SAVED');};$('btn-scene-clear').onclick=()=>{APP.state.scenes[selectedScene]=null;commit(false);renderSceneGrid();};
  $('pat-menu').addEventListener('click',e=>{const action=e.target.dataset.patAction,i=_patMenuTarget;if(i<0||!action)return;if(action==='copy'){_patternClipboard=clonePattern(APP.state.patterns[i]);toast('COPIED P'+(i+1));}if(action==='paste'&&_patternClipboard){APP.state.patterns[i]=clonePattern(_patternClipboard);commit();}if(action==='duplicate'){APP.state.patterns[i]=clonePattern(APP.state.patterns[APP.state.currentPattern]);APP.state.patternNames[i]=(APP.state.patternNames[APP.state.currentPattern]+' *').slice(0,24);commit();}if(action==='clear'){APP.state.patterns[i]=createEmptyPattern();APP.state.patternNames[i]='';commit();}if(action==='rename'){const input=document.querySelectorAll('.pat-name-input')[i];input?.focus();input?.select();}hidePatternMenu();});document.addEventListener('pointerdown',e=>{if(!e.target.closest('#pat-menu')&&!$('pat-menu').hidden)hidePatternMenu();});
  document.addEventListener('keydown',handleKeyboard);wireStepPointers();
  const helpKeys=[['Enter','Play / stop'],['Space','Toggle + advance in STEP; play/stop otherwise'],['Z S X D C V G B H N J M','Chromatic note entry'],['Q / W / T','Accent / slide / tie'],['Shift+G','Cycle gate length'],['Shift+C','Clone previous step'],['E / R / P','Rest / ratchet / probability'],['[ / ]','Pitch octave down / up'],['Ctrl/Cmd Z / Y','Undo / redo'],['Ctrl/Cmd C / V','Copy / paste pattern'],['Ctrl/Cmd G','Auto-composer toggle'],['?','Open help'],['Escape','Release Beat Grid / close dialogs']];for(const[key,desc]of helpKeys){const row=document.createElement('div');row.className='help-row';row.append(textNode('span',key,'hkey'),textNode('span',desc));$('help-keys').append(row);}
}
let recordingBusy=false;
async function toggleRecording(){if(recordingBusy)return;recordingBusy=true;try{if(APP.runtime.rec.active){APP.runtime.rec.active=false;$('export-status').textContent='finishing stems';await engine.stopRecording();for(const k of ['master','bass','drum','fx'])$('btn-dl-'+k).disabled=!engine.recorded[k]?.size;$('export-status').textContent='recording ready';toast('ALL FOUR RECORDERS FINALIZED');}else{await ensureAudio();await engine.startRecording();APP.runtime.rec.active=true;$('export-status').textContent='recording';toast('RECORDING MASTER + STEMS');}$('btn-rec').classList.toggle('active',APP.runtime.rec.active);$('btn-rec2').classList.toggle('active',APP.runtime.rec.active);}finally{recordingBusy=false;}}
function downloadStem(kind){const blob=engine.recorded[kind];if(!blob)return;const ext=blob.type.includes('wav')?'wav':blob.type.includes('ogg')?'ogg':blob.type.includes('mp4')?'m4a':'webm';downloadBlob(blob,'ACID-X_'+kind.toUpperCase()+'_'+new Date().toISOString().replace(/[:.]/g,'-')+'.'+ext);}
function wireRecording(){$('btn-rec').onclick=run(toggleRecording);$('btn-rec2').onclick=run(toggleRecording);for(const k of ['master','bass','drum','fx'])$('btn-dl-'+k).onclick=()=>downloadStem(k);if(!window.MediaRecorder){$('btn-rec').disabled=true;$('btn-rec2').disabled=true;$('export-status').textContent='MediaRecorder unavailable';}}
let lastFrame=0,lastUiPattern=-1,scopeData=null,specData=null,lastSection=null;
function paintPlayhead(event){if(typeof momentTick==='function')momentTick(event);APP.runtime.uiStep=event.step;APP.runtime.uiTick=event.tick;$('lcd-bar').textContent=String(Math.floor(event.tick/16)+1);document.querySelectorAll('.beat-dot').forEach((d,i)=>d.classList.toggle('active',i===Math.floor(event.tick%16/4)));
  if(APP.runtime.mode==='jam'){
    if(lastUiPattern!==event.pattern){lastUiPattern=event.pattern;renderPatternBank();renderChainReadout();renderSequencerGrid();}
    document.querySelectorAll('.step-btn').forEach(b=>b.classList.toggle('is-playing',Number(b.dataset.idx)===(event.indices[b.dataset.track]??event.step)));seqPlayingBar(event.step);dmoTick();
  }
  if(event.pos){const p=event.pos;APP.runtime.song.position=p;const remain=p.section.bars-p.bar;$('song-now').textContent=p.section.name+' / BAR '+(p.bar+1)+' OF '+p.section.bars;const next=APP.state.song.sections[p.index+1];$('song-next').textContent=(next?'NEXT: '+next.name:'END OF SONG')+' · '+remain+' BAR'+(remain===1?'':'S')+' REMAINING';document.querySelectorAll('.section-card').forEach(c=>c.classList.toggle('playing',c.dataset.sectionId===p.section.id));if(lastSection!==p.section.id){lastSection=p.section.id;renderKickBanks();}}
}
function drawScopes(){const n=engine.nodes;if(!n.analyser)return;scopeData??=new Float32Array(n.analyser.fftSize);specData??=new Uint8Array(n.spectrum.frequencyBinCount);n.analyser.getFloatTimeDomainData(scopeData);n.spectrum.getByteFrequencyData(specData);let sum=0,peak=0;for(const v of scopeData){sum+=v*v;peak=Math.max(peak,Math.abs(v));}const tel=APP.runtime.telemetry,rms=Math.sqrt(sum/scopeData.length);tel.surprise=Math.max(0,rms-tel.rms);tel.rms=rms;tel.peak=peak;tel.tension=tel.tension*.98+rms*.02;
  for(const[id,val]of [['rms',tel.rms*300],['peak',tel.peak*100],['tension',tel.tension*300],['surprise',tel.surprise*1500]]){const w=Math.round(clamp(val,0,100))+'%',m=$('meter-'+id);if(m&&m.style.width!==w)m.style.width=w;}{const dm=$('director-mood'),tx=APP.runtime.director.enabled?APP.runtime.director.mood:'monitor only';if(dm&&dm.textContent!==tx)dm.textContent=tx;}
  for(const [id,data,spectrum]of [['oscilloscope',scopeData,false],['spectrum-canvas',specData,true]]){const cv=$(id),w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)continue;if(cv.width!==w)cv.width=w;if(cv.height!==h)cv.height=h;const g=cv.getContext('2d');g.fillStyle='#040404';g.fillRect(0,0,w,h);if(spectrum){g.fillStyle='#00a8bc';const bw=w/data.length;for(let i=0;i<data.length;i++)g.fillRect(i*bw,h-data[i]/255*h,Math.max(1,bw-1),data[i]/255*h);}else{g.strokeStyle='#b8ff00';g.beginPath();for(let i=0;i<data.length;i++){const x=i/data.length*w,y=h/2-data[i]*h*.45;if(i===0)g.moveTo(x,y);else g.lineTo(x,y);}g.stroke();}}
}
function uiFlushLoop(frame){requestAnimationFrame(uiFlushLoop);const ctx=engine.ctx;if(ctx&&APP.runtime.isPlaying){let event=null;const heard=ctx.currentTime-Math.min(.5,ctx.outputLatency||ctx.baseLatency||0);while(APP.runtime.uiq.length&&APP.runtime.uiq[0].time<=heard)event=APP.runtime.uiq.shift();if(event)paintPlayhead(event);if(APP.runtime.sched.endAt!==null&&ctx.currentTime>=APP.runtime.sched.endAt){stopTransport();toast('SONG COMPLETE');}}
  if(frame-lastFrame<50)return;lastFrame=frame;if(typeof drawFilterView==='function')drawFilterView();if(typeof dockMotionTick==='function')dockMotionTick();if(typeof tbTick==='function')tbTick();if(typeof spaceTick==='function')spaceTick();if(ctx){drawScopes();if(engine.deck.buffer)$('ph-deck').style.left=engine.deckPosition()/engine.deck.buffer.duration*100+'%';if(GRID.active&&GRID.length){const idx=Math.floor((ctx.currentTime*ctx.sampleRate-GRID.start+GRID.phase)%GRID.length/GRID.length*($('grid-cells')?.children.length||4));document.querySelectorAll('.grid-cell').forEach((b,i)=>b.classList.toggle('playing',i===idx));}else document.querySelectorAll('.grid-cell.playing').forEach(b=>b.classList.remove('playing'));}if(PR.active)prDraw();
}
function initTooltips(){const tip=$('x-tooltip');let timer;document.addEventListener('pointerover',e=>{if(e.pointerType==='touch')return;const el=e.target.closest('[title]');if(!el||!el.title)return;clearTimeout(timer);timer=setTimeout(()=>{tip.textContent=el.title;tip.hidden=false;const r=el.getBoundingClientRect();tip.style.left=Math.max(5,Math.min(r.left,innerWidth-275))+'px';tip.style.top=Math.max(8,Math.min(r.bottom+7,innerHeight-95))+'px';},650);});const hide=()=>{clearTimeout(timer);tip.hidden=true;};document.addEventListener('pointerout',hide);document.addEventListener('pointerdown',hide);}
/* TRACE UI-UPGRADE-01: layout hooks for the interface pass. Moves and wraps existing elements only; every control
 * keeps its id, listener and behaviour, so saving, MIDI, undo and the engine are untouched.
 * - Tempo: − / + beside the BPM (hold = repeat), the same setBpm the PERFORM screen uses.
 * - TB mode: wrapped into a sound column (moments, knobs) and a sequence column (modes, strips, keyboard).
 * - Dock / note editor: body.dock-open / ned-open drive the side panel on wide screens; the grid re-measures
 *   (one bar or both) whenever the space beside it changes. */
'use strict';
const UIX={open:null};
function uiHoldRepeat(el,fn){
  let t=0,iv=0;const stop=()=>{clearTimeout(t);clearInterval(iv);t=iv=0;};
  el.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button!==0)return;e.preventDefault();stop();fn();t=setTimeout(()=>{iv=setInterval(fn,70);},380);});
  for(const ev of ['pointerup','pointercancel','pointerleave','lostpointercapture'])el.addEventListener(ev,stop);
  el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();fn();}});
  window.addEventListener('blur',stop);
}
function uiRelayout(){
  cancelAnimationFrame(uiRelayout.raf);
  uiRelayout.raf=requestAnimationFrame(()=>{
    try{if(typeof seqvApply==='function')seqvApply();if(typeof PR==='object'&&PR.active&&typeof prDraw==='function')prDraw();}catch(e){console.warn(e);}
    const h=document.querySelector('header.header');if(h){const hh=h.getBoundingClientRect().height;document.documentElement.style.setProperty('--hdr-h',hh+'px');if(typeof TB==='object'&&TB.open)document.documentElement.style.setProperty('--tb-top',hh+'px');}
  });
}
function uiUpgrade(){
  if(UIX.done)return;UIX.done=true;document.body.classList.add('ui-x');
  // tempo: − BPM + (hold repeats)
  const bpm=$('lcd-bpm');
  if(bpm&&!bpm.closest('.ui-tempo')){
    const g=document.createElement('div');g.className='ui-tempo';g.setAttribute('role','group');g.setAttribute('aria-label','Tempo');
    const mk=(txt,d,label)=>{const b=document.createElement('button');b.type='button';b.className='btn ui-nudge';b.textContent=txt;b.setAttribute('aria-label',label);b.title=label+' · hold to keep going';uiHoldRepeat(b,()=>setBpm(APP.state.bpm+d));return b;};
    bpm.before(g);g.append(mk('−',-1,'Tempo down'),bpm,mk('+',1,'Tempo up'),textNode('span','BPM','ui-tempo-lab'));
  }
  // TB mode: sound column + sequence column
  const tb=$('tb-mode');
  if(tb&&!tb.querySelector('.tb-col')){
    const top=tb.querySelector('.tb-top'),home=tb.querySelector('.tb-home'),knobs=tb.querySelector('.tb-knobs');
    const a=document.createElement('div');a.className='tb-col tb-col-a';
    const b=document.createElement('div');b.className='tb-col tb-col-b';
    const sec=(t,cls)=>textNode('div',t,'tb-sec '+(cls||''));
    if(home)a.append(sec('Moments','sec-home'),home);
    if(knobs)a.append(sec('Sound','sec-knobs'),knobs);
    b.append(sec('Sequence','sec-seq'));
    for(const el of [...tb.children])if(el!==top&&el!==a&&el!==b)b.append(el);
    tb.append(a,b);
    const res=$('tb-result'),pit=$('tb-pitches');
    if(res)res.before(textNode('div','Steps · tap one to edit its time','tb-lab tb-lab-steps'));
    if(pit)pit.before(textNode('div','Notes in order','tb-lab tb-lab-notes'));
  }
  // dock + note editor -> side panel state on wide screens
  if(typeof syncDock==='function'){
    const base=syncDock;
    syncDock=function(){base();const open=!!DOCK.tab;document.body.classList.toggle('dock-open',open);if(open!==UIX.open){UIX.open=open;uiRelayout();}};
  }
  if(typeof nedShow==='function'){const s=nedShow,h=nedHide;nedShow=function(){s();uiRelayout();};nedHide=function(){h();uiRelayout();};}
  const hdr=document.querySelector('header.header');
  if(hdr&&window.ResizeObserver)new ResizeObserver(uiRelayout).observe(hdr);
  addEventListener('resize',uiRelayout);
  syncDock();uiRelayout();
}
async function boot(){
  try{
    await loadState();wireSong();buildEngineUI();wireGenerators();setupFaders();renderPresetList();renderPianoRoll();renderMuteButtons();wireGeneralUI();wireBeatGrid();wireKickBanks();wireMacros();installQuickFx();installXYPad();wireSamplesAndDeck();wireMIDI();wireRecording();initCollapsibleModules();refreshUI();initTooltips();wireDirectUI();wireTouchUI();wireEnhance();wireStab();wireVocal();wireFilterView();wireSoundUps();buildDock();wireSimple();buildTB();wireSpace();wireSynTarget();wireJamBar();wirePerform();wireMidiPlug();fxWireOnePlace();wireMomentsHelp();renderSequencerGrid();pushHistory();homeBoot();setView('jam',true);uiUpgrade();schedGuardInstall();requestAnimationFrame(uiFlushLoop);
    status('Ready');document.body.dataset.ready='true';
    window.ACID_X={version:'7.0.0',APP,engine,core:C,captureClip,startTransport,stopTransport,fireBeatGrid,releaseGrid,exportProjectJSON,importProjectJSON,saveState,loadPreset,demoSong,assignLoopToSection,addDirectSection};
  }catch(error){reportError(error);document.body.dataset.ready='error';}
}
window.addEventListener('error',e=>{if(e.error)reportError(e.error);});window.addEventListener('unhandledrejection',e=>reportError(e.reason));window.addEventListener('pagehide',()=>{if(APP.runtime.isPlaying)stopTransport();engine.stopDeck();run(saveState)();});
window.addEventListener('load',()=>run(boot)());

