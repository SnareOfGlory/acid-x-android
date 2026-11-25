// Desktop stand-in for the Android bridge: records every batch with a simulated clock.
(function(){
  const start = performance.now();
  const M = window.__mock = { log: [], fixedTime: null, running: true, ended: [] , sources: new Map(), stops: [] };
  function t(){ return M.fixedTime!=null ? M.fixedTime : (performance.now()-start)/1000; }
  function track(batch){
    // simulate 'ended' for sources that were stopped, so the app's cleanup runs like it does on the phone
    for (const c of batch){
      if (c[0]==='sp') M.stops.push([c[1], c[2]]);
    }
  }
  window.AcidNative = {
    open(o){ return JSON.stringify({sr:(window.__mockSR||48000), base:0.004, out:0.012, running:M.running, t:t()}); },
    cmd(s){ const now=t(); M.log.push({t:now, b:s}); try{ track(JSON.parse(s)); }catch{}
      const due=[]; M.stops = M.stops.filter(([id,when])=>{ if(when<=now){ due.push(id); return false;} return true; });
      return JSON.stringify({t:now, e:due, m:[], u:0}); },
    analyser(id, kind){ return ''; },
    info(){ return JSON.stringify({out:0.012}); },
    resume(){}, suspend(){},
    recWav(id){ return ''; },
    saveFile(name, mime, b64){ (M.saved=M.saved||[]).push([name, mime, b64.length]); },
  };
})();
