/**
 * 알림 센터: 댓글·좋아요·1촌 신청·방명록·문의·메시지를 기기에서 모은다(서버에 보내거나 모으지 않는다).
 * 읽은 시각, 지운 알림, 끈 종류는 이 기기에만 둔다(localStorage kkb-alerts).
 */
import { blank, clearBtn } from '../ui/blank.ts';
import { icBell } from '../ui/icons.ts';
import { h, raw, set, tr, locale } from '../ui/dom.ts';
import { CLAP } from './app/blog.ts';
import { kindOf, stateOf, isTalk, type MatrixClient, type Room } from './matrix.ts';
const roomHref = (id: string) => `#/talk/r/${encodeURIComponent(id)}`; // session.ts와 같은 주소(시험에서 화면 꾸밈을 불러오지 않게 따로 둔다)

export const KINDS = { comment: '댓글', like: '좋아요', chon: '1촌 신청', guest: '방명록', ask: '문의', msg: '메시지' } as const;
export type Kind = keyof typeof KINDS;
export interface Alert { id: string; kind: Kind; who: string; text: string; ts: number; href: string; uid?: string }
interface Kept { seen: number; gone: string[]; off: Kind[] }
const KEY = 'kkb-alerts', DAYS = 14;
const load = (): Kept => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Kept>; return { seen: Number(v.seen) || 0, gone: Array.isArray(v.gone) ? v.gone.slice(-300) : [], off: Array.isArray(v.off) ? v.off.filter((k): k is Kind => k in KINDS) : [] }; } catch { return { seen: 0, gone: [], off: [] }; } };
const save = (k: Kept) => { try { localStorage.setItem(KEY, JSON.stringify(k)); } catch { /* 이 기기에 못 남겨도 화면은 그대로 */ } };
const owner = (r: Room) => r.state.get('m.room.create|')?.sender ?? '';
const nameIn = (r: Room, id: string) => r.members[id]?.name || id.slice(1).split(':')[0]!;
const story = (r: Room) => kindOf(r) === 'story' || stateOf(r, 'm.room.create')['com.kkakkabatalk.story'] === true;

/** 모든 알림(지운 것과 끈 종류는 빼고), 새 것부터 */
export function collect(c: MatrixClient, now = Date.now()): Alert[] {
  const me = c.session.userId, since = now - DAYS * 864e5, kept = load(), out: Alert[] = [];
  const guestRooms = new Set([...c.rooms.values()].filter((r) => !r.invite && story(r) && owner(r) === me).map((r) => String(stateOf(r, 'com.kkakkabatalk.guestbook').roomId ?? '')));
  for (const r of c.rooms.values()) {
    if (r.invite) { if (kindOf(r) === 'chon') { const who = owner(r); out.push({ id: `chon:${r.id}`, kind: 'chon', who: nameIn(r, who), uid: who, text: String(stateOf(r, 'm.room.topic').topic ?? '') || tr('1촌을 신청했어요.'), ts: r.state.get('m.room.create|')?.origin_server_ts || now, href: '#/story' }); } continue; }
    const kind: Kind | null = guestRooms.has(r.id) ? 'guest' : story(r) && owner(r) === me ? 'comment' : kindOf(r) === 'shop' && owner(r) === me ? 'ask' : isTalk(r) && r.unread > 0 ? 'msg' : null;
    if (!kind) continue;
    if (kind === 'msg') { const last = r.msgs.at(-1); if (last && last.sender !== me) out.push({ id: `msg:${r.id}:${last.id}`, kind, who: nameIn(r, last.sender), uid: last.sender, text: tr('새 메시지 {0}개').replace('{0}', String(r.unread)), ts: last.ts, href: roomHref(r.id) }); continue; }
    if (kind === 'comment') { // 좋아요는 여러 번 누를 수 있어 글마다 한 사람에 한 줄, 마지막 것만
      const last = new Map<string, Alert>();
      for (const e of r.extra) { const post = (e.content[CLAP] as { post?: unknown } | undefined)?.post; if (typeof post !== 'string' || e.redacted || e.sender === me || e.origin_server_ts < since) continue;
        const m = r.msgs.find((x) => x.id === post); if (m && !m.deleted) last.set(`${post}|${e.sender}`, { id: `like:${e.event_id}`, kind: 'like', who: nameIn(r, e.sender), uid: e.sender, text: m.body.slice(0, 80) || tr('내 글'), ts: e.origin_server_ts, href: `#/story/${encodeURIComponent(r.id)}/${encodeURIComponent(post)}` }); }
      out.push(...last.values());
    }
    for (const m of r.msgs) if (m.sender !== me && m.ts >= since && !m.deleted) out.push({ id: `${kind}:${r.id}:${m.id}`, kind, who: nameIn(r, m.sender), uid: m.sender, text: m.body.slice(0, 80), ts: m.ts, href: kind === 'ask' ? roomHref(r.id) : kind === 'guest' ? `#/board/${encodeURIComponent(r.id)}` : `#/story/${encodeURIComponent(r.id)}` });
  }
  return out.filter((a) => !kept.gone.includes(a.id) && !kept.off.includes(a.kind)).sort((a, b) => b.ts - a.ts).slice(0, 200);
}
export const unseen = (c: MatrixClient) => { const s = load().seen; return collect(c).filter((a) => a.ts > s).length; };

