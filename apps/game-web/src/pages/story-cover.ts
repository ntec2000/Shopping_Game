/** 스토리 커버(큰 배경·소개·분야·인기글·공유)와 주인만 보는 통계, 블로그 메뉴.
 *  통계는 방에 있는 글·좋아요·댓글로만 센다. 방문자 수·들어온 길·성별·나이는 서버 몫이라 여기서는 세지 않는다 */
import { featureOn } from '../ui/features.ts';
import { h, raw, set, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { dataUrl } from '../talk/session.ts';
import { stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { COVER, daily, postStats, readCover } from '../talk/app/cover.ts';
import { action, dialog, events, field, href, photoInput, uploadPhotos } from './club.ts';

export function coverView(c: MatrixClient, r: Room, own: boolean, name: string, avatarEl: HTMLElement, readers: number) {
  const cv = readCover(stateOf(r, COVER)), box = h('header', { class: `sc ${cv.img ? 'sc--img' : ''} sc--${cv.ink}` });
  if (cv.img) void c.image(cv.img).then(dataUrl).then((s) => { box.style.backgroundImage = `url("${s}")`; box.style.backgroundPosition = `center ${cv.pos}%`; }, () => {});
  const top = postStats(events(r)).sort((a, b) => b.likes + b.comments - a.likes - a.comments).filter((x) => x.likes + x.comments > 0).slice(0, 3);
  const share = action('공유', async () => { void import('../talk/talk-points.ts').then((t) => t.evt('share', `${r.id}|${new Date().toDateString()}`)); await (await import('../ui/referral.ts')).shareWithRef(name, href('story', r.id)); }); // 친구 초대하기와 같은 코드가 실린다
  set(box, h('div', { class: 'sc__who' }, avatarEl, h('div', {}, h('h2', {}, raw(name)), h('small', {}, cv.field ? h('span', { class: 'sc__field' }, raw(cv.field)) : null, tr(`함께 보는 친구 ${Math.max(0, readers)}명`)))),
    cv.intro ? h('p', { class: 'sc__intro' }, raw(cv.intro)) : null,
    h('div', { class: 'sc__acts' }, share, own ? action('커버 꾸미기', async () => { editCover(c, r); }) : null, own ? action('통계', async () => { statsSheet(r); }) : null),
    top.length ? h('div', { class: 'sc__top' }, h('small', {}, '인기 글'), ...top.map((x) => h('a', { href: href('story', r.id, x.id) }, raw(x.title || tr('사진')), h('span', {}, ` ♥${x.likes} · 💬${x.comments}`)))) : null);
  return box;
}

export function editCover(c: MatrixClient, r: Room) {
  const cv = readCover(stateOf(r, COVER)), file = photoInput(); file.multiple = false;
  const pos = h('input', { type: 'range', min: 0, max: 100, value: cv.pos, 'aria-label': '사진 위치 (위·아래)' }) as HTMLInputElement;
  const ink = h('select', { class: 'inp', 'aria-label': '글자 색' }, h('option', { value: 'dark' }, '검은 글자'), h('option', { value: 'light' }, '흰 글자 (어두운 사진에)')); ink.value = cv.ink;
  const intro = field('소개 (200자)', 200, true), fieldIn = field('분야 (예: 요리, 여행)', 20), clear = h('input', { type: 'checkbox' });
  intro.value = cv.intro; fieldIn.value = cv.field;
  dialog('커버 꾸미기', [h('label', {}, '배경 사진', file), cv.img ? h('label', { class: 'ml-check' }, clear, '배경 사진 빼기') : h('span', {}), h('label', {}, '사진 위치', pos), ink, intro, fieldIn], async () => {
    const [img] = file.files?.length ? await uploadPhotos(c, r, file) : [clear.checked ? '' : cv.img];
    await c.setState(r.id, COVER, { img: img ?? '', pos: Number(pos.value), ink: ink.value, intro: intro.value.trim().slice(0, 200), field: fieldIn.value.trim().slice(0, 20) });
  }, '저장');
}

export function statsSheet(r: Room) {
  const evs = events(r), posts = postStats(evs), ids = new Set(posts.map((x) => x.id)), likes = posts.reduce((s, x) => s + x.likes, 0), comments = posts.reduce((s, x) => s + x.comments, 0);
  const chart = (days: number) => { const v = daily(evs, ids, days), max = Math.max(1, ...v); return h('div', { class: 'st-bars', role: 'img', 'aria-label': tr(`최근 ${days}일 받은 반응 ${v.reduce((a, b) => a + b, 0)}개`) }, ...v.map((n) => { const i = h('i', { title: String(n) }); i.style.setProperty('--h', `${Math.round(n / max * 100)}%`); return i; })); };
  const box = h('div', {}), pick = (d: number) => set(box, chart(d));
  const tabs = h('div', { class: 'pc-pills' }, ...[7, 30].map((d) => { const b = h('button', { type: 'button', 'aria-pressed': String(d === 7) }, tr(`${d}일`)); b.addEventListener('click', () => { for (const x of tabs.children) x.setAttribute('aria-pressed', String(x === b)); pick(d); }); return b; }));
  pick(7);
  const visits = featureOn('stats'), m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '내 스토리 통계'),
    h('dl', { class: 'st-sum' }, h('div', {}, h('dt', {}, '글'), h('dd', { class: 'num' }, String(posts.length))), h('div', {}, h('dt', {}, '받은 좋아요'), h('dd', { class: 'num' }, String(likes))), h('div', {}, h('dt', {}, '받은 댓글'), h('dd', { class: 'num' }, String(comments)))),
    h('h3', {}, '날마다 받은 반응'), tabs, box,
    h('h3', {}, '반응이 많은 글'), h('ol', { class: 'st-top' }, ...posts.sort((a, b) => b.likes + b.comments - a.likes - a.comments).slice(0, 5).map((x) => h('li', {}, h('a', { href: href('story', r.id, x.id) }, raw(x.title || tr('사진'))), h('span', { class: 'num' }, ` ♥${x.likes} · 💬${x.comments}`)))),
    visits ? h('a', { class: 'btn btn--primary', href: '#/insight?k=story', onclick: () => m.close() }, '방문과 들어온 길 보기') : h('p', { class: 'muted' }, '방문자 수와 들어온 길은 아직 세지 않아요.')), { label: '내 스토리 통계' });
}

