/* ACID-X Native: the browser surface the app's logic expects, without a browser. Runs first in the app's embedded
 * JavaScript engine (QuickJS). The screens are native; the page's DOM is replaced by inert elements so the app's
 * logic (state, sequencer, sound design) runs unchanged and its drawing code does nothing. The host (C++) provides
 * __host.* (timers, storage, log, clock) and AcidNative (the audio engine bridge). */
(function () {
  'use strict';
  const G = globalThis, H = G.__host;
  G.window = G; G.self = G; G.top = G; G.parent = G;
  G.console = {
    log: (...a) => H.log(0, a.map(String).join(' ')), info: (...a) => H.log(0, a.map(String).join(' ')),
    warn: (...a) => H.log(1, a.map(String).join(' ')), error: (...a) => H.log(2, a.map(x => x && x.stack ? x.message + '\n' + x.stack : String(x)).join(' ')),
    debug() {}, trace() {}, group() {}, groupEnd() {}, table() {}, time() {}, timeEnd() {}
  };
  // ---- timers (host clock; the host runs them on the engine's control thread) ----
  let tid = 1; const timers = new Map();
  G.setTimeout = (fn, ms, ...a) => { const id = tid++; timers.set(id, { fn, a, due: H.now() + Math.max(0, +ms || 0), every: 0 }); H.wake(); return id; };
  G.setInterval = (fn, ms, ...a) => { const id = tid++, every = Math.max(1, +ms || 0); timers.set(id, { fn, a, due: H.now() + every, every }); H.wake(); return id; };
  G.clearTimeout = G.clearInterval = id => { timers.delete(id); };
  G.requestAnimationFrame = () => 0; G.cancelAnimationFrame = () => {};
  G.requestIdleCallback = fn => G.setTimeout(() => fn({ timeRemaining: () => 10, didTimeout: false }), 1); G.cancelIdleCallback = G.clearTimeout;
  /* host: run every timer that is due; returns ms until the next one (-1: none) */
  G.__runTimers = function () {
    const now = H.now();
    for (let guard = 0; guard < 1000; guard++) {
      let best = null;
      for (const [id, t] of timers) if (t.due <= now && (!best || t.due < best[1].due || (t.due === best[1].due && id < best[0]))) best = [id, t];
      if (!best) break;
      const [id, t] = best;
      if (t.every) t.due += t.every; else timers.delete(id);
      try { t.fn(...t.a); } catch (e) { console.error(e); }
    }
    let next = Infinity;
    for (const t of timers.values()) next = Math.min(next, t.due);
    return next === Infinity ? -1 : Math.max(0, next - H.now());
  };
  try { G.performance = { now: () => H.now(), timeOrigin: 0, mark() {}, measure() {}, getEntriesByName: () => [] }; } catch (e) {}
  if (G.performance.now() !== H.now()) Object.defineProperty(G, 'performance', { value: { now: () => H.now(), timeOrigin: 0, mark() {}, measure() {}, getEntriesByName: () => [] }, configurable: true, writable: true });
  // ---- events ----
  class EventTarget {
    addEventListener(t, f) { if (!f) return; const m = this.__l || (this.__l = new Map()); if (!m.has(t)) m.set(t, []); const a = m.get(t); if (!a.includes(f)) a.push(f); }
    removeEventListener(t, f) { const a = this.__l && this.__l.get(t); if (a) { const i = a.indexOf(f); if (i >= 0) a.splice(i, 1); } }
    dispatchEvent(e) {
      try { if (!e.target) e.target = this; e.currentTarget = this; } catch (x) {}
      const a = this.__l && this.__l.get(e.type);
      if (a) for (const f of [...a]) { try { typeof f === 'function' ? f.call(this, e) : f.handleEvent(e); } catch (x) { console.error(x); } }
      return !e.defaultPrevented;
    }
  }
  class Event { constructor(type, o) { this.type = type; this.defaultPrevented = false; if (o) Object.assign(this, o); } preventDefault() { this.defaultPrevented = true; } stopPropagation() {} stopImmediatePropagation() {} }
  G.EventTarget = EventTarget; G.Event = Event;
  G.CustomEvent = class extends Event { constructor(t, o) { super(t, o); this.detail = o && o.detail; } };
  G.MessageEvent = class extends Event { constructor(t, o) { super(t, o); } };
  G.KeyboardEvent = G.PointerEvent = G.MouseEvent = G.TouchEvent = G.CustomEvent;
  // ---- inert DOM ----
  const styleObj = () => new Proxy({ setProperty() {}, removeProperty() {}, getPropertyValue: () => '' }, { get: (o, k) => (k in o ? o[k] : ''), set: (o, k, v) => { o[k] = v; return true; } });
  const classList = () => { const s = new Set(); return { add: (...c) => c.forEach(x => s.add(x)), remove: (...c) => c.forEach(x => s.delete(x)), toggle: (c, f) => { const on = f === undefined ? !s.has(c) : !!f; on ? s.add(c) : s.delete(c); return on; }, contains: c => s.has(c), replace: (a, b) => { s.delete(a); s.add(b); }, get length() { return s.size; }, [Symbol.iterator]: () => s.values() }; };
  const ctx2d = () => new Proxy({ measureText: () => ({ width: 0 }), createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }), getImageData: () => ({ data: new Uint8ClampedArray(4) }), createImageData: () => ({ data: new Uint8ClampedArray(4) }), getLineDash: () => [], isPointInPath: () => false }, { get: (o, k) => (k in o ? o[k] : (typeof k === 'string' ? () => {} : undefined)), set: () => true });
  const rect = () => ({ left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 });
  class Node extends EventTarget {}
  class HTMLElement extends Node {
    constructor(tag) {
      super();
      this.tagName = String(tag || 'div').toUpperCase(); this.nodeName = this.tagName; this.nodeType = 1;
      this.style = styleObj(); this.dataset = {}; this.classList = classList(); this.children = []; this.childNodes = []; this.attributes = {};
      this.value = ''; this.textContent = ''; this.innerHTML = ''; this.innerText = ''; this.checked = false; this.disabled = false; this.hidden = false;
      this.className = ''; this.id = ''; this.title = ''; this.type = ''; this.files = []; this.options = []; this.selectedIndex = 0; this.tabIndex = 0;
      this.width = 0; this.height = 0; this.offsetWidth = 0; this.offsetHeight = 0; this.clientWidth = 0; this.clientHeight = 0; this.scrollWidth = 0; this.scrollHeight = 0;
      this.scrollTop = 0; this.scrollLeft = 0; this.offsetTop = 0; this.offsetLeft = 0; this.parentNode = null; this.parentElement = null; this.isConnected = true;
    }
    get firstChild() { return this.children[0] || null; } get lastChild() { return this.children[this.children.length - 1] || null; }
    get firstElementChild() { return this.firstChild; } get lastElementChild() { return this.lastChild; } get childElementCount() { return this.children.length; }
    get nextElementSibling() { return null; } get previousElementSibling() { return null; } get nextSibling() { return null; } get previousSibling() { return null; }
    get offsetParent() { return null; }
    appendChild(c) { if (c && typeof c === 'object') { this.children.push(c); try { c.parentNode = c.parentElement = this; } catch (e) {} } return c; }
    append(...c) { for (const x of c) if (x && typeof x === 'object') this.appendChild(x); }
    prepend(...c) { for (const x of c) if (x && typeof x === 'object') { this.children.unshift(x); try { x.parentNode = this; } catch (e) {} } }
    insertBefore(c) { return this.appendChild(c); } insertAdjacentElement(p, c) { return this.appendChild(c); } insertAdjacentHTML() {} insertAdjacentText() {}
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; }
    replaceChildren(...c) { this.children = []; this.append(...c); } replaceChild(n, o) { return o; } replaceWith() {} remove() { if (this.parentNode && this.parentNode.removeChild) this.parentNode.removeChild(this); }
    after() {} before() {}
    cloneNode() { return new HTMLElement(this.tagName); }
    setAttribute(k, v) { this.attributes[k] = String(v); if (k === 'id') this.id = String(v); if (k === 'class') this.className = String(v); }
    getAttribute(k) { return k in this.attributes ? this.attributes[k] : null; } removeAttribute(k) { delete this.attributes[k]; } hasAttribute(k) { return k in this.attributes; }
    toggleAttribute(k, f) { const on = f === undefined ? !(k in this.attributes) : !!f; if (on) this.attributes[k] = ''; else delete this.attributes[k]; return on; }
    querySelector() { return null; } querySelectorAll() { return []; } getElementsByTagName() { return []; } getElementsByClassName() { return []; }
    closest() { return null; } matches() { return false; } contains(x) { return x === this; }
    getBoundingClientRect() { return rect(); } getClientRects() { return []; }
    focus() {} blur() {} click() { this.dispatchEvent(new Event('click')); } select() {} scrollIntoView() {} scrollTo() {} scrollBy() {}
    setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
    animate() { return { finished: Promise.resolve(), cancel() {}, finish() {}, onfinish: null }; } getAnimations() { return []; }
    showModal() {} show() {} close() {} requestFullscreen() { return Promise.resolve(); } attachShadow() { return new HTMLElement('div'); }
    getContext() { return ctx2d(); } toDataURL() { return ''; } toBlob(cb) { cb && cb(null); }
    play() { return Promise.resolve(); } pause() {} load() {} canPlayType() { return ''; }
    get classListString() { return this.className; }
  }
  class HTMLAnchorElement extends HTMLElement { get download() { return this.attributes.download ?? ''; } set download(v) { this.attributes.download = String(v); } get href() { return this.attributes.href ?? ''; } set href(v) { this.attributes.href = String(v); } }
  class HTMLCanvasElement extends HTMLElement {}
  class HTMLInputElement extends HTMLElement {}
  class HTMLButtonElement extends HTMLElement {}
  class HTMLSelectElement extends HTMLElement {}
  class HTMLTextAreaElement extends HTMLElement {}
  class HTMLMediaElement extends HTMLElement {}
  Object.assign(G, { Node, Element: HTMLElement, HTMLElement, HTMLAnchorElement, HTMLCanvasElement, HTMLInputElement, HTMLButtonElement, HTMLSelectElement, HTMLTextAreaElement, HTMLMediaElement, HTMLAudioElement: HTMLMediaElement, SVGElement: HTMLElement });
  const MAKE = { a: HTMLAnchorElement, canvas: HTMLCanvasElement, input: HTMLInputElement, button: HTMLButtonElement, select: HTMLSelectElement, textarea: HTMLTextAreaElement, audio: HTMLMediaElement, video: HTMLMediaElement };
  const byId = new Map();
  const body = new HTMLElement('body'), head = new HTMLElement('head'), html = new HTMLElement('html');
  class Document extends Node {
    constructor() { super(); this.body = body; this.head = head; this.documentElement = html; this.readyState = 'complete'; this.visibilityState = 'visible'; this.hidden = false; this.activeElement = body; this.fonts = { ready: Promise.resolve(), add() {}, load: () => Promise.resolve([]) }; this.title = 'ACID-X'; this.cookie = ''; }
    createElement(t) { const C = MAKE[String(t).toLowerCase()] || HTMLElement; return new C(t); }
    createElementNS(ns, t) { return new HTMLElement(t); }
    createTextNode(s) { const e = new HTMLElement('#text'); e.textContent = String(s); e.nodeType = 3; return e; }
    createDocumentFragment() { return new HTMLElement('#fragment'); }
    createComment() { return new HTMLElement('#comment'); }
    getElementById(id) { let e = byId.get(id); if (!e) { e = new HTMLElement('div'); e.id = id; byId.set(id, e); } return e; }
    querySelector(sel) { const m = /^#([\w-]+)$/.exec(String(sel)); return m ? this.getElementById(m[1]) : null; }
    querySelectorAll() { return []; } getElementsByTagName() { return []; } getElementsByClassName() { return []; }
    elementFromPoint() { return null; } elementsFromPoint() { return []; } hasFocus() { return true; }
    execCommand() { return false; } exitFullscreen() { return Promise.resolve(); }
  }
  G.Document = Document; G.document = new Document();
  G.getComputedStyle = () => styleObj();
  G.matchMedia = q => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  const Obs = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } };
  G.ResizeObserver = G.IntersectionObserver = G.MutationObserver = G.PerformanceObserver = Obs;
  G.Image = class extends HTMLElement { constructor() { super('img'); } };
  G.innerWidth = 412; G.innerHeight = 915; G.outerWidth = 412; G.outerHeight = 915; G.devicePixelRatio = 2; G.scrollX = G.scrollY = 0;
  G.screen = { width: 412, height: 915, availWidth: 412, availHeight: 915, orientation: { type: 'portrait-primary', angle: 0, addEventListener() {} } };
  G.visualViewport = Object.assign(new EventTarget(), { width: 412, height: 915, scale: 1, offsetTop: 0, offsetLeft: 0 });
  G.location = { href: 'https://acidx.native/', origin: 'https://acidx.native', protocol: 'https:', host: 'acidx.native', hostname: 'acidx.native', pathname: '/', search: '', hash: '', reload() {}, assign() {}, replace() {} };
  G.history = { pushState() {}, replaceState() {}, back() {}, length: 1, state: null };
  G.navigator = { userAgent: 'ACID-X Native (Android)', platform: 'Android', language: 'en-US', languages: ['en-US'], maxTouchPoints: 5, hardwareConcurrency: 8, onLine: true, vibrate: () => true, clipboard: { writeText: () => Promise.resolve(), readText: () => Promise.resolve('') }, wakeLock: { request: () => Promise.resolve({ release() { return Promise.resolve(); }, addEventListener() {} }) }, storage: { persist: () => Promise.resolve(true), estimate: () => Promise.resolve({}) }, permissions: { query: () => Promise.resolve({ state: 'granted', addEventListener() {} }) } };
  G.alert = () => {}; G.confirm = () => false; G.prompt = () => null; G.open = () => null; G.focus = () => {}; G.scrollTo = () => {}; G.print = () => {};
  for (const k of ['addEventListener', 'removeEventListener', 'dispatchEvent']) G[k] = EventTarget.prototype[k].bind(G);
  // ---- storage (host-backed, persistent) ----
  class Storage {
    constructor(persist) { this.__p = persist; this.__m = new Map(); }
    getItem(k) { k = String(k); if (this.__p) { const v = H.storeGet(k); return v === undefined ? null : v; } return this.__m.has(k) ? this.__m.get(k) : null; }
    setItem(k, v) { k = String(k); v = String(v); if (this.__p) H.storeSet(k, v); else this.__m.set(k, v); }
    removeItem(k) { k = String(k); if (this.__p) H.storeRemove(k); else this.__m.delete(k); }
    key(i) { const ks = this.__p ? JSON.parse(H.storeKeys()) : [...this.__m.keys()]; return ks[i] ?? null; }
    get length() { return this.__p ? JSON.parse(H.storeKeys()).length : this.__m.size; }
    clear() { if (this.__p) for (const k of JSON.parse(H.storeKeys())) H.storeRemove(k); else this.__m.clear(); }
  }
  G.localStorage = new Proxy(new Storage(true), { get: (o, k) => (k in o || typeof k !== 'string' ? (typeof o[k] === 'function' ? o[k].bind(o) : o[k]) : o.getItem(k)), set: (o, k, v) => { o.setItem(k, v); return true; } });
  G.sessionStorage = new Storage(false);
  // ---- misc web APIs the app touches ----
  if (typeof G.btoa !== 'function') { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; G.btoa = s => { let o = ''; for (let i = 0; i < s.length; i += 3) { const a = s.charCodeAt(i), b = s.charCodeAt(i + 1), c = s.charCodeAt(i + 2), n = (a << 16) | ((b || 0) << 8) | (c || 0); o += A[n >> 18 & 63] + A[n >> 12 & 63] + (i + 1 < s.length ? A[n >> 6 & 63] : '=') + (i + 2 < s.length ? A[n & 63] : '='); } return o; }; G.atob = s => { s = String(s).replace(/[^A-Za-z0-9+/]/g, ''); let o = ''; for (let i = 0; i < s.length; i += 4) { const n = (A.indexOf(s[i]) << 18) | (A.indexOf(s[i + 1]) << 12) | ((A.indexOf(s[i + 2]) & 63) << 6) | (A.indexOf(s[i + 3]) & 63); o += String.fromCharCode(n >> 16 & 255); if (s[i + 2]) o += String.fromCharCode(n >> 8 & 255); if (s[i + 3]) o += String.fromCharCode(n & 255); } return o; }; }
  G.structuredClone = v => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  G.TextEncoder = class { encode(s) { s = unescape(encodeURIComponent(String(s))); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; } };
  G.TextDecoder = class { decode(u) { if (!u) return ''; u = u instanceof Uint8Array ? u : new Uint8Array(u.buffer || u); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); try { return decodeURIComponent(escape(s)); } catch (e) { return s; } } };
  G.Blob = class { constructor(parts, o) { this.parts = parts || []; this.type = (o && o.type) || ''; this.size = this.parts.reduce((n, p) => n + (p.byteLength ?? p.length ?? p.size ?? 0), 0); } arrayBuffer() { const out = new Uint8Array(this.size); let o = 0; for (const p of this.parts) { const u = typeof p === 'string' ? new TextEncoder().encode(p) : p instanceof Uint8Array ? p : p.buffer ? new Uint8Array(p.buffer, p.byteOffset || 0, p.byteLength) : new Uint8Array(p); out.set(u, o); o += u.length; } return Promise.resolve(out.buffer); } text() { return this.arrayBuffer().then(b => new TextDecoder().decode(new Uint8Array(b))); } slice() { return this; } };
  G.File = class extends G.Blob { constructor(parts, name, o) { super(parts, o); this.name = name; } };
  G.FileReader = class extends EventTarget { readAsArrayBuffer(b) { b.arrayBuffer().then(r => { this.result = r; this.onload && this.onload({ target: this }); }); } readAsText(b) { b.text().then(r => { this.result = r; this.onload && this.onload({ target: this }); }); } readAsDataURL(b) { b.arrayBuffer().then(r => { const u = new Uint8Array(r); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); this.result = 'data:' + (b.type || 'application/octet-stream') + ';base64,' + btoa(s); this.onload && this.onload({ target: this }); }); } };
  const blobs = new Map();
  G.URL = class { constructor(u) { this.href = String(u); } toString() { return this.href; } static createObjectURL(b) { const u = 'blob:acidx/' + (tid++); blobs.set(u, b); return u; } static revokeObjectURL(u) { blobs.delete(u); } };
  G.fetch = url => { const b = blobs.get(String(url)); if (!b) return Promise.reject(new Error('offline')); return Promise.resolve({ ok: true, status: 200, blob: () => Promise.resolve(b), arrayBuffer: () => b.arrayBuffer(), text: () => b.text(), json: () => b.text().then(JSON.parse) }); };
  G.URLSearchParams = class { constructor() { this.m = new Map(); } get(k) { return this.m.get(k) ?? null; } has(k) { return this.m.has(k); } set(k, v) { this.m.set(k, String(v)); } toString() { return ''; } };
  G.MediaStream = class extends EventTarget { getTracks() { return []; } getAudioTracks() { return []; } };
  G.MediaRecorder = class extends EventTarget { static isTypeSupported() { return false; } start() { throw new Error('MediaRecorder unavailable'); } stop() {} };
  G.crypto = { getRandomValues: a => { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); return a; }, randomUUID: () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => ((Math.random() * 16) | 0).toString(16)) };
  G.indexedDB = undefined;
})();
