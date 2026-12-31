/* 공개 게임 한 판을 앱과 떨어진 칸(sandbox iframe)에서 돌리기 위한 보조 코드. 게임 코드보다 먼저 실행된다.
   하는 일: 파일을 묶음 안에서 찾기, 기록 저장 대신하기, 화면 단추를 키보드로 바꾸기, 바깥 연결·새 창 막기, 글 우리말로 바꾸기 */
(() => {
  'use strict';
  const C = window.__KKB, A = C.assets || {}, W = window, D = document;
  const up = (m) => { try { W.parent.postMessage({ kkb: 1, ...m }, '*'); } catch { /* 부모가 없으면 혼자 돈다 */ } };
  const def = (o, k, d) => { try { Object.defineProperty(o, k, { configurable: true, ...d }); } catch { /* 못 바꾸는 값은 둔다 */ } };

  // ── 저장: 부모가 이름(window.name)으로 지난 기록을 넘겨 주고, 바뀌면 부모에게 보낸다
  let first = {}; try { const s = JSON.parse(W.name || '{}'); if (s && typeof s.save === 'object' && s.save) first = s.save; } catch { /* 새로 시작 */ }
  const store = (init, sync) => {
    const m = new Map(Object.entries(init).map(([k, v]) => [k, String(v)])); let t = 0;
    const ch = () => { if (sync && !t) t = setTimeout(() => { t = 0; up({ t: 'save', data: Object.fromEntries(m) }); }, 400); };
    const api = { getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null), setItem: (k, v) => { m.set(String(k), String(v)); ch(); }, removeItem: (k) => { m.delete(String(k)); ch(); }, clear: () => { m.clear(); ch(); }, key: (i) => [...m.keys()][i] ?? null };
    return new Proxy(api, {
      get: (o, k) => (k === 'length' ? m.size : k in o ? o[k] : typeof k === 'string' && m.has(k) ? m.get(k) : undefined),
      set: (o, k, v) => { o.setItem(k, v); return true; }, deleteProperty: (o, k) => { o.removeItem(k); return true; },
      has: (o, k) => k in o || m.has(k), ownKeys: () => [...m.keys()], getOwnPropertyDescriptor: (o, k) => (m.has(k) ? { value: m.get(k), enumerable: true, configurable: true, writable: true } : undefined),
    });
  };
  const ls = store({ ...(C.save || {}), ...first }, true), ss = store({}, false);
  def(W, 'localStorage', { get: () => ls }); def(W, 'sessionStorage', { get: () => ss });
  def(D, 'cookie', { get: () => '', set: () => {} });
  def(navigator, 'serviceWorker', { value: { register: () => new Promise(() => {}), ready: new Promise(() => {}), addEventListener() {}, getRegistrations: async () => [], controller: null } });
  for (const k of ['RTCPeerConnection', 'webkitRTCPeerConnection', 'WebTransport']) def(W, k, { value: undefined });
  def(navigator, 'sendBeacon', { value: () => true }); def(navigator, 'share', { value: undefined });
  def(navigator, 'clipboard', { value: { writeText: async () => {}, readText: async () => '' } });
  W.open = () => null; W.alert = (s) => up({ t: 'say', text: String(s).slice(0, 200) }); W.confirm = () => true; W.prompt = (_, d) => d ?? '';
  for (const k of ['pushState', 'replaceState']) { const f = history[k]; history[k] = function (...a) { try { f.apply(this, a); } catch { /* 떨어진 칸에서는 주소를 못 바꾼다 */ } }; }
  Element.prototype.requestFullscreen = async () => {}; Element.prototype.webkitRequestFullscreen = undefined;
  if (screen.orientation) def(screen.orientation, 'lock', { value: async () => {} });
  def(navigator, 'language', { value: C.lang || 'ko-KR' }); def(navigator, 'languages', { value: [C.lang || 'ko-KR', 'en'] });
  def(W, 'devicePixelRatio', { value: Math.min(W.devicePixelRatio || 1, C.dpr || 1.5) });
  addEventListener('click', (e) => { const a = e.target instanceof Element && e.target.closest('a[href]'); if (a && !(a.getAttribute('href') || '').startsWith('#')) e.preventDefault(); }, true);
  addEventListener('submit', (e) => e.preventDefault(), true);
  addEventListener('contextmenu', (e) => e.preventDefault());

  // ── 파일: 상대 주소를 묶음 안의 자료로 바꾼다
  const base = new URL('.', D.baseURI).href, byName = {};
  for (const k of Object.keys(A)) { const n = k.split('/').pop(); byName[n] = n in byName ? null : k; }
  const find = (u) => {
    if (u == null) return null; u = String(u); if (/^(data|blob|about|javascript):/.test(u)) return null;
    let h; try { h = new URL(u, D.baseURI); } catch { return null; }
    h.search = ''; h.hash = ''; let p = h.href.startsWith(base) ? h.href.slice(base.length) : h.pathname.replace(/^\//, '');
    try { p = decodeURIComponent(p); } catch { /* 그대로 */ }
    if (p in A) return p; const n = byName[p.split('/').pop()]; return n || null;
  };
  const map = (u) => { const k = find(u); return k ? A[k] : u; };
  const bytes = (d) => { const i = d.indexOf(','), b = atob(d.slice(i + 1)), a = new Uint8Array(b.length); for (let j = 0; j < b.length; j++) a[j] = b.charCodeAt(j); return new Blob([a], { type: d.slice(5, d.indexOf(';')) }); };
  const blobs = {}, blobUrl = (k) => (blobs[k] ||= URL.createObjectURL(bytes(A[k])));
  const of = W.fetch;
  W.fetch = async (r, o) => { const u = r instanceof Request ? r.url : r, k = find(u); if (k) { const b = bytes(A[k]); return new Response(b, { status: 200, headers: { 'Content-Type': b.type, 'Content-Length': String(b.size) } }); } if (/^(data|blob):/.test(String(u))) return of(r, o); throw new TypeError('offline'); };
  const xo = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...a) { const k = find(u); return xo.call(this, m, k ? blobUrl(k) : u, ...(a.length ? a : [true])); };
  const src = (P, f) => { const d = Object.getOwnPropertyDescriptor(P, 'src'); def(P, 'src', { get: d.get, set(v) { d.set.call(this, f(v)); } }); };
  src(HTMLImageElement.prototype, map); src(HTMLMediaElement.prototype, (u) => { const k = find(u); return k ? blobUrl(k) : u; }); src(HTMLSourceElement.prototype, map);
  const sa = Element.prototype.setAttribute; Element.prototype.setAttribute = function (k, v) { return sa.call(this, k, /^src$/i.test(k) && /^(IMG|AUDIO|VIDEO|SOURCE)$/.test(this.tagName) ? map(v) : v); };
  // 글로 넣는 <img src>도 막히기 전에 안의 자료로 바꾼다
  const tags = (h) => (typeof h === 'string' && h.includes('src=') ? h.replace(/(<(?:img|source|audio|video)\b[^>]*?\ssrc=)(["'])(.*?)\2/gi, (_, p, q, u) => `${p}${q}${map(u)}${q}`) : h);
  const ih = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML'); def(Element.prototype, 'innerHTML', { get: ih.get, set(v) { ih.set.call(this, tags(v)); } });
  const ia = Element.prototype.insertAdjacentHTML; Element.prototype.insertAdjacentHTML = function (w, h) { ia.call(this, w, tags(h)); };
  addEventListener('error', (e) => { const t = e.target; if (t instanceof HTMLImageElement && !t.dataset.kkb) { const k = find(t.getAttribute('src')); if (k) { t.dataset.kkb = '1'; t.src = A[k]; } } }, true);
  if (W.FontFace) { const F = W.FontFace; W.FontFace = class extends F { constructor(n, s, d) { super(n, typeof s === 'string' ? s.replace(/url\((['"]?)(.*?)\1\)/g, (_, q, u) => `url(${map(u)})`) : s, d); } }; }

  if (W.Worker) { const K = W.Worker; W.Worker = class extends K { constructor(u, o) { const k = find(u); super(k ? blobUrl(k) : u, o); } }; }

  // ── 소리: 화면을 벗어나면 멈추고, 앱의 소리 단추를 따른다. 작게 만든 게임은 들릴 만큼 키우고, 너무 크면 누른다
  const acs = new Map(), media = new Set(); let mute = false, heard = 0; try { mute = JSON.parse(W.name || '{}').mute === true; } catch { /* 켜진 채로 시작 */ }
  const join = AudioNode.prototype.connect, part = AudioNode.prototype.disconnect;
  // 앱이 깔아 주는 장단에게: 놀고 있다(hot이면 큰 소리가 났다)
  let felt = 0, used = 0; const feel = (hot) => { const now = Date.now(); if (mute || D.hidden || now - felt < 400 || (hot && now - used > 14000)) return; felt = now; up({ t: 'touch', hot, own: !!(C.cue || {}).beat }); };
  for (const n of ['pointerdown', 'pointermove', 'keydown']) addEventListener(n, () => { if (n === 'pointermove' && !used) return; used = Date.now(); feel(false); }, true);
  const desk = (c) => {
    if (acs.get(c)) return acs.get(c); const inp = c.createGain(), ear = c.createAnalyser(), up = c.createGain(), top = c.createDynamicsCompressor(), v = new Float32Array(ear.fftSize = 8192); let most = 0;
    top.threshold.value = -4; top.knee.value = 3; top.ratio.value = 20; top.attack.value = 0.002; top.release.value = 0.12; join.call(inp, ear); join.call(inp, up); join.call(up, top); join.call(top, c.destination);
    setInterval(() => { if (c.state !== 'running') return; ear.getFloatTimeDomainData(v); let p = 0; for (const x of v) p = Math.max(p, Math.abs(x)); if (p > 0.02) heard = Date.now(); if (p > most * 0.8 && p > 0.03) feel(true); most = Math.max(p, most * 0.985); if (most > 0.004) up.gain.setTargetAtTime(Math.min(8, Math.max(1, 0.55 / most)), c.currentTime, 0.15); }, 150);
    acs.set(c, inp); return inp;
  };
  const real = (d) => (d instanceof AudioDestinationNode && acs.has(d.context) ? desk(d.context) : d);
  AudioNode.prototype.connect = function (d, ...a) { const r = join.call(this, real(d), ...a); return real(d) === d ? r : d; };
  AudioNode.prototype.disconnect = function (d, ...a) { return d === undefined ? part.call(this) : part.call(this, real(d), ...a); };
  for (const n of ['AudioContext', 'webkitAudioContext']) { const O = W[n]; if (O) W[n] = class extends O { constructor(...a) { super(...a); acs.set(this, null); if (mute || D.hidden) void super.suspend().catch(() => {}); } resume() { return mute || D.hidden ? Promise.resolve() : super.resume(); } }; }
  const mp = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (!media.has(this)) this.addEventListener('timeupdate', () => { if (!this.muted && this.volume > 0 && this.duration > 0.3) heard = Date.now(); }); media.add(this); this.muted = mute; const p = mp.call(this); p?.catch?.(() => {}); return p; };
  const sound = () => { const off = mute || D.hidden; acs.forEach((_, c) => { if (c.state !== 'closed') void (off ? c.suspend() : c.resume()).catch?.(() => {}); }); media.forEach((m) => { m.muted = off; }); };
  D.addEventListener('visibilitychange', sound);
  const wake = () => { if (!mute) acs.forEach((_, c) => { if (c.state !== 'running' && c.state !== 'closed') void c.resume().catch(() => {}); }); };
  for (const n of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(n, wake, true);
  // 소리를 만들지 않은 게임: 점수·목숨·끝 화면이 바뀌는 때를 보고 앱에게 효과음을 부탁한다(cue는 games.json)
  const Q = C.cue || {}, was = [], ask = (k) => { if (!mute && !D.hidden) up({ t: 'sfx', k }); }, shown = (n) => !!n && n.checkVisibility({ opacityProperty: true, visibilityProperty: true }); let beat = false, touched = false;
  if (Q.on || Q.beat) setInterval(() => {
    (Q.on || []).forEach(([sel, when, k], i) => {
      const n = D.querySelector(sel), v = when === 'show' ? shown(n) : when === 'text' ? (n?.textContent ?? '') : Number(/-?\d+(\.\d+)?/.exec((n?.textContent || '').replaceAll(',', ''))?.[0] ?? 0), old = was[i]; was[i] = v;
      if (old !== undefined && old !== v && (when === 'text' || (when === 'show' ? v : when === 'up' ? v > old : v < old))) ask(k);
    });
    if (Q.beat) { const on = touched && !mute && ![...D.querySelectorAll(Q.beat)].some(shown); if (on !== beat) { beat = on; up({ t: 'beat', on }); } }
  }, 90);
  // 누르는 소리: 게임이 스스로 소리를 낸 적이 있으면 보태지 않는다
  addEventListener('pointerdown', () => { touched = true; if (Q.tap) ask(Q.tap); else setTimeout(() => { if (!heard) ask('tap'); }, 200); }, true);
  addEventListener('keydown', (e) => { touched = true; if (!e.repeat && Q.keys?.[e.code]) ask(Q.keys[e.code]); }, true);

  // ── 글: 정해 둔 말만 우리말로
  const T = C.ko || {}, keys = Object.keys(T), low = Object.fromEntries(keys.map((k) => [k.toLowerCase(), T[k]]));
  const re = (C.koRe || []).map(([a, b]) => [new RegExp(a, 'g'), b]);
  const tr = (s) => { const k = s.trim(); if (!k) return s; const t = Object.hasOwn(T, k) ? T[k] : Object.hasOwn(low, k.toLowerCase()) ? low[k.toLowerCase()] : null; if (t !== null) return s.replace(k, () => t); let r = s; for (const [a, b] of re) r = r.replace(a, b); return r; };
  if (keys.length || re.length) {
    for (const n of ['fillText', 'strokeText', 'measureText']) { const P = CanvasRenderingContext2D.prototype, f = P[n]; P[n] = function (s, ...a) { return f.call(this, tr(String(s)), ...a); }; }
    const node = (n) => { if (n.nodeType === 3) { if (/^(SCRIPT|STYLE)$/.test(n.parentNode?.nodeName || '')) return; const v = tr(n.data); if (v !== n.data) n.data = v; } else if (n.nodeType === 1) { for (const a of ['placeholder', 'title', 'aria-label']) { const v = n.getAttribute(a); if (v) { const w = tr(v); if (w !== v) sa.call(n, a, w); } } n.childNodes.forEach(node); } };
    new MutationObserver((l) => l.forEach((m) => (m.type === 'characterData' ? node(m.target) : m.addedNodes.forEach(node)))).observe(D, { childList: true, subtree: true, characterData: true });
  }

  // ── 단추: 손가락으로 누르면 게임이 아는 키보드 신호를 보낸다
  const KC = { ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, Space: 32, Enter: 13, Escape: 27, ShiftLeft: 16, ControlLeft: 17, Tab: 9, Backspace: 8 };
  const KEY = { Space: ' ', ShiftLeft: 'Shift', ControlLeft: 'Control' };
  const send = (type, code) => {
    const key = KEY[code] || (/^Key/.test(code) ? code.slice(3).toLowerCase() : /^Digit/.test(code) ? code.slice(5) : code);
    const kc = KC[code] || (/^Key/.test(code) ? code.charCodeAt(3) : /^Digit/.test(code) ? code.charCodeAt(5) : 0);
    const e = new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true, shiftKey: code === 'ShiftLeft' && type === 'keydown' }); def(e, 'keyCode', { value: kc }); def(e, 'which', { value: kc });
    (D.activeElement && D.activeElement !== D.body ? D.activeElement : C.target ? D.querySelector(C.target) || D.body : D.body || D).dispatchEvent(e);
  };
  const held = new Map();
  const press = (c) => { const n = held.get(c) || 0; held.set(c, n + 1); if (!n) send('keydown', c); };
  const lift = (c) => { const n = held.get(c) || 0; if (n <= 1) { held.delete(c); if (n) send('keyup', c); } else held.set(c, n - 1); };
  const lock = { el: null };
  { // 떨어진 칸에서는 마우스 잠금이 막혀 있어 늘 흉내 낸다
    def(D, 'pointerLockElement', { get: () => lock.el });
    Element.prototype.requestPointerLock = function () { lock.el = this; queueMicrotask(() => D.dispatchEvent(new Event('pointerlockchange'))); return Promise.resolve(); };
    D.exitPointerLock = () => { lock.el = null; queueMicrotask(() => D.dispatchEvent(new Event('pointerlockchange'))); };
  }
  let padHost = null;
  const mouse = (type, x, y, dx, dy, b = 0) => { const el = lock.el || D.elementsFromPoint(x, y).find((n) => n !== padHost) || D.body, o = { clientX: x, clientY: y, movementX: dx, movementY: dy, button: b, buttons: type.endsWith('up') ? 0 : b === 2 ? 2 : 1, bubbles: true, cancelable: true }; el.dispatchEvent(new MouseEvent(type, o)); };
  const P = C.pad;
  if (P && (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0)) addEventListener('DOMContentLoaded', () => {
    const host = D.createElement('div'), root = host.attachShadow({ mode: 'closed' }); padHost = host;
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;touch-action:none';
    const st = D.createElement('style'); st.textContent = '*{box-sizing:border-box;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}div,button{pointer-events:auto;touch-action:none}.s{position:absolute;left:14px;bottom:18px;width:128px;height:128px;border-radius:50%;background:#0d0d0f55;border:2px solid #ffffff55}.k{position:absolute;left:36px;top:36px;width:52px;height:52px;border-radius:50%;background:#d8f34ecc;pointer-events:none}.b{position:absolute;right:12px;bottom:18px;display:grid;gap:10px;grid-template-columns:repeat(2,64px);direction:rtl;pointer-events:none}button{width:64px;height:64px;border-radius:50%;border:2px solid #ffffff66;background:#0d0d0f77;color:#fff;font:700 14px/1.15 Pretendard,system-ui,sans-serif;padding:2px;direction:ltr}button.on{background:#d8f34e;color:#0d0d0f}.l{position:absolute;right:0;top:0;width:58%;height:100%;z-index:-1}.d{position:absolute;left:14px;bottom:18px;display:grid;grid-template-columns:64px 64px;gap:12px}'; root.append(st);
    const mk = (c, t = 'div') => { const e = D.createElement(t); e.className = c; root.append(e); return e; };
    const hold = (el, down, end) => { el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch { /* 시험용 신호 */ } down(e); }); for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, (e) => { e.stopPropagation(); end(e); }); for (const n of ['touchstart', 'touchmove', 'touchend', 'mousedown', 'mouseup', 'click', 'pointermove']) el.addEventListener(n, (e) => e.stopPropagation()); el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false }); };
    if (P.look) { const l = mk('l'); let q = null, t0 = 0, mv = 0; hold(l, (e) => { q = [e.clientX, e.clientY]; t0 = e.timeStamp; mv = 0; if (!lock.el) { mouse('mousedown', ...q, 0, 0); mouse('mouseup', ...q, 0, 0); mouse('click', ...q, 0, 0); } }, (e) => { if (mv < 8 && e.timeStamp - t0 < 260 && lock.el && P.tapFire) { mouse('mousedown', e.clientX, e.clientY, 0, 0); setTimeout(() => mouse('mouseup', e.clientX, e.clientY, 0, 0), 60); } q = null; }); l.addEventListener('pointermove', (e) => { if (!q) return; const s = P.look === true ? 1.6 : P.look, dx = (e.clientX - q[0]) * s, dy = (e.clientY - q[1]) * s; mv += Math.abs(dx) + Math.abs(dy); q = [e.clientX, e.clientY]; mouse('mousemove', ...q, dx, dy); }); }
    if (P.stick) {
      const K = P.stick === 'wasd' ? ['KeyW', 'KeyS', 'KeyA', 'KeyD'] : P.stick === 'arrows' ? ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'] : P.stick;
      const s = mk('s'), k = D.createElement('div'); k.className = 'k'; s.append(k); let on = [], act = false;
      const set = (n) => { on.filter((x) => !n.includes(x)).forEach(lift); n.filter((x) => !on.includes(x)).forEach(press); on = n; };
      const mv = (e) => { if (!act) return; const r = s.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, d = Math.hypot(x, y) || 1, m = Math.min(1, 44 / d); k.style.transform = `translate(${x * m}px,${y * m}px)`; const n = []; if (d > 14) { if (y < -d * 0.38) n.push(K[0]); if (y > d * 0.38) n.push(K[1]); if (x < -d * 0.38) n.push(K[2]); if (x > d * 0.38) n.push(K[3]); } set(n.filter(Boolean)); };
      hold(s, (e) => { act = true; mv(e); }, () => { act = false; k.style.transform = ''; set([]); }); s.addEventListener('pointermove', mv);
    }
    const btns = (list, box) => (list || []).forEach(([t, c]) => { const b = D.createElement('button'); b.type = 'button'; b.textContent = t; box.append(b); const m = c === 'Mouse0' ? 0 : c === 'Mouse2' ? 2 : -1, x = () => [innerWidth / 2, innerHeight / 2]; hold(b, () => { b.classList.add('on'); if (m < 0) press(c); else mouse('mousedown', ...x(), 0, 0, m); }, () => { b.classList.remove('on'); if (m < 0) lift(c); else mouse('mouseup', ...x(), 0, 0, m); }); });
    if (P.left) btns(P.left, mk('d')); if (P.btns) btns(P.btns, mk('b'));
    D.documentElement.append(host);
    if (P.hide) { const f = () => { const v = [...D.querySelectorAll(P.hide)].some((n) => n.checkVisibility({ opacityProperty: true, visibilityProperty: true })); host.style.display = v ? 'none' : ''; if (v) [...held.keys()].forEach((c) => { held.delete(c); send('keyup', c); }); }; f(); setInterval(f, 250); } // 제목·끝 화면에서는 단추를 감춘다
  });

  addEventListener('message', (e) => { if (e.source !== W.parent || !e.data || e.data.kkb !== 1) return; if (e.data.t === 'mute') { mute = !!e.data.on; sound(); } });
  addEventListener('load', () => { up({ t: 'ready' }); W.focus(); });
  for (const n of ['log', 'debug', 'info']) if (!C.debug) console[n] = () => {};
  D.currentScript?.remove();
})();
