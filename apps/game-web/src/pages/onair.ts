/**
 * 라이브(#/onair): 지금 하고 있는 방송을 모아 보고, 누구나 바로 방송이나 경매 방송을 연다.
 * 방송마다 공개 방을 하나 만들고 끝나면 목록에서 내리고 나온다. 영상은 기기끼리 바로 이어져 서버에 남지 않는다(p2p/live.ts).
 */
import '../club.css';
import './onair.css';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import { openModal } from '../ui/modal.ts';
import { avatar, message, paint, talkPage } from '../talk/session.ts';
import { KIND, kindOf, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { KINDS, LIVE, LIVE_END, LIVE_MAX, readLive, type LiveInfo, type LiveKind } from '../talk/p2p/live.ts';
import { AIR_BEAT, airList, airTopic, ONAIR, readAir, type AirCard } from '../talk/app/onair.ts';
import { enterLive } from '../talk/live-ui.ts';
import { liveOver } from '../talk/live-card.ts';
import { live } from '../talk/rtc-hub.ts';
import { newId } from '../talk/p2p/index.ts';
import { action, ownerOf, record, str } from './club.ts';
import { reportClub } from './club-find.ts';
import { needAdult } from './shops.ts';

const CODE = /^[a-z0-9]{12}$/, newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map((x) => 'abcdefghjkmnpqrstuvwxyz23456789'[x % 31]).join('');
const list = (c: MatrixClient, id: string, visibility: 'public' | 'private') => c.call('PUT', `/directory/list/room/${encodeURIComponent(id)}`, { visibility });
const mineOf = (c: MatrixClient) => [...c.rooms.values()].filter((r) => !r.invite && kindOf(r) === 'onair');
const infoOf = (r: Room): LiveInfo | null => readLive(stateOf(r, ONAIR));
const waitRoom = async (c: MatrixClient, id: string) => { for (let i = 0; i < 60; i++) { const r = c.rooms.get(id); if (r && infoOf(r)) return r; await new Promise((ok) => setTimeout(ok, 250)); } throw new Error('방송에 들어가지 못했어요. 잠시 뒤에 다시 해 주세요.'); };
/** 끝난 방송 방에서 나온다. 내 방송이면 목록에서도 내린다 */
async function close(c: MatrixClient, r: Room) {
  if (ownerOf(r) === c.session.userId) { await list(c, r.id, 'private').catch(() => {}); await c.setState(r.id, 'm.room.topic', { topic: '' }).catch(() => {}); }
  await c.leave(r.id).catch(() => {});
}

async function begin(c: MatrixClient, kind: LiveKind, title: string, open: boolean, auction: boolean) {
  if (live) throw new Error('이미 통화하고 있어요.'); const me = c.session.userId, code = newCode(), info: LiveInfo = { id: newId(), kind, title }, said = { kind, auction, by: c.me.name };
  const id = await c.create({ name: title || tr(KINDS[kind]), topic: airTopic(said, Date.now()), preset: 'public_chat', visibility: 'private', room_alias_name: `kkbair-${code}`, creation_content: { type: ONAIR },
    initial_state: [{ type: KIND, state_key: '', content: { kind: 'onair' } }, { type: ONAIR, state_key: '', content: info }, ...(c.me.avatar ? [{ type: 'm.room.avatar', state_key: '', content: { url: c.me.avatar } }] : [])], power_level_content_override: { users: { [me]: 100 }, events_default: 0, state_default: 100, invite: 50 } });
  const r = await waitRoom(c, id); if (open) try { await list(c, id, 'public'); } catch { toast('톡 서버에서 공개 목록을 아직 열지 않아 주소를 아는 사람만 볼 수 있어요.', 'err'); }
  const beat = window.setInterval(() => void c.setState(id, 'm.room.topic', { topic: airTopic(said, Date.now()) }).catch(() => {}), AIR_BEAT);
  const gone = () => { clearInterval(beat); void close(c, r).then(() => paint()); };
  try { if (!await enterLive(c, r, info, me, {}, { auto: kind === 'broadcast', gone, invite: `${location.origin}${location.pathname}#/onair?room=${code}` })) gone(); } catch (e) { gone(); throw e; }
}
async function watch(c: MatrixClient, idOrAlias: string) {
  if (live) throw new Error('이미 통화하고 있어요.'); const r = await waitRoom(c, str(record(await c.join(idOrAlias)).room_id, 300)), info = infoOf(r)!, a = readAir(stateOf(r, 'm.room.topic').topic);
  if (!a || a.until < Date.now()) { await close(c, r); throw new Error('이미 끝난 방송이에요.'); }
  if (!await enterLive(c, r, info, ownerOf(r), {}, { gone: () => void close(c, r).then(() => paint()) })) await close(c, r);
}

/** 방송 시작: 종류, 제목, 누가 볼 수 있는지 */
function openStart(c: MatrixClient) {
  needAdult(c, '방송은 19세 이상만 열 수 있어요.'); const auction = featureOn('liveauction');
  const ways: [string, LiveKind, boolean, string, string][] = [['cast', 'broadcast', false, '라이브 방송', '내 얼굴을 보여 주고 톡으로 이야기해요'], ...(auction ? [['sale', 'broadcast', true, '경매 방송', '방송하면서 물건을 올리면 보는 사람이 값을 불러요'] as [string, LiveKind, boolean, string, string]] : []), ['talk', 'seminar', false, '라이브 세미나', '화면이나 자료를 보여 주며 말하고 질문을 받아요']];
  const picks = ways.map(([v, , , name, about], i) => { const b = h('input', { type: 'radio', name: 'air', value: v, checked: i === 0 }); return { b, el: h('label', { class: 'air-pick' }, b, h('span', {}, h('b', {}, name), h('small', {}, about))) }; });
  const title = h('input', { class: 'inp', maxlength: 40, placeholder: '예: 오늘 들어온 과일 보여 드려요', 'aria-label': '방송 제목' }), all = h('input', { type: 'checkbox', checked: true });
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '방송 시작'), ...picks.map((x) => x.el), h('label', { class: 'field' }, '방송 제목', title), h('label', { class: 'talk-check' }, all, h('span', {}, '라이브 목록에 보이기 (끄면 주소를 아는 사람만 봐요)')),
    h('p', { class: 'muted' }, raw(tr('기기끼리 바로 이어서 지금은 {0}명까지 볼 수 있어요. 얼굴 보정은 방송 화면의 [영상 꾸미기]에서 켜요.').replace('{0}', String(LIVE_MAX)))),
    action('방송 시작', async () => { const w = ways[picks.findIndex((x) => x.b.checked)]!, t = title.value.trim(); if ([...t].length < 2) throw new Error('방송 제목을 두 글자 넘게 적어 주세요.'); m.close(); await begin(c, w[1], t, all.checked, w[2]); }, 'btn--primary')), { label: '방송 시작' });
}

