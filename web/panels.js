/* ACID-X N: the play screens (TB, MIX, PADS, FX, XY, LOOPS and the tab bar), described as panels.
 * NATIVE.panel(name) returns { cols, rows: [dp | 0 = share of the rest], full?, items: [...] } and one native view
 * (PanelView.java) draws any panel and sends its touches back as the JavaScript written in the items.
 * Every button calls the app's own functions, so these screens do what the ACID-X dock and TB mode do.
 * Item types:
 *   btn   {r:[col,row,w,h], label, sub, hue, on, dim, blink, style, tap, hold}
 *   pad   {r, label, sub, hue, split, latch, down:'..{pid}..{y}..', up:'..{pid}..'}       (multi-touch)
 *   fader {r, id, label, hue, min, max, def, value, text, set:'..{v}..', done}             (vertical, relative drag)
 *   knob  {r, id, label, hue, min, max, def, value, text, set, done}
 *   xy    {r, x, y, hue, label, down:'..{x}..{y}..', move, up}
 *   cells {r, wrap, ph, cells:[{text, on, acc, sld, cur, off, dim}], tap:'..{i}..'}
 *   text  {r, text, hue, size, align}
 *   any item: ghost (drawn faded, still live to touch)
 * An action that starts with '@' is for the native side itself (for example '@tab:mix'). */
