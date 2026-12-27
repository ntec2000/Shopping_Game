/** 글쓰기의 스티커, 템플릿, 맞춤법 창. 누를 때 불러온다 */
import { h, raw, set, toast, tr } from './dom.ts';
import { openModal } from './modal.ts';
import { readRich, renderRich, type Para, type Run } from './rich.ts';
import { findMisses } from '../talk/app/spell.ts';
import { client } from '../talk/session.ts';

const tabs = (label: string, names: readonly string[], now: () => number, go: (i: number) => void) => { const el = h('div', { class: 'rx-tabs', role: 'tablist', 'aria-label': label }), draw = () => set(el, ...names.map((n, i) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(now() === i), onclick: () => { go(i); draw(); } }, n))); draw(); return el; };

/** 가진 이모티콘 묶음에서 하나를 골라 글에 붙인다 */
export async function pickSticker(done: (emo: { set: string; n: number }, words: string) => void) {
  const E = await import('../talk/emoticon.ts'), D = await import('../talk/emoticon-data.ts');
  let sets: ReturnType<typeof D.chosen> = []; const packs = h('div', { class: 'rx-packs', role: 'tablist', 'aria-label': '스티커 묶음' }), grid = h('div', { class: 'rx-grid' }, h('p', { class: 'muted' }, '불러오고 있어요.')); let at = 0;
  const m = openModal(h('div', { class: 'sheet rx' }, h('h2', {}, '스티커'), grid, packs), { label: '스티커' });
  const draw = () => {
    const s = sets[at]; if (!s) return;
    set(grid, ...Array.from({ length: D.EACH }, (_, n) => { const words = D.emoText(s, n); return h('button', { type: 'button', 'aria-label': words, onclick: () => { m.close(); done({ set: s.id, n }, `(스티커) ${words}`); } }, E.emoImg(s, n)); }));
    set(packs, ...sets.map((x, i) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(i === at), 'aria-label': x.name, onclick: () => { at = i; const left = packs.scrollLeft; draw(); packs.scrollLeft = left; grid.scrollTop = 0; } }, E.emoImg(x, 0))));
  };
  try { const { owned } = await E.loadShop(); sets = D.EVERY.filter((s) => owned.includes(s.id)); } catch { sets = D.EVERY.filter((s) => !s.price); } // 샵을 못 읽으면 무료 묶음만
  draw();
}

