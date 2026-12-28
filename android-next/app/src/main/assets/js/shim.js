/* ACID-X Android: Web Audio over the native bridge.
 * When the page runs inside the Android app (window.AcidNative exists), AudioContext and AudioWorkletNode
 * are replaced by proxies. The app's engine code is unchanged: every node it creates, every connection,
 * parameter change, automation event, start/stop and worklet message is forwarded to the native engine
 * (C++ on the low-latency audio path), batched once per JavaScript task. OfflineAudioContext stays the
 * browser's own (used for decoding and one-off renders). */
(function () {
  'use strict';
  const B = window.AcidNative;
  if (!B || window.__acidNativeShim) return;
  window.__acidNativeShim = true;
  const RealAWN = window.AudioWorkletNode;
  const RealOffline = window.OfflineAudioContext || window.webkitOfflineAudioContext;

  // ------------------------------------------------------------ batching
  let nextId = 1, nextBuf = 1, pending = [], queued = false, lastReply = null;
  const nodesById = new Map();               // id -> WeakRef(proxy), for events
  const clock = { t: 0, at: 0, running: false, last: 0, underruns: 0 };
  function flush() {
    queued = false;
    const b = pending; pending = [];
    let r;
    try { r = B.cmd(JSON.stringify(b)); } catch (e) { console.error('native bridge', e); return; }
    reply(r);
  }
  function queue() { if (!queued) { queued = true; queueMicrotask(flush); } }
  function send(c) { pending.push(c); queue(); }
  function reply(r) {
    let d; try { d = JSON.parse(r); } catch { return; }
    lastReply = d;
    if (Number.isFinite(d.t)) { clock.t = d.t; clock.at = performance.now(); }
    if (Number.isFinite(d.u)) clock.underruns = d.u;
    if (d.e && d.e.length) for (const id of d.e) { const n = nodesById.get(id)?.deref(); if (n) n._ended(); }
    if (d.m && d.m.length) for (const [id, m] of d.m) { const n = nodesById.get(id)?.deref(); if (n && n.port) n.port._recv(m); }
  }
  function now() {
    let t = clock.running ? clock.t + (performance.now() - clock.at) / 1000 : clock.t;
    if (t < clock.last) t = clock.last;
    clock.last = t;
    return t;
  }
  const released = new FinalizationRegistry(id => { nodesById.delete(id); pending.push(['r', id]); queue(); });
  const freedBuf = new FinalizationRegistry(id => { pending.push(['X', id]); queue(); });

  // ------------------------------------------------------------ helpers
  function b64(f32) {
    const u8 = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  /* TRACE BRIDGE-CURVES-01: each voice used to send its whole shaper curve as base64 text (about 70% of the bridge's bytes
   * while playing). A curve now crosses once and is named by number after that; the table resets past 512 curves. */
  const curveIds = new Map();
  let nextCurve = 1;
  function curveRef(f32) {
    const key = b64(f32);
    let id = curveIds.get(key);
    if (id) return id;
    if (curveIds.size >= 512) { curveIds.clear(); pending.push(['WX']); }
    id = nextCurve++;
    curveIds.set(key, id);
    pending.push(['W', id, key]);
    return id;
  }
  function unb64(str, Type) {
    const bin = atob(str), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return Type === Uint8Array ? u8 : new Float32Array(u8.buffer, 0, u8.length >> 2);
  }
  const bufIds = new WeakMap();
  function bufferId(buf) {
    if (!buf) return null;
    if (buf._nid) return buf._nid;  // ACID-X N: decoded natively, already in the engine
    let id = bufIds.get(buf);
    if (id) return id;
    id = nextBuf++;
    const chans = [];
    const n = Math.min(2, buf.numberOfChannels);
    for (let c = 0; c < n; c++) chans.push(b64(buf.getChannelData(c)));
    pending.push(['B', id, n, buf.length, buf.sampleRate, chans]);
    bufIds.set(buf, id);
    freedBuf.register(buf, id);
    return id;
  }
  function finite(v, what) { if (!Number.isFinite(v)) throw new TypeError("Failed to execute '" + what + "' on 'AudioParam': The provided float value is non-finite."); }
  function time(t, what) { finite(t, what); if (t < 0) throw new RangeError("Failed to execute '" + what + "' on 'AudioParam': The start time provided (" + t + ') is less than the minimum bound (0).'); }

  // ------------------------------------------------------------ AudioParam
  class NAudioParam {
    constructor(node, name, def, min, max, rate) {
      this._n = node; this._name = name; this._v = def;
      this.defaultValue = def; this.minValue = min; this.maxValue = max; this.automationRate = rate || 'a-rate';
    }
    get value() { return this._v; }
    set value(v) { v = +v; if (!Number.isFinite(v)) return; this._v = v; send(['v', this._n._id, this._name, v]); }
    _a(kind, t, v, x, extra) { const c = ['a', this._n._id, this._name, kind, t, v, x || 0]; if (extra !== undefined) c.push(extra); send(c); return this; }
    setValueAtTime(v, t) { finite(v, 'setValueAtTime'); time(t, 'setValueAtTime'); this._v = v; return this._a(0, t, v); }
    linearRampToValueAtTime(v, t) { finite(v, 'linearRampToValueAtTime'); time(t, 'linearRampToValueAtTime'); this._v = v; return this._a(1, t, v); }
    exponentialRampToValueAtTime(v, t) {
      finite(v, 'exponentialRampToValueAtTime'); time(t, 'exponentialRampToValueAtTime');
      if (Math.abs(v) < 1.401298464324817e-45) throw new RangeError("Failed to execute 'exponentialRampToValueAtTime' on 'AudioParam': The float target value provided (" + v + ') should not be in the range (-1.40130e-45, 1.40130e-45).');
      this._v = v; return this._a(2, t, v);
    }
    setTargetAtTime(v, t, tau) { finite(v, 'setTargetAtTime'); time(t, 'setTargetAtTime'); finite(tau, 'setTargetAtTime'); if (tau < 0) throw new RangeError('Time constant must be non-negative'); this._v = v; return this._a(3, t, v, tau); }
    cancelScheduledValues(t) { time(t, 'cancelScheduledValues'); return this._a(4, t, 0); }
    cancelAndHoldAtTime(t) { time(t, 'cancelAndHoldAtTime'); return this._a(5, t, 0); }
    setValueCurveAtTime(curve, t, dur) {
      time(t, 'setValueCurveAtTime');
      const f = curve instanceof Float32Array ? curve : Float32Array.from(curve);
      this._v = f[f.length - 1];
      return this._a(6, t, f[0], dur, b64(f));
    }
  }

  // ------------------------------------------------------------ nodes
  const MODES = { max: 0, 'clamped-max': 1, explicit: 2 };
  class NAudioNode extends EventTarget {
    constructor(ctx, type, opts, nIn, nOut, track) {
      super();
      this.context = ctx; this._id = nextId++;
      this.numberOfInputs = nIn ?? 1; this.numberOfOutputs = nOut ?? 1;
      this._cc = 2; this._ccm = 'max'; this._ci = 'speakers';
      send(['n', this._id, type, opts || {}]);
      released.register(this, this._id);
      if (track) nodesById.set(this._id, new WeakRef(this));
    }
    _p(name, def, min, max, rate) { const p = new NAudioParam(this, name, def, min, max, rate); this[name] = p; return p; }
    connect(dest, output, input) {
      if (dest instanceof NAudioParam) { send(['cp', this._id, dest._n._id, dest._name]); return undefined; }
      if (!(dest instanceof NAudioNode)) throw new TypeError("Failed to execute 'connect' on 'AudioNode': Overload resolution failed.");
      if (dest.context !== this.context) throw new DOMException('cannot connect to an AudioNode belonging to a different audio context.', 'InvalidAccessError');
      send(['c', this._id, dest._id]);
      return dest;
    }
    disconnect(a) {
      if (a === undefined || typeof a === 'number') { send(['d', this._id]); return; }
      if (a instanceof NAudioParam) { send(['dp', this._id, a._n._id, a._name]); return; }
      if (a instanceof NAudioNode) { send(['dn', this._id, a._id]); return; }
    }
    get channelCount() { return this._cc; }
    set channelCount(v) { this._cc = v | 0; send(['cc', this._id, this._cc, -1]); }
    get channelCountMode() { return this._ccm; }
    set channelCountMode(v) { if (!(v in MODES)) return; this._ccm = v; send(['cc', this._id, 0, MODES[v]]); }
    get channelInterpretation() { return this._ci; }
    set channelInterpretation(v) { this._ci = v; }
    _ended() {}
  }

  class NScheduled extends NAudioNode {
    constructor(ctx, type, opts) { super(ctx, type, opts, 0, 1, true); this._started = false; this.onended = null; }
    start(when = 0, a, b) {
      if (this._started) throw new DOMException("Failed to execute 'start' on 'AudioScheduledSourceNode': cannot call start more than once.", 'InvalidStateError');
      this._started = true;
      send(['st', this._id, Math.max(0, +when || 0), Math.max(0, +a || 0), b === undefined ? -1 : Math.max(0, +b)]);
    }
    stop(when = 0) {
      if (!this._started) throw new DOMException("Failed to execute 'stop' on 'AudioScheduledSourceNode': cannot call stop without calling start first.", 'InvalidStateError');
      send(['sp', this._id, Math.max(0, +when || 0)]);
    }
    _ended() { const ev = new Event('ended'); try { this.onended && this.onended.call(this, ev); } catch (e) { console.error(e); } this.dispatchEvent(ev); }
  }

  class NGain extends NAudioNode { constructor(ctx) { super(ctx, 'gain'); this._p('gain', 1, -3.4028234663852886e38, 3.4028234663852886e38); } }
  class NOsc extends NScheduled {
    constructor(ctx) { super(ctx, 'osc'); const ny = ctx.sampleRate / 2; this._p('frequency', 440, -ny, ny); this._p('detune', 0, -153600, 153600); this._type = 'sine'; }
    get type() { return this._type; }
    set type(v) { if (!['sine', 'square', 'sawtooth', 'triangle'].includes(v)) return; this._type = v; send(['s', this._id, 'type', v]); }
    setPeriodicWave() {}
  }
  class NConst extends NScheduled { constructor(ctx) { super(ctx, 'const'); this._p('offset', 1, -3.4028234663852886e38, 3.4028234663852886e38); } }
  class NBufSrc extends NScheduled {
    constructor(ctx) {
      super(ctx, 'buffer');
      this._p('playbackRate', 1, -3.4028234663852886e38, 3.4028234663852886e38, 'k-rate');
      this._p('detune', 0, -3.4028234663852886e38, 3.4028234663852886e38, 'k-rate');
      this._buf = null; this._loop = false; this._ls = 0; this._le = 0;
    }
    get buffer() { return this._buf; }
    set buffer(b) { this._buf = b; const id = bufferId(b); send(['b', this._id, id]); }
    get loop() { return this._loop; } set loop(v) { this._loop = !!v; send(['s', this._id, 'loop', this._loop]); }
    get loopStart() { return this._ls; } set loopStart(v) { this._ls = +v || 0; send(['s', this._id, 'loopStart', this._ls]); }
    get loopEnd() { return this._le; } set loopEnd(v) { this._le = +v || 0; send(['s', this._id, 'loopEnd', this._le]); }
  }
  const BQ = ['lowpass', 'highpass', 'bandpass', 'lowshelf', 'highshelf', 'peaking', 'notch', 'allpass'];
  class NBiquad extends NAudioNode {
    constructor(ctx) { super(ctx, 'biquad'); this._p('frequency', 350, 0, ctx.sampleRate / 2); this._p('detune', 0, -153600, 153600); this._p('Q', 1, -3.4028234663852886e38, 3.4028234663852886e38); this._p('gain', 0, -3.4028234663852886e38, 1541); this._type = 'lowpass'; }
    get type() { return this._type; }
    set type(v) { if (!BQ.includes(v)) return; this._type = v; send(['s', this._id, 'type', v]); }
    getFrequencyResponse(f, mag, ph) { for (let i = 0; i < f.length; i++) { if (mag) mag[i] = 1; if (ph) ph[i] = 0; } }
  }
  class NShaper extends NAudioNode {
    constructor(ctx) { super(ctx, 'shaper'); this._curve = null; this._os = 'none'; }
    get curve() { return this._curve; }
    set curve(c) { if (c && c.length < 2) throw new DOMException('The curve length provided (' + c.length + ') is less than the minimum bound (2).', 'InvalidAccessError'); this._curve = c; send(['w', this._id, c ? curveRef(c instanceof Float32Array ? c : Float32Array.from(c)) : null]); }
    get oversample() { return this._os; }
    set oversample(v) { if (!['none', '2x', '4x'].includes(v)) return; this._os = v; send(['s', this._id, 'oversample', v]); }
  }
  class NDelay extends NAudioNode { constructor(ctx, max = 1) { super(ctx, 'delay', { maxDelayTime: max }); this._p('delayTime', 0, 0, max); } }
  class NConv extends NAudioNode {
    constructor(ctx) { super(ctx, 'conv'); this._buf = null; this._norm = true; this._cc = 2; this._ccm = 'clamped-max'; }
    get buffer() { return this._buf; }
    set buffer(b) { this._buf = b; send(['b', this._id, bufferId(b)]); }
    get normalize() { return this._norm; } set normalize(v) { this._norm = !!v; send(['s', this._id, 'normalize', this._norm]); }
  }
  class NComp extends NAudioNode {
    constructor(ctx) { super(ctx, 'comp'); this._p('threshold', -24, -100, 0, 'k-rate'); this._p('knee', 30, 0, 40, 'k-rate'); this._p('ratio', 12, 1, 20, 'k-rate'); this._p('attack', 0.003, 0, 1, 'k-rate'); this._p('release', 0.25, 0, 1, 'k-rate'); this._ccm = 'clamped-max'; }
    get reduction() { return 0; }
  }
  class NPan extends NAudioNode { constructor(ctx) { super(ctx, 'pan'); this._p('pan', 0, -1, 1); this._ccm = 'clamped-max'; } }
  class NAnalyser extends NAudioNode {
    constructor(ctx) { super(ctx, 'analyser'); this._fft = 2048; this._sm = 0.8; this._min = -100; this._max = -30; }
    get fftSize() { return this._fft; } set fftSize(v) { v = v | 0; if (v < 32 || v > 32768 || (v & (v - 1))) throw new DOMException('The value provided (' + v + ') is not a power of two.', 'IndexSizeError'); this._fft = v; send(['s', this._id, 'fftSize', v]); }
    get frequencyBinCount() { return this._fft / 2; }
    get smoothingTimeConstant() { return this._sm; } set smoothingTimeConstant(v) { this._sm = +v; send(['s', this._id, 'smoothingTimeConstant', this._sm]); }
    get minDecibels() { return this._min; } set minDecibels(v) { this._min = +v; send(['s', this._id, 'minDecibels', this._min]); }
    get maxDecibels() { return this._max; } set maxDecibels(v) { this._max = +v; send(['s', this._id, 'maxDecibels', this._max]); }
    _get(kind, arr, Type) {
      if (pending.length) flush();
      let s = ''; try { s = B.analyser(this._id, kind); } catch { s = ''; }
      if (!s) { arr.fill(Type === Uint8Array && (kind === 3) ? 128 : 0); return; }
      const d = unb64(s, Type);
      const n = Math.min(arr.length, d.length);
      for (let i = 0; i < n; i++) arr[i] = d[i];
    }
    getFloatTimeDomainData(a) { this._get(0, a, Float32Array); }
    getFloatFrequencyData(a) { this._get(1, a, Float32Array); }
    getByteFrequencyData(a) { this._get(2, a, Uint8Array); }
    getByteTimeDomainData(a) { this._get(3, a, Uint8Array); }
  }
  class NMSD extends NAudioNode {
    constructor(ctx) { super(ctx, 'msd', {}, 1, 0); let s = null; try { s = new MediaStream(); } catch {} this.stream = s; }
  }
  // destination: fixed id 0, never released
  function makeDest(ctx) {
    const d = Object.create(NAudioNode.prototype);
    Object.assign(d, { context: ctx, _id: 0, numberOfInputs: 1, numberOfOutputs: 0, _cc: 2, _ccm: 'explicit', _ci: 'speakers', maxChannelCount: 2 });
    return d;
  }

  // worklet parameter descriptors (the native processors carry the same ones)
  const DESCRIPTORS = {
    'acid-ladder-v1': [['cutoff', 800, 10, 24000, 'a-rate'], ['detune', 0, -12000, 12000, 'a-rate'], ['resonance', 0, 0, 4.2, 'k-rate'], ['drive', 1, 0.1, 8, 'k-rate'], ['mode', 0, 0, 2, 'k-rate'], ['active', 1, 0, 1, 'k-rate']],
    'acid-crusher-v3': [['bits', 16, 2, 16, 'k-rate']],
    'acid-vocal-lofi-v1': [['amount', 0, 0, 1, 'k-rate']],
    'acid-grid-v3': [],
    'acid-zldyn-v1': [['threshold', -24, -100, 0, 'k-rate'], ['knee', 30, 0, 40, 'k-rate'], ['ratio', 12, 1, 20, 'k-rate'], ['attack', 0.003, 0, 1, 'k-rate'], ['release', 0.25, 0, 1, 'k-rate']],
  };
  class NPort extends EventTarget {
    constructor(node) { super(); this._node = node; this.onmessage = null; }
    postMessage(m) { send(['m', this._node._id, m]); }
    start() {} close() {}
    _recv(m) { const ev = new MessageEvent('message', { data: m }); try { this.onmessage && this.onmessage(ev); } catch (e) { console.error(e); } this.dispatchEvent(ev); }
  }
  class NWorklet extends NAudioNode {
    constructor(ctx, name, opts) {
      const desc = DESCRIPTORS[name];
      if (!desc) throw new DOMException("AudioWorkletNode cannot be created: The node name '" + name + "' is not defined in AudioWorkletGlobalScope.", 'InvalidStateError');
      const o = opts || {};
      super(ctx, 'worklet:' + name, { numberOfInputs: o.numberOfInputs ?? 1, numberOfOutputs: o.numberOfOutputs ?? 1, outputChannelCount: o.outputChannelCount, channelCount: o.channelCount, channelCountMode: o.channelCountMode, processorOptions: o.processorOptions || {} }, o.numberOfInputs ?? 1, o.numberOfOutputs ?? 1, true);
      this.parameters = new Map();
      for (const [n, d, lo, hi, r] of desc) this.parameters.set(n, new NAudioParam(this, n, d, lo, hi, r));
      if (o.parameterData) for (const k in o.parameterData) { const p = this.parameters.get(k); if (p) p.value = o.parameterData[k]; }
      this.port = new NPort(this);
      this.onprocessorerror = null;
    }
  }

  // ------------------------------------------------------------ AudioBuffer (plain JS memory; uploaded on first use)
  class NBuffer {
    constructor(ch, len, sr) {
      if (typeof ch === 'object') { const o = ch; ch = o.numberOfChannels || 1; len = o.length; sr = o.sampleRate; }
      this.numberOfChannels = ch; this.length = len; this.sampleRate = sr; this.duration = len / sr;
      this._c = Array.from({ length: ch }, () => new Float32Array(len));
    }
    getChannelData(c) { return this._c[c]; }
    copyFromChannel(dest, c, start = 0) { dest.set(this._c[c].subarray(start, start + dest.length)); }
    copyToChannel(src, c, start = 0) { this._c[c].set(src.subarray(0, this.length - start), start); }
  }

  // ------------------------------------------------------------ AudioContext
  let theCtx = null;
  class NativeAudioContext extends EventTarget {
    constructor(opts) {
      super();
      let info = {};
      try { info = JSON.parse(B.open(JSON.stringify(opts || {}))); } catch (e) { console.error(e); }
      this.sampleRate = info.sr || 48000;
      this.baseLatency = info.base ?? 0.005;
      this._out = info.out ?? 0.02;
      this._state = info.running ? 'running' : 'suspended';
      clock.running = this._state === 'running';
      clock.t = info.t || 0; clock.at = performance.now(); clock.last = clock.t;
      this.destination = makeDest(this);
      this.audioWorklet = { addModule: () => Promise.resolve() };
      this.listener = {};
      this.onstatechange = null;
      this._poll = setInterval(() => { if (!pending.length) { pending.push(['ping']); } flush(); }, 50);
      theCtx = this;
    }
    get currentTime() { return now(); }
    get state() { return this._state; }
    get outputLatency() { try { const o = JSON.parse(B.info()); if (Number.isFinite(o.out)) this._out = o.out; } catch {} return this._out; }
    get playbackStats() { return { underrunEvents: clock.underruns, underrunDuration: 0, totalFramesDuration: 0 }; }
    _set(s) { if (this._state === s) return; this._state = s; clock.running = s === 'running'; const ev = new Event('statechange'); try { this.onstatechange && this.onstatechange(ev); } catch {} this.dispatchEvent(ev); }
    resume() { try { B.resume(); } catch {} this._set('running'); flush(); return Promise.resolve(); }
    suspend() { try { B.suspend(); } catch {} flush(); this._set('suspended'); return Promise.resolve(); }
    close() { try { B.suspend(); } catch {} clearInterval(this._poll); this._set('closed'); return Promise.resolve(); }
    getOutputTimestamp() { return { contextTime: now(), performanceTime: performance.now() }; }
    createGain() { return new NGain(this); }
    createOscillator() { return new NOsc(this); }
    createConstantSource() { return new NConst(this); }
    createBufferSource() { return new NBufSrc(this); }
    createBiquadFilter() { return new NBiquad(this); }
    createWaveShaper() { return new NShaper(this); }
    createDelay(max) { return new NDelay(this, max || 1); }
    createConvolver() { return new NConv(this); }
    createDynamicsCompressor() { return new NComp(this); }
    createStereoPanner() { return new NPan(this); }
    createAnalyser() { return new NAnalyser(this); }
    createMediaStreamDestination() { return new NMSD(this); }
    createBuffer(ch, len, sr) { return new NBuffer(ch, len, sr); }
    createPeriodicWave() { return {}; }
    decodeAudioData(ab, ok, err) {
      const oc = new RealOffline(1, 1, this.sampleRate);
      const p = oc.decodeAudioData(ab);
      return p.then(b => { ok && ok(b); return b; }, e => { err && err(e); throw e; });
    }
  }
  class AWN {
    constructor(ctx, name, opts) {
      if (ctx instanceof NativeAudioContext) return new NWorklet(ctx, name, opts);
      return Reflect.construct(RealAWN, [ctx, name, opts]);
    }
  }
  window.AudioContext = NativeAudioContext;
  window.webkitAudioContext = NativeAudioContext;
  window.AudioWorkletNode = AWN;

  // ------------------------------------------------------------ the app's engine: native recording, then file saving
  window.__acidNative = {
    flush, send, clock, get ctx() { return theCtx; },
    // called by the Android patch after the engine exists
    patchEngine(engine) {
      if (!engine || engine.__nativeRec) return;
      engine.__nativeRec = true;
      engine.startRecording = async function () {
        await this.ensure(); if (this.rec) return;
        send(['rec', true]); flush(); this.rec = { native: true, t: now() };
      };
      engine.stopRecording = async function () {
        if (!this.rec) return this.recorded;
        this.rec = null; send(['rec', false]); flush();
        await new Promise(r => setTimeout(r, 60));
        const map = { master: 'stemMaster', bass: 'stemBass', drum: 'stemDrum', fx: 'stemFxWet' }, out = {};
        for (const [k, nk] of Object.entries(map)) {
          const n = this.nodes[nk];
          let s = ''; try { s = n ? B.recWav(n._id, k === 'master' ? 1 : 0) : ''; } catch {}   // TRACE TP-EXPORT-01: the master is true-peak limited
          out[k] = s ? new Blob([unb64(s, Uint8Array)], { type: 'audio/wav' }) : null;
        }
        this.recorded = out;
        return out;
      };
    },
  };

  // downloads: WebView cannot open blob: links, so hand the bytes to the app to save
  const realClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    const href = this.href || '', name = this.getAttribute('download');
    if (name !== null && (href.startsWith('blob:') || href.startsWith('data:'))) {
      fetch(href).then(r => r.blob()).then(blob => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res([blob.type, fr.result]); fr.onerror = rej; fr.readAsDataURL(blob); }))
        .then(([type, url]) => { const i = url.indexOf(','); B.saveFile(name || 'acid-x-file', type || 'application/octet-stream', url.slice(i + 1)); })
        .catch(e => console.error('save failed', e));
      return;
    }
    return realClick.call(this);
  };
})();
