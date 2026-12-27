/**
 * 라이브미팅·라이브 세미나·라이브 방송 한 건. 벨을 울리지 않고, 대화방의 [참여하기]로 들어온다.
 *   들어온 기기: join → 이미 안에 있는 기기가 offer. 세미나와 방송은 말하는 사람과 보는 사람만 잇는다.
 * 진행자의 결정(내보내기, 잠그기, 말하기 허락)은 앱마다 스스로 확인하고 따른다. 진행자인지는 대화방 권한으로만 판단한다.
 * shortcut: 기기끼리 바로 이어 한 기기에 8대까지. 더 큰 라이브는 분담 문서의 라이브 서버로 바꾼다
 */
import { type Net } from './call.ts';
import { Link, type Out } from './rtc.ts';
import type { Sig } from './signal.ts';

export const LIVE = 'com.kkakkabatalk.live', LIVE_END = 'com.kkakkabatalk.live_end', LIVE_MAX = 8, INK_MAX = 1500;
export const KINDS = { meeting: '라이브미팅', seminar: '라이브 세미나', broadcast: '라이브 방송' } as const;
export type LiveKind = keyof typeof KINDS;
export interface LiveInfo { id: string; kind: LiveKind; title: string }
export function readLive(v: unknown): LiveInfo | null {
  const x = v as Record<string, unknown> | null; if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(x.id) || typeof x.kind !== 'string' || !Object.hasOwn(KINDS, x.kind)) return null;
  return { id: x.id, kind: x.kind as LiveKind, title: typeof x.title === 'string' ? x.title.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 40) : '' };
}
/** 진행자가 정하는 것. 진행자가 보낸 것만 쓴다 */
export interface Rule { lock: boolean; wait: boolean; talk: boolean; share: boolean; draw: boolean; rec: boolean; speakers: string[]; ok: string[]; out: string[] }
export const firstRule = (kind: LiveKind): Rule => ({ lock: false, wait: false, talk: kind === 'meeting', share: false, draw: false, rec: false, speakers: [], ok: [], out: [] });
const users = (v: unknown) => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length <= 255 && x.startsWith('@')))].slice(0, 300) : [];
export function readRule(v: unknown): Rule | null {
  const x = v as Record<string, unknown> | null; if (!x || typeof x !== 'object') return null; const b = (k: string) => x[k] === true;
  return { lock: b('lock'), wait: b('wait'), talk: b('talk'), share: b('share'), draw: b('draw'), rec: b('rec'), speakers: users(x.speakers), ok: users(x.ok), out: users(x.out) };
}
export interface May { host: boolean; talk: boolean; share: boolean; draw: boolean; enter: boolean }
/** 이 사람이 할 수 있는 일 */
export function may(user: string, host: boolean, r: Rule, inside = false): May {
  const out = r.out.includes(user) && !host, up = host || r.speakers.includes(user);
  return { host, talk: !out && (up || r.talk), share: !out && (up || r.share), draw: !out && (up || r.draw), enter: host || !out && (inside || r.ok.includes(user) || !r.lock && !r.wait) };
}
export interface Ink { c: number; w: number; p: number[] }
export function readInk(v: unknown): Ink | null {
  const x = v as Record<string, unknown> | null; if (!x || typeof x !== 'object' || !Array.isArray(x.p) || x.p.length < 2 || x.p.length > 400 || x.p.length % 2) return null;
  if (!x.p.every((n) => typeof n === 'number' && n >= 0 && n <= 1) || !Number.isInteger(x.c) || (x.c as number) < 0 || (x.c as number) > 5 || !Number.isInteger(x.w) || (x.w as number) < 1 || (x.w as number) > 4) return null;
  return { c: x.c as number, w: x.w as number, p: x.p as number[] };
}
export interface Page { img: string; n: number; of: number }
export function readPage(v: unknown): Page | null {
  const x = v as Record<string, unknown> | null; if (!x || typeof x !== 'object' || typeof x.img !== 'string' || x.img.length > 230_000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(x.img)) return null;
  const n = Number(x.n), of = Number(x.of); return Number.isInteger(n) && Number.isInteger(of) && n >= 1 && of <= 100 && n <= of ? { img: x.img, n, of } : null;
}

export interface Peer { user: string; dev: string; state: RTCPeerConnectionState | 'new'; voice: MediaStream; face: MediaStream; screen: MediaStream; mic: boolean; cam: boolean; share: boolean; hand: number }
type Msg = { t: string; [k: string]: unknown };
const SLOT = ['voice', 'face', 'screen'] as const; export type Slot = typeof SLOT[number];
export type Why = 'me' | 'over' | 'out' | 'full' | 'other';