(function () {
  'use strict';
  const G = globalThis;
  const UI = { tab: 'jam', momMenu: null, xySnap: true, xy: { x: .5, y: .5 }, qfxHeld: {} };
  const QFX_TYPES = ['roll', 'tapestop', 'washout', 'crush', 'slip', 'gate', 'filter', 'reverb', 'delay', 'flange', 'phaser'];
  const QFX_DEF = ['roll', 'tapestop', 'washout', 'crush'];
  const XY_MODES = [['kaoss', 'KAOSS', 'X = echo + reso · down = muffle the mix · up = bright + space'], ['filter', 'FILTER', 'down = low-pass · up = high-pass (whole mix) · X = resonance'], ['break', 'BREAK', 'Y = drums down · X/Y = echo / space throws'], ['acid', 'ACID', 'Y = 303 cutoff + squelch · X = drive + reso']];
  const ls = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  const lset = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const q = JSON.stringify;
  const hue = t => (TRACK_HUE && TRACK_HUE[t]) || '#b8ff00';
  const ACID = '#b8ff00', RED = '#ff3b5b', YEL = '#ffd23f', TXT = '#e8e8ec', DIM = '#a0a0aa';
  const B = (r, label, tap, o) => Object.assign({ t: 'btn', r, label, tap }, o || {});
  const T = (r, text, o) => Object.assign({ t: 'text', r, text }, o || {});

  // stand-ins for the page's selects the quick effects and the XY pad read
  function boot() {
    let saved = []; try { saved = JSON.parse(ls('acidx.nqfx', '[]')) || []; } catch (e) {}
    if (saved.join() === 'roll,filter,reverb,delay') saved = [];   // TRACE QFX-PUNCH-01: the old default slots become BEAT REPEAT / TAPE STOP / HP WASHOUT / CRUSH STUTTER
    for (let i = 1; i <= 4; i++) {
      $('qfx' + i + '-type').value = QFX_TYPES.includes(saved[i - 1]) ? saved[i - 1] : QFX_DEF[i - 1];
      $('qfx' + i + '-div').value = '8';
    }
    const m = ls('acidx.nxy', 'kaoss');
    $('xy-mode').value = XY_MODES.some(x => x[0] === m) ? m : 'kaoss';
    UI.xySnap = ls('acidx.nxySnap', '1') !== '0';
    UI.mixLevelMode = ls('acidx.mfuxLevelMode', 'steady') === 'classic' ? 'classic' : 'steady';
    { const ms = ls('acidx.nmixSel', ''); UI.mixSel = ms === 'master' || TRACK_ORDER.includes(ms) ? ms : null; }
    if (!CON_PAGES.some(row => row[0] === CON.page)) CON.page = 'level';
    if (!['drums', 'bass', 'tb2', 'slice'].includes(KEYS.voice)) KEYS.voice = 'bass';
    const tm = ls('acidx.ntbMode', 'step'); TB.mode = ['step', 'pitch', 'time'].includes(tm) ? tm : 'step'; TB.scur = 0; TB.slast = null;
  }

  // ---------------- tab bar ----------------
  function tabs() {
    const L = [['jam', 'JAM'], ['tb', 'TB'], ['mix', 'MIX'], ['pads', 'PADS'], ['fx', 'FX'], ['xy', 'XY'], ['loops', 'LOOPS'], ['vox', 'VOX']];
    return { cols: L.length, rows: [0], items: L.map(([id, l], i) => B([i, 0, 1, 1], l, '@tab:' + id, { on: UI.tab === id, style: 'tab' })) };
  }

  // ---------------- MF-uX MIX overview + steady master-glue gain ----------------
  // TRACE MIX-FLOW-01: use the same parameter binding for cells and faders.
  // The validator's factory decay values differ between 303 and TB2; use
  // those defaults consistently instead of the old shared value 44.
  const MIX_ROWS = [...CON_PAGES, ['tone', 'TONE']];
  const mixNames = { bass: '303', acid2: 'TB2', kick: 'KICK', snare: 'SN', hat: 'HAT', clap: 'CLP' };
  function mixSpec(t, page) {
    if (page === 'tone') return {
      min: -100, max: 100, def: MIX_DEFAULT(t, page),
      get: () => activeMix()[t].tone ?? MIX_DEFAULT(t, page),
      set: v => { activeMix()[t].tone = v; engine.applyMixer(); }, fmt: mixFmt(page)
    };
    const sp = conSpec(t, page);
    if (page === 'decay' && (t === 'bass' || t === 'acid2')) sp.def = C.DEFAULT_PARAMS[t === 'bass' ? 'syn' : 'syn2'].decay;
    return sp;
  }
  const mixChanged = (t, k) => { const s = mixSpec(t, k); return Math.abs(s.get() - s.def) > .0001; };
  const mixCount = k => TRACK_ORDER.reduce((n, t) => n + (mixChanged(t, k) ? 1 : 0), 0);
  const mixTotal = () => MIX_ROWS.reduce((n, row) => n + mixCount(row[0]), 0);
  function mixCell(t, page, col, row) {
    const sp = mixSpec(t, page), v = sp.get();
    return {
      t: 'fader', style: 'mixcell', r: [col, row, 2, 1], id: 'mixcell.' + t + '.' + page,
      label: mixNames[t], hue: hue(t), min: sp.min, max: sp.max, def: sp.def, value: v,
      text: sp.fmt(v), page: page === 'decay' && (t === 'bass' || t === 'acid2') ? 'absolute' : page,
      hideDefault: !!UI.mixChangedOnly, set: 'NATIVE.mixCellSet(' + q(t) + ',' + q(page) + ',{v})',
      done: 'commit(false)'
    };
  }
  function levelingLabel() { return UI.mixLevelMode === 'classic' ? 'LEVELING: CLASSIC' : 'LEVELING: STEADY'; }
  function mixOverview() {
    const items = [], changed = mixTotal(), m = APP.state.params.fx.vol;
    items.push(T([0, 0, 9, 1], 'MIX OVERVIEW · ' + changed + ' MODIFIED', { hue: ACID, size: 11 }));
    items.push(B([9, 0, 5, 1], 'CLOSE', '@close', { style: 'chip' }));
    items.push(B([0, 1, 7, 1], UI.mixChangedOnly ? 'SHOW ALL' : 'MODIFIED ONLY', 'NATIVE.mixFilter()', { style: 'chip', on: !!UI.mixChangedOnly }));
    items.push(B([7, 1, 7, 1], levelingLabel(), 'NATIVE.mixLevelToggle()', { style: 'chip', on: UI.mixLevelMode !== 'classic' }));
    TRACK_ORDER.forEach((t, j) => items.push(T([2 + j * 2, 2, 2, 1], mixNames[t], { align: 'c', hue: hue(t), size: 9 })));
    MIX_ROWS.forEach(([page, label], i) => {
      const row = i + 3;
      items.push(T([0, row, 2, 1], label, { hue: mixCount(page) ? ACID : DIM, size: 9 }));
      TRACK_ORDER.forEach((t, j) => items.push(mixCell(t, page, 2 + j * 2, row)));
    });
    const footer = MIX_ROWS.length + 3;
    items.push(T([0, footer, 4, 1], 'MASTER', { hue: '#ffb347', size: 10 }));
    items.push({ t: 'fader', style: 'mixcell', r: [4, footer, 3, 1], id: 'mixcell.master', label: 'MASTER',
      hue: '#ffb347', min: 0, max: 100, def: 70, value: m, text: String(Math.round(m)), page: 'absolute',
      set: 'NATIVE.setFx("vol",{v})', done: 'commit(false)' });
    items.push(B([7, footer, 7, 1], 'HOLD RESET CHANNELS', '', { hold: 'NATIVE.mixReset()', hue: RED, style: 'chip', dim: !changed }));
    items.push(T([0, footer + 1, 14, 1], 'DRAG CELLS · DOUBLE-TAP DEFAULT · SCROLL AT LEFT', { size: 8.5, hue: DIM, align: 'c' }));
    items.push(T([0, footer + 2, 14, 1], 'RESET INCLUDES ACID DECAY; KEEPS MASTER, MUTES & SOLOS', { size: 8.5, hue: DIM, align: 'c', wrap: true }));
    return { cols: 14, rows: [38, 40, 26, ...MIX_ROWS.map(() => 38), 42, 22, 28], items, live: true };
  }
  // TRACE MIX-FLOW-02: exact static make-up curve from engine/procs.cpp CompDSP,
  // with the existing master-glue threshold/knee/ratio from AcidAudioEngine.applyRave.
  // Counteract only the threshold-dependent below-knee gain, retaining the
  // reference GLUE=35 output, original envelope, limiter, and intentional mutes.
  // SRC https://www.w3.org/TR/webaudio/#dom-audioparam-settargetattime
  const GLUE_REF = 35;
  const glueLegacyTrim = gl => Math.pow(10, -1.8 * (1 - Math.exp(-gl / 30)) / 20);
  function glueMakeup(gl) {
    const threshold = -1 - gl * .16, knee = 6, slope = 1 / 2.5;
    const db = x => 20 * Math.log10(x), lin = d => Math.pow(10, d / 20);
    const lt = lin(threshold), ktDb = threshold + knee, kt = lin(ktDb);
    const curve = (x, k) => x < lt ? x : lt + (1 - Math.exp(-k * (x - lt))) / k;
    let lo = .1, hi = 10000, k = 5;
    for (let i = 0; i < 15; ++i) {
      const x2 = kt * 1.001;
      const sl = kt < lt ? 1 : (db(curve(x2, k)) - db(curve(kt, k))) / (db(x2) - db(kt));
      if (sl < slope) hi = k; else lo = k;
      k = Math.sqrt(lo * hi);
    }
    const y = 1 < kt ? curve(1, k) : lin(db(curve(kt, k)) - slope * ktDb);
    return Math.pow(1 / y, .6);
  }
  const glueRefGain = glueMakeup(GLUE_REF) * glueLegacyTrim(GLUE_REF);
  // TRACE GLUE-02: holding only the quiet-signal gain steady, GLUE turned the groove down (-4 dB at 100 on the default
  // groove, crest 10 -> 14 dB as the limiter let go): it sounded like a volume knob. Steady now also gives back what the
  // compression takes from a typical groove (measured on the default groove, dB vs GLUE 35), so GLUE changes density, not level.
  const GLUE_LOUD = [[0, -.1], [10, -.1], [20, -.08], [35, 0], [50, .6], [65, 1.6], [80, 2.9], [100, 4.8]];
  function glueLoud(gl) {
    for (let i = 1; i < GLUE_LOUD.length; i++) { const [x1, y1] = GLUE_LOUD[i], [x0, y0] = GLUE_LOUD[i - 1]; if (gl <= x1) return y0 + (y1 - y0) * (gl - x0) / (x1 - x0); }
    return GLUE_LOUD[GLUE_LOUD.length - 1][1];
  }
  let lastGlue = NaN, lastTrim = 1;
  function glueSteadyTrim(gl) {
    gl = Number.isFinite(gl) ? Math.max(0, Math.min(100, gl)) : GLUE_REF;
    if (gl === GLUE_REF) return glueLegacyTrim(gl);
    if (lastGlue !== gl) { lastGlue = gl; lastTrim = glueRefGain / glueMakeup(gl) * Math.pow(10, glueLoud(gl) / 20); }
    return lastTrim;
  }
  const originalApplyRave = engine.applyRave;
  engine.applyRave = function(t, p) {
    originalApplyRave.call(this, t, p);
    const gl = p.fx.glue ?? 0;
    // Native Param::insert replaces same-type events at identical time, so
    // this replaces the old trim target without another audio graph or clock.
    if (UI.mixLevelMode !== 'classic' && gl !== GLUE_REF && this.nodes.glueOut)
      this.nodes.glueOut.gain.setTargetAtTime(glueSteadyTrim(gl), t, .05);
  };

  // ---------------- MIX: one instrument at a time ----------------
  // TRACE MIX-UX-02 (build 28): the console had a row of 8 parameter tabs over 6 faders (one parameter for every
  // instrument). Now the MIX screen shows the instruments; tapping one opens that instrument's channel (all of its
  // controls together), with the other instruments still there along the top, faded, to tap across to. Tapping the
  // open one again, or ALL, goes back to every instrument.
  const MIX_CH = [['level', 'LEVEL'], ['pan', 'PAN'], ['tone', 'TONE'], ['filter', 'FILTER'], ['drive', 'DRIVE'], ['echo', 'ECHO'], ['space', 'SPACE'], ['decay', 'DECAY'], ['pitch', 'PITCH']];
  const MIX_HINT = { level: 'Volume', pan: 'Left / right', tone: 'Darker / brighter', filter: 'Down = low-pass, up = high-pass', drive: 'Saturation', echo: 'Into the delay', space: 'Into the reverb', decay: 'Shorter / longer', pitch: 'Semitones' };
  const mixName = t => t === 'master' ? 'MASTER' : DOCK_NAMES[t].toUpperCase();
  const mixChCount = t => MIX_ROWS.reduce((n, [k]) => n + (mixChanged(t, k) ? 1 : 0), 0);
  function mixFader(t, page, r, o) {
    const sp = mixSpec(t, page), v = sp.get();
    return Object.assign({ t: 'fader', r, id: 'mix.' + t + '.' + page, label: (MIX_CH.find(x => x[0] === page) || [0, page])[1], hue: hue(t), min: sp.min, max: sp.max, def: sp.def, value: v, text: sp.fmt(v),
      set: 'NATIVE.mixCellSet(' + q(t) + ',' + q(page) + ',{v})', done: 'commit(false)' }, o || {});
  }
  function mixMS(t, r1, r2) {
    const r = APP.runtime, pm = r.pendingMix, S = APP.state, mPend = pm && t in pm.mutes, sPend = pm && t in pm.solos;
    // TRACE MS-EXCL-01: fast = fires the moment the finger lands (no lost taps from a drag or a scroll taking over)
    return [B(r1, 'M', 'NATIVE.mute(' + q(t) + ')', { on: mPend ? pm.mutes[t] : !!S.mutes[t], blink: mPend, hue: RED, fast: true }),
      B(r2, 'S', 'NATIVE.solo(' + q(t) + ')', { on: sPend ? pm.solos[t] : !!S.solos[t], blink: sPend, hue: YEL, fast: true })];
  }
  function mixMaster(r) {
    const vol = APP.state.params.fx.vol;
    return { t: 'fader', r, id: 'mix.master', label: 'MASTER', hue: '#ffb347', min: 0, max: 100, def: 70, value: vol, text: String(Math.round(vol)), set: 'NATIVE.setFx("vol",{v})', done: 'commit(false)' };
  }
  // every instrument: tap a name to open it; quick level, mute and solo for each
  function mixAll() {
    const items = [], S = APP.state;
    items.push(T([0, 0, 14, 1], 'TAP AN INSTRUMENT TO OPEN ITS CHANNEL', { hue: DIM, size: 9, align: 'c' }));
    TRACK_ORDER.forEach((t, j) => {
      const n = mixChCount(t), lv = mixSpec(t, 'level');
      items.push(B([2 * j, 1, 2, 1], mixName(t), 'NATIVE.mixSel(' + q(t) + ')', { hue: hue(t), sub: n ? n + ' CHANGED' : lv.fmt(lv.get()), dim: !!(S.mutes[t]) }));
      items.push(mixFader(t, 'level', [2 * j, 2, 2, 1], { label: '' }));
      items.push(...mixMS(t, [2 * j, 3, 2, 1], [2 * j, 4, 2, 1]));   // TRACE MS-EXCL-01: M and S full width, own rows (were 1 column, ~24 dp)
    });
    items.push(B([12, 1, 2, 1], 'MASTER', 'NATIVE.mixSel("master")', { hue: '#ffb347', sub: 'OPEN' }));
    items.push(mixMaster([12, 2, 2, 1]));
    items.push(B([12, 3, 2, 2], MOM.sync ? 'ON BAR' : 'NOW', 'NATIVE.muteSync()', { on: MOM.sync, style: 'chip', sub: 'MUTES' }));
    items.push(B([0, 5, 5, 1], 'ALL VALUES · ' + mixTotal() + ' CHANGED', '@sheet:mixoverview', { style: 'chip', hue: ACID }));
    items.push(B([5, 5, 5, 1], levelingLabel(), 'NATIVE.mixLevelToggle()', { style: 'chip', on: UI.mixLevelMode !== 'classic' }));
    items.push(B([10, 5, 4, 1], 'DRY ALL', 'NATIVE.dryAll()', { style: 'chip' }));
    return { cols: 14, rows: [22, 42, 0, 52, 52, 34], flex: 130, items, hint: 'Faders here are LEVEL. Tap a name for its pan, tone, filter, drive, echo, space, decay and pitch.' };
  }
  // one instrument open; the others faded along the top
  function mixChannel(sel) {
    const items = [], all = [...TRACK_ORDER, 'master'], w = 14 / 8;
    items.push(B([0, 0, w, 1], '‹ ALL', 'NATIVE.mixSel(null)', { style: 'chip' }));
    all.forEach((t, j) => {
      const open = t === sel, h = t === 'master' ? '#ffb347' : hue(t), lv = t === 'master' ? null : mixSpec(t, 'level');
      items.push(B([w * (j + 1), 0, w, 1], t === 'master' ? 'MSTR' : DOCK_NAMES[t].toUpperCase(), 'NATIVE.mixSel(' + q(t) + ')',
        { hue: h, on: open, ghost: !open, sub: open ? 'OPEN' : lv ? lv.fmt(lv.get()) : String(Math.round(APP.state.params.fx.vol)) }));
    });
    if (sel === 'master') {
      items.push(mixMaster([0, 1, 4, 2]));
      items.push(T([4, 1, 10, 1], 'MASTER · THE WHOLE MIX', { hue: '#ffb347', size: 11 }));
      items.push(B([4, 2, 5, 1], levelingLabel(), 'NATIVE.mixLevelToggle()', { style: 'chip', on: UI.mixLevelMode !== 'classic' }));
      items.push(B([9, 2, 5, 1], 'DRY ALL', 'NATIVE.dryAll()', { style: 'chip' }));
      items.push(B([0, 3, 4, 1], MOM.sync ? 'MUTES: ON BAR' : 'MUTES: NOW', 'NATIVE.muteSync()', { on: MOM.sync, style: 'chip' }));
      items.push(B([4, 3, 5, 1], 'ALL VALUES · ' + mixTotal() + ' CHANGED', '@sheet:mixoverview', { style: 'chip', hue: ACID }));
      items.push(B([9, 3, 5, 1], 'HOLD RESET CHANNELS', '', { hold: 'NATIVE.mixReset()', hue: RED, style: 'chip', dim: !mixTotal() }));
      return { cols: 14, rows: [44, 0, 0, 38], flex: 110, items, hint: 'Faded names at the top switch instrument.' };
    }
    const top = MIX_CH.slice(0, 5), bot = MIX_CH.slice(5);
    top.forEach(([k], i) => items.push(mixFader(sel, k, [i * 14 / 5, 1, 14 / 5, 1])));
    bot.forEach(([k], i) => items.push(mixFader(sel, k, [i * 14 / 4, 2, 14 / 4, 1])));
    items.push(...mixMS(sel, [0, 3, 2, 1], [2, 3, 2, 1]));
    for (const [k, l, c] of [['echo', 'ECHO THROW', 4], ['space', 'SPACE THROW', 7]])
      items.push({ t: 'pad', r: [c, 3, 3, 1], label: l, hue: hue(sel), latch: true, style: 'small', down: 'NATIVE.throwSend(' + q(sel) + ',' + q(k) + ',true)', up: 'NATIVE.throwSend(' + q(sel) + ',' + q(k) + ',false)' });
    const n = mixChCount(sel);
    items.push(B([10, 3, 4, 1], 'HOLD RESET ' + (sel === 'bass' ? '303' : sel === 'acid2' ? 'TB 2' : mixName(sel)), '', { hold: 'NATIVE.mixResetCh(' + q(sel) + ')', hue: RED, style: 'chip', dim: !n }));
    return { cols: 14, rows: [44, 0, 0, 52], flex: 112, items, hint: mixName(sel) + (n ? ' · ' + n + ' CHANGED' : '') + ' · double-tap a fader = default · faded names switch instrument' };
  }
  function mix() {
    const sel = UI.mixSel;
    return sel && (sel === 'master' || TRACK_ORDER.includes(sel)) ? mixChannel(sel) : mixAll();
  }

  // ---------------- PADS: drums, 303 and TB 2 keys, REC ----------------
  function pads() {
    const v = ['tb2', 'drums', 'slice'].includes(KEYS.voice) ? KEYS.voice : 'bass', dr = v === 'drums', sl = v === 'slice', items = [];
    [['drums', 'DRUMS'], ['bass', '303'], ['tb2', 'TB 2'], ['slice', 'VOX']].forEach(([id, l], i) => items.push(B([i * 1.9, 0, 1.9, 1], l, 'NATIVE.padVoice(' + q(id) + ')', { on: v === id, hue: id === 'drums' ? '#ff7a45' : id === 'slice' ? '#ff8fb0' : hue(id === 'tb2' ? 'acid2' : 'bass') })));
    const bt = !!(G.__acidAudio && G.__acidAudio.bluetooth);
    items.push(B([7.6, 0, 1.9, 1], 'SNAP', 'NATIVE.padSnap()', { on: !!APP.state.stab.snap, style: 'chip', sub: bt && !APP.state.stab.snap ? 'BLUETOOTH' : '', blink: bt && !APP.state.stab.snap }));   // TRACE BT-LATENCY-01
    items.push(B([9.5, 0, 2.5, 1], KEYS.rec ? '● REC ON' : '● REC', 'NATIVE.padRec()', { on: KEYS.rec, hue: RED }));
    if (dr) {
      items.push(T([0, 1, 1.8, 1], 'REPEAT', { size: 9.5 }));
      [[0, 'OFF'], [8, '1/8'], [16, '1/16'], [32, '1/32']].forEach(([n, l], i) => items.push(B([1.8 + i * 1.55, 1, 1.55, 1], l, 'NATIVE.padRep(' + n + ')', { on: KEYS.rep === n, style: 'chip' })));
    } else if (sl) {
      [['phrase', 'PHRASE'], [0, '1'], [1, '2'], [2, '3'], [3, '4']].forEach(([id, l], i) => items.push(B([i ? 1.6 + (i - 1) * 1.6 : 0, 1, 1.6, 1], l, 'NATIVE.padSlice(' + q(id) + ')', { on: KEYS.slice === id, style: 'chip', hue: '#ff8fb0' })));
    } else {
      items.push(B([0, 1, 1.4, 1], '−', 'NATIVE.padOct(-1)', { style: 'chip' }));
      items.push(T([1.4, 1, 1.8, 1], 'OCT ' + (KEYS.oct > 0 ? '+' : '') + KEYS.oct, { align: 'c', size: 10.5 }));
      items.push(B([3.2, 1, 1.4, 1], '+', 'NATIVE.padOct(1)', { style: 'chip' }));
      items.push(T([4.7, 1, 3.3, 1], 'TOP HALF = ACCENT · HOLD + NEXT = SLIDE', { size: 7.5, hue: DIM, wrap: true }));
    }
    items.push(B([8, 1, 2, 1], 'UNDO TAKE', 'playUndoTake()', { style: 'chip', dim: !(PLAY.take && PLAY.take.dirty) }));
    items.push(B([10, 1, 2, 1], 'CLEAR', 'playClear()', { style: 'chip', hue: RED }));
    const pad = (k, r, label, sub, h, split) => items.push({ t: 'pad', r, label, sub, hue: h, split, down: 'NATIVE.padDown(' + k + ',{pid},{y})', up: 'NATIVE.padUp({pid})' });
    if (dr) {
      DRUM_PADS.forEach((d, k) => pad(k, k < 3 ? [k * 4, 2, 4, 1] : [(k - 3) * 6, 3, 6, 1], d.label, KEYS.rep ? 'HOLD = ROLL 1/' + KEYS.rep : 'HIT HIGH = HARDER', hue(d.t), 0));
    } else {
      const ks = keyNotes(), h = sl ? '#ff8fb0' : hue(v === 'tb2' ? 'acid2' : 'bass');
      for (let k = 0; k < 8; k++) pad(k, [(k % 4) * 3, k < 4 ? 3 : 2, 3, 1], sl ? (ks[k].i > 0 ? '+' : '') + ks[k].i + ' ST' : noteName(ks[k].n), sl ? (k === 0 ? (KEYS.slice === 'phrase' ? 'PHRASE' : 'SLICE ' + (KEYS.slice + 1)) : '') : k === 0 ? 'ROOT' : '', h, sl ? 0 : .45);
    }
    const midi = (typeof MX !== 'undefined' && MX.names && MX.names.length) ? 'MIDI: ' + MX.names.join(', ').toUpperCase() : 'MIDI: plug a USB keyboard or controller in (OTG) and it plays these pads';
    items.push(T([0, 4, 12, 1], midi, { size: 8.5, hue: MX && MX.names && MX.names.length ? ACID : DIM }));
    return { cols: 12, rows: [36, 34, 0, 0, 20], flex: 150, items };
  }

  // ---------------- FX: macros + quick effects ----------------
  function fx() {
    const r = APP.runtime, items = [];
    // phrase moves (TRACE MOVES-01): each tap plays a different version; the pad shows which one and the bars left
    items.push(T([0, 0, 8, 1], 'MOVES · every tap plays it a new way · tap again to stop', { size: 9.5, wrap: true }));
    items.push(B([8, 0, 4, 1], 'AUTO', 'moveAutoToggle()', { on: !!MV.auto, style: 'chip', sub: MV.auto ? 'at phrase ends' : '' }));
    const left = mvBarsLeft(), qn = MV.next ? MV.next.name : MV.land ? 'DROP' : null;
    MACROS.forEach((m, i) => {
      const cur = m === 'WASH' ? r.macro && r.macro.active === 'WASH' : !!(MV.cur && MV.cur.name === m);
      let sub = '';
      if (m !== 'WASH' && cur) sub = MV.cur.label + (left ? ' · ' + left : '');
      else if (qn === m) sub = m === 'DROP' && MV.land ? MV.land.fl[1] : MV.next ? MV.next.fl[1] : '';
      items.push(B([(i % 4) * 3, 1 + (i >> 2), 3, 1], m, 'toggleMacro(' + q(m) + ')', { on: cur, blink: qn === m, sub, hue: m === 'WASH' ? '#3fd0e6' : '#ff7a1a' }));
    });
    items.push(T([0, 3, 8, 1], 'PUNCH-IN FX · hold (snaps back when you let go), double-tap to latch', { size: 9.5 }));
    items.push(B([8, 3, 4, 1], engine.abOriginal ? 'BACK TO NEW' : 'HEAR ORIGINAL', 'NATIVE.hearOriginal()', { on: !!engine.abOriginal, style: 'chip' }));
    for (let i = 1; i <= 4; i++) {
      const ty = $('qfx' + i + '-type').value, dv = $('qfx' + i + '-div').value;
      const QN = { roll: 'BEAT REPEAT', tapestop: 'TAPE STOP', washout: 'HP WASHOUT', crush: 'CRUSH STUTTER' };   // TRACE QFX-PUNCH-01
      items.push({ t: 'pad', r: [(i - 1) * 3, 4, 3, 1], label: (QN[ty] || ty.toUpperCase()) + (['roll', 'slip', 'gate', 'crush'].includes(ty) ? ' 1/' + dv : ''), hue: '#3fd0e6', latch: true, down: 'NATIVE.qfxDown(' + i + ')', up: 'NATIVE.qfxUp(' + i + ')' });
      items.push(B([(i - 1) * 3, 5, 3, 1], 'CHANGE ›', 'NATIVE.qfxNext(' + i + ')', { style: 'chip' }));
    }
    return { cols: 12, rows: [24, 48, 48, 24, 60, 30], items };
  }

  // ---------------- XY pad ----------------
  function xy() {
    const mode = $('xy-mode').value || 'kaoss', items = [];
    XY_MODES.forEach(([id, l], i) => items.push(B([i * 2, 0, 2, 1], l, 'NATIVE.xyMode(' + q(id) + ')', { on: mode === id, style: 'chip' })));
    items.push(B([8, 0, 4, 1], 'SNAP BACK', 'NATIVE.xySnapT()', { on: UI.xySnap, style: 'chip' }));
    const d = XY_MODES.find(x => x[0] === mode);
    items.push({ t: 'xy', r: [0, 1, 12, 1], x: UI.xy.x, y: UI.xy.y, hue: ACID, label: d ? d[2] : '', down: 'NATIVE.xyDown({x},{y})', move: 'NATIVE.xyMove({x},{y})', up: 'NATIVE.xyUp()' });
    items.push(T([0, 2, 12, 1], UI.xySnap ? 'SNAP BACK on: the sound returns when you let go' : 'SNAP BACK off: the sound stays where you leave it', { size: 8.5, hue: DIM }));
    return { cols: 12, rows: [36, 0, 18], flex: 220, items };
  }

  // ---------------- DIRECTOR (TRACE DIRECTOR-03): OFF / HINT / AUTO over your moments ----------------
  // N has no animation-frame playhead (uiTick), so the heard 16th comes from the scheduler minus what is queued ahead
  function dirNow() { const r = APP.runtime, s = r.sched, c = engine.ctx; let t = r.uiTick ?? s.tick ?? 0;
    if (r.uiTick == null && r.isPlaying && c) t -= Math.max(0, Math.round((s.nextNoteTime - c.currentTime) / secondsPer16th()));
    const d = dirInfo(t); if (d.txt === 'Save some moments first') d.txt += ' (hold a moment button)'; return d; }
  function dirRow(items, row, x, w, dn, compact) {
    const lab = compact ? 0 : 3, cw = compact ? (w * .36) / 3 : 2.5;
    if (!compact) items.push(T([x, row, lab, 1], 'DIRECTOR', { size: 10, hue: DIR.mode === 'off' ? DIM : ACID }));
    [['off', 'OFF'], ['hint', 'HINT'], ['auto', 'AUTO']].forEach(([m, l], i) =>
      items.push(B([x + lab + i * cw, row, cw, 1], compact && m === 'off' ? 'DIR OFF' : l, 'dirSetMode(' + q(m) + ')', { on: DIR.mode === m, style: 'chip', hue: ACID })));
    const lw = compact ? w * .17 : 4;
    items.push(B([x + w - lw, row, lw, 1], DIR.len + ' BARS', 'dirCycleLen()', { style: 'chip', sub: compact ? '' : 'INTRO/DROP' }));
    if (compact) items.push(T([x + lab + 3 * cw + .15, row, w - lab - 3 * cw - lw - .3, 1], DIR.mode === 'off' ? '' : dn.txt, { size: 9, hue: ACID, wrap: true }));
  }
  // ---------------- LOOPS: moments + kick bank ----------------
  function loops() {
    const S = APP.state, r = APP.runtime, ms = S.moments || [], items = [], dn = dirNow();
    items.push(T([0, 0, 15, 1], 'MOMENTS · tap = switch on the next ' + (MOM.q === 64 ? '4 bars' : 'bar') + ' · hold = save', { size: 9.5 }));
    MOMENT_NAMES.forEach((n, i) => {
      const m = ms[i], pend = r.pendingMoment && r.pendingMoment.i === i;
      items.push(B([i * 3, 1, 3, 1], n, 'NATIVE.momGo(' + i + ')', { hold: 'NATIVE.momHold(' + i + ')', sub: pend ? 'QUEUED' : dn.hint === i ? 'NEXT' : m ? (m.pattern != null ? 'P' + (m.pattern + 1) : 'SET') : 'empty', on: !!m && !pend && momentMatches(m), blink: pend || dn.hint === i, dim: !m, hue: ACID }));
    });
    const mm = UI.momMenu;
    if (mm != null && ms[mm]) {
      const m = ms[mm];
      items.push(T([0, 2, 3, 1], MOMENT_NAMES[mm] + (m.pattern != null ? ' · P' + (m.pattern + 1) : ''), { size: 10, hue: ACID }));
      items.push(B([3, 2, 3.5, 1], 'SAVE SOUND', 'NATIVE.momDo("save")', { style: 'chip' }));
      items.push(B([6.5, 2, 3.5, 1], 'RESET PART', 'NATIVE.momDo("reset")', { style: 'chip' }));
      items.push(B([10, 2, 3, 1], 'CLEAR', 'NATIVE.momDo("clear")', { style: 'chip', hue: RED }));
      items.push(B([13, 2, 2, 1], '✕', 'NATIVE.momDo(null)', { style: 'chip' }));
    } else {
      items.push(T([0, 2, 2, 1], 'ON THE', { size: 9.5 }));
      items.push(B([2, 2, 3, 1], 'BAR', 'NATIVE.momQ(16)', { on: MOM.q !== 64, style: 'chip' }));
      items.push(B([5, 2, 3, 1], '4 BARS', 'NATIVE.momQ(64)', { on: MOM.q === 64, style: 'chip' }));
      items.push(B([8.5, 2, 3, 1], 'RISE', 'NATIVE.momTog("rise")', { on: !!MOM.rise, style: 'chip' }));
      items.push(B([11.5, 2, 3.5, 1], 'GAP', 'NATIVE.momTog("gap")', { on: !!MOM.gap, style: 'chip' }));
    }
    dirRow(items, 3, 0, 15, dn, false);
    items.push(T([0, 4, 15, 1], DIR.mode === 'off' ? 'HINT flashes the moment to go to next. AUTO moves through your moments on the phrase lines and drops fills. BARS sets how long INTRO and DROP last.' : dn.txt,
      { size: DIR.mode === 'off' ? 9 : 12, hue: DIR.mode === 'off' ? DIM : ACID, wrap: true }));
    // TRACE KICK-FORGE-UNIFY-01: the kick bank (ORIGINAL / BUILD A-D / DROP A-D) moved into the KICK sheet (KICK lane name), with the kick types.
    return { cols: 15, rows: [22, 60, 34, 38, 30], items, live: DIR.mode !== 'off' && r.isPlaying };
  }

  // ---------------- TB STEP mode (TRACE TB-STEP-01): one step at a time, like a drum machine or the MPC ----------------
  // Writes straight into the line (bass / acid2), then rebuilds the PITCH / TIME view of it, so all three modes agree.
  function stepLen() { return APP.state.params.engine.poly[tbL()] || patStepCount(tbPattern()); }
  function stepLast() { const i = TB.slast, s = i == null ? null : tbPattern()[tbL()][i]; return s && s.on && !s.t ? s : null; }
  function stepGroupEnd(s) { const lane = tbPattern()[tbL()]; let k = lane.indexOf(s); while (k + 1 < C.NS && lane[k + 1] && lane[k + 1].on && lane[k + 1].t) k++; return lane[k]; }
  function stepTouch() { const p = tbPattern(); p[tbK()] = tbFromLane(p); p[tbS()] = tbHash(p[tbL()].map(s => C.migrateStep(s))); commit(false); if (typeof updateGridUI === 'function') updateGridUI(); }
  function stepNote(s, n) { const lane = tbPattern()[tbL()]; let k = lane.indexOf(s); s.n = n; while (k + 1 < C.NS && lane[k + 1] && lane[k + 1].on && lane[k + 1].t) lane[++k].n = n; }


  // ---------------- ACID-HELP-01 (build 22): help writing acid lines, all on the STEP screen ----------------
  // GROOVE     rhythm first: pick a groove (on / accent / slide per 16th, taken from the app's own acid lines); the keys
  //            then only choose pitches, each one landing on the groove's next step with its accent and slide.
  // LIVE       hear it as you write: the first key you press starts the loop; every note goes straight into it.
  // FINISH IT  play the first few notes, it writes the rest of the bar the way acid lines are built (your motif
  //            repeated, the main note on the downbeats, octave jumps that slide, accents off the beat, a turnaround
  //            in the last 4 steps): 3 takes to hear, KEEP one or go BACK.
  // ACID-IFY   keeps your notes, adds accents, slides, octave jumps and rests where acid lines put them: 3 takes.
  // LINE       the line drawn as it will sound: pitch up/down, slides as ramps, accents bold, rests as gaps.
  // LEARNS     every line you KEEP, and every line you write by hand (6+ notes), tunes FINISH IT and ACID-IFY toward
  //            how you write (how busy, how many accents, slides and octave jumps; which take you keep most).
  const GROOVES = [
    ['HARD ACID', '1011100110101110', '1010100010100100', '1011000010001100'],
    ['TRANCE', '1101101111011010', '1001001010010000', '1100101100001000'],
    ['SQUELCH', '1111111111111111', '1001100110011001', '0101010101010100'],
    ['GOA', '1010101110101101', '1000101010000101', '1010101100001101'],
    ['HOUSE', '1010101010101010', '1001000010000000', '0100010000000010'],
    ['DETROIT', '1001010010010110', '1001000010010010', '0001000000010010'],
    ['GARAGE', '1001100011010100', '1000100010000000', '0001000000010000'],
    ['WOBBLE', '1010100011010010', '1010100011010010', '1010100011010000']];
  // the app's five acid lines, measured: how busy (d), accents (ar), slides into a next note (sr), octave jumps (oj),
  // same note again (rep); ties are rare
  const ACID_DEF = { d: .72, ar: .51, sr: .55, oj: .27, rep: .25, tie: .06 };
  const HELP = { takes: null, pick: 0, kind: '', orig: null, live: ls('acidx.nlive', '1') !== '0', groove: -1, sig: null };
  { const g = parseInt(ls('acidx.ngroove', '-1'), 10); HELP.groove = g >= 0 && g < GROOVES.length ? g : -1; }
  const gAt = (g, i) => { const k = i % 16; return { on: g[1][k] === '1', a: g[2][k] === '1', s: g[3][k] === '1' }; };
  const empty = () => ({ ...C.createEmptyStep() });
  const isStart = s => !!(s && s.on && !s.t);
  const laneSig = lane => tbHash(lane.map(x => C.migrateStep(x)));
  function grooveNext(i, len) { const g = GROOVES[HELP.groove]; for (let k = 1; k <= len; k++) { const j = (i + k) % len; if (gAt(g, j).on) return j; } return (i + 1) % len; }
  function liveStart() { if (HELP.live && !APP.runtime.isPlaying) run(async () => { await startTransport(); })(); }
  const pickW = arr => { let t = 0; for (const [, w] of arr) t += w; let r = Math.random() * t; for (const [v, w] of arr) { r -= w; if (r <= 0) return v; } return arr[arr.length - 1][0]; };
  const clampN = (n) => Math.max(-24, Math.min(24, n));
  const ACC_POS = { 0: .3, 1: .45, 2: .6, 3: .45 };

  // ---- learning: line statistics, kept locally on the phone
  function lineStats(lane, len) {
    const st = []; for (let i = 0; i < len; i++) if (isStart(lane[i])) st.push(i);
    if (st.length < 4) return null;
    let on = 0, acc = 0, pairs = 0, sl = 0, oj = 0, rep = 0, ties = 0;
    for (let i = 0; i < len; i++) if (lane[i] && lane[i].on) { on++; if (lane[i].t) ties++; }
    for (const i of st) {
      if (lane[i].a) acc++;
      let e = i; while (e + 1 < len && lane[e + 1] && lane[e + 1].on && lane[e + 1].t) e++;
      const nx = lane[(e + 1) % len];
      if (isStart(nx)) { pairs++; if (lane[e].s) sl++; const d = Math.abs(nx.n - lane[i].n); if (d === 12) oj++; if (d === 0) rep++; }
    }
    const r = x => Math.round(x * 100) / 100;
    return { d: r(on / len), ar: r(acc / st.length), sr: r(pairs ? sl / pairs : ACID_DEF.sr), oj: r(pairs ? oj / pairs : ACID_DEF.oj), rep: r(pairs ? rep / pairs : ACID_DEF.rep), tie: r(ties / Math.max(1, on)) };
  }
  function learnLoad() { try { const o = JSON.parse(ls('acidx.acidLearn', '{}')) || {}; return { lines: Array.isArray(o.lines) ? o.lines.slice(-24) : [], style: o.style && typeof o.style === 'object' ? o.style : {} }; } catch (e) { return { lines: [], style: {} }; } }
  function learnAdd(lane, len, style) {
    const L = learnLoad(), st = lineStats(lane, len); if (!st && !style) return;
    if (st) L.lines.push(st); if (style) L.style[style] = (L.style[style] || 0) + 1;
    lset('acidx.acidLearn', JSON.stringify({ lines: L.lines.slice(-24), style: L.style }));
  }
  function profile() {   // the app's acid lines, moved toward his own as he keeps more (up to 70 % his)
    const L = learnLoad(), n = L.lines.length, w = Math.min(.7, n / 10), P = { ...ACID_DEF, n };
    if (n) for (const k of Object.keys(ACID_DEF)) { const m = L.lines.reduce((a, x) => a + (Number.isFinite(x[k]) ? x[k] : ACID_DEF[k]), 0) / n; P[k] = ACID_DEF[k] * (1 - w) + m * w; }
    P.style = L.style; return P;
  }
  function learnFromHand() {   // a line he wrote himself, when he leaves the TB screen
    try { const lane = tbPattern()[tbL()], sig = laneSig(lane); if (HELP.sig && sig !== HELP.sig && !HELP.takes) learnAdd(lane, stepLen(), null); HELP.sig = sig; } catch (e) {}
  }

  // ---- the line's key: its main note and the notes around it
  function seedInfo(lane, upto) {
    const notes = []; for (let i = 0; i < upto; i++) if (isStart(lane[i])) notes.push(lane[i].n);
    let root = null; for (let i = 0; i < upto; i += 4) if (isStart(lane[i])) { root = lane[i].n; break; }
    if (root == null) root = notes.length ? notes[0] : 0;
    const pcs = new Set(notes.map(n => ((n - root) % 12 + 12) % 12)), scale = pcs.has(4) ? [0, 4, 5, 7, 10] : [0, 3, 5, 7, 10];
    for (const pc of pcs) if (!scale.includes(pc)) scale.push(pc);
    const pool = new Map(), add = (n, w) => { if (n >= -24 && n <= 24) pool.set(n, (pool.get(n) || 0) + w); };
    add(root, 5); add(root + 12, 2.6); add(root - 12, 1.4);
    for (const n of notes) add(n, 2.2);
    for (const pc of scale) add(root + pc, pc === 7 ? 1.2 : .7);
    return { notes, root, pool: [...pool.entries()] };
  }
  function fresh(i, prev, info, S) {
    const pos = i % 4, onP = Math.max(.05, Math.min(.98, ({ 0: .9, 2: .62, 1: .42, 3: .5 })[pos] * S.d / .62)), ga = S.g ? gAt(S.g, i) : null;
    if (ga ? !ga.on : !(Math.random() < onP)) return empty();             // with a GROOVE, its steps decide
    if (!ga && prev && prev.on && Math.random() < S.tie) return { ...empty(), on: true, n: prev.n, t: true, gate: 60 };
    let n;
    if (i % 8 === 0 && Math.random() < .7) n = info.root + (Math.random() < .2 && info.root - 12 >= -24 ? -12 : 0);
    else if (prev && prev.on && Math.random() < S.rep) n = prev.n;
    else if (prev && prev.on && Math.random() < S.oj) n = prev.n + (prev.n + 12 <= 24 && (prev.n <= info.root || Math.random() < .5) ? 12 : -12);
    else { const pv = prev && prev.on ? prev.n : info.root; n = pickW(info.pool.map(([v, w]) => [v, Math.abs(v - pv) > 12 ? w * .25 : w])); }
    return { ...empty(), on: true, n: clampN(n), a: ga ? ga.a : Math.random() < Math.min(.92, ACC_POS[pos] * S.ar / .47), gate: 60 };
  }
  // ties carry the note before them; a tie after a rest becomes a note
  function fixTies(out, from, len) { for (let i = Math.max(1, from); i < len; i++) { const s = out[i]; if (s && s.on && s.t) { const pv = out[i - 1]; if (pv && pv.on) s.n = pv.n; else s.t = false; } } if (out[0] && out[0].t) out[0].t = false; }
  // slides: each note group's last step glides into the next note (an octave jump nearly always, the same note rarely)
  function slidePass(out, from, len, sr, g) {
    for (let i = Math.max(0, from); i < len; i++) {
      const s = out[i]; if (!(s && s.on)) continue;
      const nx = out[(i + 1) % len]; s.s = false;
      if (nx && nx.on && nx.t && i + 1 < len) continue;      // not the end of its group
      if (!isStart(nx)) continue;
      const d = Math.abs(nx.n - s.n); s.s = g ? gAt(g, i).s : Math.random() < (d === 12 ? .75 : d ? sr : .12);
    }
  }
  const STYLES = {
    loop: { name: 'LOOP', per: 4, mod: P => ({ d: P.d, ar: P.ar, sr: P.sr, oj: P.oj, tie: Math.max(.04, P.tie), rep: P.rep + .1 }) },
    roll: { name: 'ROLL', per: 16, mod: P => ({ d: Math.max(.95, P.d), ar: P.ar, sr: Math.min(.9, P.sr * 1.2), oj: Math.min(.5, P.oj * 1.8), tie: .03, rep: P.rep * .8 }) },
    space: { name: 'SPACE', per: 16, mod: P => ({ d: Math.min(.5, P.d * .7), ar: Math.min(.8, P.ar * 1.3), sr: P.sr, oj: P.oj, tie: .2, rep: P.rep + .25 }) }
  };
  function finishTake(lane, len, keepTo, style) {
    const P = profile(), S = { ...STYLES[style].mod(P), g: HELP.groove >= 0 ? GROOVES[HELP.groove] : null }, info = seedInfo(lane, keepTo), out = lane.map(x => ({ ...x }));
    const per = Math.min(len, Math.max(STYLES[style].per, keepTo <= 4 ? 4 : keepTo <= 8 ? 8 : 16));
    for (let i = keepTo; i < per; i++) out[i] = fresh(i, out[i - 1], info, S);
    for (let i = Math.max(per, keepTo); i < len; i++) {
      let x = { ...out[i % per] };
      if (i >= len - 4 && Math.random() < .55) x = fresh(i, out[i - 1], info, { ...S, oj: Math.min(.6, S.oj * 1.6), rep: S.rep * .5 });   // the turnaround
      else if (Math.random() < .08) x = fresh(i, out[i - 1], info, S);
      out[i] = x;
    }
    if (S.g) for (let i = keepTo; i < len; i++) { const ga = gAt(S.g, i); if (!ga.on) out[i] = empty(); else if (!(out[i] && out[i].on)) out[i] = fresh(i, out[i - 1], info, S); else { out[i].t = false; out[i].a = ga.a; } }
    fixTies(out, keepTo, len); slidePass(out, Math.max(0, keepTo - 1), len, S.sr, S.g);
    if (out.slice(0, len).filter(isStart).length < 3) return finishTake(lane, len, keepTo, style);
    return out;
  }
  function acidifyTake(lane, len, lvl) {
    const P = profile(), info = seedInfo(lane, len), out = lane.map(x => ({ ...x }));
    const on = out.slice(0, len).filter(x => x && x.on).length / len;
    for (let i = 0; i < len; i++) {
      const s = out[i]; if (!isStart(s)) continue;
      s.a = Math.random() < Math.min(.9, ACC_POS[i % 4] * P.ar / .47 * lvl);
      if (i % 8 !== 0 && Math.random() < P.oj * lvl) {
        const up = s.n + 12 <= 24 && (s.n <= info.root || Math.random() < .6), n = up ? s.n + 12 : s.n - 12 >= -24 ? s.n - 12 : s.n;
        for (let k = i; k < len && out[k] && out[k].on && (k === i || out[k].t); k++) out[k].n = n;
      }
      const nx = out[i + 1];
      if (on > .8 && i % 2 === 1 && !(nx && nx.on && nx.t) && Math.random() < .18 * lvl) out[i] = empty();
    }
    slidePass(out, 0, len, Math.min(.9, P.sr * lvl));
    return out;
  }
  function takeOrder() { const st = profile().style || {}; return ['loop', 'roll', 'space'].sort((a, b) => (st[b] || 0) - (st[a] || 0)); }
  function helpSettle() { if (HELP.takes) { const t = HELP.takes[HELP.pick]; learnAdd(tbPattern()[tbL()], stepLen(), t && t.style); HELP.takes = null; } }
  function helpShow(k) {
    const lane = tbEnsure()[tbL()], t = HELP.takes[k]; HELP.pick = k;
    for (let i = 0; i < C.NS; i++) lane[i] = { ...t.lane[i] };
    stepTouch(); liveStart();
  }
  function lineItem(r, lane, len, L) {
    const pts = [], ns = [];
    for (let i = 0; i < C.NS; i++) { const x = lane[i]; if (x && x.on) { pts.push([x.n, x.a && !x.t ? 1 : 0, x.s ? 1 : 0, x.t ? 1 : 0]); if (i < len) ns.push(x.n); } else pts.push(null); }
    const lo = ns.length ? Math.min(...ns) - 2 : -12, hi = ns.length ? Math.max(...ns) + 2 : 12;
    return { t: 'line', r, pts, lo, hi: Math.max(hi, lo + 14), cur: (TB.scur || 0) % len, last: len, ph: L, hue: hue(L), tap: 'NATIVE.stepCur({i})',
      label: ns.length ? noteName(Math.min(...ns)) + ' – ' + noteName(Math.max(...ns)) : 'THE LINE SHOWS UP HERE' };
  }
  function helpRow(items, row, len) {
    if (HELP.takes) {
      HELP.takes.forEach((t, k) => items.push(B([k * 3, row, 3, 1], 'TAKE ' + (k + 1), 'NATIVE.helpTake(' + k + ')', { sub: t.name, on: HELP.pick === k, style: 'chip', hue: ACID })));
      items.push(B([9, row, 3.5, 1], 'KEEP', 'NATIVE.helpKeep()', { style: 'chip', hue: ACID, on: true }));
      items.push(B([12.5, row, 3.5, 1], 'BACK', 'NATIVE.helpBack()', { style: 'chip', hue: RED }));
      return;
    }
    const g = HELP.groove >= 0 ? GROOVES[HELP.groove][0] : 'OFF';
    items.push(B([0, row, 4.5, 1], 'GROOVE ' + g, 'NATIVE.helpGroove()', { hold: 'NATIVE.helpGrooveOff()', on: HELP.groove >= 0, sub: HELP.groove >= 0 ? 'tap = next · hold = off' : 'rhythm first', style: 'chip', hue: ACID }));
    items.push(B([4.5, row, 2.3, 1], 'LIVE', 'NATIVE.helpLive()', { on: HELP.live, sub: HELP.live ? 'loop runs' : 'off', style: 'chip', hue: ACID }));
    items.push(B([6.8, row, 4.6, 1], 'FINISH IT', 'NATIVE.helpFinish()', { sub: 'writes the rest', style: 'chip', hue: YEL }));
    items.push(B([11.4, row, 4.6, 1], 'ACID-IFY', 'NATIVE.helpAcidify()', { sub: 'keeps your notes', style: 'chip', hue: '#b98cff' }));
  }

  // ---------------- TB: TB-03 style programming ----------------
  function tb() {
    const p = tbEnsure(), tbv = p[tbK()], lane = p[tbL()], syn = tbSyn(), items = [], mode = TB.mode, L = tbL();
    items.push(B([0, 0, 2.5, 1], 'TB 1', 'tbSetTarget(1)', { on: TB.target === 1, hue: hue('bass') }));
    items.push(B([2.5, 0, 2.5, 1], 'TB 2', 'tbSetTarget(2)', { on: TB.target === 2, hue: hue('acid2') }));
    const tr = APP.runtime.tbTr || 0, pend = APP.runtime.tbTrPending;
    [['step', 'STEP'], ['pitch', 'PITCH'], ['time', 'TIME'], ['trans', tr || pend != null ? 'TRANS ' + ((pend ?? tr) > 0 ? '+' : '') + (pend ?? tr) + (pend != null ? '…' : '') : 'TRANS']]
      .forEach(([id, l], i) => items.push(B([5.2 + i * 2.3, 0, 2.3, 1], l, 'NATIVE.tbMode(' + q(id) + ')', { on: mode === id, hue: ACID })));
    items.push(B([14.4, 0, 1.6, 1], syn.wave === 'square' ? 'SQR' : 'SAW', 'NATIVE.tbWave()', { style: 'chip' }));
    const h = hue(L), K = [['cutoff', 'CUTOFF', 35], ['res', 'RESO', 82], ['env', 'ENV MOD', 64], ['decay', 'DECAY', 44], ['accent', 'ACCENT', 72], ['drive', 'DRIVE', 28]];
    K.forEach(([k, l, d], i) => items.push({ t: 'knob', r: [i * 16 / 6, 1, 16 / 6, 1], id: 'tb.' + L + '.' + k, label: l, hue: h, min: 0, max: 100, def: d, value: syn[k], text: String(Math.round(syn[k])), set: 'NATIVE.tbKnob(' + q(k) + ',{v})', done: 'commit(false)' }));
    const echo = activeMix()[L].echo || 0, sh = APP.state.params.engine.shift[L] || 0, last = APP.state.params.engine.poly[L] || C.NS;
    items.push({ t: 'knob', r: [0, 2, 16 / 6, 1], id: 'tb.' + L + '.echo', label: 'ECHO', hue: h, min: 0, max: 100, def: 0, value: echo, text: echo ? String(Math.round(echo)) : 'OFF', set: 'NATIVE.tbKnob("echo",{v})', done: 'commit(false)' });
    items.push({ t: 'knob', r: [16 / 6, 2, 16 / 6, 1], id: 'tb.' + L + '.shift', label: 'SHIFT', hue: h, min: -50, max: 50, def: 0, value: sh, text: shiftFmt(sh), set: 'NATIVE.tbKnob("shift",{v})', done: 'commit(false)' });   // TRACE GROOVE-TRACK-01: the line early / late (the global SHUFFLE is gone)
    items.push({ t: 'knob', r: [32 / 6, 2, 16 / 6, 1], id: 'tb.' + L + '.last', label: 'LAST STEP', hue: h, min: 1, max: C.NS, def: C.NS, value: last, text: String(Math.round(last)), set: 'NATIVE.tbKnob("last",{v})', done: 'commit(false)' });
    items.push(B([8.2, 2, 2.6, 1], 'DICE RHYTHM', 'tbDiceTime()', { style: 'chip', sub: 'keeps notes' }));
    items.push(B([10.8, 2, 2.6, 1], 'DICE ACC/SL', 'tbDiceMods()', { style: 'chip', sub: 'accents, slides' }));
    items.push(B([13.4, 2, 2.6, 1], 'UNDO', 'NATIVE.tbUndo()', { style: 'chip' }));
    // the pattern as it plays: 32 steps
    const lastStep = APP.state.params.engine.poly[L] || patStepCount(p);
    const gv = mode === 'step' && HELP.groove >= 0 ? GROOVES[HELP.groove] : null;
    items.push({ t: 'cells', r: [0, 3, 16, 2], wrap: 16, ph: L, tap: mode === 'step' ? 'NATIVE.stepCur({i})' : 'NATIVE.tbTimeCur({i})', cells: Array.from({ length: C.NS }, (_, i) => { const s = lane[i], t = tbv.time[i], slot = gv && !(s && s.on) && gAt(gv, i).on; return { dim: !!slot, text: t === 'note' && s && s.on ? noteName(s.n) : t === 'tie' && s && s.on ? '—' : slot ? '○' : '·', on: !!(s && s.on), acc: !!(s && s.on && s.a), sld: !!(s && s.on && s.s), cur: mode === 'time' ? TB.tcur === i : mode === 'step' && (TB.scur || 0) % lastStep === i, off: i >= lastStep }; }) });
    if (mode === 'step') { items.push(lineItem([0, 5, 16, 1], lane, lastStep, L)); helpRow(items, 7, lastStep); }
    if (mode === 'pitch') {
      items.push({ t: 'cells', r: [0, 5, 16, 1], wrap: 16, tap: 'NATIVE.tbPitchCur({i})', cells: Array.from({ length: C.NS }, (_, i) => { const e = tbv.pitch[i]; return { text: e ? noteName(e.n) : '', on: !!e, acc: !!(e && e.a), sld: !!(e && e.s), cur: TB.pcur === i, dim: !e, off: i > Math.max(tbv.pitch.length, TB.pcur) }; }) });
      const ln = tbLastNote();
      [['DOWN', 'tbMod("down")', TB.oct < 0], ['UP', 'tbMod("up")', TB.oct > 0], ['ACCENT', 'tbMod("a")', !!(ln && ln.a)], ['SLIDE', 'tbMod("s")', !!(ln && ln.s)], ['BACK', 'tbBack()', false], ['CLEAR', 'tbClear()', false]]
        .forEach(([l, js, on], i) => items.push(B([i * 16 / 6, 6, 16 / 6, 1], l, js, { on, style: 'chip', hue: l === 'CLEAR' ? RED : l === 'SLIDE' ? '#b98cff' : ACID })));
    } else if (mode === 'step') {
      const ls_ = stepLast();
      [['DOWN', 'NATIVE.stepMod("down")', TB.oct < 0], ['UP', 'NATIVE.stepMod("up")', TB.oct > 0], ['ACCENT', 'NATIVE.stepMod("a")', !!(ls_ && ls_.a)], ['SLIDE', 'NATIVE.stepMod("s")', !!(ls_ && stepGroupEnd(ls_).s)],
        ['TIE', 'NATIVE.stepTie()', false], ['REST', 'NATIVE.stepRest()', false], ['BACK', 'NATIVE.stepBack()', false], ['CLEAR', 'NATIVE.stepClear()', false]]
        .forEach(([l, js, on], i) => items.push(B([i * 2, 6, 2, 1], l, js, { on, style: 'chip', hue: l === 'CLEAR' ? RED : l === 'SLIDE' ? '#b98cff' : l === 'REST' || l === 'TIE' ? TXT : ACID })));
    } else if (mode === 'trans') {
      items.push(B([0, 6, 3, 1], 'DOWN', 'tbMod("down")', { on: TB.oct < 0, style: 'chip' }));
      items.push(B([3, 6, 3, 1], 'UP', 'tbMod("up")', { on: TB.oct > 0, style: 'chip' }));
      items.push(T([6, 6, 6, 1], (pend != null ? 'NEXT BAR: ' : '') + ((pend ?? tr) > 0 ? '+' : '') + (pend ?? tr) + ' ST', { align: 'c', size: 13, hue: ACID }));
      items.push(B([12, 6, 4, 1], 'RESET', 'NATIVE.tbTransReset()', { style: 'chip' }));
    } else {
      items.push(B([0, 6, 8, 1], 'BACK', 'tbBack()', { style: 'chip' }));
      items.push(B([8, 6, 8, 1], 'CLEAR', 'tbClear()', { style: 'chip', hue: RED }));
    }
    if (mode === 'time') {
      items.push(B([0, 8, 6, 1], 'NOTE', 'tbTime("note")', { hue: h, style: 'big' }));
      items.push(B([6, 8, 5, 1], 'TIE', 'tbTime("tie")', { hue: '#b98cff', style: 'big' }));
      items.push(B([11, 8, 5, 1], 'REST', 'tbTime("rest")', { hue: DIM, style: 'big' }));
    } else {
      let wi = 0;
      const whites = [], blacks = [];
      for (const [name, semi, black] of TB_KEYS) {
        const kjs = (mode === 'step' ? 'NATIVE.stepKey(' : 'tbKey(') + semi + ')';
        if (black) blacks.push(B([wi * 2 - .66, 8, 1.32, .6], name, kjs, { style: 'key-b' }));
        else { whites.push(B([wi * 2, 8, 2, 1], name, kjs, { style: 'key-w' })); wi++; }
      }
      items.push(...whites, ...blacks);
    }
    const notes = tbv.time.filter(t => t === 'note').length;
    const lp = profile(), learned = lp.n ? ' Learned from ' + lp.n + ' of your line' + (lp.n === 1 ? '' : 's') + '.' : '';
    const hint = mode === 'step' ? (HELP.takes ? 'TAKE ' + (HELP.pick + 1) + ' of 3 (' + HELP.kind + '): tap TAKE 1-3 to hear each one, KEEP the one you like, BACK for your line as it was. Any key keeps it too.' + learned
      : 'STEP ' + ((TB.scur || 0) % lastStep + 1) + ': tap a key to write that note here and move on' + (HELP.groove >= 0 ? ' (GROOVE ' + GROOVES[HELP.groove][0] + ': the keys fill its ○ steps, with its accents and slides)' : '') + '. ACCENT, SLIDE, UP, DOWN change the note you just wrote; TIE holds it, REST leaves a step empty. FINISH IT writes the rest of the bar from your first notes; ACID-IFY adds accents, slides and octave jumps.' + learned)
      : mode === 'trans' ? 'TRANS: tap a key to play the whole line in that key (C = as written). While running it changes on the next bar.'
      : mode === 'pitch' ? (TB.pcur >= tbv.pitch.length ? 'Next: note ' + (tbv.pitch.length + 1) + '. ' : 'Replacing note ' + (TB.pcur + 1) + ' of ' + tbv.pitch.length + '. ') + 'Play notes in order; ACCENT, SLIDE, UP and DOWN change the note you just played. Then TIME.'
        : 'Step ' + (TB.tcur + 1) + '. ' + notes + ' NOTE step' + (notes === 1 ? '' : 's') + ' use ' + tbv.pitch.length + ' note' + (tbv.pitch.length === 1 ? '' : 's') + (tbv.pitch.length && notes > tbv.pitch.length ? ' (they repeat)' : '') + '. Tap a step to jump to it.';
    const ms = APP.state.moments || [], r = APP.runtime, dn = dirNow();
    MOMENT_NAMES.forEach((n, i) => { const m = ms[i], pend = r.pendingMoment && r.pendingMoment.i === i;
      items.push(B([i * 3.2, 9, 3.2, 1], n, 'NATIVE.momGo(' + i + ')', { hold: 'NATIVE.momHold(' + i + ')', on: !!m && !pend && momentMatches(m), blink: pend || dn.hint === i, dim: !m, style: 'chip' })); });
    dirRow(items, 10, 0, 16, dn, true);
    items.push(T([0, 11, 16, 1], hint, { size: 9, hue: DIM, wrap: true }));
    return { cols: 16, rows: [36, 70, 70, 28, 28, mode === 'pitch' ? 52 : mode === 'step' ? 64 : 0.001, 38, mode === 'step' ? 40 : 0.001, 0, 36, 32, 40], full: true, items, live: DIR.mode !== 'off' && r.isPlaying };
  }

  const PANELS = { tabs, mix, mixoverview: mixOverview, pads, fx, xy, loops, tb };
  Object.assign(G.NATIVE, {
    ui: UI,
    panel(name) { const f = PANELS[name]; return f ? f() : null; },
    tab(id) {
      UI.tab = id;
      if (UI.tab === 'tb' && id !== 'tb') { helpSettle(); learnFromHand(); }
      if (id === 'tb') { TB.open = true; const p = tbEnsure(); if (TB.pcur > p[tbK()].pitch.length) TB.pcur = p[tbK()].pitch.length; try { HELP.sig = laneSig(p[tbL()]); } catch (e) {} } else TB.open = false;
      if (id !== 'loops') UI.momMenu = null;
    },
    // MIX
    conPage(id) { if (CON_PAGES.some(row => row[0] === id)) { CON.page = id; lset('acidx.conPage', id); } },
    mixSel(t) { UI.mixSel = t && (t === 'master' || TRACK_ORDER.includes(t)) && UI.mixSel !== t ? t : null; lset('acidx.nmixSel', UI.mixSel || ''); },
    mixResetCh(t) {
      if (!TRACK_ORDER.includes(t) || !mixChCount(t)) return;
      const m = activeMix(), params = APP.state.params;
      for (const [k] of MIX_ROWS) {
        const sp = mixSpec(t, k);
        if (k === 'decay' && (t === 'bass' || t === 'acid2')) params[t === 'bass' ? 'syn' : 'syn2'].decay = sp.def; else m[t][k] = sp.def;
      }
      if (engine.ctx) { engine.applyMixer(); engine.updateParams(); }
      commit(false); toast(mixName(t) + ' CHANNEL RESET');
    },
    conSet(t, v) { NATIVE.mixCellSet(t, CON.page, v); },
    mixCellSet(t, page, v) {
      if (!TRACK_ORDER.includes(t) || !MIX_ROWS.some(row => row[0] === page) || !Number.isFinite(v)) return;
      const sp = mixSpec(t, page);
      sp.set(Math.round(Math.max(sp.min, Math.min(sp.max, v))));
    },
    mixFilter() { UI.mixChangedOnly = !UI.mixChangedOnly; },
    mixLevelToggle() {
      UI.mixLevelMode = UI.mixLevelMode === 'classic' ? 'steady' : 'classic';
      lset('acidx.mfuxLevelMode', UI.mixLevelMode);
      if (engine.ctx) engine.applyRave(engine.ctx.currentTime, APP.state.params);
      toast(UI.mixLevelMode === 'classic' ? 'CLASSIC GLUE GAIN' : 'STEADY GLUE GAIN');
    },
    mixReset() {
      if (!mixTotal()) return;
      const m = activeMix(), params = APP.state.params;
      for (const t of TRACK_ORDER) for (const [k] of MIX_ROWS) {
        const sp = mixSpec(t, k);
        if (k === 'decay' && (t === 'bass' || t === 'acid2')) params[t === 'bass' ? 'syn' : 'syn2'].decay = sp.def;
        else m[t][k] = sp.def;
      }
      if (engine.ctx) { engine.applyMixer(); engine.updateParams(); }
      commit(false);
      toast('CHANNEL MIX RESET · MASTER & MUTES KEPT');
    },
    throwSend(t, k, on) { if (on) run(async () => { await ensureAudio(); engine.throwSend(t, k, true); })(); else if (engine.ctx) engine.throwSend(t, k, false); },
    muteSync() { MOM.sync = !MOM.sync; lset('acidx.muteSync', MOM.sync ? '1' : '0'); if (!MOM.sync && typeof momentFlushMix === 'function') momentFlushMix(); },
    // TRACE FX-BADGE-01: one lane dry (double-tap its E S badge on the JAM grid); a TB line also takes the 303 ECHO / SPACE knobs to 0
    dryTrack(t) {
      const m = activeMix(); if (!m[t]) return; m[t].echo = 0; m[t].space = 0;
      if (t === 'bass' || t === 'acid2') { const fx = APP.state.params.fx; fx.delay = 0; fx.verb = 0; }
      for (const k of ['echo', 'space']) if ((engine.throws || {})[t + ':' + k]) engine.throwSend(t, k, false);
      engine.applyMixer && engine.applyMixer(); engine.updateParams && engine.updateParams(); commit(false); toast((DOCK_NAMES[t] || t).toUpperCase() + ' DRY · UNDO BRINGS IT BACK');
    },
    // TRACE DRY-ALL-02: also the 303 ECHO / 303 SPACE knobs and any throw still held or latched, so one tap really is dry
    dryAll() {
      const m = activeMix(); for (const t of TRACKS) { m[t].echo = 0; m[t].space = 0; }
      const fx = APP.state.params.fx; fx.delay = 0; fx.verb = 0;
      for (const key of Object.keys(engine.throws || {})) { const [t, k] = key.split(':'); engine.throwSend(t, k, false); }
      engine.applyMixer && engine.applyMixer(); engine.updateParams && engine.updateParams(); commit(false); toast('ALL ECHO AND SPACE OFF · UNDO BRINGS THEM BACK');
    },
    // PADS
    padVoice(id) { KEYS.voice = id; KEYS.lastIdx = null; keysSave(); if (KEYS.rec) playTakeStart(); },
    padSnap() { APP.state.stab.snap = !APP.state.stab.snap; saveStateDebounced(); },
    // TRACE BT-LATENCY-01: over Bluetooth the sound comes out ~0.15-0.3 s after a tap; say so once (non-blocking) and point at SNAP
    audioRoute() { const a = G.__acidAudio || {}; if (a.bluetooth && !UI.btWarned) { UI.btWarned = true; toast('BLUETOOTH OUTPUT · THE SOUND LAGS ABOUT 0.2 S BEHIND YOUR TAPS · PADS → SNAP PUTS THEM ON THE BEAT', 6000); } if (!a.bluetooth) UI.btWarned = false; },
    padRec() { KEYS.rec = !KEYS.rec; KEYS.lastIdx = null; if (KEYS.rec) { playTakeStart(); if (!APP.runtime.isPlaying) toast('PRESS PLAY, THEN PLAY THE PADS TO RECORD'); } },
    padRep(n) { KEYS.rep = n; keysSave(); },
    padOct(d) { KEYS.oct = Math.max(-1, Math.min(2, KEYS.oct + d)); },
    padSlice(id) { KEYS.slice = id; keysSave && keysSave(); },
    padDown(k, pid, y) { keyDown(k, { pointerId: 'n' + pid, clientX: 1, clientY: 1 + Math.max(0, Math.min(1, y)) * 98 }, PADEL); },
    padUp(pid) { keyUp({ pointerId: 'n' + pid }); },
    // FX
    hearOriginal() { engine.abOriginal = !engine.abOriginal; engine.applySound && engine.applySound(); toast(engine.abOriginal ? 'ORIGINAL SOUND (NOT SAVED)' : 'NEW SOUND'); },
    qfxDown(i) { const req = UI.qfxHeld[i] = (UI.qfxHeld[i] || 0) + 1; _qfxActive[i] = true; run(async () => { await beginQfx(i); if (UI.qfxHeld[i] !== req || !_qfxActive[i]) stopQfx(i); })(); },
    qfxUp(i) { UI.qfxHeld[i] = (UI.qfxHeld[i] || 0) + 1; stopQfx(i); },
    qfxNext(i) { const el = $('qfx' + i + '-type'), n = QFX_TYPES[(QFX_TYPES.indexOf(el.value) + 1) % QFX_TYPES.length]; stopQfx(i); el.value = n; lset('acidx.nqfx', JSON.stringify([1, 2, 3, 4].map(j => $('qfx' + j + '-type').value))); },
    // XY
    xyMode(m) { $('xy-mode').value = m; lset('acidx.nxy', m); },
    xySnapT() { UI.xySnap = !UI.xySnap; lset('acidx.nxySnap', UI.xySnap ? '1' : '0'); },
    xyDown(x, y) {
      UI.xyN = (UI.xyN || 0) + 1;
      if (UI.xyN === 1 && UI.xySnap) UI.xyState = { syn: Object.assign({}, APP.state.params.syn), fx: Object.assign({}, APP.state.params.fx), mb: Object.assign({}, activeMix().bass) };
      run(async () => { await ensureAudio(); NATIVE.xyMove(x, y); })();
    },
    xyMove(x, y) { UI.xy = { x, y }; if (engine.ctx) applyXY(x, y); },
    xyUp() {
      UI.xyN = Math.max(0, (UI.xyN || 1) - 1); if (UI.xyN) return;
      const s = UI.xyState; UI.xyState = null;
      if (s) { Object.assign(APP.state.params.syn, s.syn); Object.assign(APP.state.params.fx, s.fx); Object.assign(activeMix().bass, s.mb); if (engine.ctx) { engine.updateParams(); engine.applyMixer && engine.applyMixer(); } }
      xyRelease(); saveStateDebounced();
    },
    // LOOPS
    momGo(i) { UI.momMenu = null; run(async () => { momentGo(i); })(); },
    momHold(i) { if ((APP.state.moments || [])[i]) UI.momMenu = i; else { UI.momMenu = null; momentCreate(i); } },
    momDo(what) { const i = UI.momMenu; UI.momMenu = null; if (i == null || !what) return; ({ save: momentSave, reset: momentReset, clear: momentClear })[what](i); },
    momQ(n) { MOM.q = n; lset('acidx.momentQ', String(n)); if (APP.runtime.pendingMoment) { APP.runtime.pendingMoment.q = n; momentFxSchedule(); } },
    momTog(k) { MOM[k] = !MOM[k]; lset('acidx.moment' + k[0].toUpperCase() + k.slice(1), MOM[k] ? '1' : '0'); toast(k === 'rise' ? (MOM.rise ? 'RISE ON: A RISER BUILDS WHILE A MOMENT COUNTS DOWN' : 'RISE OFF') : (MOM.gap ? 'GAP ON: ONE BEAT OF SILENCE BEFORE A MOMENT LANDS' : 'GAP OFF')); momentFxSchedule(); },
    kickTap(id) {
      const r = APP.runtime, kb = APP.state.kickBank; r.bankAuditionId = id;
      const k = kb.patches.find(x => x.id === id), what = k ? id.toUpperCase().replace('-', ' ') + ' · ' + k.name + ': ' + k.desc : 'ORIGINAL: THE KICK FROM THE KICK SCREEN, AS YOU SET IT';
      if (r.isPlaying) { r.pendingKick = id; toast(what + ' (NEXT BEAT)', 3200); }
      else { kb.active = id; run(auditionKick)(); toast(what, 3200); }
      commit(false);
    },
    kickPreview() { run(auditionKick)(); },
    // TB
    tbMode(m) { helpSettle(); TB.mode = m; if (m !== 'trans') lset('acidx.ntbMode', m); },
    stepCur(i) { helpSettle(); TB.scur = i; TB.mode = 'step'; },
    stepKey(semi) { hap(); G.NATIVE.stepWrite(clamp(semi + TB.oct * 12, -36, 36), false, false); },   // ACID-OCT-01: C2 up
    /* writes note n (accent a) at the STEP cursor and moves on; slide = glide into it from the step before (MPC keys held legato) */
    stepWrite(n, a, slide) {
      helpSettle();
      const p = tbEnsure(), lane = p[tbL()], len = stepLen(), g = HELP.groove >= 0 ? GROOVES[HELP.groove] : null, prev = TB.slast != null ? lane[TB.slast] : null;
      let i = (TB.scur || 0) % len;
      if (g && !gAt(g, i).on) { const j = grooveNext(i, len); for (let k = i; k !== j; k = (k + 1) % len) lane[k] = empty(); i = j; }   // GROOVE: on its next step
      if (slide && prev && prev.on) stepGroupEnd(prev).s = true;
      lane[i] = { ...C.createEmptyStep(), on: true, n, a: !!a || !!(g && gAt(g, i).a), gate: 60 }; stepNote(lane[i], n);
      let nx = (i + 1) % len;
      if (g) { nx = grooveNext(i, len); for (let k = (i + 1) % len; k !== nx; k = (k + 1) % len) lane[k] = empty(); }   // its rests stay rests
      if (g && gAt(g, i).s) stepGroupEnd(lane[i]).s = true;                      // the groove's slide: glide into the next note
      TB.slast = i; TB.scur = nx; if (typeof MSTEP !== 'undefined') MSTEP.idx = TB.scur; tbAudition(n, !!lane[i].a); stepTouch(); liveStart();
      return i;
    },
    // ACID-HELP-01
    helpGroove() { hap(); helpSettle(); HELP.groove = (HELP.groove + 1) % GROOVES.length; lset('acidx.ngroove', String(HELP.groove));
      const len = stepLen(), g = GROOVES[HELP.groove]; if (!gAt(g, (TB.scur || 0) % len).on) TB.scur = grooveNext((TB.scur || 0) % len, len);
      toast('GROOVE ' + g[0] + ': YOUR KEYS FILL ITS STEPS'); },
    helpGrooveOff() { hap(); HELP.groove = -1; lset('acidx.ngroove', '-1'); toast('GROOVE OFF: EVERY KEY WRITES THE NEXT STEP'); },
    helpLive() { hap(); HELP.live = !HELP.live; lset('acidx.nlive', HELP.live ? '1' : '0'); toast(HELP.live ? 'LIVE: THE LOOP STARTS WITH YOUR FIRST NOTE' : 'LIVE OFF'); },
    helpFinish() {
      hap(14); helpSettle();
      const lane = tbEnsure()[tbL()], len = stepLen();
      let keepTo = (TB.scur || 0) % len;
      if (!keepTo || !lane.slice(0, keepTo).some(isStart)) { let last = -1; for (let i = 0; i < len; i++) if (lane[i] && lane[i].on) last = i; keepTo = last + 1; }
      if (!lane.slice(0, Math.max(0, keepTo)).some(isStart)) return toast('PLAY 2-6 NOTES FIRST, THEN FINISH IT');
      let note = '';
      if (keepTo >= len) { keepTo = Math.floor(len / 2); note = ' (LINE WAS FULL: NEW SECOND HALF)'; }
      HELP.orig = lane.map(x => ({ ...x })); HELP.kind = 'FINISH IT';
      HELP.takes = takeOrder().map(st => ({ style: st, name: STYLES[st].name, lane: finishTake(HELP.orig, len, keepTo, st) }));
      helpShow(0); toast('3 TAKES FROM YOUR FIRST ' + keepTo + ' STEPS' + note);
    },
    helpAcidify() {
      hap(14); helpSettle();
      const lane = tbEnsure()[tbL()], len = stepLen();
      if (lane.slice(0, len).filter(isStart).length < 2) return toast('WRITE A FEW NOTES FIRST');
      HELP.orig = lane.map(x => ({ ...x })); HELP.kind = 'ACID-IFY';
      HELP.takes = [['LIGHT', .8], ['MORE', 1.05], ['HEAVY', 1.3]].map(([nm, l]) => ({ style: null, name: nm, lane: acidifyTake(HELP.orig, len, l) }));
      helpShow(0); toast('3 TAKES: SAME NOTES, MORE ACID');
    },
    helpTake(k) { hap(); if (HELP.takes && HELP.takes[k]) helpShow(k); },
    helpKeep() { hap(14); if (!HELP.takes) return; const t = HELP.takes[HELP.pick]; learnAdd(tbPattern()[tbL()], stepLen(), t && t.style); HELP.takes = null; commit(false); toast('KEPT'); },
    helpBack() { hap(); if (!HELP.takes) return; const lane = tbEnsure()[tbL()]; for (let i = 0; i < C.NS; i++) lane[i] = { ...HELP.orig[i] }; HELP.takes = null; stepTouch(); toast('BACK TO YOUR LINE'); },
    stepMod(kind) {
      helpSettle(); hap(); const s = stepLast();
      if (kind === 'up' || kind === 'down') { TB.oct = clamp(TB.oct + (kind === 'up' ? 1 : -1), -1, 1); if (s) { stepNote(s, clamp(s.n + (kind === 'up' ? 12 : -12), -36, 36)); tbAudition(s.n, s.a); stepTouch(); } return; }
      if (!s) return toast('PLAY A NOTE FIRST');
      if (kind === 'a') { s.a = !s.a; if (s.a) tbAudition(s.n, true); } else { const e = stepGroupEnd(s); e.s = !e.s; }
      stepTouch();
    },
    stepTie() {
      helpSettle(); hap(); const lane = tbEnsure()[tbL()], len = stepLen(), i = (TB.scur || 0) % len, prev = i > 0 ? lane[i - 1] : null;
      if (!prev || !prev.on) return toast('TIE HOLDS THE NOTE BEFORE IT: WRITE A NOTE FIRST');
      const slid = !!prev.s; prev.s = false; lane[i] = { ...C.createEmptyStep(), on: true, n: prev.n, t: true, s: slid, gate: 60 };
      TB.scur = (i + 1) % len; if (typeof MSTEP !== 'undefined') MSTEP.idx = TB.scur; stepTouch();
    },
    stepRest() {
      helpSettle(); hap(); const lane = tbEnsure()[tbL()], len = stepLen(), i = (TB.scur || 0) % len;
      lane[i] = { ...C.createEmptyStep() }; for (let k = i + 1; k < C.NS && lane[k] && lane[k].on && lane[k].t; k++) lane[k] = { ...C.createEmptyStep() };
      if (TB.slast === i) TB.slast = null; TB.scur = (i + 1) % len; if (typeof MSTEP !== 'undefined') MSTEP.idx = TB.scur; stepTouch();
    },
    stepBack() { hap(); const len = stepLen(); TB.scur = ((TB.scur || 0) % len + len - 1) % len; if (typeof MSTEP !== 'undefined') MSTEP.idx = TB.scur; },
    stepClear() {
      helpSettle(); hap(14); const now = performance.now(); if (now - (TB.clearArm || 0) > 2200) { TB.clearArm = now; toast('TAP CLEAR AGAIN TO EMPTY EVERY STEP'); return; }
      TB.clearArm = 0; const lane = tbEnsure()[tbL()]; for (let k = 0; k < C.NS; k++) lane[k] = { ...C.createEmptyStep() };
      TB.scur = 0; TB.slast = null; if (typeof MSTEP !== 'undefined') MSTEP.idx = 0; stepTouch();
    },
    tbWave() { const s = tbSyn(); s.wave = s.wave === 'square' ? 'sawtooth' : 'square'; engine.updateParams && engine.updateParams(); commit(false); },
    tbKnob(k, v) {
      const L = tbL(), n = Math.round(v);
      if (k === 'echo') { activeMix()[L].echo = Math.max(0, Math.min(100, n)); engine.applyMixer && engine.applyMixer(); }
      else if (k === 'shift') APP.state.params.engine.shift[L] = Math.max(-50, Math.min(50, n));
      else if (k === 'last') { const x = Math.max(1, Math.min(C.NS, n)); APP.state.params.engine.poly[L] = x >= C.NS ? null : x; }
      else { tbSyn()[k] = Math.max(0, Math.min(100, n)); engine.updateParams && engine.updateParams(); }
    },
    tbTimeCur(i) { TB.tcur = i; TB.mode = 'time'; },
    tbPitchCur(i) { const p = tbEnsure(); TB.pcur = Math.min(i, p[tbK()].pitch.length); TB.mode = 'pitch'; },
    tbTransReset() { TB.oct = 0; tbTranspose(0); },
    tbUndo() { undo(); setTimeout(() => { const p = tbPattern(); p[tbK()] = tbFromLane(p); p[tbS()] = tbHash(p[tbL()].map(s => C.migrateStep(s))); }, 30); }
  });
  // a pad element for the app's pad code: hit height is the pad's own 0..1
  const PADEL = { getBoundingClientRect: () => ({ left: 0, top: 1, width: 100, height: 98, right: 100, bottom: 99 }) };
  // the page's drawing hooks the play screens would otherwise trigger: here they only say "redraw"
  for (const n of ['syncDock', 'momentSync', 'playSync', 'playStrips', 'dirSync', 'gridLabelSync', 'syncSoundUps', 'conSync', 'dmoSync', 'conFaderSync', 'syncStabUI', 'tbTick'])
    if (typeof G[n] === 'function') G[n] = function () { NATIVE.__dirty && NATIVE.__dirty(n); };
  boot();
})();