export function onairPage(code = ''): ReturnType<typeof talkPage> {
  let airs: AirCard[] | null = null, bad = '', asked = 0, gone = false, tried = ''; const root = h('div', { class: 'club air' }), top = h('div', { class: 'air-top' }), box = h('section', { class: 'air-now' }), inside = h('section', { class: 'air-in' }); let c0: MatrixClient | null = null;
  const load = async () => {
    if (!c0 || document.hidden && airs) return; const n = ++asked;
    try { const r = record(await c0.call('POST', '/publicRooms', { limit: 60, filter: { room_types: [ONAIR] } })); if (gone || n !== asked) return; airs = airList(r.chunk, Date.now()); bad = ''; } catch (e) { if (gone || n !== asked) return; bad = message(e); airs ??= []; } draw();
  };
  const card = (c: MatrixClient, a: AirCard) => { const full = a.watching >= LIVE_MAX, mine = !!c.rooms.get(a.id) && ownerOf(c.rooms.get(a.id)!) === c.session.userId, seen = tr('{0}명 보는 중').replace('{0}', String(a.watching)); return h('li', {}, h('button', { type: 'button', class: 'air-card', disabled: full || mine, onclick: () => void go(() => watch(c, a.id)) }, h('span', { class: 'air-pic' }, avatar(a.by || a.title, a.avatar || undefined, a.id), h('em', {}, 'LIVE')), h('b', {}, raw(a.title)), h('small', {}, raw(a.by)), h('small', { class: 'num' }, full ? '자리가 찼어요' : mine ? '내 방송' : raw(a.auction ? `${tr('경매')} · ${seen}` : seen))), h('button', { type: 'button', class: 'air-more', onclick: () => reportClub(c, a.id, a.title, 'live') }, '신고')); };
  let going = false; const go = async (f: () => Promise<unknown>) => { if (going) return; going = true; try { await f(); } catch (e) { toast(message(e), 'err'); void load(); } finally { going = false; } };
  function draw() {
    const c = c0; if (!c) return;
    set(box, h('div', { class: 'air-head' }, h('h2', {}, '지금 방송 중'), action('새로 고침', load, 'btn--sm btn--ghost')), airs === null ? h('p', { class: 'muted', role: 'status' }, '방송을 찾고 있어요') : bad && !airs.length ? h('p', { class: 'bd-empty', role: 'alert' }, bad) : airs.length ? h('ul', { class: 'air-list' }, ...airs.map((a) => card(c, a))) : h('div', { class: 'air-none' }, h('b', {}, '지금은 방송이 없어요'), h('p', { class: 'muted' }, '첫 방송을 열어 보세요. 이웃이 이 화면에서 바로 들어와요.')));
    const rooms = [...c.rooms.values()].filter((r) => !r.invite && kindOf(r) !== 'onair').flatMap((r) => { const m = [...r.msgs].reverse().find((x) => !x.deleted && readLive(x.content?.[LIVE])), i = m && readLive(m.content?.[LIVE]); return m && i && !m.content?.[LIVE_END] && !liveOver(r, m, i.id) ? [{ r, m, i }] : []; });
    inside.hidden = !rooms.length; if (rooms.length) set(inside, h('h2', {}, '내 대화방 라이브'), h('ul', {}, ...rooms.map(({ r, m, i }) => h('li', {}, h('span', {}, h('b', {}, raw(i.title || tr(KINDS[i.kind]))), h('small', {}, raw(r.title))), action('참여하기', async () => { await enterLive(c, r, i, m.sender); }, 'btn--sm')))));
  }
  set(top, h('div', {}, h('b', {}, '내 방송 열기'), h('small', {}, '카메라만 있으면 바로 시작해요')), action('방송 시작', async () => { if (c0) openStart(c0); }, 'btn--primary'));
  root.append(top, box, inside);
  const page = talkPage('라이브', (c) => {
    if (!c0) { c0 = c; void load(); for (const r of mineOf(c)) if (live?.room !== r.id) { const a = readAir(stateOf(r, 'm.room.topic').topic); if (!a || a.until < Date.now() || ownerOf(r) !== c.session.userId) void close(c, r); } }
    if (code && tried !== code) { tried = code; if (CODE.test(code)) void go(() => watch(c, `#kkbair-${code}:${c.session.userId.split(':').slice(1).join(':')}`)); else toast('방송 주소가 맞지 않아요.', 'err'); }
    draw(); return [root];
  });
  const timer = window.setInterval(() => void load(), 20_000);
  return { ...page, dispose: () => { gone = true; clearInterval(timer); page.dispose?.(); } };
}