export class Live {
  readonly peers = new Map<string, Peer>(); readonly ink: Ink[] = []; readonly waiting = new Map<string, number>();
  rule: Rule; page: Page | null = null; hand = false; mic = false; ended = false; startedAt = Date.now();
  onChange: () => void = () => {}; onEnd: (why: Why) => void = () => {}; onInk: () => void = () => {}; onEmote: (e: string) => void = () => {}; onTold: (what: 'mute' | 'camoff' | 'talk' | 'rec') => void = () => {};
  private links = new Map<string, Link>(); private chans = new Map<string, RTCDataChannel>(); private making = new Map<string, Promise<Link>>();
  readonly mine: Record<Slot, MediaStreamTrack | null> = { voice: null, face: null, screen: null };
  private ruleAt = 0;
  readonly room: string; readonly info: LiveInfo; private net: Net; private host: (u: string) => boolean; private crowd: () => string[];
  constructor(net: Net, room: string, info: LiveInfo, host: (u: string) => boolean, crowd: () => string[]) { this.net = net; this.room = room; this.info = info; this.host = host; this.crowd = crowd; this.rule = firstRule(info.kind); }

  get me() { return this.net.me; }
  can(u = this.net.me) { return may(u, this.host(u), this.rule, [...this.peers.values()].some((p) => p.user === u)); }
  private say(s: Out, to: readonly string[]) { return this.net.send(to, { ...s, id: this.info.id, room: this.room } as Omit<Sig, 'dev'>).catch(() => {}); }
  /** 들어가기 (말할 수 있게 됐을 때 다시 불러 나머지 사람과도 잇는다) */
  async enter() { const all = this.crowd().filter((u) => u !== this.net.me); for (let i = 0; i < all.length; i += 100) await this.say({ k: 'join' }, all.slice(i, i + 100)); }
  leave(why: Why = 'me') {
    if (this.ended) return; this.ended = true; const to = [...new Set([...this.peers.values()].map((p) => p.user))]; if (to.length) void this.say({ k: 'leave' }, to);
    for (const s of SLOT) this.mine[s]?.stop(); this.links.forEach((l) => l.close()); this.links.clear(); this.peers.clear(); this.onChange(); this.onEnd(why);
  }
  /** 모두 끝내기 (진행자) */
  over() { if (!this.can().host) return; this.tell({ t: 'over' }); setTimeout(() => this.leave('over'), 300); }