/** 블로그 메뉴: 둥근 단추 다섯 개와 바로 가기 */
export function blogMenu(c: MatrixClient, r: Room, own: boolean, acts: { write: () => void; video: () => void; feed: () => void; chon: () => void }) {
  const round = (icon: string, label: string, run: () => void) => h('button', { type: 'button', class: 'bm-round', onclick: () => { m.close(); run(); } }, h('span', { 'aria-hidden': 'true' }, icon), label);
  const go = (label: string, to: string) => h('a', { class: 'bm-link', href: to, onclick: () => m.close() }, label);
  const m = openModal(h('div', { class: 'sheet bm' }, h('h2', {}, '블로그 메뉴'),
    h('div', { class: 'bm-rounds' }, round('📰', '내 소식', acts.feed), round('🤝', '1촌', acts.chon), ...(own ? [round('📊', '통계', () => statsSheet(r)), round('🎬', '짧은 영상', acts.video), round('✏️', '글쓰기', acts.write)] : [])),
    h('nav', { class: 'bm-links' }, go('짧은 영상 보기', '#/shorts'), go('마이 스토리', '#/story'), ...(own ? [h('button', { type: 'button', class: 'bm-link', onclick: () => { m.close(); editCover(c, r); } }, '커버·소개 꾸미기')] : []))), { label: '블로그 메뉴' });
}
