/* NOTE (build 34): this file mirrors what ships in web/acidx.html. The kicks live in tools/kick_forge.js; CLASSIC and the
 * sample-matched snares and claps (909, 808, BREAK, CRUSH, BIG ...) play through acidSCHit. Here: RIM, SNAP and the hats. */
/* TRACE DRUM-MODELS-01: several sounds per drum lane. Each model is its own synthesis recipe (its own layers,
 * envelopes and saturation), not one sound retuned. CLASSIC is the original voice, unchanged. Every model answers the
 * lane's own knobs (TUNE / DECAY / TONE / PUNCH / SNAP ...) and PITCH, and drifts a little per hit like CLASSIC does.
 * Kicks stay low and heavy: no high-pitched kicks, no slow "rubber band" sweeps (every pitch drop is done in < 50 ms). */
globalThis.ACID_DRUM_MODELS={
  kick:[
    {id:'classic',name:'CLASSIC',grp:'CLUB',desc:'Sub and punch, the ACID-X kick'},
    {id:'dnbpunch',name:'DNB PUNCH',grp:'CLUB',desc:'High, short, hard-clipped knock'},
    {id:'dnbheavy',name:'DNB HEAVY',grp:'DNB',desc:'Low, thick, saturated body',hide:1},
    {id:'roller',name:'ROLLER',grp:'DNB',desc:'Long rolling weight, thick and dry',hide:1},
    {id:'neuro',name:'NEURO',grp:'DNB',desc:'Folded, metallic knock',hide:1},
    {id:'909',name:'909',grp:'CLUB',desc:'Punchy, with a long audible pitch sweep'},
    {id:'808',name:'808',grp:'CLUB',desc:'Long deep boom'},
    {id:'deep',name:'DEEP',grp:'CLUB',desc:'Soft and low, roomy',hide:1},
    {id:'house',name:'HOUSE',grp:'CLUB',desc:'Tight, warm, small room',hide:1},
    {id:'techno',name:'TECHNO',grp:'CLUB',desc:'Tight kick with a rumble tail'},
    {id:'industrial',name:'INDUSTRIAL',grp:'HARD',desc:'Distorted noise attack, long drop into the sub, cut at the beat'},
    {id:'hardpunch',name:'HARD PUNCH',grp:'CLUB',desc:'Hard driven knock over a heavy sub'},
    {id:'hardtechno',name:'HARD TECHNO',grp:'HARD',desc:'Held square-driven tone for the beat, hard techno'},
    {id:'rumble',name:'RUMBLE',grp:'HARD',desc:'Click on top, dark held body, then its rumble rolls on'},
    {id:'harder',name:'HARDER',grp:'HARD',desc:'Bright punch into a driven tail, cut at the beat'},
    {id:'hardstyle',name:'HARDSTYLE',grp:'HARD',desc:'Screeching, driven kick, then its own reverse bass on the offbeat: kick, bass, kick, bass'},
    {id:'rawstyle',name:'RAWSTYLE',grp:'HARD',desc:'Screech punch, then a long driven tail (F#)'},
    {id:'rawscreech',name:'RAW SCREECH',grp:'HARD',desc:'Higher, brighter screech punch, long driven tail (F#)',hide:1},
    {id:'fakedrop',name:'FAKEDROP',grp:'HARD',desc:'Rawstyle punch, bright square tail (G)',hide:1},
    {id:'gabber',name:'GABBER',grp:'HARD',desc:'Fuzzy, dark overdriven 909',hide:1},
    {id:'hardcore',name:'HARDCORE',grp:'HARD',desc:'Short, high, fast distorted kick',hide:1}],
  snare:[   // SC-RESYNTH-01 (build 42): the four resynthesized from his TKNVLT snares first; the old voices hidden (songs using them still play them)
    {id:'punch',name:'PUNCH',grp:'HARD TECHNO',desc:'Dark, low thump, short'},
    {id:'slam',name:'SLAM',grp:'HARD TECHNO',desc:'Clipped, thick body, noise held then cut'},
    {id:'hard',name:'HARD',grp:'HARD TECHNO',desc:'Crack, short body, bright held noise'},
    {id:'thud',name:'THUD',grp:'HARD TECHNO',desc:'Low knock, dark and short'},
    {id:'rim',name:'RIM',grp:'OTHER',desc:'Rimshot click'},
    {id:'classic',name:'CLASSIC',desc:'Two heads, wires and crack',hide:1},
    {id:'909',name:'909',desc:'Bright noise over two tones',hide:1},
    {id:'808',name:'808',desc:'Tonal body, short snap',hide:1},
    {id:'break',name:'BREAK',desc:'Fat break snare',hide:1},
    {id:'crush',name:'CRUSH',desc:'Lo-fi crushed snare',hide:1}],
  hat:[
    {id:'classic',name:'CLASSIC',desc:'Six-tone metal'},
    {id:'909',name:'909',desc:'Crisp, bright sizzle'},
    {id:'tick',name:'TICK',desc:'Tight noise tick'},
    {id:'ring',name:'RING',desc:'Clangy ring-mod metal'},
    {id:'shaker',name:'SHAKER',desc:'Soft shaker'}],
  clap:[   // SC-RESYNTH-01: the four resynthesized from his TKNVLT claps first; the old voices hidden
    {id:'tight',name:'TIGHT',grp:'HARD TECHNO',desc:'Quick hands, short'},
    {id:'rave',name:'RAVE',grp:'HARD TECHNO',desc:'Dense buzzing mids, cut short'},
    {id:'hands',name:'HANDS',grp:'HARD TECHNO',desc:'Four clear hands, natural tail'},
    {id:'slap',name:'SLAP',grp:'HARD TECHNO',desc:'Wide, dense, cut short'},
    {id:'snap',name:'SNAP',grp:'OTHER',desc:'Finger snap'},
    {id:'classic',name:'CLASSIC',desc:'Four hands and a short room',hide:1},
    {id:'909',name:'909',desc:'Wide clap with a tail',hide:1},
    {id:'808',name:'808',desc:'Tight, pinched clap',hide:1},
    {id:'big',name:'BIG',desc:'Layered rave clap',hide:1}]
};
globalThis.acidDrumModel=(type,p)=>{const L=globalThis.ACID_DRUM_MODELS[type];let id=p?.[type]?.model;if(type==='kick'&&globalThis.ACID_KICK_FORGE?.OLD[id])id=ACID_KICK_FORGE.OLD[id];return L&&L.some(m=>m.id===id)?id:'classic';};
/* Synthesizes one hit of a non-CLASSIC model into `bus`. Returns the time the hit has fully ended. */
globalThis.acidDrumModelHit=function(X){
  const {ctx,type,MD,time,step,p,patch,out,bus,get,accent:A,PR,HV,rnd,shp,nz,track,keep,curves}=X;
  const SR=ctx.sampleRate,cap=f=>Math.min(SR*.44,f);
  const osc=(w,f)=>{const o=ctx.createOscillator();o.type=w;o.frequency.setValueAtTime(f,time);return o;};
  const biq=(t,f,q)=>{const b=ctx.createBiquadFilter();b.type=t;b.frequency.value=f;b.Q.value=q;keep.push(b);return b;};
  const gain=v=>{const g=ctx.createGain();g.gain.value=v;keep.push(g);return g;};
  // attack-then-exponential envelope on a gain param: 0 → a over att, held until t+hold, then decays with time constant tau
  const ad=(g,t,a,att,tau,hold=0)=>{g.setValueAtTime(0,t);g.linearRampToValueAtTime(a,t+att);if(hold>0)g.setValueAtTime(a,t+att+hold);g.setTargetAtTime(0,t+att+hold,tau);return t+att+hold+tau*7;};
  const vca=(src,a,att,tau,hold=0,t=time)=>{const g=ctx.createGain();keep.push(g);const e=ad(g.gain,t,a,att,tau,hold);src.connect(g);return [g,e];};
  let end=time+.3;
  if(type==='snare'){
    // HA: harder hits shift the balance toward the click (the lane output already rises with velocity^1.3)
    const sn=get('snap',p.snare.snap),tone=get('tone',p.snare.tone),dk=2**((get('decay',50)-50)/40),HA=1.15-.3*HV;
    const lvl=gain(.9*1.95*rnd(.03)),pre=shp(2.5);bus.connect(pre);pre.connect(lvl);lvl.connect(out);
    const noise=(chain,l,att,tau,t=time)=>{const n=nz(t,att+tau*7+.01);let x=n;for(const b of chain){x.connect(b);x=b;}const [g,ge]=vca(x,l,att,tau,0,t);g.connect(bus);track(n,g);return ge;};
    // SC-FORGE: CLASSIC, 909, 808, BREAK, CRUSH and the rest play through acidSCHit (matched to his samples); only RIM is made here
    if(MD==='rim'){
      const r=PR*(.8+tone*.004),hp=biq('highpass',300,.7);hp.connect(bus);let e=time;
      for(const [f,a,tau] of [[455,.7,.007],[1667,.5,.005]]){const o=osc('sine',f*r),[g,ge]=vca(o,a*A*HA,.0004,tau*dk);g.connect(hp);o.start(time);o.stop(ge);track(o,g);e=Math.max(e,ge);}
      const e2=noise([biq('highpass',cap(5000*PR),.6)],sn/100*.5*A,.0003,.0015);end=Math.max(e,e2)+.02;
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
      for(const f of [3420,4970,7310]){const o=osc('square',f*rate*rnd(.003));o.connect(mix);o.start(time);o.stop(stopT);track(o);}   // HAT-909-02: was 3400/5100/6800, an exact 2:3:4 (a 1.7 kHz chord)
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
    const dec=get('decay',p.clap.decay),tone=get('tone',p.clap.tone);
    const lvl=gain(2.1*.89*rnd(.04)),glue=shp(1.5);bus.connect(glue);glue.connect(lvl);lvl.connect(out);
    // SC-FORGE: CLASSIC, 909, 808, BIG and the rest play through acidSCHit; only SNAP is made here
    if(MD==='snap'){
      const n=nz(time,.05),b=biq('bandpass',cap(2300*PR*(.8+tone*.004)),2.2),[g,e]=vca(b,.9*A,.0006,.005+dec*.00008);n.connect(b);g.connect(bus);track(n,g);
      const o=osc('sine',1900*PR),[og,oe]=vca(o,.35*A,.0003,.004);o.frequency.exponentialRampToValueAtTime(1100*PR,time+.006);og.connect(bus);o.start(time);o.stop(oe);track(o,og);
      end=Math.max(e,oe)+.02;
    }
  }
  return end;
};
