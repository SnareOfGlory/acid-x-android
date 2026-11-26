/* TRACE DRUM-MODELS-01: several sounds per drum lane. Each model is its own synthesis recipe (its own layers,
 * envelopes and saturation), not one sound retuned. CLASSIC is the original voice, unchanged. Every model answers the
 * lane's own knobs (TUNE / DECAY / TONE / PUNCH / SNAP ...) and PITCH, and drifts a little per hit like CLASSIC does.
 * Kicks stay low and heavy: no high-pitched kicks, no slow "rubber band" sweeps (every pitch drop is done in < 50 ms). */
globalThis.ACID_DRUM_MODELS={
  kick:[
    {id:'classic',name:'CLASSIC',desc:'Sub, punch and beater snap'},
    {id:'909',name:'909',desc:'Short, round and punchy'},
    {id:'808',name:'808',desc:'Long deep boom'},
    {id:'dist',name:'DIST',desc:'Driven rave kick'},
    {id:'rumble',name:'RUMBLE',desc:'Tight kick with a techno rumble tail'},
    {id:'hard',name:'HARD',desc:'Hard knock over a heavy sub'}],
  snare:[
    {id:'classic',name:'CLASSIC',desc:'Two heads, wires and crack'},
    {id:'909',name:'909',desc:'Bright noise over two tones'},
    {id:'808',name:'808',desc:'Tonal body, short snap'},
    {id:'rim',name:'RIM',desc:'Rimshot click'},
    {id:'break',name:'BREAK',desc:'Fat break snare'},
    {id:'crush',name:'CRUSH',desc:'Lo-fi crushed snare'}],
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
    {id:'big',name:'BIG',desc:'Layered rave clap'}]
};
globalThis.acidDrumModel=(type,p)=>{const L=globalThis.ACID_DRUM_MODELS[type],id=p?.[type]?.model;return L&&L.some(m=>m.id===id)?id:'classic';};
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
  const stair=n=>{n=Math.max(3,Math.round(n));const key='q'+n;let c=curves.get(key);if(!c){c=new Float32Array(4096);for(let i=0;i<4096;i++){const x=i/4095*2-1;c[i]=Math.round(x*n)/n;}curves.set(key,c);}const ws=ctx.createWaveShaper();ws.curve=c;ws.oversample='none';keep.push(ws);return ws;};
  let end=time+.3;
  if(type==='kick'){
    const k=patch||p.kick,tune=get('tune',k.tune),dec=get('decay',k.decay),punch=get('punch',k.punch),trans=get('trans',k.trans),tone=get('tone',k.tone),drv=patch?patch.drive:40;
    const base=28*2**(tune*.025)*PR*rnd(.002)*(step.a?1.03:1),len=step.len>1?Math.min(step.len,4):1,H=.4+.6*HV;
    const G={'909':1.71,'808':1.06,dist:.89,rumble:.92,hard:1.0}[MD]||1;
    const hp=biq('highpass',patch?Math.max(18,patch.hp):24,.7),lvl=gain((patch?patch.gain:1)*.9*G*rnd(.02));bus.connect(hp);hp.connect(lvl);lvl.connect(out);
    const snap=(l,fc,tau)=>{if(l<.02)return;const n=nz(time,.02),bp=biq('bandpass',fc*rnd(.05),.9),[g]=vca(bp,l,.0004,tau);n.connect(bp);g.connect(bus);track(n,g);};
    if(MD==='909'){
      const L=(.04+dec*.0016)*len,o=osc('sine',base*3.4),s=shp(1.8+punch*.02),lp=biq('lowpass',380+tone*28,.5);
      o.frequency.exponentialRampToValueAtTime(base*1.3,time+.015);o.frequency.exponentialRampToValueAtTime(base,time+.045);
      const [g,e]=vca(o,A,.0012,L,.009);g.connect(s);s.connect(lp);lp.connect(bus);o.start(time);o.stop(e);track(o,g);
      snap(trans/100*A*(.3+.7*HV)*.6,3800+tone*20,.0015);end=e+.02;
    }else if(MD==='808'){
      const L=(.05+dec*.004)*len,o=osc('sine',base*1.7),s=shp(1.15+punch*.012);
      o.frequency.exponentialRampToValueAtTime(base,time+.014);o.frequency.exponentialRampToValueAtTime(base*.985,time+.03+L*3);
      const [g,e]=vca(o,.95*A,.0015,L,.012);g.connect(s);s.connect(bus);o.start(time);o.stop(e);track(o,g);
      if(tone>5){const o2=osc('sine',base*2),[g2,e2]=vca(o2,tone/100*.22*A,.002,.04);g2.connect(bus);o2.start(time);o2.stop(e2);track(o2,g2);}
      if(trans>20){const o3=osc('sine',900),[g3,e3]=vca(o3,(trans-20)/80*.18*A*H,.0003,.0012);o3.frequency.exponentialRampToValueAtTime(300,time+.004);g3.connect(bus);o3.start(time);o3.stop(e3);track(o3,g3);}
      end=e+.02;
    }else if(MD==='dist'){
      const L=(.035+dec*.0018)*len,o=osc('sine',base*4),kk=4+punch*.07+drv*.03,s=shp(kk,'2x'),post=gain(kk*.5),lp=biq('lowpass',700+tone*55,.8);
      o.frequency.exponentialRampToValueAtTime(base*1.3,time+.014);o.frequency.exponentialRampToValueAtTime(base,time+.05);
      const [g,e]=vca(o,A,.001,L,.02);g.connect(s);s.connect(post);post.connect(lp);lp.connect(bus);o.start(time);o.stop(e);track(o,g);
      snap(trans/100*A*.5*H,3000+tone*25,.002);end=e+.02;
    }else if(MD==='rumble'){
      // the kick: tight and punchy, so the rumble has room behind it
      const L=(.045+punch*.0006),o=osc('sine',base*3),s=shp(1.6);
      o.frequency.exponentialRampToValueAtTime(base*1.2,time+.015);o.frequency.exponentialRampToValueAtTime(base,time+.04);
      const [g,e]=vca(o,A,.0012,L,.012);g.connect(s);s.connect(bus);o.start(time);o.stop(e);track(o,g);
      // the rumble: a low beating drone plus resonant low noise, swelling in after the hit, driven and kept under ~350 Hz
      const RL=(.08+dec*.004)*len,mix=gain(1),r1=osc('sine',base*.98),r2=osc('sine',base*1.02),r2g=gain(.6),rn=nz(time,.05+RL*7),rlp=biq('lowpass',base*2.2,6),rng=gain(1.4);
      r1.connect(mix);r2.connect(r2g);r2g.connect(mix);rn.connect(rlp);rlp.connect(rng);rng.connect(mix);
      const rg=ctx.createGain();keep.push(rg);rg.gain.setValueAtTime(0,time);rg.gain.linearRampToValueAtTime(.55*A,time+.05);rg.gain.setTargetAtTime(0,time+.05,RL);
      const rs=shp(3),rpost=gain(1.6),rlp2=biq('lowpass',90+tone*2.6,.7);mix.connect(rg);rg.connect(rs);rs.connect(rpost);rpost.connect(rlp2);rlp2.connect(bus);
      const re=time+.05+RL*7;for(const x of [r1,r2]){x.start(time);x.stop(re);track(x);}track(rn);
      snap(trans/100*A*.45*H,3400+tone*20,.0018);end=Math.max(e,re)+.02;
    }else{ // hard
      const L=(.06+dec*.0024)*len,o=osc('sine',base*1.4),s=shp(1.4);o.frequency.exponentialRampToValueAtTime(base,time+.01);
      const [g,e]=vca(o,.85*A,.0012,L,.025);g.connect(s);s.connect(bus);o.start(time);o.stop(e);track(o,g);
      const kn=osc('sine',base*5),ks=shp(2.5+drv*.04),klp=biq('lowpass',600+tone*30,.7);kn.frequency.exponentialRampToValueAtTime(base*2.4,time+.008);
      const [kg,ke]=vca(kn,(.5+punch*.006)*A*H,.0008,.018+punch*.0002);kg.connect(ks);ks.connect(klp);klp.connect(bus);kn.start(time);kn.stop(ke);track(kn,kg);
      snap(trans/100*A*.6*H,3500+tone*20,.002);end=Math.max(e,ke)+.02;
    }
  }else if(type==='snare'){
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
