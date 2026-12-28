/* ACID-X Native: boots the app's logic without its page and gives the native screens one object to talk to:
 * NATIVE.* (read what to draw, call what a button does, collect toasts and redraw hints). Runs after prelude.js,
 * shim.js and the app script, in the embedded engine on the control thread. */
(function () {
  'use strict';
  const G = globalThis, ev = (0, eval);
  const EV = [];
  const emit = (type, data) => { EV.push(Object.assign({ type }, data || {})); if (EV.length > 300) EV.splice(0, EV.length - 300); };
  // The page's drawing code has nothing to draw on here: the screens redraw from state when told something changed.
  for (const n of ['refreshUI', 'renderSequencerGrid', 'renderPatternBank', 'updateGridUI', 'renderKickBanks', 'renderChainReadout',
    'renderMuteButtons', 'renderPianoRoll', 'renderPresetList', 'syncDirectControls', 'syncEngineUI', 'syncFadersFromState', 'syncMuteButtons',
    'midiUiSync', 'midiSheetSync', 'jamBarSync', 'pfSync', 'trkSync', 'conSync', 'tbSync', 'syncVocalUI', 'initTooltips', 'uiUpgrade', 'homeBoot'])
    if (typeof G[n] === 'function') G[n] = function () { emit('dirty', { what: n }); };
  G.toast = (msg, ms) => emit('toast', { text: String(msg), ms: ms || 2200 });
  G.status = msg => emit('status', { text: String(msg) });
  G.reportError = e => { console.error(e); emit('error', { text: String((e && e.message) || e) }); };
  const val = name => { try { return ev(name); } catch (e) { return undefined; } };

  /* TRACE FX-BADGE-01: [echo, space] each lane sends, 0-100: its own sends, the 303 ECHO / SPACE knobs for both TB lines,
   * and 100 while a throw is held. The JAM badges and the DRY chip read it. */
  G.wetLevels = function () {
    const S = APP.state, T = val('TRACKS') || [], m = (typeof activeMix === 'function' ? activeMix() : S.mixer) || {}, fx = S.params.fx || {}, th = (typeof engine !== 'undefined' && engine.throws) || {}, out = {};
    for (const t of T) {
      let e = (m[t] && m[t].echo) || 0, s = (m[t] && m[t].space) || 0;
      if (t === 'bass' || t === 'acid2') { e = Math.max(e, fx.delay || 0); s = Math.max(s, fx.verb || 0); }
      if (th[t + ':echo']) e = 100; if (th[t + ':space']) s = 100;
      out[t] = [Math.round(e), Math.round(s)];
    }
    return out;
  };

  G.NATIVE = {
    ready: false,
    __dirty(what) { emit('dirty', { what }); },
    /* asks the native side to open one of its sheets (the MPC setup when an MPC is first plugged in) */
    openSheet(name) { emit('sheet', { name: String(name) }); },
    /* toasts, status lines, errors and redraw hints since the last call */
    events() { return EV.splice(0); },
    /* what the JAM screen draws */
    jam() {
      const S = APP.state, r = APP.runtime, p = S.patterns[S.currentPattern], T = val('TRACKS') || [];
      const mutes = (typeof computeEffectiveMutes === 'function') ? computeEffectiveMutes() : {};
      return {
        bpm: S.bpm, playing: !!r.isPlaying, pattern: S.currentPattern, names: S.patternNames, stepCount: p.stepCount, reso: p.reso || 1,
        tracks: T, lanes: Object.fromEntries(T.map(t => [t, p[t]])), mutes, solos: S.solos || {}, muteSet: S.mutes || {},
        // TRACE MS-PEND-01: mute / solo taps waiting for the bar line (ON BAR), and whether ON BAR is on
        msPend: r.pendingMix || { mutes: {}, solos: {} }, msSync: !!(typeof MOM !== 'undefined' && MOM.sync),
        drm: S.params.drm, syn: S.params.syn, syn2: S.params.syn2, fx: S.params.fx, models: G.ACID_DRUM_MODELS, chain: S.chain,
        samples: Object.fromEntries(['kick', 'snare', 'hat', 'clap'].map(t => [t, S.sampleRefs && S.sampleRefs[t] ? String((S.samplesMeta && S.samplesMeta[t] && S.samplesMeta[t].name) || 'SAMPLE') : ''])),
        canUndo: (r.history?.undo?.length || 0) > 1, canRedo: (r.history?.redo?.length || 0) > 0,
        hold: r.lockTarget ? { t: r.lockTarget.track, idx: r.lockTarget.idx } : null,   // TRACE PLOCK-02: the step whose knobs are showing
        key: scaleLabel(), keyOn: !!(S.params.scale.lock && S.params.scale.mode !== 'chromatic'),   // TRACE SCALE-DICE-01: the key + dice pill
        wet: wetLevels()   // TRACE FX-BADGE-01: [echo, space] per lane, 0-100 (a held throw counts as 100)
      };
    },
    /* the step that is sounding now (the page's own UI queue, consumed against the audio clock) */
    playhead() {
      const r = APP.runtime, q = r.uiq, now = engine.ctx ? engine.ctx.currentTime : 0;
      let last = null;
      while (q && q.length && q[0].time <= now) last = q.shift();
      if (last) r.__ph = last;
      return r.isPlaying ? (r.__ph || null) : null;
    },
    state() { return APP.state; },
    /* calls any of the app's own functions by name, exactly as its buttons do */
    call(name, ...args) {
      const f = val(name);
      if (typeof f !== 'function') throw new Error('no function ' + name);
      const out = f(...args);
      if (out && typeof out.then === 'function') out.catch(e => G.reportError(e));
      return null;
    },
    /* pattern bank: which lanes have steps in each pattern */
    bank() { const T = val('TRACKS') || []; return APP.state.patterns.slice(0, 8).map(p => T.map(t => p[t].some(s => s.on && !s.rest))); },
    /* 303 step labels (note names) for the two TB lanes */
    labels() { const p = APP.state.patterns[APP.state.currentPattern]; return Object.fromEntries(['bass', 'acid2'].map(t => [t, p[t].map(s => (s.on && !s.rest ? noteName(s.n) : ''))])); },
    /* a short tap on a step, as the grid does it */
    tap(track, idx) {
      const s = APP.state.patterns[APP.state.currentPattern][track]?.[idx];
      if (!s) return;
      const h = APP.runtime.lockTarget; if (h && h.track === track && h.idx === idx) { APP.runtime.lockTarget = null; return; }   // TRACE PLOCK-02: tapping the held step finishes it
      selectStepForEdit(track, idx);
      s.on = !s.on; s.rest = false;
      commit(false);
    },
    /* a pattern bank button */
    patternTap(i) {
      if (APP.runtime.isPlaying && APP.runtime.mode === 'jam') { APP.runtime.pendingPattern = i; G.toast('P' + (i + 1) + ' QUEUED FOR NEXT BAR'); }
      else { APP.state.currentPattern = i; APP.state.chain = [i]; APP.state.chainIndex = 0; }
      commit(false);
    },
    pending() { return APP.runtime.pendingPattern; },
    setBpm(v) { setBpm(v); },
    mute(t) { dockMS('mutes', t); },
    solo(t) { dockMS('solos', t); },
    /* the lane's knobs, as its knob strip shows them */
    // TRACE PLOCK-02: while a step is held these are that step's knobs (PROB, RATCHET, then its locks), in amber
    knobs(t) {
      const S = trkSpecsLive(t), list = [...S.main, ...S.extra].map(k => { const v = k.get(), lk = S.held && k.locked && k.locked();
        return Object.assign({ label: k.label, min: k.min, max: k.max, def: k.def, value: v, text: (lk ? '● ' : '') + (k.fmt ? k.fmt(v) : String(Math.round(v))) }, S.held ? { hue: lk ? LOCK_AMBER : '#b07a30' } : {}); });
      if (S.held && list[0]) list[0].panelTitle = (DOCK_NAMES[t] || t).toUpperCase() + ' · STEP ' + (S.held.idx + 1) + ' · LOCKS  —  tap the step to finish';
      return list;
    },
    setKnob(t, i, v) { const S = trkSpecsLive(t), k = [...S.main, ...S.extra][i]; if (k) k.set(Math.round(Math.max(k.min, Math.min(k.max, v)))); },
    resetKnob(t, i) { const S = trkSpecsLive(t), k = [...S.main, ...S.extra][i]; if (!k) return; if (S.held && k.clear) k.clear(); else k.set(k.def); commit(false); },
    stepHold(t, idx) {   // a long press on a JAM step: its knobs take over the lane knobs until the step is tapped again
      const r = APP.runtime, h = r.lockTarget;
      r.lockTarget = h && h.track === t && h.idx === idx ? null : { track: t, idx };
      if (r.lockTarget) { selectStepForEdit(t, idx); toast('STEP ' + (idx + 1) + ' · TURN A KNOB TO LOCK IT TO THIS STEP', 2400); }
    },
    knobDone() { commit(false); },
    /* the menu's sound knobs (send FX + the rave chain + master) */
    fxKnobs() {
      const f = APP.state.params.fx, D = { delay: 0, verb: 0, rave: 35, fb: 50, size: 50, glue: 35, vol: 70 };
      // TRACE FX-LABEL-01: the labels say what each knob reaches (ECHO / SPACE / RAVE: the 303 and TB 2; GLUE and MASTER: the whole mix)
      return [['delay', '303 ECHO'], ['verb', '303 SPACE'], ['rave', '303 RAVE'], ['fb', 'ECHO FDBK'], ['size', 'SPACE SIZE'], ['glue', 'MIX GLUE'], ['vol', 'MASTER']]
        .map(([k, l]) => ({ key: k, label: l, min: 0, max: 100, def: D[k], value: f[k] ?? D[k], text: String(Math.round(f[k] ?? D[k])) }));
    },
    setFx(k, v) { APP.state.params.fx[k] = Math.round(Math.max(0, Math.min(100, v))); if (engine.ctx) engine.updateParams(); },
    waves() { return { syn: APP.state.params.syn.wave, syn2: APP.state.params.syn2.wave }; },
    setWave(cat, w) { APP.state.params[cat].wave = w === 'square' ? 'square' : 'sawtooth'; if (engine.ctx) engine.updateParams(); commit(false); },
    /* hold to throw a TB line into the echo and the reverb */
    throwT(t, on) { if (!engine.ctx) return; engine.throwSend(t, 'echo', !!on); engine.throwSend(t, 'space', !!on); },
    recording() { return !!APP.runtime.rec?.active; },
    async rec() {
      const was = !!APP.runtime.rec?.active;
      await toggleRecording();
      if (was && engine.recorded?.master) downloadStem('master');
    },
    saveProject() { return exportProjectJSON(); },
    /* a project file picked on the phone; its samples stay behind for now */
    async importText(text) {
      const raw = JSON.parse(text), n = Array.isArray(raw.assets) ? raw.assets.length : 0;
      delete raw.assets;
      const body = JSON.stringify(raw);
      await importProjectJSON(new File([body], 'project.json', { type: 'application/json' }));
      G.toast('PROJECT LOADED' + (n ? ' · ' + n + ' SAMPLE(S) NOT LOADED YET' : ''), 3500);
      emit('dirty', { what: 'import' });
    },
    async play() { if (!APP.runtime.isPlaying) await startTransport(); },
    stop() { if (APP.runtime.isPlaying) stopTransport(); },
    toggle() { return APP.runtime.isPlaying ? stopTransport() : startTransport().catch(e => G.reportError(e)); }
  };

  G.NATIVE_BOOT = (async () => {
    await loadState();
    pushHistory();
    try { if (G.__acidNative && G.__acidNative.patchEngine) G.__acidNative.patchEngine(engine); } catch (e) { console.error(e); }
    G.NATIVE.ready = true;
    emit('ready');
    // USB MIDI needs no permission here: connect at once; controllers plugged in later are picked up by themselves
    try { if (typeof midiConnect === 'function' && navigator.requestMIDIAccess) await midiConnect(false); } catch (e) { console.error(e); }
  })().catch(e => { console.error(e); emit('error', { text: 'boot: ' + ((e && e.message) || e) }); });
})();
