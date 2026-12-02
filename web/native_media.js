/* ACID-X N: what the page needs from a browser for audio files, done natively (core/media.h).
 *  - indexedDB: the page keeps audio files (samples, vocals, deck) in an 'assets' store. Here each file's bytes are a
 *    blob file and its name is a small record; the 'project' store is skipped (the project already lives in
 *    localStorage, so writing it twice on every save would only cost time).
 *  - decodeAudioData: decoded on a worker thread; the result goes straight into the engine as a buffer, and the
 *    channel data reach JavaScript only when the page asks for them (waveforms, onset analysis).
 *  - fetch for https: through the phone (ElevenLabs voices).
 * Loaded after shim.js, before the app. */
(function () {
  'use strict';
  const G = globalThis, H = G.__host;
  const later = f => Promise.resolve().then(f);

  // ---------------- indexedDB ----------------
  const META = 'idb/assets/';   // localStorage-style record per asset: {id, name}
  const BLOB = 'asset/';        // the asset's bytes
  function req(fn) {
    const r = { result: undefined, error: null, onsuccess: null, onerror: null };
    later(() => { try { r.result = fn(); r.onsuccess && r.onsuccess({ target: r }); } catch (e) { r.error = e; r.onerror && r.onerror({ target: r }); } });
    return r;
  }
  function assetKeys() { try { return JSON.parse(H.storeKeys()).filter(k => k.startsWith(META)).map(k => k.slice(META.length)); } catch (e) { return []; } }
  function assetGet(id) {
    const m = H.storeGet(META + id); if (m == null) return undefined;
    const bytes = H.blobGet(BLOB + id); if (!bytes) return undefined;
    let rec = {}; try { rec = JSON.parse(m); } catch (e) {}
    return { id, name: rec.name || 'Audio', bytes };
  }
  class Store {
    constructor(name, tx) { this.name = name; this.tx = tx; }
    get(key) { return this.tx._op(() => this.name === 'assets' ? assetGet(key) : undefined); }
    getAll() { return this.tx._op(() => this.name === 'assets' ? assetKeys().map(assetGet).filter(Boolean) : []); }
    put(v, key) {
      return this.tx._op(() => {
        if (this.name !== 'assets' || !v || typeof v.id !== 'string') return key;   // 'project': kept in localStorage
        const bytes = v.bytes instanceof ArrayBuffer ? v.bytes : v.bytes && v.bytes.buffer;
        if (!bytes || !H.blobPut(BLOB + v.id, bytes)) throw new Error('Could not store the audio file.');
        H.storeSet(META + v.id, JSON.stringify({ name: v.name || 'Audio' }));
        return v.id;
      });
    }
    delete(key) { return this.tx._op(() => { if (this.name === 'assets') { H.blobDel(BLOB + key); H.storeRemove(META + key); } }); }
  }
  class Tx {
    constructor() { this.oncomplete = null; this.onerror = null; this.error = null; this._n = 0; }
    objectStore(n) { return new Store(n, this); }
    _op(fn) {
      this._n++;
      const r = req(fn), ok = r, self = this;
      later(() => later(() => { if (--self._n === 0) { if (r.error) { self.error = r.error; self.onerror && self.onerror({ target: self }); } else self.oncomplete && self.oncomplete({ target: self }); } }));
      return ok;
    }
  }
  const names = new Set(['assets', 'project']);
  const db = {
    objectStoreNames: { contains: n => names.has(n) },
    createObjectStore: n => { names.add(n); return {}; },
    transaction: () => new Tx(),
    close() {}
  };
  G.indexedDB = {
    open() {
      const r = { result: db, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      later(() => { r.onupgradeneeded && r.onupgradeneeded({ target: r }); r.onsuccess && r.onsuccess({ target: r }); });
      return r;
    }
  };

  // ---------------- decodeAudioData ----------------
  const pending = new Map();
  const freed = typeof FinalizationRegistry === 'function' ? new FinalizationRegistry(nid => H.bufFree(nid)) : null;
  class DecodedBuffer {
    constructor(i) {
      this._nid = i.nid; this.numberOfChannels = i.ch; this.length = i.len; this.sampleRate = i.sr; this.duration = i.len / i.sr; this._c = [];
      if (freed) freed.register(this, i.nid);
    }
    getChannelData(c) {
      if (!this._c[c]) { const ab = H.bufData(this._nid, c); this._c[c] = ab ? new Float32Array(ab) : new Float32Array(this.length); }
      return this._c[c];
    }
    copyFromChannel(dest, c, start = 0) { dest.set(this.getChannelData(c).subarray(start, start + dest.length)); }
    copyToChannel(src, c, start = 0) { this.getChannelData(c).set(src.subarray(0, this.length - start), start); }
  }
  G.__decodeDone = id => {
    const p = pending.get(id); if (!p) return; pending.delete(id);
    let info; try { info = JSON.parse(H.decodeTake(id)); } catch (e) { info = { err: String(e) }; }
    if (info.err) p.no(new Error(info.err)); else p.ok(new DecodedBuffer(info));
  };
  G.__decodePending = () => pending.size;
  const decode = function (ab, ok, err) {
    return new Promise((res, rej) => {
      const id = H.decode(ab);
      const no = e => { err && err(e); rej(e); };
      if (!(id >= 0)) return no(new Error('This audio could not be read.'));
      pending.set(id, { ok: b => { ok && ok(b); res(b); }, no });
    });
  };
  if (G.AudioContext) G.AudioContext.prototype.decodeAudioData = decode;
  G.OfflineAudioContext = G.OfflineAudioContext || function () { throw new Error('No offline rendering here'); };
  G.__nativeDecode = decode;

  // ---------------- fetch over https (blob: URLs stay in the stand-in browser) ----------------
  const httpWait = new Map();
  let httpSeq = 1;
  class Headers {
    constructor(h) { this._h = {}; if (h) for (const [k, v] of Object.entries(h)) this._h[k.toLowerCase()] = String(v); }
    get(k) { return this._h[String(k).toLowerCase()] ?? null; }
    has(k) { return String(k).toLowerCase() in this._h; }
  }
  class Response {
    constructor(status, headers, bytes) { this.status = status; this.ok = status >= 200 && status < 300; this.headers = new Headers(headers); this._b = bytes || new ArrayBuffer(0); }
    arrayBuffer() { return Promise.resolve(this._b); }
    text() { return Promise.resolve(new TextDecoder().decode(new Uint8Array(this._b))); }
    json() { return this.text().then(t => JSON.parse(t)); }
    blob() { return Promise.resolve(new Blob([this._b], { type: this.headers.get('content-type') || '' })); }
  }
  G.__httpDone = (id, status, headers, err) => {
    const w = httpWait.get(id); if (!w) return; httpWait.delete(id);
    if (err) return w.no(new TypeError(err));
    const body = H.blobGet('http/' + id); H.blobDel('http/' + id);
    let h = {}; try { h = JSON.parse(headers || '{}'); } catch (e) {}
    w.ok(new Response(status, h, body));
  };
  const baseFetch = G.fetch;
  G.fetch = function (url, opts = {}) {
    const u = String(url && url.url || url);
    if (!/^https?:/i.test(u)) return baseFetch(url, opts);
    return new Promise((ok, no) => {
      const id = httpSeq++;
      let body = opts.body == null ? null : typeof opts.body === 'string' ? new TextEncoder().encode(opts.body).buffer : opts.body instanceof ArrayBuffer ? opts.body : opts.body.buffer || null;
      const hdrs = {}; if (opts.headers) for (const [k, v] of Object.entries(opts.headers)) hdrs[k] = String(v);
      httpWait.set(id, { ok, no });
      if (opts.signal) opts.signal.addEventListener && opts.signal.addEventListener('abort', () => { if (httpWait.delete(id)) { const e = new Error('Aborted'); e.name = 'AbortError'; no(e); } });
      if (!H.http(id, (opts.method || 'GET').toUpperCase(), u, JSON.stringify(hdrs), body)) { httpWait.delete(id); no(new TypeError('No internet access here.')); }
    });
  };
  if (typeof G.AbortController !== 'function') G.AbortController = class { constructor() { const t = new EventTarget(); t.aborted = false; this.signal = t; } abort() { if (this.signal.aborted) return; this.signal.aborted = true; this.signal.dispatchEvent(new Event('abort')); } };
})();
