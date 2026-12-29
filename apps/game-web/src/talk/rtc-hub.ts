/** 통화와 파일 직접 전송을 톡 계정에 잇는 곳. 신호가 오거나 통화를 시작할 때만 불러온다 */
import { openModal } from '../ui/modal.ts';
import { acts, h, tr } from '../ui/dom.ts';
import { actBtn, txnId } from './session.ts';
import { blockedOf } from './friends.ts';
import { MatrixError, type MatrixClient } from './matrix.ts';
import { Live, type LiveInfo } from './p2p/live.ts';
import { Call, CALL_LOG, CALL_MAX, iceServers, Link, memorySink, MEMORY_MAX, newId, P2P_MAX, readSig, receiveBlob, RTC, rtcConfig, safeName, sendBlob, wrap, type Channel, type EndWhy, type FileInfo, type Net, type Sig, type Sink, type TurnInfo } from './p2p/index.ts';

const dev = newId(), DIRECT = 'kkb-direct', P2P = 'kkb-p2p-only';
let turn: { at: number; c: MatrixClient; v: TurnInfo | null } | null = null;
/** 톡 서버가 중계 회사에서 받아 주는 1시간 열쇠. 꺼져 있으면 null */
async function relayKey(c: MatrixClient): Promise<TurnInfo | null> {
  try {
    const r = await fetch('/talk-api/call-relay.php', { method: 'POST', redirect: 'error', headers: { Authorization: `Bearer ${c.session.token}` }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const one = ((await r.json()) as { iceServers?: { urls?: unknown; username?: unknown; credential?: unknown }[] }).iceServers?.find((x) => typeof x.username === 'string' && typeof x.credential === 'string');
    return one && Array.isArray(one.urls) ? { uris: one.urls.filter((u): u is string => typeof u === 'string'), username: one.username as string, password: one.credential as string, ttl: 3600 } : null;
  } catch { return null; }
}
/** 보안 점검에서 고른 '기기끼리 바로 연결만': 국외 통화 중계 서버를 거치지 않는다 */
export const p2pOnly = () => { try { return localStorage.getItem(P2P) === '1'; } catch { return false; } };
export const setP2pOnly = (on: boolean) => { try { if (on) localStorage.setItem(P2P, '1'); else localStorage.removeItem(P2P); } catch { /* 이번만 */ } turn = null; };
async function turnOf(c: MatrixClient) {
  if (p2pOnly()) { turn = { at: Date.now(), c, v: null }; return null; }
  if (turn?.c === c && Date.now() - turn.at < 30 * 60_000) return turn.v;
  let v: TurnInfo | null = await relayKey(c); if (!v) try { v = await c.turn(); } catch (e) { if (!(e instanceof MatrixError)) throw e; } // 중계를 켜지 않은 서버
  turn = { at: Date.now(), c, v: iceServers(v).length ? v : null }; return turn.v;
}
/** 마지막으로 본 서버에 통화 중계가 없었는지 (실패 안내에 까닭을 붙인다) */
export const noRelay = () => !!turn && !turn.v;
export const directOn = () => { try { return localStorage.getItem(DIRECT) === '1'; } catch { return false; } };
export const setDirect = (on: boolean) => { try { if (on) localStorage.setItem(DIRECT, '1'); else localStorage.removeItem(DIRECT); } catch { /* 이번만 */ } };
let once = false;
/** 중계 서버가 없으면 상대에게 내 인터넷 주소가 보일 수 있으므로 먼저 묻는다 */
export async function allowLink(c: MatrixClient): Promise<boolean> {
  if (await turnOf(c) || directOn() || once) return true;
  return new Promise((ok) => {
    let yes = false;
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '직접 연결할까요?'), h('p', {}, p2pOnly() ? '기기끼리 바로 연결만 쓰도록 골랐어요. 상대가 내 인터넷 주소(IP)를 알 수 있고, 같은 와이파이가 아니면 연결되지 않을 수 있어요.' : '지금은 통화 중계 서버가 없어서 상대 기기와 바로 연결해요. 상대가 내 인터넷 주소(IP)를 알 수 있고, 같은 와이파이가 아니면 연결되지 않을 수 있어요.'),
      acts(actBtn('이번만 연결', 'btn--block', async () => { yes = once = true; m.close(); }), actBtn('늘 허용', 'btn--ghost btn--block', async () => { yes = true; setDirect(true); m.close(); }))), { label: '직접 연결할까요?', onClose: () => ok(yes) });
  });
}
const joined = (c: MatrixClient) => (room: string, user: string) => c.rooms.get(room)?.members[user]?.membership === 'join';
const netOf = (c: MatrixClient): Net => ({
  me: c.session.userId, dev, send: (to, s) => c.toDevice(RTC, to, { ...s, dev }),
  peer: async () => { const t = await turnOf(c); return new RTCPeerConnection(rtcConfig(t, !!t && !directOn())); },
});

