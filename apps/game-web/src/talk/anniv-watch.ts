/** 기념일 알림. 하루에 한 번, 앱을 열었을 때와 날짜가 바뀔 때 알린다. 열어 둔 창이 있으면 닫힌 뒤에 */
import { toast, tr } from '../ui/dom.ts';
import { modalOpen } from '../ui/modal.ts';
import { ANNIV, dayNo, dueMoments, readAnnivs, type Anniv } from './app/anniv.ts';
import { friendsOf, blockedOf } from './friends.ts';
import { readProfileExtra } from './profile-extra-data.ts';
import { isSpace, type MatrixClient } from './matrix.ts';

let friends: { key: string; me: string; list: Anniv[]; done: Promise<void> } | null = null;
/** 생일을 공개한 친구. 날짜나 친구 목록이 바뀔 때만 다시 물어보고, 다 모으면 화면을 다시 그린다 */
export function loadFriends(c: MatrixClient): Promise<void> {
  const me = c.session.userId, blocked = new Set(blockedOf(c)), people = Object.entries(friendsOf(c).friends).slice(0, 300).filter(([id, f]) => !f.hidden && !blocked.has(id));
  const key = [dayNo(Date.now()), me, ...people.map(([id]) => id)].join(); if (friends?.key === key) return friends.done;
  const list: Anniv[] = [], load = async () => {
    for (const [id, f] of people) { const p = await c.profile(id).catch(() => null), b = p && readProfileExtra(p.extra).birthday; if (b) list.push({ id: `friend:${id}`, title: String(f.name || p.name || id).slice(0, 40), kind: 'birthday', y: 2000, m: b.m, d: b.d }); }
    if (list.length) c.onChange();
  };
  return (friends = { key, me, list, done: load() }).done;
}
/** 친구 생일과 가입한 모임의 창립일. 오늘 만든 모임은 뺀다 */
export function friendDays(c: MatrixClient): Anniv[] {
  const clubs = [...c.rooms.values()].filter((r) => !r.invite && isSpace(r)).flatMap((r): Anniv[] => { const at = r.state.get('m.room.create|')?.origin_server_ts; if (!at || at < 1e12 || dayNo(at) === dayNo(Date.now())) return []; const d = new Date(at); return [{ id: `club:${r.id}`, title: r.title || tr('모임'), kind: 'club', y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate() }]; });
  return [...(friends?.me === c.session.userId ? friends.list : []), ...clubs];
}
export function watchAnniv(c: MatrixClient): () => void {
  let stopped = false, seen = 0;
  const check = async () => {
    const day = dayNo(Date.now()); if (stopped || seen === day || !c.rooms.size || modalOpen()) return; seen = day;
    await loadFriends(c); if (stopped) return;
    const key = `kkb-anniv-day:${c.session.userId}`; try { if (localStorage.getItem(key) === String(day)) return; localStorage.setItem(key, String(day)); } catch { /* 이번만 */ }
    const mine = readAnnivs(c.account.get(ANNIV)?.items), due = dueMoments([...mine, ...friendDays(c)], Date.now()), own = due.find((x) => x.left === 0 && mine.includes(x.a));
    for (const x of due.filter((x) => x !== own).slice(0, 3)) toast(`${x.left ? `${x.left}일 뒤` : '오늘'} · ${x.a.title} ${tr(x.label)}`);
    if (localStorage.getItem(`kkb-care:${c.session.userId}`)) try { // 명함에 적은 생일과 안부. 기록은 이 기기에만 있다
      const [{ box }, { careOf }] = await Promise.all([import('./vault.ts'), import('./app/own.ts')]), t = new Date(), rows = (await box<import('./app/own.ts').NameCard>(c.session.userId, 'card').all()).rows;
      for (const k of careOf(rows, `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`).filter((k) => k.kind === 'hello' || k.left < 2).slice(0, 2)) toast(tr(k.kind === 'hello' ? '명함: {0}님에게 안부 전할 때가 됐어요' : k.left ? '명함: 내일은 {0}님 생일이에요' : '명함: 오늘은 {0}님 생일이에요').replace('{0}', () => k.card.name));
    } catch { /* 이 기기에서 기록을 열 수 없으면 넘어간다 */ }
    if (own) { const { celebrate } = await import('./cheer.ts'); celebrate(own.a.kind === 'memorial' ? 'candle' : own.a.kind === 'birthday' ? 'cake' : own.a.kind === 'wedding' ? 'ring' : 'heart', own.a.title, tr(own.label)); }
  };
  const first = setTimeout(() => void check(), 6000), t = setInterval(() => void check(), 60_000);
  return () => { stopped = true; clearTimeout(first); clearInterval(t); };
}