/* 템플릿: 사진 자리는 글로 알려 주고, 색은 쓰지 않아 어떤 테마에서도 읽힌다 */
const p = (text: string, more: Partial<Para> = {}, run: Partial<Run> = {}): Para => ({ align: 'left', kind: 'p', runs: [{ text, ...run }], ...more }), H = (t: string, more: Partial<Para> = {}) => p(t, { kind: 'h', ...more });
const q = (t: string, deco: Para['deco']) => p(t, { kind: 'quote', deco, align: 'center' }), hr = (deco: Para['deco']) => p('⸻', { kind: 'hr', align: 'center', deco }), li = (...l: string[]) => l.map((t) => p(t, { kind: 'ul' }));
const T = (...rows: string[][]) => p(rows.map((r) => r.join(' | ')).join('\n'), { kind: 'table', rows }), big = (t: string, size = 26) => p(t, { align: 'center' }, { size, bold: true });
interface Tpl { tag: string; name: string; ps: Para[] }
export const WHOLE: readonly Tpl[] = [
  { tag: '여행', name: '하루 여행 기록', ps: [p('2026년 봄, 1박 2일', { align: 'center' }, { size: 13 }), big('여행지 이름'), hr(4), p('이곳을 고른 까닭을 적어 보세요.', { align: 'center' }), H('첫째 날'), p('[사진] 도착해서 처음 본 풍경'), p('어디에 들렀고 무엇이 좋았나요?'), H('둘째 날'), p('[사진] 다시 가고 싶은 곳'), T(['장소', '걸린 시간', '쓴 돈'], ['', '', ''], ['', '', '']), q('이 여행을 한 줄로 남긴다면', 2)] },
  { tag: '맛집', name: '맛집 다녀온 이야기', ps: [big('가게 이름'), p('★★★★☆', { align: 'center' }, { size: 18 }), T(['위치', ''], ['여는 시간', ''], ['주차', '']), p('[사진] 가게 앞이나 대표 메뉴'), H('먹은 것'), ...li('메뉴 이름, 값', '메뉴 이름, 값'), H('맛은 어땠나요'), p('첫맛, 양, 다시 먹고 싶은 것을 적어 보세요.'), q('이런 분께 추천해요', 4)] },
  { tag: '후기', name: '써 본 물건 후기', ps: [big('물건 이름'), p('직접 산 물건인지, 받은 물건인지 먼저 밝혀 주세요.', { align: 'center' }, { size: 13 }), hr(1), H('산 까닭'), p('무엇이 필요했나요?'), T(['좋은 점', '아쉬운 점'], ['', ''], ['', '']), p('[사진] 쓰는 모습'), q('살까 말까 고민하는 분께 한마디', 3)] },
  { tag: '일기', name: '오늘 하루', ps: [p('12월 27일 일요일, 맑음', { align: 'right' }, { size: 13 }), big('오늘의 한 줄', 22), hr(3), p('가장 오래 기억하고 싶은 순간을 적어 보세요.', { lh: 3 }), q('내일의 나에게', 5)] },
  { tag: '요리', name: '집밥 만드는 법', ps: [big('요리 이름'), T(['몇 인분', '걸리는 시간', '어려움'], ['2인분', '20분', '쉬움']), H('재료'), ...li('재료, 양', '재료, 양', '재료, 양'), H('만드는 순서'), ...['재료를 손질해요', '불에 올려요', '간을 맞춰요'].map((t) => p(t, { kind: 'ol' })), p('[사진] 완성한 모습'), q('더 맛있게 먹는 방법', 6)] },
  { tag: '모임', name: '모임 다녀온 뒤', ps: [big('모임 이름'), T(['날짜', '장소', '함께한 사람'], ['', '', '']), H('한 일'), ...li('첫 번째', '두 번째'), p('[사진] 다 같이'), H('다음 약속'), p('날짜와 장소를 적어 주세요.')] },
  { tag: '알림', name: '공지와 안내', ps: [q('꼭 읽어 주세요', 6), H('무엇이 바뀌나요'), p('바뀌는 내용을 한 문장으로 적어 주세요.'), T(['언제부터', '누구에게'], ['', '']), H('자주 묻는 것'), ...li('질문과 답', '질문과 답'), hr(2), p('궁금한 점은 댓글로 남겨 주세요.', {}, { size: 13 })] },
  { tag: '감상', name: '책과 영화 이야기', ps: [big('제목'), p('지은이 또는 감독', { align: 'center' }, { size: 13 }), q('마음에 남은 문장', 2), p('어떤 이야기인가요? 결말은 적지 않아도 좋아요.', { drop: true }), H('좋았던 장면'), p('그 장면이 왜 좋았나요?'), hr(4), p('★★★★☆', { align: 'center' }, { size: 18 })] },
];
export const PART: readonly Tpl[] = [
  { tag: '제목', name: '가운데 큰 제목', ps: [big('제목'), hr(4)] }, { tag: '강조', name: '따옴표 한마디', ps: [q('꼭 하고 싶은 말', 2)] }, { tag: '정보', name: '가게 정보 표', ps: [T(['위치', ''], ['여는 시간', ''], ['전화', ''])] },
  { tag: '비교', name: '좋은 점과 아쉬운 점', ps: [T(['좋은 점', '아쉬운 점'], ['', ''], ['', ''])] }, { tag: '평가', name: '별점과 한 줄 평', ps: [p('★★★★☆', { align: 'center' }, { size: 22 }), p('한 줄로 말하면', { align: 'center' })] }, { tag: '목록', name: '준비물 목록', ps: [H('준비물'), ...li('하나', '둘', '셋')] },
];
/** 한 기기를 여럿이 써도 남의 템플릿이 보이지 않게 회원마다 따로 둔다 */
const MINE = () => `kkb-my-templates:${client?.session.userId ?? ''}`, MAX = 20;
interface Mine { name: string; ps: Para[] }
const mine = (): Mine[] => { try { const v = JSON.parse(localStorage.getItem(MINE()) ?? '[]') as unknown; return (Array.isArray(v) ? v : []).flatMap((x: { name?: unknown; ps?: unknown }) => { const ps = readRich(x?.ps); return typeof x?.name === 'string' && ps.length ? [{ name: x.name.slice(0, 30), ps }] : []; }).slice(0, MAX); } catch { return []; } };
const keep = (l: readonly Mine[]) => { try { localStorage.setItem(MINE(), JSON.stringify(l)); return true; } catch { toast('저장할 공간이 없어요.', 'err'); return false; } };