  private drop(dev: string) { this.links.get(dev)?.close(); this.links.delete(dev); this.chans.delete(dev); if (this.peers.delete(dev)) this.onChange(); }
  /** 두 사람을 이을 필요가 있는가. 보기만 하는 사람끼리는 잇지 않는다 */
  private pair(u: string) { const a = this.can(), b = this.can(u); return this.info.kind === 'meeting' || a.talk || a.share || b.talk || b.share; }
  private async link(user: string, dev: string): Promise<Link> {
    const old = this.links.get(dev) ?? this.making.get(dev); if (old) return old;
    const make = this.net.peer().then((pc) => {
      const l = new Link(pc, this.net.dev, user, dev, (s) => void this.say({ ...s, to: dev }, [user])), chan = pc.createDataChannel('live', { negotiated: true, id: 0 });
      const p: Peer = { user, dev, state: 'new', voice: new MediaStream(), face: new MediaStream(), screen: new MediaStream(), mic: false, cam: false, share: false, hand: 0 };
      pc.ontrack = (e) => { const s = SLOT[pc.getTransceivers().indexOf(e.transceiver)]; if (s && !p[s].getTracks().includes(e.track)) p[s].addTrack(e.track); this.onChange(); };
      l.beforeAnswer = () => this.attach(pc);
      l.onState = (s) => { p.state = s; if (s === 'connected') this.limit(); if (s === 'failed') this.drop(dev); else this.onChange(); };
      chan.onopen = () => {
        const can = this.can(); if (can.host) this.tell({ t: 'rule', rule: this.rule, at: this.ruleAt }, dev); this.meNow(dev);
        if (can.host) { if (this.page) this.tell({ t: 'page', page: this.page }, dev); for (const x of this.ink) this.tell({ t: 'ink', ink: x }, dev); } // 늦게 온 사람에게 지금까지의 자료와 판서
      };
      chan.onmessage = (e) => { if (typeof e.data !== 'string' || e.data.length > 240_000) return; try { this.hear(p, JSON.parse(e.data) as Msg); } catch { /* 알 수 없는 글 */ } };
      setTimeout(() => { if (this.peers.get(dev) === p && !['connected', 'disconnected'].includes(pc.connectionState)) this.drop(dev); }, 30_000);
      this.links.set(dev, l); this.chans.set(dev, chan); this.peers.set(dev, p); return l;
    }).finally(() => this.making.delete(dev));
    this.making.set(dev, make); return make;
  }
  private async attach(pc: RTCPeerConnection) { const all = pc.getTransceivers(); for (const [i, s] of SLOT.entries()) { const t = all[i]; if (!t) continue; if (t.direction !== 'stopped') t.direction = 'sendrecv'; await t.sender.replaceTrack(this.mine[s]); } }
  async signal(s: Sig & { from: string }) {
    if (s.id !== this.info.id || s.room !== this.room || s.dev === this.net.dev || (s.to && s.to !== this.net.dev) || this.ended) return;
    if (s.from === this.net.me) { if (s.k === 'join') this.leave('other'); return; } // 같은 계정이 다른 기기로 들어왔다
    if (s.k === 'leave') { this.waiting.delete(s.from); this.drop(s.dev); this.onChange(); return; }
    if (s.k === 'busy') { if (!this.peers.size) this.leave('full'); return; }
    if (s.k === 'ring') { if (this.host(s.from)) await this.enter(); return; } // 대기실에서 들어오라고 했다
    if (s.k === 'answer' || s.k === 'cand') { await (await (this.links.get(s.dev) ?? this.making.get(s.dev)))?.signal(s); return; }
    if (this.links.has(s.dev) || this.making.has(s.dev)) { if (s.k === 'offer') await (await this.link(s.from, s.dev)).signal(s); return; }
    if (!this.can(s.from).enter) { if (s.k === 'join' && this.can().host && !this.rule.out.includes(s.from)) { this.waiting.set(s.from, Date.now()); this.onChange(); } return; }
    if (this.links.size + this.making.size >= LIVE_MAX) { if (s.k === 'join' && this.can().host) void this.say({ k: 'busy', to: s.dev }, [s.from]); return; }
    if (s.k === 'offer') { await (await this.link(s.from, s.dev)).signal(s); return; } // 상대가 말하는 사람인지는 진행자의 규칙이 온 뒤에 안다
    if (s.k !== 'join' || !this.pair(s.from)) return;
    const l = await this.link(s.from, s.dev); if (this.ended) { l.close(); return; }
    for (const kind of ['audio', 'video', 'video']) l.pc.addTransceiver(kind, { direction: 'sendrecv' });
    await this.attach(l.pc); await l.offer();
  }
  private tell(m: Msg, to?: string) { const v = JSON.stringify(m); for (const [d, c] of this.chans) if (c.readyState === 'open' && (!to || d === to)) try { c.send(v); } catch { /* 끊기는 중 */ } }
  private meNow(to?: string) { this.tell({ t: 'me', mic: this.mic && !!this.mine.voice, cam: !!this.mine.face, share: !!this.mine.screen, hand: this.hand }, to); }

  private hear(p: Peer, m: Msg) {
    const can = this.can(p.user);
    if (m.t === 'me') { p.mic = m.mic === true; p.cam = m.cam === true; p.share = m.share === true; p.hand = m.hand === true ? p.hand || Date.now() : 0; this.onChange(); return; } // 보여 줄지는 shown이 규칙으로 정한다
    if (m.t === 'emote') { if (typeof m.e === 'string' && [...m.e].length <= 3) this.onEmote(m.e); return; }
    if (m.t === 'ink' && can.draw) { const x = readInk(m.ink); if (x && this.ink.length < INK_MAX) { this.ink.push(x); this.onInk(); } return; }
    if (m.t === 'wipe' && can.draw) { this.ink.length = 0; this.onInk(); return; }
    if (m.t === 'page' && can.share) { this.page = m.page === null ? null : readPage(m.page) ?? this.page; this.ink.length = 0; this.onInk(); this.onChange(); return; }
    if (!can.host) return; // 아래는 진행자만
    if (m.t === 'over') this.leave('over');
    else if (m.t === 'mute') { if (this.mic) { this.setMic(false); this.onTold('mute'); } }
    else if (m.t === 'camoff') { if (this.mine.face) { void this.put('face', null); this.onTold('camoff'); } }
    else if (m.t === 'rule') { const r = readRule(m.rule), at = Number(m.at); if (r && Number.isFinite(at) && at >= this.ruleAt && at < Date.now() + 600_000) { this.ruleAt = at; this.obey(r); } }
  }
  /** 지금 화면과 소리를 내보내도 되는 상대인가. 허락받지 않은 사람의 소리와 그림은 틀지 않는다 */
  shown(p: Peer) { const c = this.can(p.user); return { mic: p.mic && c.talk, cam: p.cam && c.talk, share: p.share && c.share }; }
  /** 바뀐 규칙을 따른다 */
  private obey(r: Rule) {
    const was = this.can(), before = this.rule; this.rule = r; const now = this.can();
    if (r.out.includes(this.net.me) && !now.host) { this.leave('out'); return; }
    for (const p of [...this.peers.values()]) if (r.out.includes(p.user) && !this.host(p.user)) this.drop(p.dev);
    if (!now.talk) { if (this.mic) this.setMic(false); if (this.mine.face) void this.put('face', null); } if (!now.share && this.mine.screen) void this.put('screen', null);
    if (now.talk && !was.talk) { this.hand = false; this.onTold('talk'); if (this.info.kind !== 'meeting') setTimeout(() => { if (!this.ended) void this.enter(); }, 800); } // 다른 사람도 새 규칙을 받은 뒤에
    if (r.rec && !before.rec) this.onTold('rec');
    this.meNow(); this.onChange();
  }