/* ── 통화 ── */
export let call: Call | null = null;
const ui = () => import('./call-ui.ts');
export const callMax = (video: boolean) => CALL_MAX[video ? 'video' : 'audio'];
export function beginCall(c: MatrixClient, room: string, people: string[], video: boolean, media: { audio: MediaStreamTrack | null; video: MediaStreamTrack | null }) {
  call = Call.start(netOf(c), room, people, video, media); logWhenDone(c, call);
  // 벨 신호는 톡을 열어 둔 기기에만 닿는다. 글을 한 줄 남겨 닫힌 휴대폰에도 알림이 가게 하고, 45초 안에 열면 벨이 울린다
  void c.event(room, 'm.room.message', { msgtype: 'm.text', body: video ? '영상 통화를 걸었어요' : '음성 통화를 걸었어요', [CALL_LOG]: { id: call.id, video, on: true } }, txnId()).catch(() => {});
  return call;
}
/** 건 사람이 끝나면 대화방에 한 줄 남긴다. 받지 못한 사람은 이 글의 알림으로 부재중을 안다 */
function logWhenDone(c: MatrixClient, now: Call) {
  now.onEnd = (why: EndWhy) => {
    if (call === now) call = null;
    if (!now.out || why === 'elsewhere') return;
    const sec = now.startedAt ? Math.round((Date.now() - now.startedAt) / 1000) : 0, name = now.video ? '영상 통화' : '음성 통화';
    void c.event(now.room, 'm.room.message', { msgtype: 'm.text', body: sec ? `${name} ${Math.floor(sec / 60)}분 ${sec % 60}초` : `부재중 ${name}`, [CALL_LOG]: { id: now.id, video: now.video, sec } }, txnId()).catch(() => {});
  };
}
/** 지금 들어가 있는 라이브 */
export let live: Live | null = null;
export function openLive(c: MatrixClient, room: string, info: LiveInfo, host: (u: string) => boolean): Live {
  const now = live = new Live(netOf(c), room, info, host, () => { const m = c.rooms.get(room)?.members ?? {}; return Object.keys(m).filter((u) => m[u]!.membership === 'join' && !blockedOf(c).includes(u)); });
  return now;
}
export const closeLive = (x: Live) => { if (live === x) live = null; };
/** 새 소식으로 온 신호들 */
export function receive(c: MatrixClient, evs: readonly unknown[]) {
  for (const e of evs) {
    const s = readSig(e, joined(c)); if (!s || blockedOf(c).includes(s.from) || s.dev === dev || (s.to && s.to !== dev)) continue;
    if (s.k === 'want') { void serve(c, s); continue; }
    if (live?.info.id === s.id) { void live.signal(s); continue; }
    const f = wanted.get(s.id); if (f) { if (f.from === s.from) f.on(s); continue; }
    const l = serving.get(`${s.id}|${s.dev}`); if (l) { if (l.user === s.from) void l.signal(s); continue; }
    if (s.k === 'ring' && s.from !== c.session.userId && call?.id !== s.id) {
      if (call || live) { void c.toDevice(RTC, [s.from], { k: 'busy', id: s.id, room: s.room, dev }).catch(() => {}); continue; }
      const now = call = Call.incoming(netOf(c), s); logWhenDone(c, now); void ui().then((x) => x.showIncoming(c, now, s.from)); continue;
    }
    void call?.signal(s);
  }
}