/** 알림 목록 화면: 종류 고르기, 안 읽은 표시, 하나씩 지우기, 종류별 끄기, 알림 10개마다 광고 한 칸(광고 표시, 없으면 자리도 없음) */
/** '방금', '10분 전', '3시간 전', '2일 전' (7일이 넘으면 날짜) */
export function ago(ts: number, now = Date.now()): string {
  const m = Math.floor((now - ts) / 60000); if (m < 1) return tr('방금');
  if (m >= 7 * 1440) return new Intl.DateTimeFormat(locale(), { month: 'short', day: 'numeric' }).format(ts);
  const f = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' }); return m < 60 ? f.format(-m, 'minute') : m < 1440 ? f.format(-Math.floor(m / 60), 'hour') : f.format(-Math.floor(m / 1440), 'day');
}
export function alertsView(c: MatrixClient, ad: (n: number) => HTMLElement, face: (name: string, id?: string) => Node): HTMLElement {
  const box = h('div', { class: 'al' }); let pick: Kind | '' = '';
  const draw = () => {
    const kept = load(), all = collect(c), list = pick ? all.filter((a) => a.kind === pick) : all, seen = kept.seen;
    const chip = (k: Kind | '', t: string) => h('button', { type: 'button', 'aria-pressed': String(pick === k), onclick: () => { pick = k; draw(); } }, t);
    const rows: HTMLElement[] = []; list.forEach((a, i) => {
      rows.push(h('li', { class: `al-row${a.ts > seen ? ' is-new' : ''}` }, h('a', { href: a.href }, h('span', { class: 'al-face', 'aria-hidden': 'true' }, face(a.who, a.uid)), h('span', { class: 'al-main' }, h('span', { class: 'al-top' }, h('span', { class: 'al-kind' }, KINDS[a.kind]), h('b', {}, raw(a.who)), h('small', {}, ago(a.ts))), h('span', { class: 'al-text' }, raw(a.text)))),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': tr('이 알림 지우기'), onclick: () => { const k = load(); k.gone.push(a.id); save(k); draw(); } }, '×')));
      if ((i + 1) % 10 === 0) rows.push(h('li', { class: 'al-ad' }, h('small', { class: 'al-adtag' }, '광고'), ad(Math.floor(i / 10))));
    });
    const offs = h('details', { class: 'k-part al-set' }, h('summary', {}, '종류별 알림 설정'), ...(Object.keys(KINDS) as Kind[]).map((k) => { const cb = h('input', { type: 'checkbox', checked: !kept.off.includes(k), onchange: () => { const x = load(); x.off = cb.checked ? x.off.filter((y) => y !== k) : [...x.off, k]; save(x); draw(); } }) as HTMLInputElement; return h('label', {}, cb, KINDS[k]); }));
    set(box, h('div', { class: 'pc-pills', role: 'tablist', 'aria-label': '알림 종류' }, chip('', '모두'), ...(Object.keys(KINDS) as Kind[]).map((k) => chip(k, KINDS[k]))),
      rows.length ? h('ul', { class: 'al-list' }, ...rows) : blank(icBell, '새 알림이 없어요.', pick ? '' : '댓글, 좋아요, 1촌 신청, 방명록, 문의, 메시지가 오면 여기에 모여요.', pick ? clearBtn(() => { pick = ''; draw(); }, '모두 보기') : null), offs);
    const k = load(); k.seen = Math.max(k.seen, ...all.map((a) => a.ts), 0); save(k); // 본 것으로
  };
  draw(); return box;
}
