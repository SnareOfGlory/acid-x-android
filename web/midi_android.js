/* ACID-X Android: Web MIDI for the WebView (which has none). navigator.requestMIDIAccess is answered from the app's
 * native MIDI (android.media.midi, USB controllers): inputs only, no SysEx. The page's own MIDI code runs unchanged:
 * keys, CC learn, controller profiles (minilogue xd, MPC Key 37), program change, pitch bend, start/stop, MIDI clock. */
(function () {
  'use strict';
  const B = window.AcidNative;
  if (!B || typeof B.midiList !== 'function') return;  // replaces the WebView's own (which finds no devices)
  const inputs = new Map();
  let access = null;
  class NPort extends EventTarget {
    constructor(d) {
      super();
      this.id = d.id; this.name = d.name; this.manufacturer = d.manufacturer || ''; this.version = '';
      this.type = 'input'; this.state = 'connected'; this.connection = 'open'; this._h = null;
    }
    get onmidimessage() { return this._h; }
    set onmidimessage(f) { this._h = typeof f === 'function' ? f : null; }
    open() { return Promise.resolve(this); }
    close() { return Promise.resolve(this); }
  }
  function fire(p) {
    if (!access) return;
    const ev = { type: 'statechange', port: p };
    try { if (access.onstatechange) access.onstatechange(ev); } catch (e) { console.error(e); }
    try { const E = new Event('statechange'); E.port = p; access.dispatchEvent(E); } catch (e) {}
  }
  function sync(list) {
    const seen = new Set();
    for (const d of list) {
      seen.add(d.id);
      let p = inputs.get(d.id);
      if (!p) { p = new NPort(d); inputs.set(d.id, p); fire(p); }
      else if (p.state !== 'connected') { p.state = 'connected'; p.connection = 'open'; fire(p); }
    }
    for (const [id, p] of inputs) if (!seen.has(id) && p.state !== 'disconnected') { p.state = 'disconnected'; p.connection = 'closed'; fire(p); }
  }
  window.__acidMidi = {
    rx(id, bytes) {
      const p = inputs.get(id);
      if (!p || p.state !== 'connected') return;
      const data = Uint8Array.from(bytes), ev = { type: 'midimessage', data, timeStamp: performance.now(), target: p, currentTarget: p };
      try { if (p._h) p._h(ev); } catch (e) { console.error(e); }
      try { const E = new Event('midimessage'); E.data = data; p.dispatchEvent(E); } catch (e) {}
    },
    devices(json) { try { sync(JSON.parse(json)); } catch (e) { console.error(e); } },
    /* TRACE MPC-KEY37-01: MIDI clock, already counted by the app's Java side (Midi.java): one call per beat while the
     * clock's sender plays, with the beat number, the beat length and how long ago the beat's tick arrived (ms) */
    beat(id, n, periodMs, ageMs) {
      const p = inputs.get(id);
      if (!p || p.state !== 'connected' || typeof window.midiClockBeat !== 'function') return;
      try { window.midiClockBeat(n, periodMs, ageMs, p); } catch (e) { console.error(e); }
    },
    tempo(id, periodMs) {
      const p = inputs.get(id);
      if (!p || p.state !== 'connected' || typeof window.midiClockTempo !== 'function') return;
      try { window.midiClockTempo(periodMs, p); } catch (e) { console.error(e); }
    }
  };
  navigator.requestMIDIAccess = function () {
    if (!access) {
      access = new EventTarget();
      access.inputs = inputs; access.outputs = new Map(); access.sysexEnabled = false; access.onstatechange = null;
      try { sync(JSON.parse(B.midiList() || '[]')); } catch (e) { console.error(e); }
    }
    return Promise.resolve(access);
  };
})();