/** 고른 템플릿은 쓰던 글을 지우지 않고 커서 뒤에 넣는다 */
export function pickTemplate(read: () => Para[], put: (ps: readonly Para[]) => void) {
  let tab = 0; const body = h('div', { class: 'rx-tpls' });
  const card = (t: { tag?: string; name: string; ps: Para[] }, drop?: () => void) => h('div', { class: 'rx-tpl' }, h('button', { type: 'button', 'aria-label': t.name, onclick: () => { m.close(); put(t.ps); } }, h('span', { class: 'rx-see', 'aria-hidden': 'true', inert: true }, renderRich(t.ps)), t.tag ? h('small', {}, t.tag) : null, h('b', {}, raw(tr(t.name)))), drop ? h('button', { type: 'button', class: 'rx-x', onclick: drop }, '지우기') : null);
  const draw = () => {
    if (tab < 2) { set(body, ...(tab ? PART : WHOLE).map((t) => card(t))); return; }
    const l = mine(), name = h('input', { class: 'inp', maxlength: 30, placeholder: '이름 (예: 우리 가게 소식)', 'aria-label': '템플릿 이름' });
    set(body, h('form', { class: 'rx-new', onsubmit: (e: Event) => { e.preventDefault(); const ps = read().filter((x) => x.kind !== 'photo'), n = name.value.trim(); if (!n) { toast('이름을 적어 주세요.', 'err'); return; } if (!ps.length) { toast('먼저 글을 써 주세요.', 'err'); return; } if (l.length >= MAX) { toast(tr('내 템플릿은 {0}개까지예요.').replace('{0}', String(MAX)), 'err'); return; } if (keep([{ name: n, ps }, ...l])) { toast('저장했어요. 이 기기에서만 보여요.'); draw(); } } }, name, h('button', { type: 'submit', class: 'btn btn--primary btn--sm' }, '지금 글 저장')),
      ...l.map((t, i) => card(t, () => { if (keep(l.filter((_, k) => k !== i))) draw(); })), l.length ? null : h('p', { class: 'muted' }, '자주 쓰는 모양을 저장해 두면 다음 글에서 바로 꺼내 쓸 수 있어요.'));
  };
  const m = openModal(h('div', { class: 'sheet rx' }, h('h2', {}, '템플릿'), tabs('템플릿 종류', ['전체', '부분', '내 템플릿'], () => tab, (i) => { tab = i; draw(); body.scrollTop = 0; }), body), { label: '템플릿' }); draw();
}

/** 쓴 글에서 자주 틀리는 말을 찾아 하나씩 또는 모두 고친다. 글자 모양은 그대로 둔다 */
export function checkSpell(area: HTMLElement, changed: () => void) {
  const scan = () => { const out: { node: Text; at: number; wrong: string; right: string; why: string }[] = [], w = document.createTreeWalker(area, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const node = w.currentNode as Text; if (!node.parentElement?.closest('[contenteditable=false], pre')) out.push(...findMisses(node.data).map((x) => ({ node, ...x }))); } return out; };
  const list = h('ul', { class: 'rx-miss' }), foot = h('div', {}); let fixed = 0;
  const fix = (x: ReturnType<typeof scan>[number]) => { x.node.replaceData(x.at, x.wrong.length, x.right); fixed++; };
  const draw = () => {
    const l = scan(); set(list, ...l.map((x) => h('li', {}, h('span', {}, h('b', {}, h('s', {}, raw(x.wrong)), raw(` → ${x.right}`)), h('small', {}, x.why)), h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { fix(x); changed(); draw(); } }, '고치기'))));
    set(foot, l.length ? h('button', { type: 'button', class: 'btn btn--primary btn--block', onclick: () => { for (const x of l.reverse()) fix(x); changed(); draw(); } }, tr('{0}개 모두 고치기').replace('{0}', String(l.length))) : h('p', { class: 'rx-ok' }, fixed ? tr('{0}개를 고쳤어요.').replace('{0}', String(fixed)) : area.textContent?.trim() ? '자주 틀리는 말을 찾지 못했어요.' : '먼저 글을 써 주세요.'));
  };
  openModal(h('div', { class: 'sheet rx' }, h('h2', {}, '맞춤법 검사'), h('p', { class: 'muted' }, '자주 틀리는 말을 이 기기 안에서 찾아요. 글은 밖으로 보내지 않아요. 모든 틀린 곳을 찾지는 못해요.'), list, foot), { label: '맞춤법 검사' }); draw();
}
