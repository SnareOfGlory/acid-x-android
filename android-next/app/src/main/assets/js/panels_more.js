/* ACID-X N pass 3: VOX (vocals), SAMPLES, DECK, MIDI LEARN, ElevenLabs VOICE, ENHANCE and motion recording, as panels
 * (drawn by PanelView.java; see panels.js for the item types). Everything calls the page's own functions.
 * Files come in from the phone's picker as blobs: NATIVE.fileIn(key, name, mime, purpose, arg).
 * New item type here:  wave {r, peaks:[min,max,...], marks:[s...], dur, play, hue, mark:'..{i}..{t}..'}  (draggable marks) */
(function () {
  'use strict';
  const G = globalThis, N = G.NATIVE, UI = N.ui;
  const q = JSON.stringify;
  const ACID = '#b8ff00', RED = '#ff3b5b', DIM = '#a0a0aa', VOXC = '#ff8fb0', DECKC = '#ff7700', MIDIC = '#3fd0e6';
  const B = (r, label, tap, o) => Object.assign({ t: 'btn', r, label, tap }, o || {});
  const T = (r, text, o) => Object.assign({ t: 'text', r, text }, o || {});
  const runT = f => run(async () => { try { await f(); } catch (e) { toast(String(e && e.message || e).toUpperCase().slice(0, 90), 4000); } })();
  const ls = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  Object.assign(UI, { jam: 'sound', mic: null, deckBpm: null, elText: '' });

  // waveform peaks for a buffer range: [min,max] pairs, `n` columns
  function peaks(buf, from, to, n, gain) {
    if (!buf) return [];
    const d = buf.getChannelData(0), sr = buf.sampleRate, a = Math.max(0, Math.floor(from * sr)), b = Math.min(d.length, Math.ceil(to * sr)), out = [];
    const step = Math.max(1, Math.floor((b - a) / n));
    for (let x = 0; x < n; x++) {
      let lo = 0, hi = 0;
      for (let i = a + x * step, e = Math.min(b, i + step); i < e; i += Math.max(1, step >> 6)) { const v = d[i] * (gain || 1); if (v < lo) lo = v; if (v > hi) hi = v; }
      out.push(Math.max(-1, +lo.toFixed(3)), Math.min(1, +hi.toFixed(3)));
    }
    return out;
  }
  const W = new Map();   // peaks cache: key -> array
  function peaksCached(key, f) { if (!W.has(key)) { if (W.size > 12) W.clear(); W.set(key, f()); } return W.get(key); }

  // ---------------- files in ----------------
  N.fileIn = (key, name, mime, purpose, arg) => runT(async () => {
    const bytes = __host.blobGet(key); __host.blobDel(key);
    if (!bytes) throw new Error('Could not read that file');
    const file = new File([bytes], name || 'audio', { type: mime || '' });
    await ensureAudio();
    if (purpose === 'sample') { await loadDrumSample(arg, file); }
    else if (purpose === 'kickpad') { const a = await addAudioFile(file, 'sample'), k = APP.state.kickBank.patches.find(x => x.id === arg); if (k) { k.sampleId = a.id; commit(false); toast('SAMPLE ON ' + arg.toUpperCase().replace('-', ' ')); } }
    else if (purpose === 'deck') {
      engine.stopDeck(); const a = await addAudioFile(file);
      engine.deck.buffer = a.buffer; engine.deck.assetId = a.id; engine.deck.offset = 0; UI.deckBpm = null; toast('DECK: ' + a.name.toUpperCase());
    } else if (purpose === 'vocal') { await vocalAddBytes(bytes, (name || 'Vocal').replace(/\.[^.]+$/, ''), 'file', mime || 'audio/mpeg'); toast('VOCAL ADDED'); }
    else if (purpose === 'project') { await importProjectJSON(file); }
    N.__dirty('file');
  });

  // ---------------- VOX: vocals ----------------
  N.vocRec = () => {
    if (UI.mic) {
      const r = JSON.parse(__host.micStop()); clearTimeout(UI.mic.timer); UI.mic = null;
      if (r.err) return toast(r.err.toUpperCase());
      const bytes = __host.blobGet(r.key); __host.blobDel(r.key);
      if (!bytes || r.len < r.sr * .15) return toast('THE RECORDING WAS TOO SHORT');
      const d = new Date(), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      const td = micTidyWav(bytes);   // TRACE MIC-TIDY-01: leading silence off, peak at -1 dB
      runT(async () => { await ensureAudio(); await vocalAddBytes(td.bytes, 'Mic ' + hm, 'mic', 'audio/wav'); toast('RECORDING ADDED' + (td.trimmedMs > 30 ? ' · ' + td.trimmedMs + ' MS OF SILENCE CUT' : '') + ' · LEVELLED ' + (td.gainDb >= 0 ? '+' : '') + td.gainDb + ' DB · TAP THE PADS'); N.__dirty('vox'); });
    } else {
      const e = __host.micStart(); if (e) return toast(String(e).toUpperCase());
      UI.mic = { t0: performance.now(), timer: setTimeout(() => UI.mic && N.vocRec(), 20000) };
      toast('RECORDING · TAP STOP WHEN DONE (20 S MAX)');
    }
  };
  N.vocPick = d => { const v = APP.state.vocal, i = v.clips.findIndex(c => c.id === v.active), n = v.clips.length; if (!n) return; v.active = v.clips[((i < 0 ? 0 : i) + d + n) % n].id; commit(false); };
  N.vocDel = () => { const v = APP.state.vocal, c = vocClip(); if (!c) return; v.clips = v.clips.filter(x => x.id !== c.id); v.active = v.clips[0] ? v.clips[0].id : null; commit(false); toast('VOCAL REMOVED · UNDO BRINGS IT BACK'); };
  N.vocPad = which => vocPadDown(which === 'phrase' ? 'phrase' : +which);
  N.vocThrow = on => { if (on) runT(async () => { await ensureAudio(); engine.vocalThrow(true); }); else if (engine.ctx) engine.vocalThrow(false); };
  N.vocLoop = () => { const L = APP.state.vocal.loop; L.on = !L.on; VOC.anchor = null; commit(false); if (L.on && !APP.runtime.isPlaying) toast('VOCAL LOOP ARMED · STARTS WITH PLAY'); };
  N.vocBars = b => { APP.state.vocal.loop.bars = b; VOC.anchor = null; commit(false); };
  N.vocFx = (k, v) => { APP.state.vocal.fx[k] = Math.round(v); vocEnsureFx(); };
  // a mark: 0 = start, 1-3 = chops, 4 = end; kept in order with 20 ms between
  N.vocMark = (i, t) => {
    const c = vocClip(), b = vocBuffer(c); if (!c || !b) return;
    const pts = [c.start, ...c.chops, c.end], g = .02;
    pts[i] = Math.max(i ? pts[i - 1] + g : 0, Math.min(i < 4 ? pts[i + 1] - g : b.duration, t));
    c.start = +pts[0].toFixed(3); c.chops = pts.slice(1, 4).map(x => +x.toFixed(3)); c.end = +pts[4].toFixed(3);
  };
  function vox() {
    const v = APP.state.vocal, c = vocClip(), b = vocBuffer(c), ok = !!(c && b), items = [], n = v.clips.length, idx = v.clips.findIndex(x => x.id === v.active);
    if (c && !b) { const a = engine.assets.get(c.id); if (a && !a.buffer && a.bytes && !a._loading) { a._loading = 1; __nativeDecode(a.bytes.slice(0)).then(x => { a.buffer = x; a._loading = 0; N.__dirty('vox'); }, () => { a._loading = 0; }); } }
    const recS = UI.mic ? ((performance.now() - UI.mic.t0) / 1000).toFixed(1) + ' S' : '';
    items.push(B([0, 0, 3, 1], UI.mic ? '■ STOP ' + recS : '● REC', '@mic', { on: !!UI.mic, hue: RED, blink: false }));
    items.push(B([3, 0, 3, 1], 'IMPORT', '@pick:vocal', { style: 'chip' }));
    items.push(B([6, 0, 3, 1], 'VOICE AI', '@sheet:eleven', { style: 'chip', sub: 'ElevenLabs' }));
    items.push(B([9, 0, 3, 1], 'DELETE', 'NATIVE.vocDel()', { style: 'chip', hue: RED, dim: !c }));
    items.push(B([0, 1, 1.5, 1], '‹', 'NATIVE.vocPick(-1)', { style: 'chip', dim: n < 2 }));
    items.push(T([1.5, 1, 9, 1], c ? (idx + 1) + ' / ' + n + ' · ' + (engine.assets.has(c.id) ? '' : '(audio missing) ') + c.name : 'No vocal yet: REC, IMPORT or VOICE AI', { align: 'c', size: 10, hue: c ? VOXC : DIM }));
    items.push(B([10.5, 1, 1.5, 1], '›', 'NATIVE.vocPick(1)', { style: 'chip', dim: n < 2 }));
    if (ok) {
      const pk = peaksCached([c.id, c.gain].join('|'), () => peaks(b, 0, b.duration, 160, c.gain));
      items.push({ t: 'wave', r: [0, 2, 12, 1], peaks: pk, dur: b.duration, marks: [c.start, ...c.chops, c.end], hue: VOXC, mark: 'NATIVE.vocMark({i},{t})', done: 'commit(false)', label: 'drag the marks: start · 1 · 2 · 3 · end' });
    } else items.push(T([0, 2, 12, 1], c ? 'Loading the audio…' : 'Record or import a vocal. It is trimmed and cut into 4 slices by itself.', { align: 'c', size: 10, hue: DIM, wrap: true }));
    items.push({ t: 'pad', r: [0, 3, 4, 1], label: 'PHRASE', hue: VOXC, down: 'NATIVE.vocPad("phrase")', up: '' });
    for (let i = 0; i < 4; i++) items.push({ t: 'pad', r: [4 + i * 2, 3, 2, 1], label: String(i + 1), hue: VOXC, down: 'NATIVE.vocPad(' + i + ')', up: '' });
    items.push(B([0, 4, 2.4, 1], v.loop.on ? 'LOOP ON' : 'LOOP', 'NATIVE.vocLoop()', { on: v.loop.on, hue: VOXC }));
    [[0, 'FIT'], [1, '1'], [2, '2'], [4, '4'], [8, '8']].forEach(([bb, l], i) => items.push(B([2.4 + i * 1.32, 4, 1.32, 1], l, 'NATIVE.vocBars(' + bb + ')', { on: v.loop.bars === bb, style: 'chip' })));
    items.push({ t: 'pad', r: [9, 4, 3, 1], label: 'THROW', hue: VOXC, latch: true, style: 'small', down: 'NATIVE.vocThrow(true)', up: 'NATIVE.vocThrow(false)' });
    VOC_FX.forEach(([k, label, min, max, fmt], i) => items.push({ t: 'knob', r: [i * 2, 5, 2, 1], id: 'voc.' + k, label: label.toUpperCase(), hue: VOXC, min, max, def: { filter: 0, pitch: 0, crush: 0, delay: 20, verb: 15, level: 80 }[k], value: v.fx[k], text: fmt(v.fx[k]), set: 'NATIVE.vocFx(' + q(k) + ',{v})', done: 'commit(false)' }));
    items.push(T([0, 6, 12, 1], 'PADS › VOX plays the 4 slices up and down the keys, and ● REC there records them into the loop.', { size: 8.5, hue: DIM, wrap: true }));
    return { cols: 12, rows: [36, 26, 0, 58, 32, 66, 26], flex: 92, items, live: !!UI.mic };
  }

  // ---------------- ElevenLabs (VOICE AI) ----------------
  N.elKey = k => { k = String(k || '').trim(); if (k.length < 16) return toast('THAT DOES NOT LOOK LIKE AN ELEVENLABS API KEY'); try { localStorage.setItem(EL_KEY, k); } catch (e) {} runT(elLoadVoices); };
  N.elForget = () => { try { localStorage.removeItem(EL_KEY); } catch (e) {} toast('API KEY REMOVED'); };
  N.elVoice = d => { const p = elPrefs(), vs = p.voices || []; if (!vs.length) return; const i = vs.findIndex(x => x.id === p.voiceId); elSavePrefs({ voiceId: vs[((i < 0 ? 0 : i) + d + vs.length) % vs.length].id }); };
  N.elModel = d => { const p = elPrefs(), ms = p.models && p.models.length ? p.models : [{ id: 'eleven_multilingual_v2' }]; const i = ms.findIndex(x => x.id === p.modelId); elSavePrefs({ modelId: ms[((i < 0 ? 0 : i) + d + ms.length) % ms.length].id }); };
  N.elStab = v => elSavePrefs({ stability: Math.round(v) });
  N.elSay = text => { UI.elText = String(text || '').slice(0, 2000); $('voc-text').value = UI.elText; runT(async () => { await ensureAudio(); await elGenerate(); N.__dirty('vox'); }); };
  function eleven() {
    const p = elPrefs(), key = !!elKey(), vs = p.voices || [], v = vs.find(x => x.id === p.voiceId), ms = p.models || [], m = ms.find(x => x.id === p.modelId), items = [];
    items.push(T([0, 0, 9, 1], 'VOICE AI · ElevenLabs text to speech', { size: 11, hue: VOXC }));
    items.push(B([9, 0, 3, 1], 'CLOSE', '@close', { style: 'chip' }));
    items.push(B([0, 1, 6, 1], key ? 'API KEY SAVED ✓' : 'ADD API KEY', '@prompt:elkey:Paste your ElevenLabs API key', { on: !key, hue: VOXC }));
    items.push(B([6, 1, 3, 1], 'LOAD VOICES', 'runT_el()', { style: 'chip', dim: !key }));
    items.push(B([9, 1, 3, 1], 'FORGET KEY', 'NATIVE.elForget()', { style: 'chip', hue: RED, dim: !key }));
    items.push(B([0, 2, 1.5, 1], '‹', 'NATIVE.elVoice(-1)', { style: 'chip' }));
    items.push(T([1.5, 2, 9, 1], v ? 'VOICE: ' + v.name + (v.cat && v.cat !== 'premade' ? ' (yours)' : '') : key ? 'Tap LOAD VOICES' : 'Add your API key first', { align: 'c', size: 11, hue: v ? '#ffffff' : DIM }));
    items.push(B([10.5, 2, 1.5, 1], '›', 'NATIVE.elVoice(1)', { style: 'chip' }));
    items.push(B([0, 3, 1.5, 1], '‹', 'NATIVE.elModel(-1)', { style: 'chip' }));
    items.push(T([1.5, 3, 9, 1], 'MODEL: ' + (m ? m.name : 'Eleven Multilingual v2'), { align: 'c', size: 10, hue: DIM }));
    items.push(B([10.5, 3, 1.5, 1], '›', 'NATIVE.elModel(1)', { style: 'chip' }));
    const st = p.stability ?? 75;
    items.push({ t: 'knob', r: [0, 4, 3, 1], id: 'el.stab', label: 'STABILITY', hue: VOXC, min: 0, max: 100, def: 75, value: st, text: String(st), set: 'NATIVE.elStab({v})', done: '' });
    items.push(T([3, 4, 9, 1], 'Higher = flatter, deadpan. Lower = more expressive.', { size: 9, hue: DIM, wrap: true }));
    items.push(B([0, 5, 12, 1], VOC.busy ? 'GENERATING…' : 'TYPE A LINE AND GENERATE', '@prompt:eltext:What should the voice say?', { on: key && !VOC.busy, hue: VOXC, dim: !key || VOC.busy }));
    items.push(T([0, 6, 12, 1], ($('voc-status').textContent || 'The line lands in VOX, trimmed and cut into 4 slices.') + (UI.elText ? ' Last line: "' + UI.elText.slice(0, 60) + '"' : ''), { size: 9, hue: DIM, wrap: true }));
    return { cols: 12, rows: [36, 44, 36, 30, 70, 50, 46], items };
  }
  G.runT_el = () => runT(elLoadVoices);

  // ---------------- SAMPLES ----------------
  // SAMPLE-CLEAR-01: CLEAR takes the sample off the lane; the lane plays its own sound again
  const laneSound = t => { const L = ACID_DRUM_MODELS[t], id = L ? acidDrumModel(t, APP.state.params.drm) : null, m = L && L.find(x => x.id === id); return m ? m.name : 'ITS SYNTH'; };
  N.sampleClear = t => { if (!APP.state.sampleRefs[t]) return toast('NO SAMPLE ON ' + t.toUpperCase()); APP.state.sampleRefs[t] = null; APP.state.samplesMeta[t] = null; APP.runtime.samples[t] = null; commit(false); toast(t.toUpperCase() + ' SAMPLE CLEARED: BACK TO ' + laneSound(t)); };
  N.sampleHear = t => runT(async () => { await ensureAudio(); engine.triggerDrum(t, { ...C.createEmptyStep(), on: true, l: { vel: 100 } }, engine.ctx.currentTime + .02, APP.state.params.drm, secondsPer16th(), APP.state.kickBank.active); });
  function samples() {
    const items = [], S = APP.state;
    items.push(T([0, 0, 9, 1], 'SAMPLES · put your own sound on a drum lane', { size: 11, hue: ACID }));
    items.push(B([9, 0, 3, 1], 'CLOSE', '@close', { style: 'chip' }));
    ['kick', 'snare', 'hat', 'clap'].forEach((t, i) => {
      const m = S.samplesMeta[t], has = !!S.sampleRefs[t], miss = has && !engine.assets.has(S.sampleRefs[t]);
      items.push(T([0, 1 + i, 2.2, 1], t.toUpperCase(), { size: 11, hue: TRACK_HUE[t] }));
      items.push(T([2.2, 1 + i, 4.3, 1], has ? (miss ? '(missing) ' : '') + (m && m.name || 'sample') : 'synth', { size: 9.5, hue: has ? '#ffffff' : DIM }));
      items.push(B([6.5, 1 + i, 2, 1], 'LOAD', '@pick:sample:' + t, { style: 'chip' }));
      items.push(B([8.5, 1 + i, 1.7, 1], '▶', 'NATIVE.sampleHear(' + q(t) + ')', { style: 'chip' }));
      items.push(B([10.2, 1 + i, 1.8, 1], 'CLEAR', 'NATIVE.sampleClear(' + q(t) + ')', { style: 'chip', hue: RED, dim: !has }));
    });
    items.push(T([0, 5, 12, 1], 'WAV, MP3 or FLAC (and M4A / OGG on most phones). The file is kept on the phone and goes into SAVE PROJECT. The lane\'s pitch, decay and level knobs still work on it. CLEAR takes it off the lane and the lane plays its own sound again.', { size: 9, hue: DIM, wrap: true }));
    return { cols: 12, rows: [36, 44, 44, 44, 44, 52], items };
  }

  // ---------------- KICKS (TRACE KICK-FORGE-01): every kick type, by family; tap one to hear it and use it ----------------
  N.kickSet = id => { drumModelSet('kick', id); };
  function kicks() {
    const items = [], L = ACID_DRUM_MODELS.kick.filter(x => !x.hide), cur = acidDrumModel('kick', APP.state.params.drm), rows = [36];   // KICK-PUNCH-01: near-duplicates hidden
    items.push(T([0, 0, 9, 1], 'KICK · tap one to hear it and use it', { size: 11, hue: TRACK_HUE.kick }));
    items.push(B([9, 0, 3, 1], 'CLOSE', '@close', { style: 'chip' }));
    let r = 1;
    if (APP.state.sampleRefs.kick) {   // SAMPLE-CLEAR-01: a sample on the kick lane plays instead of any of these
      const nm = (APP.state.samplesMeta.kick && APP.state.samplesMeta.kick.name) || 'a sample';
      items.push(T([0, r, 8.5, 1], 'The kick lane is playing ' + nm + ', not these kicks.', { size: 9.5, hue: '#ffffff', wrap: true }));
      items.push(B([8.5, r, 3.5, 1], 'CLEAR SAMPLE', 'NATIVE.sampleClear("kick")', { style: 'chip', hue: RED }));
      rows.push(44); r++;
    }
    for (const g of [...new Set(L.map(m => m.grp))]) {
      items.push(T([0, r, 12, 1], g, { size: 9.5, hue: DIM })); rows.push(22); r++;
      const ms = L.filter(m => m.grp === g);
      ms.forEach((m, i) => items.push(B([(i % 3) * 4, r + Math.floor(i / 3), 4, 1], m.name, 'NATIVE.kickSet(' + q(m.id) + ')', { style: 'chip', on: m.id === cur })));
      for (let k = 0; k < Math.ceil(ms.length / 3); k++) rows.push(44);
      r += Math.ceil(ms.length / 3);
    }
    const m = L.find(x => x.id === cur) || L[0];
    items.push(T([0, r, 12, 1], m.name + ' · ' + m.desc + '. PITCH, DECAY, TONE and PUNCH on the kick lane still shape it.', { size: 9.5, hue: '#ffffff', wrap: true })); rows.push(46); r++;
    // TRACE KICK-FORGE-UNIFY-01 (build 30): the BUILD / DROP kicks (the kick bank, on LOOPS until now) are a group here, with their
    // pad samples: every kick choice in one place. ORIGINAL = the kick picked above; BUILD = it lighter; DROP = it heavier.
    const kb = APP.state.kickBank, act = kb.active, pk = APP.runtime.pendingKick, sel = APP.runtime.bankAuditionId || act, KC = '#ff7a45';
    // KICK-PUNCH-01 (build 40): one BUILD and one DROP (was four of each), in one row with ORIGINAL
    items.push(T([0, r, 12, 1], 'ORIGINAL · BUILD (the kick lighter) · DROP (heavier) · switches on the next bar', { size: 9.5, hue: DIM })); rows.push(22); r++;
    const bd = role => kb.patches.find(k => k.role === role && act === k.id) || kb.patches.find(k => k.role === role && k.letter === 'A');
    items.push(B([0, r, 4, 1], 'ORIGINAL', 'NATIVE.kickTap("original")', { sub: m.name, on: act === 'original', blink: pk === 'original', hue: KC }));
    ['build', 'drop'].forEach((role, i) => { const k = bd(role); if (k) items.push(B([4 + i * 4, r, 4, 1], role.toUpperCase(), 'NATIVE.kickTap(' + q(k.id) + ')', { sub: k.name + (k.sampleId ? ' *' : ''), on: act === k.id, blink: pk === k.id, hue: KC })); });
    rows.push(48); r++;
    items.push(B([0, r, 6, 1], 'PAD SAMPLE', sel === 'original' ? '@pick:sample:kick' : '@pick:kickpad:' + sel, { style: 'chip', sub: sel === 'original' ? 'ON THE LANE' : sel.split('-')[0].toUpperCase() }));
    items.push(B([6, r, 6, 1], 'RESET PAD', 'NATIVE.kickPadReset()', { style: 'chip', hue: RED, sub: sel === 'original' ? 'CLEAR LANE SAMPLE' : 'SYNTH AGAIN' })); rows.push(44); r++;
    const kp = kb.patches.find(k => k.id === sel), smp = kp && kp.sampleId && engine.assets.get(kp.sampleId);
    items.push(T([0, r, 12, 1], kp ? kp.id.toUpperCase().replace('-', ' ') + ' · ' + kp.desc + (smp ? ' · pad sample: ' + smp.name : '') : 'ORIGINAL · the kick you picked above, as you set it', { size: 9.5, hue: '#ffffff', wrap: true })); rows.push(40);
    return { cols: 12, rows, items };
  }
  N.kickPadReset = () => {
    const id = APP.runtime.bankAuditionId || APP.state.kickBank.active, kb = APP.state.kickBank;
    if (id === 'original') return N.sampleClear('kick');
    const i = kb.patches.findIndex(k => k.id === id); if (i < 0) return;
    kb.patches[i] = { ...KICK_PRESETS[i], sampleId: null }; commit(false); toast(id.toUpperCase().replace('-', ' ') + ': SYNTH PATCH AGAIN');
  };

  // ---------------- KEY (TRACE SCALE-DICE-01): the key part of the JAM key + dice pill ----------------
  N.diceMutate = () => mutateRiff();
  N.diceNew = () => newRiff();
  N.scaleSet = (root, mode) => { setScale(root, mode); };
  N.scaleOff = () => scaleOff();
  function scale() {
    const sc = APP.state.params.scale, on = sc.lock && sc.mode !== 'chromatic', items = [];
    items.push(T([0, 0, 9, 1], 'KEY · ' + scaleLabel() + ' · the 303 lines, the dice and new notes stay in it', { size: 11, hue: ACID }));
    items.push(B([9, 0, 3, 1], 'CLOSE', '@close', { style: 'chip' }));
    const modes = Object.keys(C.SCALE_INTERVALS).filter(m => m !== 'chromatic');
    modes.forEach((m, i) => items.push(B([(i % 4) * 3, 1 + Math.floor(i / 4), 3, 1], m.toUpperCase(), 'NATIVE.scaleSet(null,' + q(m) + ')', { style: 'chip', on: on && sc.mode === m })));
    NOTE_NAMES.forEach((n, i) => items.push(B([(i % 6) * 2, 3 + Math.floor(i / 6), 2, 1], n, 'NATIVE.scaleSet(' + i + ',' + q(on ? sc.mode : 'minor') + ')', { style: 'chip', on: on && sc.root === i })));
    items.push(B([0, 5, 4, 1], 'KEY OFF', 'NATIVE.scaleOff()', { style: 'chip', on: !on }));
    items.push(B([4, 5, 4, 1], '🎲 CHANGE SOME', 'NATIVE.diceMutate()', { hue: ACID, sub: '15-25 % of the line' }));
    items.push(B([8, 5, 4, 1], '🎲 NEW LINE', 'NATIVE.diceNew()', { hue: ACID, sub: 'keeps the sound' }));
    items.push(T([0, 6, 12, 1], 'Picking a key moves notes that are off it into it (UNDO puts them back). The dice works on the TB line you last picked (303 or TB 2). On JAM: tap 🎲 to change some notes, hold it for a whole new line.', { size: 9, hue: DIM, wrap: true }));
    return { cols: 12, rows: [36, 40, 40, 40, 40, 46, 52], items };
  }

  // ---------------- DECK ----------------
  N.deckPlay = () => runT(async () => { await ensureAudio(); if (!engine.deck.buffer) return toast('LOAD AN AUDIO FILE INTO THE DECK'); if (engine.deck.isPlaying) engine.stopDeck(); else engine.startDeck(); });
  N.deckRewind = () => { const on = engine.deck.isPlaying; engine.stopDeck(); engine.deck.offset = 0; if (on) engine.startDeck(); };
  N.deckSet = (k, v) => { APP.state.params.deck[k] = Math.round(v); engine.updateDeckParams && engine.updateDeckParams(); };
  N.deckBpm = () => { const d = engine.deck; if (!d.buffer) return toast('NO DECK FILE'); let from = engine.deckPosition(); if (d.buffer.duration - from < 2) from = 0; const e = analyzeBPM(d.buffer, from); if (!e) return toast('NO STABLE BPM ESTIMATE'); UI.deckBpm = Math.round(e * APP.state.params.deck.speed / 100); toast('DECK ≈ ' + e + ' BPM · TAP USE ' + UI.deckBpm + ' TO MATCH'); };
  N.deckUseBpm = () => { if (!UI.deckBpm) return; N.setBpm(UI.deckBpm); toast('TEMPO ' + UI.deckBpm + ' BPM'); };
  N.deckSeek = t => { const d = engine.deck; if (!d.buffer) return; const on = d.isPlaying; engine.stopDeck(); d.offset = Math.max(0, Math.min(d.buffer.duration - .01, t)); if (on) engine.startDeck(); };
  function deck() {
    const d = engine.deck, b = d.buffer, p = APP.state.params.deck, items = [], a = d.assetId && engine.assets.get(d.assetId);
    items.push(T([0, 0, 9, 1], 'DECK · play a track or loop along with the jam', { size: 11, hue: DECKC }));
    items.push(B([9, 0, 3, 1], 'CLOSE', '@close', { style: 'chip' }));
    items.push(B([0, 1, 3, 1], 'LOAD', '@pick:deck', { style: 'chip' }));
    items.push(B([3, 1, 3, 1], d.isPlaying ? '■ STOP' : '▶ PLAY', 'NATIVE.deckPlay()', { on: d.isPlaying, hue: DECKC, dim: !b }));
    items.push(B([6, 1, 3, 1], 'REWIND', 'NATIVE.deckRewind()', { style: 'chip', dim: !b }));
    items.push(B([9, 1, 3, 1], UI.deckBpm ? 'USE ' + UI.deckBpm : 'FIND BPM', UI.deckBpm ? 'NATIVE.deckUseBpm()' : 'NATIVE.deckBpm()', { style: 'chip', dim: !b, on: !!UI.deckBpm }));
    if (b) items.push({ t: 'wave', r: [0, 2, 12, 1], peaks: peaksCached('deck|' + d.assetId, () => peaks(b, 0, b.duration, 220, 1)), dur: b.duration, marks: [], play: engine.deckPosition(), hue: DECKC, seek: 'NATIVE.deckSeek({t})', label: a ? a.name : '' });
    else items.push(T([0, 2, 12, 1], 'LOAD a WAV, MP3 or FLAC (up to 12 minutes).', { align: 'c', size: 10, hue: DIM }));
    [['vol', 'GAIN', 0, 100, 80], ['speed', 'SPEED', 50, 150, 100], ['lo', 'LO CUT', 0, 100, 0], ['hi', 'HI CUT', 0, 100, 0]].forEach(([k, l, mn, mx, df], i) =>
      items.push({ t: 'knob', r: [i * 3, 3, 3, 1], id: 'deck.' + k, label: l, hue: DECKC, min: mn, max: mx, def: df, value: p[k], text: k === 'speed' ? p[k] + '%' : String(p[k]), set: 'NATIVE.deckSet(' + q(k) + ',{v})', done: 'commit(false)' }));
    items.push(T([0, 4, 12, 1], 'Tap the waveform to jump. SPEED changes tempo and pitch together, like a turntable.', { size: 9, hue: DIM, wrap: true }));
    return { cols: 12, rows: [36, 44, 110, 76, 34], items, live: !!d.isPlaying };
  }

  // ---------------- MIDI LEARN ----------------
  N.midiLearn = id => { MX.learn = MX.learn === id ? null : id; };
  N.midiUnmap = id => { const cc = midiCcFor(id); if (cc !== null) { delete MX.map[cc]; midiSave(); } };
  N.midiAuto = () => { MX.auto = !MX.auto; midiSave(); };
  N.midiReset = () => { MX.map = {}; midiSave(); toast('MIDI MAP RESET'); };
  N.midiXd = () => midiUseProfile(MIDI_PROFILES[0]);
  // TRACE MPC-KEY37-01: the MPC Key 37 map, its clock sync and pads (tools/mpc_key37.js)
  N.mpcMap = () => midiUseProfile(MIDI_PROFILES.find(x => x.id === 'mpck37'));
  N.midiSync = () => midiSyncToggle();
  N.midiNudge = d => midiNudge(d);
  N.midiPads = () => midiPadNotes();
  N.mpcPad = i => { run(async () => { await ensureAudio(); mpcAct(MPC_A[i], 100); })(); };
  N.mpcShowPads = () => { MX.showPads = !MX.showPads; };
  const wrapH = (t, per) => Math.max(24, Math.ceil(t.length / per) * 14 + 10);
  function midi() {
    const items = [], rows = [36, 30, 40, 46];
    items.push(T([0, 0, 9, 1], 'MIDI LEARN', { size: 12, hue: MIDIC }));
    items.push(B([9, 0, 3, 1], 'CLOSE', '@close', { style: 'chip' }));
    items.push(T([0, 1, 12, 1], MX.names && MX.names.length ? 'Connected: ' + MX.names.join(' · ') : 'Plug a controller in (USB-OTG adapter). It connects by itself.', { size: 10, hue: MX.names && MX.names.length ? ACID : DIM }));
    const mpc = MX.profile === 'mpck37';
    items.push(B([0, 2, 3, 1], mpc ? 'MPC KEY 37 ✓' : 'MPC KEY 37', 'NATIVE.mpcMap()', { on: mpc, style: 'chip' }));
    items.push(B([3, 2, 3, 1], MX.profile === 'mlxd2' ? 'MINILOGUE ✓' : 'MINILOGUE XD', 'NATIVE.midiXd()', { on: MX.profile === 'mlxd2', style: 'chip' }));
    items.push(B([6, 2, 3, 1], MX.auto ? 'AUTO ON' : 'AUTO OFF', 'NATIVE.midiAuto()', { on: MX.auto, style: 'chip' }));
    items.push(B([9, 2, 3, 1], 'RESET MAP', 'NATIVE.midiReset()', { style: 'chip', hue: RED }));
    items.push(T([0, 3, 12, 1], MX.auto ? 'AUTO: each new knob you move takes the next free job below while this screen is open.' : 'Locked: nothing gets reassigned. LEARN gives a job to the next knob you move.', { size: 9, hue: DIM, wrap: true }));
    let row = 4, grp = '';
    if (mpc) {
      // TRACE MPC-KEY37-02: the keys and the clock first, three MPC settings; the pad map only when asked for
      items.push(B([0, row, 3, 1], MSYNC.on ? 'SYNC ON' : 'SYNC OFF', 'NATIVE.midiSync()', { on: MSYNC.on, style: 'chip' }));
      items.push(B([3, row, 2, 1], 'NUDGE −', 'NATIVE.midiNudge(-2)', { style: 'chip' }));
      items.push(T([5, row, 2, 1], (MSYNC.nudge > 0 ? '+' : '') + MSYNC.nudge + ' ms', { size: 11, hue: MSYNC.nudge ? ACID : DIM }));
      items.push(B([7, row, 2, 1], 'NUDGE +', 'NATIVE.midiNudge(2)', { style: 'chip' }));
      items.push(B([9, row, 3, 1], MX.showPads ? 'PADS ▲' : 'PADS ▼', 'NATIVE.mpcShowPads()', { on: !!MX.showPads, style: 'chip' }));
      rows.push(40); row++;
      items.push(T([0, row, 12, 1], midiSyncState(), { size: 10, hue: MSYNC.on && performance.now() - MSYNC.at < 1500 ? ACID : DIM, wrap: true })); rows.push(30); row++;
      for (const [i, line] of MPC_KEYS_HELP.entries()) { items.push(T([0, row, 12, 1], line, { size: i ? 10 : 9.5, hue: i ? '#ffffff' : MIDIC, wrap: true })); rows.push(i ? wrapH(line, 62) : 24); row++; }
      items.push(B([0, row, 12, 1], 'MPC AUTO SETUP ›', '@sheet:mpcsetup', { hue: MIDIC, sub: 'one step at a time, checked live' })); rows.push(52); row++;
      if (MX.showPads) {
        items.push(B([9, row, 3, 1], MX.padNotes === 'c-2' ? 'PADS C-2' : 'PADS C1', 'NATIVE.midiPads()', { style: 'chip' }));
        items.push(T([0, row, 9, 1], 'MPC PADS (bank A, channel 10) · tap one to try it', { size: 9.5, hue: MIDIC })); rows.push(36); row++;
        for (const r of [12, 8, 4, 0]) {
          for (let c = 0; c < 4; c++) { const a = MPC_A[r + c]; items.push(B([c * 3, row, 3, 1], (r + c + 1) + ' ' + mpcLabel(a), 'NATIVE.mpcPad(' + (r + c) + ')', { style: 'chip', on: a.fn === 'rec' ? KEYS.rec : a.fn === 'play' ? !!APP.runtime.isPlaying : false })); }
          rows.push(40); row++;
        }
        const bb = 'BANK B: 1-8 LOOP P1-P8 · 9 KEYS→303 · 10 KEYS→TB 2 · 11 AUTO MOVES · 12 BACK · 13-16 MUTE KICK / SNARE / HATS / CLAP.';
        items.push(T([0, row, 12, 1], bb, { size: 9, hue: DIM, wrap: true })); rows.push(wrapH(bb, 70)); row++;
        items.push(T([0, row, 12, 1], MPC_PADS_SETUP, { size: 9, hue: DIM, wrap: true })); rows.push(wrapH(MPC_PADS_SETUP, 70)); row++;
      }
    }
    items.push(T([0, row, 12, 1], 'LAST: ' + (MX.mon || '— play a key or pad, or move a knob'), { size: 10, hue: MX.mon ? ACID : DIM })); rows.push(28); row++;
    for (const t of MIDI_TARGETS) {
      if (t.group !== grp) { grp = t.group; items.push(T([0, row, 12, 1], grp.toUpperCase(), { size: 9.5, hue: MIDIC })); rows.push(24); row++; }
      const cc = midiCcFor(t.id), learning = MX.learn === t.id;
      items.push(T([0, row, 6, 1], t.label, { size: 10.5, hue: '#ffffff' }));
      items.push(T([6, row, 2, 1], midiCcLabel(cc), { size: 9.5, hue: cc === null ? DIM : ACID }));
      items.push(B([8, row, 2.4, 1], learning ? 'MOVE…' : 'LEARN', 'NATIVE.midiLearn(' + q(t.id) + ')', { style: 'chip', on: learning, blink: learning }));
      items.push(B([10.4, row, 1.6, 1], '✕', 'NATIVE.midiUnmap(' + q(t.id) + ')', { style: 'chip', dim: cc === null }));
      rows.push(36); row++;
    }
    items.push(T([0, row, 12, 1], mpc ? 'MPC map: keys on channel 1 (any channel but 10), optional pads on channel 10; MIDI clock = tempo, PLAY START / STOP.' : 'Pads: channel 10 (kick 36, snare 38/40, clap 39, hat 42/44, open hat 46). Keys play the PADS voice; 100+ velocity = accent; stopped + REC = step programming. Program change 1–8 = loops. Start / Stop = PLAY / STOP.', { size: 9, hue: DIM, wrap: true }));
    rows.push(52);
    return { cols: 12, rows, items, scroll: true, live: mpc && MSYNC.on };
  }
  // the page's AUTO assigns knobs only while its MIDI screen is open: here, while the MIDI LEARN sheet is
  N.sheet = name => { UI.sheet = name || null; if (name !== 'midi') MX.learn = null; };
  G.midiSheetOpen = () => UI.sheet === 'midi';

  // ---------------- ENHANCE (under the grid on JAM) ----------------
  N.jamView = v => { UI.jam = v; };
  N.enhTarget = all => { ENH.target = all ? 'all' : null; };
  N.enhAmount = v => { ENH.amount = Math.round(v); enhLive(); };
  N.enhFeel = f => { ENH.feel = f; enhLive(); };
  function jamseg() {
    const items = [], p = APP.state.patterns[APP.state.currentPattern], hasMo = !!(p.motion || p.motion2 || p.dmotion);
    items.push(B([0, 0, 1.9, 1], 'SOUND', '@jam:sound', { on: UI.jam === 'sound', style: 'chip' }));
    items.push(B([1.9, 0, 2.1, 1], 'ENHANCE', '@jam:enh', { on: UI.jam === 'enh', style: 'chip' }));
    items.push(B([4, 0, 2.5, 1], DOCK.motionRec ? '● MOTION ON' : '● MOTION', 'NATIVE.motionRec()', { on: !!DOCK.motionRec, hue: RED, style: 'chip', sub: DOCK.motionRec ? 'move a knob' : '' }));
    // TRACE TEMP-01: SNAP keeps the loop and its sound; BACK returns to it on the next bar
    items.push(B([8.6, 0, 1.4, 1], 'SNAP', 'tempSave()', { style: 'chip', on: !!TEMP.snap, sub: TEMP.snap ? 'kept' : '' }));
    items.push(B([10, 0, 1.4, 1], 'BACK', 'tempBack()', { style: 'chip', dim: !TEMP.snap, blink: TEMP.pending, sub: TEMP.pending ? 'next bar' : '' }));
    const ln = APP.runtime.editStep.track, lnMo = hasMotion(ln);   // TRACE MOTION-03: CLEAR is per lane (the selected one); hold = every lane
    items.push(B([6.5, 0, 2.1, 1], 'CLEAR ' + (DOCK_NAMES[ln] || ln).toUpperCase(), 'NATIVE.motionClearT(' + q(ln) + ')', { style: 'chip', dim: !lnMo, sub: hasMo ? 'hold = all' : '', hold: 'NATIVE.motionClear()' }));
    // TRACE CLEAR-ALL-01 (build 39): hold = the whole song back to a fresh start (UNDO brings it back). The DRY chip is gone with the per-lane sends.
    items.push(B([11.4, 0, 1.6, 1], 'CLEAR ALL', '', { style: 'chip', hue: RED, sub: 'hold', hold: 'NATIVE.clearAll()' }));
    return { cols: 13, rows: [0], items };
  }
  function enh() {
    const p = APP.state.patterns[APP.state.currentPattern], lane = APP.runtime.editStep.track, all = ENH.target === 'all', items = [];
    const targets = enhTargets(), withHits = targets.filter(t => enhLaneHasHits(p, t)), enhanced = targets.some(t => enhMeta(p, t));
    items.push(B([0, 0, 4, 1], 'THIS LANE · ' + (Enhance.LANE[lane] || lane).toUpperCase(), 'NATIVE.enhTarget(false)', { on: !all, style: 'chip' }));
    items.push(B([4, 0, 3, 1], 'ALL LANES', 'NATIVE.enhTarget(true)', { on: all, style: 'chip' }));
    [['groove', 'GROOVE'], ['build', 'BUILD'], ['drop', 'DROP'], ['break', 'BREAK']].forEach(([f, l], i) => items.push(B([7 + i * 1.25, 0, 1.25, 1], l, 'NATIVE.enhFeel(' + q(f) + ')', { on: ENH.feel === f, style: 'chip' })));
    items.push({ t: 'knob', r: [0, 1, 3, 2], id: 'enh.amt', label: 'AMOUNT', hue: ACID, min: 0, max: 100, def: 35, value: ENH.amount, text: ENH.amount + '%', set: 'NATIVE.enhAmount({v})', done: 'commit(false)' });
    items.push(B([3, 1, 5, 1], enhanced ? 'NEW TAKE' : 'ENHANCE', 'enhGo()', { on: withHits.length > 0, hue: ACID, dim: !withHits.length }));
    items.push(B([8, 1, 4, 1], 'ORIGINAL', 'enhRevert()', { style: 'chip', dim: !enhanced }));
    items.push(T([3, 2, 9, 1], enhReadout(p, targets, withHits), { size: 9, hue: DIM, wrap: true }));
    return { cols: 12, rows: [34, 46, 0], flex: 70, items };
  }
  // ---------------- motion recording (the lane knobs on JAM) ----------------
  N.motionRec = () => { DOCK.motionRec = !DOCK.motionRec; if (!DOCK.motionRec) commit(false); else if (!APP.runtime.isPlaying) toast('PRESS PLAY, THEN MOVE A KNOB TO RECORD IT'); else toast('MOTION REC: HOLD A 303 KNOB OR A DRUM PITCH KNOB WHILE IT PLAYS'); };
  N.motionClearT = t => { if (!clearMotion(t)) toast('NO MOVES ON ' + (DOCK_NAMES[t] || t).toUpperCase() + ' · HOLD CLEAR FOR EVERY LANE'); };
  N.motionClear = () => { const p = APP.state.patterns[APP.state.currentPattern]; if (!(p.motion || p.motion2 || p.dmotion)) return; delete p.motion; delete p.motion2; delete p.dmotion; commit(false); toast('MOTION CLEARED FROM THIS LOOP'); };
  // a finger on a lane knob: what it records is the knob's own parameter
  N.knobGrab = (t, i, on) => {
    if (laneLockTarget(t)) return;   // a held step's knobs are locks, not motion
    const S = trkSpecs(t), k = [...S.main, ...S.extra][i]; if (!k) return;
    const key = { CUTOFF: 'cutoff', DECAY: 'decay', RESO: 'res', 'ENV MOD': 'env', ACCENT: 'accent', DRIVE: 'drive' }[k.label];
    if ((t === 'bass' || t === 'acid2') && key && k.min === 0 && k.max === 100) { SYNT.cat = t === 'acid2' ? 'syn2' : 'syn'; DOCK.touching[key] = !!on; if (!on && DOCK.motionRec) commit(false); }
    else if (k.dpitch) { DMO.touch[t] = !!on; if (!on) commit(false); }
  };

  // ---------------- MPC AUTO SETUP (TRACE MPC-SETUP-01): one step at a time, each turning green when it is seen working ----------------
  N.testSound = () => run(mpcTestSound)();
  N.mpcHeard = v => mpcHeard(!!v);
  N.mpcSaved = () => mpcSaved();
  N.mpcRestart = () => { mpcHeard(false); WIZ.saved = false; lput('acidx.mpcSetupDone', '0'); WIZ.keyAt = 0; MSYNC.at = 0; };
  function mpcSetupSteps() {
    const A = G.__acidAudio || { name: 'PHONE SPEAKER' }, usb = mpcConnected(), out = A.name || 'PHONE SPEAKER';
    const snd = A.mpc ? {
      ok: 'Sound goes to ' + out + ' over USB, out of its outputs to your amp.',
      todo: ['The MPC is taking ACID-X\'s sound over USB. On the MPC: Main › + (New Track) › Audio.',
        'Set that audio track\'s input to the USB input (USB 1,2), then tap its monitor button until it says IN.',
        'Tap TEST SOUND. Hear the kick and the 303 through your amp? Tap I HEAR IT.'] }
      : A.usb || A.wired ? {
      ok: 'Sound goes to ' + out + ', into the MPC\'s inputs.',
      todo: ['ACID-X\'s sound now goes to ' + out + '. Run a cable from it into the MPC\'s INPUTS 1-2 on the back (or straight into your amp).',
        'On the MPC: Main › + (New Track) › Audio. Set its input to 1,2, tap its monitor button until it says IN, and turn up REC VOL on the back.',
        'Tap TEST SOUND, then I HEAR IT.'] }
      : {
      ok: 'Sound stays on the phone (' + out + ').',
      todo: ['Your MPC isn\'t offering sound over USB: only the MPC Key 37 G2 takes sound over USB on its own; the first Key 37 only does that as a computer\'s controller.',
        'To play through your amp anyway: put a USB-C hub with a headphone jack on the phone (the MPC\'s USB goes on the hub too) and run a cable from the jack into the MPC\'s INPUTS 1-2. ACID-X moves its sound there by itself.',
        'Then on the MPC: Main › + (New Track) › Audio, input 1,2, monitor IN.'], skip: true };
    return [
      { title: 'PLUG IN', done: !!usb, ok: 'Connected: ' + usb + '.',
        todo: ['Plug the MPC\'s USB port (the square USB-B on the back) into the phone, with a USB-C adapter on the phone side.', 'Leave the MPC in its normal mode. ACID-X sees it within a second.'] },
      { title: 'KEYS', done: WIZ.keyAt > 0, ok: 'Keys come through (channel ' + WIZ.keyCh + ').',
        todo: ['On the MPC press MENU, tap the gear (Preferences), then the MIDI / Sync tab.', 'Under Output Ports, on USB MIDI Port 1 turn TRACK on.',
          'Go to Main, tap + (New Track) › MIDI. Set its MIDI Output Port to USB MIDI Port 1.', 'Press MENU › Track View and tap that track\'s monitor button until it says IN.',
          'Now press any key on the MPC.'] },
      { title: 'SOUND', done: WIZ.heard, ok: snd.ok, todo: snd.todo, sound: true, skip: snd.skip },
      { title: 'SAME TEMPO', done: MSYNC.at > 0, ok: 'MPC clock' + (MSYNC.bpm ? ' ' + MSYNC.bpm + ' BPM' : '') + ': PLAY on the MPC starts ACID-X in time.',
        todo: ['MENU › gear › MIDI / Sync: on USB MIDI Port 1 turn SYNC on too.', 'Set Sync Send to MIDI Clock.', 'Press PLAY START on the MPC.'] },
      { title: 'KEEP IT', done: WIZ.saved, ok: 'Saved as the MPC\'s template: new projects start set up.',
        todo: ['On the MPC: MENU › Save, and save this project (call it ACID-X).', 'MENU › gear › Project Load/Save: set Template File to that project, so every new project starts like this.', 'Tap DONE.'], save: true }];
  }
  function mpcsetup() {
    const items = [], rows = [36, 40], st = mpcSetupSteps(), cur = st.findIndex(x => !x.done);
    items.push(T([0, 0, 9, 1], 'MPC KEY 37 SETUP', { size: 13, hue: MIDIC }));
    items.push(B([9, 0, 3, 1], 'CLOSE', '@close', { style: 'chip' }));
    items.push(T([0, 1, 12, 1], 'Each step turns green by itself when ACID-X sees it working. The MPC can\'t be changed from the phone, so do the one step shown.', { size: 9.5, hue: DIM, wrap: true }));
    let row = 2;
    st.forEach((x, i) => {
      const now = i === cur, head = (x.done ? '✓  ' : now ? '●  ' : '○  ') + (i + 1) + ' · ' + x.title + (x.done ? '  ' + x.ok : '');
      items.push(T([0, row, 12, 1], head, { size: now ? 13 : 10.5, hue: x.done ? ACID : now ? '#ffd23f' : DIM, wrap: true })); rows.push(x.done ? wrapH(head, 60) : now ? 30 : 24); row++;
      if (!now) return;
      x.todo.forEach((l, k) => { const t = (k + 1) + '. ' + l; items.push(T([0, row, 12, 1], t, { size: 11, hue: '#ffffff', wrap: true })); rows.push(wrapH(t, 54)); row++; });
      if (x.sound) {
        items.push(B([0, row, 4, 1], 'TEST SOUND', 'NATIVE.testSound()', { hue: ACID }));
        items.push(B([4, row, 4, 1], 'I HEAR IT', 'NATIVE.mpcHeard(1)', { hue: MIDIC }));
        if (x.skip) items.push(B([8, row, 4, 1], 'PHONE FOR NOW', 'NATIVE.mpcHeard(1)', { style: 'chip' }));
        rows.push(52); row++;
      }
      if (x.save) { items.push(B([0, row, 4, 1], 'DONE', 'NATIVE.mpcSaved()', { hue: ACID })); rows.push(52); row++; }
    });
    if (cur < 0) { items.push(T([0, row, 12, 1], 'ALL SET. Keys play, PLAY on the MPC runs ACID-X in time, and the sound goes where you set it.', { size: 12, hue: ACID, wrap: true })); rows.push(52); row++; }
    items.push(T([0, row, 8, 1], 'Sound now: ' + ((G.__acidAudio || {}).name || 'PHONE SPEAKER'), { size: 9.5, hue: DIM }));
    items.push(B([8, row, 4, 1], 'START OVER', 'NATIVE.mpcRestart()', { style: 'chip' })); rows.push(40);
    return { cols: 12, rows, items, live: true };
  }

  const more = { vox, eleven, samples, deck, midi, jamseg, enh, kicks, mpcsetup, scale };
  const base = N.panel;
  N.panel = name => more[name] ? more[name]() : base(name);
})();
