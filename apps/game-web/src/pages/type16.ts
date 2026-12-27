/** 16가지 성격 유형(MBTI식) 재미 테스트. 답과 결과는 이 기기에만 두고, 직접 켤 때만 네 글자를 프로필에 보인다 */
import '../type16.css';
import { acts, h, raw, set, toast, tr } from '../ui/dom.ts';
import { icBack } from '../ui/icons.ts';
import { APP_FONT } from '../ui/font.ts';
import { openModal } from '../ui/modal.ts';
import type { Page } from '../ui/shell.ts';
import { actBtn, avatar, client, dataUrl, message, paint, roomHref, txnId } from '../talk/session.ts';
import { isChat, roomTitle, type MatrixClient } from '../talk/matrix.ts';
import { friendsOf } from '../talk/friends.ts';
import { ASKS, AXES, FN, FN_NAME, nextAsk, readResult, resultOf, sameLetters, shuffled, stackOf, T16S, TYPES, typeOf, isT16, type Pick, type Result, type T16 } from '../talk/app/type16.ts';

const key = () => `kkb-type16:${client?.session.userId ?? ''}`;
const load = (): Result | null => { try { return readResult(JSON.parse(localStorage.getItem(key()) ?? 'null')); } catch { return null; } };
const keep = (r: Result | null) => { try { if (r) localStorage.setItem(key(), JSON.stringify(r)); else localStorage.removeItem(key()); } catch { /* 이번만 보인다 */ } };
const group = (t: T16) => t[1] === 'N' ? t[2] === 'T' ? 'nt' : 'nf' : t[3] === 'J' ? 'sj' : 'sp';
const art = (t: T16, lazy = false) => h('img', { src: `./type16/${t.toLowerCase()}.svg`, alt: '', width: 320, height: 320, ...(lazy && { loading: 'lazy' }) });
const SIDES = [['밖에서 힘을 얻어요', '안에서 힘을 얻어요'], ['있는 그대로 봐요', '숨은 뜻을 봐요'], ['이유로 정해요', '마음으로 정해요'], ['미리 정해 둬요', '그때그때 해요']] as const;

