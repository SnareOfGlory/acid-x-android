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
