"""Adds the rave chain to web/acidx.html: drive in front of the 303 echo (both TB lines), echo feedback up to
self-oscillation, a larger darker reverb that ducks under the kick, and one glue compressor over the whole mix.
New settings (params.fx): rave, fb, size, glue — faders in SEND FX, knobs in ACID-X N's menu."""
import os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = os.path.join(ROOT, 'web', 'acidx.html')
s = open(P, encoding='utf-8').read()
if 'TRACE RAVE-01' in s: sys.exit('already patched')
def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:80])
    s = s.replace(old, new)

# defaults (old projects get these too: cleanParams fills missing fx numbers from the defaults)
rep("fx:{delay:0,verb:0,vol:70}", "fx:{delay:0,verb:0,vol:70,rave:35,fb:50,size:50,glue:35}")
rep("fx:[['delay','DLY'],['verb','VRB'],['vol','MSTR']]", "fx:[['delay','DLY'],['verb','VRB'],['vol','MSTR'],['rave','RAVE'],['fb','FDBK'],['size','SIZE'],['glue','GLUE']]")
# TB 2 gets the same drive stage as TB 1, in front of its kick duck (and so in front of its echo / space sends)
rep("c.crOut.connect(n.duck2);", "n.dist2=ctx.createWaveShaper();n.dist2.oversample='2x';c.crOut.connect(n.dist2);n.dist2.connect(n.duck2);")
# reverb: larger and darker, and its return ducks under the kick
rep("n.reverb.buffer=this.generateImpulseResponse(2);", "n.reverb.buffer=this.raveIR(this.getState().params.fx.size??50);this._irSize=this.getState().params.fx.size??50;")
rep("n.reverb.connect(n.master);", "n.verbDuck=gain(1);n.reverb.connect(n.verbDuck);n.verbDuck.connect(n.master);")
# glue: one compressor over the whole mix, before the master tone stage and the limiter
rep("n.master.connect(n.masterHPF);", "n.glue=ctx.createDynamicsCompressor();n.glue.threshold.value=0;n.glue.knee.value=6;n.glue.ratio.value=2.5;n.glue.attack.value=.012;n.glue.release.value=.2;n.glueOut=gain(1);n.master.connect(n.glue);n.glue.connect(n.glueOut);n.glueOut.connect(n.masterHPF);")
rep("n.limiter=lim;", "n.limiter=lim;{const gl=zl(false,.5);copy(n.glue,gl);n.master.disconnect(n.glue);n.glue.disconnect();n.master.connect(gl);gl.connect(n.glueOut);n.glue=gl;}")
# settings → sound
rep("n.dist.curve=null;", "this.applyRave(t,p);")
rep("fb=.3,", "fb=.15+(p.fx.fb??18)/100*.85,")
rep("const g=this.nodes.bassDuck.gain;hold(g,time);", "if(this.nodes.verbDuck&&!this._d2){const v=this.nodes.verbDuck.gain;hold(v,time);v.setValueAtTime(.42,time);v.setTargetAtTime(1,time+.02,.12);}const g=this.nodes.bassDuck.gain;hold(g,time);")
methods = r"""
    /* TRACE RAVE-01: the rave chain. RAVE drives both TB lines (2x oversampled tanh, level-matched) in front of their echo and
     * space sends, so the echoes and the reverb are fed the driven sound. FDBK takes the dotted-8th echo from a few repeats
     * to self-oscillation (the dub loop filters and saturates it). SIZE sets a darker reverb from 1.6 s to 6 s (the tail
     * loses its top as it fades). GLUE is one compressor over the whole mix, level-matched (RAVE: unity small-signal tanh(kx)/k with make-up k^(0.42(1-e^(-(k-1)/4.5))); GLUE: -1.8 dB x (1-e^(-glue/30)), both measured with desktop/headless). */
    raveCurve(v){v=Math.round(Math.max(0,Math.min(100,v)));const c=(this._rc||(this._rc=new Map()));let r=c.get(v);if(r)return r;
      const k=1+v*.07,g=Math.pow(k,.42*(1-Math.exp(-(k-1)/4.5))-1);r=new Float32Array(4096);for(let i=0;i<4096;i++){const x=i/4095*2-1;r[i]=g*Math.tanh(k*x);}c.set(v,r);return r;}
    raveIR(size){const ctx=this.ctx,sr=ctx.sampleRate,sec=1.6+Math.max(0,Math.min(100,size))*.044,len=Math.floor(sr*sec),pre=Math.floor(sr*.01),buf=ctx.createBuffer(2,len,sr);
      for(let ch=0;ch<2;ch++){const a=buf.getChannelData(ch),rng=C.seededRandom(87912+ch*7919);let y=0;
        for(let i=pre;i<len;i++){const u=(i-pre)/(len-pre),fc=9000*Math.pow(1200/9000,u),c=1-Math.exp(-2*Math.PI*fc/sr);y+=c*((rng()*2-1)-y);a[i]=y*Math.exp(-6.9*u);}}
      return buf;}
    applyRave(t,p){const n=this.nodes;if(!n.dist)return;const v=p.fx.rave??0;
      if(this._raveV!==v){this._raveV=v;const c=v>0?this.raveCurve(v):null;n.dist.curve=c;if(n.dist2)n.dist2.curve=c;}
      const gl=p.fx.glue??0;if(n.glue){ramp(n.glue.threshold,t,-1-gl*.16,.05);ramp(n.glue.ratio,t,2.5,.05);ramp(n.glue.knee,t,6,.05);ramp(n.glue.attack,t,.012,.05);ramp(n.glue.release,t,.2,.05);}
      if(n.glueOut)ramp(n.glueOut.gain,t,Math.pow(10,-1.8*(1-Math.exp(-gl/30))/20),.05);
      const sz=p.fx.size??50;if(n.reverb&&this._irSize!==sz){clearTimeout(this._irT);this._irT=setTimeout(()=>{if(!this.ctx)return;this._irSize=sz;n.reverb.buffer=this.raveIR(sz);},250);}}
    applySound(){"""
rep("    applySound(){", methods) if "    applySound(){" in s else rep("applySound(){", methods.replace("    applySound(){", "applySound(){"))
open(P, 'w', encoding='utf-8').write(s)
print('patched')