/* ── 파일 직접 보내기 ── */
export interface Share { file: File; room: string; info: FileInfo; sent: Map<string, number>; on: Set<() => void> }
export const shares = new Map<string, Share>(), serving = new Map<string, Link>();
const guard = (e: BeforeUnloadEvent) => { if (shares.size || call || live) e.preventDefault(); };
addEventListener('beforeunload', guard);
export function share(room: string, file: File): FileInfo {
  if (file.size > P2P_MAX) throw new Error('파일은 1TB까지 보낼 수 있어요.');
  if (!file.size) throw new Error('빈 파일은 보낼 수 없어요.');
  const info = { id: newId(), name: safeName(file.name), size: file.size, mime: file.type || 'application/octet-stream' };
  shares.set(info.id, { file, room, info, sent: new Map(), on: new Set() }); return info;
}
async function serve(c: MatrixClient, s: Sig & { from: string }) {
  const x = shares.get(s.id), key = `${s.id}|${s.dev}`; if (!x || x.room !== s.room) return;
  serving.get(key)?.close(); serving.delete(key);
  const say = (o: Partial<Sig> & { k: Sig['k'] }) => void c.toDevice(RTC, [s.from], { ...o, id: s.id, room: s.room, dev, to: s.dev }).catch(() => {});
  if (serving.size >= 4) { say({ k: 'busy' }); return; }
  let link: Link | undefined;
  try {
    link = new Link(await netOf(c).peer(), dev, s.from, s.dev, say); serving.set(key, link);
    const dc = link.pc.createDataChannel('file'), ready = wrap(dc); ready.catch(() => {}); await link.offer();
    const who = s.from; await sendBlob(await ready, x.file, (n) => { x.sent.set(who, n / x.info.size); x.on.forEach((f) => f()); });
    x.sent.set(who, 1); x.on.forEach((f) => f());
  } catch (e) { console.warn('파일 보내기가 멈췄어요', e); x.sent.delete(s.from); x.on.forEach((f) => f()); }
  finally { if (link) { const l = link; setTimeout(() => { l.close(); if (serving.get(key) === l) serving.delete(key); }, 1500); } }
}
const wanted = new Map<string, { from: string; on: (s: Sig & { from: string }) => void }>(), partial = new Map<string, Sink>();
/** 큰 파일은 기기 저장소에 바로 쌓아 메모리를 쓰지 않는다 */
async function sinkFor(info: FileInfo): Promise<Sink> {
  const old = partial.get(info.id); if (old) return old;
  let sink: Sink | null = null;
  try {
    const room = await navigator.storage.estimate(), dir = await navigator.storage.getDirectory(), name = `kkb-${info.id}`, f = await dir.getFileHandle(name, { create: true });
    if (info.size > 50_000_000 && (room.quota ?? 0) - (room.usage ?? 0) > info.size * 1.1 && 'createWritable' in f) {
      const w = await f.createWritable();
      sink = { blocks: 0, async write(b) { await w.write(b as BufferSource); this.blocks++; }, async done(type) { await w.close(); return new File([await f.getFile()], info.name, { type }); }, async drop() { await w.abort().catch(() => {}); await dir.removeEntry(name).catch(() => {}); } };
    } else await dir.removeEntry(name).catch(() => {});
  } catch { /* 기기 저장소를 쓸 수 없는 브라우저 */ }
  if (!sink && info.size > MEMORY_MAX) throw new Error('이 브라우저에서는 300MB까지 바로 받을 수 있어요. 컴퓨터 크롬에서 받아 주세요.');
  sink ??= memorySink(); partial.set(info.id, sink); return sink;
}
/** 올린 사람의 기기에서 바로 받는다. 끊긴 뒤 다시 부르면 이어받는다 */
export async function fetchShare(c: MatrixClient, room: string, from: string, info: FileInfo, step: (n: number) => void): Promise<Blob> {
  if (wanted.has(info.id)) throw new Error('이미 받고 있어요.');
  const sink = await sinkFor(info); let link: Link | undefined, peer = '', open: (c: Channel) => void, fail: (e: Error) => void;
  const channel = new Promise<Channel>((ok, no) => { open = ok; fail = no; });
  const timer = setTimeout(() => fail(new Error(peer ? tr('연결하지 못했어요. 잠시 뒤에 다시 눌러 주세요.') : tr('보낸 사람이 앱을 열어 두어야 받을 수 있어요.'))), 15_000);
  let line: Promise<unknown> = Promise.resolve();
  wanted.set(info.id, { from, on: (s) => { line = line.then(async () => {
    if (s.k === 'busy') { fail(new Error(tr('지금 여러 사람이 받고 있어요. 잠시 뒤에 다시 눌러 주세요.'))); return; }
    if (s.k === 'offer' && !peer) {
      peer = s.dev; const pc = await netOf(c).peer(); link = new Link(pc, dev, from, s.dev, (o) => void c.toDevice(RTC, [from], { ...o, id: info.id, room, dev, to: s.dev }).catch(() => {}));
      pc.ondatachannel = (e) => { clearTimeout(timer); wrap(e.channel).then(open, fail); };
    }
    if (s.dev === peer) await link?.signal(s);
  }).catch((e: Error) => fail(e)); } });
  try {
    await c.toDevice(RTC, [from], { k: 'want', id: info.id, room, dev });
    const blob = await receiveBlob(await channel, info, sink, (n) => step(n / info.size)); partial.delete(info.id); return blob;
  } catch (e) {
    if (e instanceof Error && /^P2P_/.test(e.message)) throw new Error(tr(sink.blocks ? '중간에 끊겼어요. 다시 누르면 이어서 받아요.' : '연결하지 못했어요. 잠시 뒤에 다시 눌러 주세요.')); throw e;
  } finally { clearTimeout(timer); wanted.delete(info.id); link?.close(); }
}
/** 로그아웃 */
addEventListener('kkb-talk-end', () => { call?.hangup(); call = null; live?.leave(); live = null; serving.forEach((l) => l.close()); serving.clear(); shares.clear(); partial.forEach((s) => void s.drop()); partial.clear(); turn = null; once = false; });