/** 결과 카드 그림(1080×1470). 기기 안에서 그린다 */
async function cardImage(t: T16): Promise<Blob> {
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!, img = new Image(), [name, line] = TYPES[t]; cv.width = 1080; cv.height = 1470;
  img.src = `./type16/${t.toLowerCase()}.svg`; await Promise.all([img.decode(), document.fonts.load(`800 120px ${APP_FONT}`, t), document.fonts.load(`700 60px ${APP_FONT}`, tr(name)), document.fonts.load(`400 40px ${APP_FONT}`, tr(line))].map((x) => x.catch(() => {})));
  g.fillStyle = 'white'; g.fillRect(0, 0, 1080, 1470);
  g.drawImage(img, 0, -100, 1080, 1080); g.fillRect(0, 980, 1080, 490);
  const put = (text: string, y: number, size: number, weight: number, lines: number) => {
    g.font = `${weight} ${size}px ${APP_FONT}`; let row = ''; const rows: string[] = [];
    for (const w of tr(text).split(/(?<=\s)/)) { if (g.measureText(row + w).width > 940 && row) { rows.push(row); row = w; } else row += w; } rows.push(row);
    rows.slice(0, lines).forEach((x, i) => g.fillText(x.trim(), 70, y + i * size * 1.45)); return y + Math.min(rows.length, lines) * size * 1.45;
  };
  g.fillStyle = 'black'; const y = put(name, 1210, 60, 700, 2); put(t, 1120, 120, 800, 1); g.fillStyle = 'rgb(70 70 70)'; put(line, y, 38, 400, 3);
  g.fillStyle = 'rgb(110 110 110)'; g.font = `600 30px ${APP_FONT}`; g.textAlign = 'right'; g.fillText(tr('까까바톡 16가지 성격 유형'), 1010, 1425);
  return new Promise((ok, no) => cv.toBlob((b) => b ? ok(b) : no(new Error('그림을 만들지 못했어요.')), 'image/jpeg', .9));
}
async function send(c: MatrixClient, t: T16) {
  const rooms = [...c.rooms.values()].filter((r) => isChat(r) && !r.invite); if (!rooms.length) throw new Error('보낼 대화방이 없어요.');
  const pic = await cardImage(t), url = await dataUrl(pic), to = h('select', { class: 'inp', 'aria-label': '보낼 대화방' }, ...rooms.map((r) => h('option', { value: r.id }, raw(roomTitle(r, c.session.userId)))));
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '결과 카드 보내기'), h('img', { class: 't16-shot', src: url, alt: tr(TYPES[t][0]) }), to,
    actBtn('보내기', 'btn--block', async () => { await c.sendImage(to.value, pic, 1080, 1470, txnId()); m.close(); location.hash = roomHref(to.value); })), { label: '결과 카드 보내기' });
}
/** 프로필에 네 글자를 보이거나 내린다 */
async function showOn(c: MatrixClient, t: T16 | '') {
  const { readProfileExtra, savePublicProfile } = await import('../talk/profile-extra-data.ts'), now = await c.profile(c.session.userId), p = readProfileExtra(now.extra);
  await savePublicProfile(c, { links: p.links, status: p.status ?? (now.status ? { text: now.status } : undefined), birthday: p.birthday, showcase: p.showcase.map((x) => ({ id: x.id, lv: Number(x.value) })), t16: t });
}
/** 유형을 프로필에 켠 친구들과 견주기 */
function friendsBox(c: MatrixClient, t: T16) {
  const box = h('div', {}), ids = Object.keys(friendsOf(c).friends).slice(0, 60);
  const find = actBtn('친구 유형 보기', 'btn--ghost btn--block', async () => {
    const got = (await Promise.all(ids.map((id) => c.profile(id).then((p) => ({ id, p, t: typeOf(p.extra) }), () => null)))).flatMap((x) => x && x.t ? [{ id: x.id, p: x.p, t: x.t }] : []);
    set(box, got.length ? h('ul', { class: 't16-friends' }, ...got.map((x) => ({ ...x, n: sameLetters(t, x.t) })).sort((a, b) => b.n - a.n).map((x) => h('li', {}, avatar(x.p.name, x.p.avatar, x.id), h('span', {}, h('b', {}, raw(x.p.name)), h('small', {}, raw(x.t), ' · ', x.n === 4 ? '나와 같은 유형' : tr('네 글자 중 {0}개가 같아요').replace('{0}', String(x.n)))), h('a', { class: 'link', href: `#/type16/${x.t}` }, '풀이'))))
      : h('p', { class: 'muted' }, '유형을 프로필에 켠 친구가 아직 없어요. 결과 카드를 보내 함께 해 보세요.'));
  });
  box.append(find); return h('section', { class: 't16-part' }, h('h3', {}, '친구와 견주기'), box);
}
export function type16Page(view?: string): Page {
  const el = h('div', { class: 't16' });
  const every = (now?: T16) => h('section', { class: 't16-part' }, h('h3', {}, '우리 동네 16명'), h('div', { class: 't16-all' }, ...T16S.map((t) => h('a', { href: `#/type16/${t}`, 'data-g': group(t), 'aria-current': t === now ? 'true' : undefined }, art(t, true), h('b', {}, raw(t)), h('span', {}, TYPES[t][0])))));
  const hero = (t: T16, sub: string) => h('section', { class: 't16-hero', 'data-g': group(t) }, art(t), h('div', {}, h('small', {}, sub), h('h2', {}, raw(t)), h('p', { class: 't16-name' }, TYPES[t][0]), h('p', {}, TYPES[t][1])));
  const talk = (t: T16, title: string) => h('section', { class: 't16-part' }, h('h3', {}, title), h('p', { class: 't16-say' }, TYPES[t][2]));
  const lead = (t: T16) => { const [a, b] = stackOf(t) as [typeof FN[number], typeof FN[number]]; return h('section', { class: 't16-part' }, h('h3', {}, '앞에 나서는 두 기능'), h('dl', { class: 't16-two' }, ...[a, b].map((f) => h('div', {}, h('dt', {}, raw(f)), h('dd', {}, FN_NAME[f]))))); };
  const note = () => h('p', { class: 't16-note' }, '재미로 하는 테스트예요. 공식 MBTI 검사나 심리 진단이 아니고, 답과 결과는 이 기기에만 남아요.');

  function start() {
    const old = load();
    set(el, h('section', { class: 't16-open' }, h('div', { class: 't16-crowd', 'aria-hidden': 'true' }, ...(['ISFJ', 'ENTP', 'INFP', 'ESFP'] as const).map((t) => h('span', { 'data-g': group(t) }, art(t)))), h('h2', {}, '나는 우리 동네에서 어떤 사람일까요?'), h('p', {}, '둘 중 나와 가까운 쪽을 고르세요. 답이 또렷하면 12문항, 헷갈리면 조금 더 물어봐요.'),
      acts(h('button', { class: 'btn btn--block', type: 'button', onclick: () => run() }, '시작하기'), old ? h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => result(old) }, tr('지난 결과 {0} 보기').replace('{0}', old.t)) : h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: choose }, '내 유형을 이미 알아요'))), every(), note());
  }
  function choose() {
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '내 유형 고르기'), h('div', { class: 't16-know' }, ...T16S.map((t) => h('button', { type: 'button', 'data-g': group(t), onclick: () => { m.close(); const r: Result = { t, at: Date.now(), ax: [], fn: null }; keep(r); result(r); } }, raw(t))))), { label: '내 유형 고르기' });
  }
  function run() {
    const order = shuffled(), said: [number, Pick][] = [];
    const step = () => {
      const i = nextAsk(said, order); if (i < 0) { const r = resultOf(said, Date.now()); keep(r); result(r); void import('../talk/talk-points.ts').then((m) => m.evt('test', `t16${r.at}`)).catch(() => {}); return; }
      const q = ASKS[i]!, pick = (v: Pick) => { said.push([i, v]); step(); };
      const side = (text: string, strong: Pick, soft: Pick) => h('div', { class: 't16-side', role: 'group', 'aria-label': text }, h('p', {}, text), h('div', {}, h('button', { type: 'button', onclick: () => pick(strong) }, '꼭 나예요'), h('button', { type: 'button', onclick: () => pick(soft) }, '이쪽에 가까워요')));
      const title = h('h2', { tabindex: '-1' }, q.q);
      set(el, h('section', { class: 't16-ask' }, h('div', { class: 't16-top' }, h('button', { type: 'button', 'aria-label': said.length ? '앞 질문으로' : '그만하기', onclick: () => { if (said.pop()) step(); else start(); } }, icBack()), h('progress', { max: 12, value: Math.min(11.5, said.length), 'aria-label': '진행' }), h('span', { class: 'num' }, `${said.length + 1}`)),
        said.length === 12 ? h('p', { class: 'muted' }, '거의 다 왔어요. 헷갈리는 쪽만 조금 더 물어볼게요.') : null, title, side(q.a, -2, -1), side(q.b, 2, 1)));
      title.focus({ preventScroll: true }); el.scrollIntoView({ block: 'start' });
    };
    step();
  }
  function result(r: Result) {
    const c = client, t = r.t, on = h('input', { type: 'checkbox', role: 'switch', class: 'k-switch', checked: !!c && typeOf(c.me.extra) === t, 'aria-label': '프로필과 새 글에 내 유형 보이기' });
    on.onchange = () => { if (!c) return; on.disabled = true; void showOn(c, on.checked ? t : '').then(() => { toast(on.checked ? '프로필에 보여요. 새로 쓰는 게시판 글에도 붙어요.' : '프로필에서 내렸어요. 이미 쓴 글에는 남아 있어요.'); paint(); }, (e) => { on.checked = !on.checked; toast(message(e), 'err'); }).finally(() => { on.disabled = false; }); };
    set(el, hero(t, '내 성격 유형'),
      h('div', { class: 't16-do' }, c ? actBtn('친구에게 보내기', 'btn--block', () => send(c, t)) : null, actBtn('카드 저장', 'btn--ghost btn--block', async () => { await (await import('../ui/app-shell.ts')).saveFile(`${t}.jpg`, await cardImage(t)); })),
      c ? h('label', { class: 't16-on' }, h('span', {}, h('b', {}, '프로필과 새 글에 보이기'), h('small', {}, '네 글자만 보여요. 답과 점수는 보내지 않아요.')), on) : null,
      r.ax.length ? h('section', { class: 't16-part' }, h('h3', {}, '네 가지 갈림길'), h('ul', { class: 't16-axes' }, ...r.ax.map((v, i) => { const right = t[i] === AXES[i]![1], n = right ? v : 100 - v; return h('li', {}, h('span', { class: right ? '' : 'is-on' }, h('b', {}, raw(AXES[i]![0]!)), ' ', SIDES[i]![0]), h('span', { class: right ? 'is-on' : '' }, SIDES[i]![1], ' ', h('b', {}, raw(AXES[i]![1]!))), h('div', { class: 't16-line', role: 'img', 'aria-label': `${t[i]} ${n}%` }, h('i', { style: right ? `left:50%;width:${Math.max(0, v - 50)}%` : `right:50%;width:${Math.max(0, 50 - v)}%` })), h('small', { class: 'num' }, n < 60 ? '거의 반반이에요' : `${t[i]} ${n}%`)); }))) : null,
      r.fn ? h('section', { class: 't16-part' }, h('h3', {}, '여덟 가지 인지기능'), h('ul', { class: 't16-fn' }, ...[...FN].sort((a, b) => r.fn![b] - r.fn![a]).map((f) => h('li', {}, h('b', {}, raw(f)), h('span', {}, FN_NAME[f]), h('small', { class: 'num' }, String(r.fn![f])), h('div', { 'aria-hidden': 'true' }, h('i', { style: `width:${r.fn![f]}%` }))))), h('p', { class: 'muted' }, '유형과 고른 답으로 어림한 참고 점수예요.')) : lead(t),
      talk(t, '나와 대화할 때'), c ? friendsBox(c, t) : null, every(t),
      acts(h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => run() }, '다시 하기'), h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => { if (c && typeOf(c.me.extra)) { toast('먼저 프로필에서 내려 주세요.', 'err'); return; } keep(null); start(); } }, '결과 지우기')), note());
    el.scrollIntoView({ block: 'start' });
  }
  if (isT16(view)) set(el, hero(view, '유형 풀이'), lead(view), talk(view, '이 사람과 대화할 때'), every(view), h('a', { class: 'btn btn--block', href: '#/type16' }, '나도 해 보기'), note());
  else { const old = load(); if (old) result(old); else start(); }
  return { title: '16가지 성격 유형', el };
}