  setMic(on: boolean) { this.mic = on && this.can().talk; if (this.mine.voice) this.mine.voice.enabled = this.mic; this.meNow(); this.onChange(); }
  setHand(on: boolean) { this.hand = on; this.meNow(); this.onChange(); }
  emote(e: string) { this.tell({ t: 'emote', e }); this.onEmote(e); }
  /** 내 소리, 얼굴, 화면을 바꾼다. 다시 연결하지 않는다 */
  async put(slot: Slot, t: MediaStreamTrack | null) {
    if (t && (this.ended || !(slot === 'screen' ? this.can().share : this.can().talk))) { t.stop(); throw new Error('진행자가 허락하면 쓸 수 있어요.'); }
    const old = this.mine[slot]; this.mine[slot] = t; if (old && old !== t) old.stop();
    for (const l of this.links.values()) await l.pc.getTransceivers()[SLOT.indexOf(slot)]?.sender.replaceTrack(t);
    this.limit(); this.meNow(); this.onChange();
  }
  draw(x: Ink) { if (!this.can().draw || this.ink.length >= INK_MAX) return; this.ink.push(x); this.tell({ t: 'ink', ink: x }); this.onInk(); }
  wipe() { if (!this.can().draw) return; this.ink.length = 0; this.tell({ t: 'wipe' }); this.onInk(); }
  show(p: Page | null) { if (!this.can().share) return; this.page = p; this.ink.length = 0; this.tell({ t: 'page', page: p }); this.onInk(); this.onChange(); }

  /* 진행자 */
  set(part: Partial<Rule>) {
    if (!this.can().host) return; this.ruleAt = Math.max(Date.now(), this.ruleAt + 1); const r = { ...this.rule, ...part }; this.tell({ t: 'rule', rule: r, at: this.ruleAt }); this.obey(r);
  }
  admit(u: string, yes: boolean) { this.waiting.delete(u); this.set(yes ? { ok: [...this.rule.ok, u] } : { out: [...this.rule.out, u] }); if (yes) void this.say({ k: 'ring', at: Date.now(), people: [u] }, [u]); }
  speaker(u: string, on: boolean) { this.set({ speakers: on ? [...new Set([...this.rule.speakers, u])] : this.rule.speakers.filter((x) => x !== u) }); }
  kick(u: string) { this.set({ out: [...new Set([...this.rule.out, u])], speakers: this.rule.speakers.filter((x) => x !== u), ok: this.rule.ok.filter((x) => x !== u) }); }
  hush(dev?: string) { if (this.can().host) this.tell({ t: 'mute' }, dev); }
  dark(dev: string) { if (this.can().host) this.tell({ t: 'camoff' }, dev); }

  /** 사람이 많을수록 한 사람에게 보내는 그림을 줄인다. 화면 공유는 글자가 보이게 남긴다 */
  private limit() {
    const n = Math.max(1, this.links.size);
    for (const l of this.links.values()) for (const [i, t] of l.pc.getTransceivers().entries()) if (i) { const p = t.sender.getParameters(); if (!p.encodings?.length) continue; p.encodings[0]!.maxBitrate = Math.round(i === 2 ? Math.max(500_000, 2_400_000 / n) : Math.max(150_000, (this.mine.screen ? 600_000 : 1_800_000) / n)); void t.sender.setParameters(p).catch(() => {}); }
  }
}
