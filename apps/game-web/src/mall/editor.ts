/** 상세 페이지 블록 편집기. 워드프레스처럼 블록을 골라 쌓고 끌어 옮긴다 */
import { richEditor } from '../ui/rich-editor.ts';
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { shrinkKeep } from '../ui/image.ts';
import { mall } from './api.ts';
import { blank, cleanBlock, cleanPage, draftPage, GO, KINDS, moveBlock, newBlock, PAGE_MAX, PHOTO_KINDS, SPOT_MAX, TEMPLATES, type Block, type Kind, type Template } from './blocks.ts';
import { featureOn } from '../ui/features.ts';
import { slidePct } from '../ui/bricks.ts';
import type { Product } from './product.ts';
import { blockView, pageView, photoSrc } from './view.ts';
import { btn } from './ui.ts';

export const inp = (label: string, value: string | number, o: Record<string, unknown> = {}) => h('input', { class: 'inp', 'aria-label': label, placeholder: label, value, ...o });
export const area = (label: string, value: string, max: number, rows = 3) => { const t = h('textarea', { class: 'inp', 'aria-label': label, placeholder: label, maxlength: max, rows }); t.value = value; return t; };
export const pickOne = (label: string, opts: readonly (readonly [string, string])[], value: string) => { const s = h('select', { class: 'inp', 'aria-label': label }, ...opts.map(([v, t]) => h('option', { value: v }, t))); s.value = value; return s; };
/** 아직 올리는 중인 사진 수. 다 오르기 전에 저장하면 사진이 빠진다 */
export let uploading = 0;
/** 사진 고르기. 긴 변 1280px으로 줄이고 위치 정보를 지운 뒤 올린다. 한 장 오를 때마다 done을 부르고, 안 된 사진은 알리고 다음으로 넘어간다 */
export function choosePhotos(many: boolean, done: (src: string[]) => void, small?: () => void) {
  const f = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: many });
  f.onchange = () => void (async () => {
    const list = [...f.files ?? []].slice(0, many ? 10 : 1); uploading += list.length;
    for (const [i, x] of list.entries()) {
      toast(`사진을 올리는 중이에요. ${i + 1}/${list.length}`);
      try { if (small) { const bmp = await createImageBitmap(x); if (Math.min(bmp.width, bmp.height) < 1000) small(); bmp.close(); } done([(await mall.photo(await shrinkKeep(x))).src]); }
      catch (e) { toast(e instanceof Error ? e.message : '사진을 올리지 못했어요.', 'err'); }
      finally { uploading--; }
    }
  })();
  f.click();
}

function blockForm(b: Block, change: (b: Block) => void, redraw: () => void): HTMLElement | null {
  const put = (o: object) => { const v = cleanBlock({ ...b, ...o }); if (v) { b = v; change(v); } };
  const text = (label: string, key: string, value: string, max: number, long = false) => { const e = long ? area(label, value, max) : inp(label, value, { maxlength: max }); e.oninput = () => put({ [key]: e.value }); return e; };
  const pick = (label: string, key: string, opts: [string, string][], value: string) => { const e = pickOne(label, opts, value); e.onchange = () => put({ [key]: e.value }); return e; };
  const flag = (label: string, key: string, on: boolean) => { const e = h('input', { type: 'checkbox', checked: on }); e.onchange = () => put({ [key]: e.checked }); return h('label', { class: 'ml-check' }, e, label); };
  const align = (v: string) => pick('맞추기', 'align', [['left', '왼쪽'], ['center', '가운데']], v);
  const photo = (src: string) => h('div', { class: 'pe-photo' }, src ? h('img', { src: photoSrc(src), alt: '' }) : null, btn(src ? '사진 바꾸기' : '사진 고르기', 'btn--ghost', () => choosePhotos(false, ([s]) => { put({ src: s }); redraw(); })));
  /** 줄을 더하고 빼는 목록. 칸이 하나 또는 둘 */
  const rows = (key: string, list: string[][], labels: string[], max: number) => {
    const now = list.map((x) => [...x]), send = () => put({ [key]: labels.length > 1 ? now : now.map((x) => x[0]) });
    return h('div', { class: 'pe-rows' }, ...now.map((r, i) => h('div', {}, ...labels.map((l, k) => { const e = inp(l, r[k] ?? '', { maxlength: 600 }); e.oninput = () => { r[k] = e.value; send(); }; return e; }),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': `${i + 1}번째 줄 지우기`, onclick: () => { now.splice(i, 1); send(); redraw(); } }, raw('✕')))),
    now.length < max ? btn('줄 더하기', 'btn--ghost btn--sm', () => { now.push(labels.map(() => '')); send(); redraw(); }) : null);
  };
  const box = (...x: (HTMLElement | null)[]) => h('div', { class: 'pe-form' }, ...x), pics = () => (b as { src: string[] }).src;
  switch (b.t) {
    case 'head': return box(text('제목', 'text', b.text, 80), align(b.align));
    case 'text': return box(text('글', 'text', b.text, 2000, true), h('div', { class: 'ml-two' }, align(b.align), pick('크기', 'size', [['s', '작게'], ['m', '보통'], ['l', '크게']], b.size)), flag('굵게', 'bold', b.bold));
    case 'photo': return box(photo(b.src), text('사진 설명 (화면을 못 보는 손님에게 읽어 줘요)', 'alt', b.alt, 100), text('사진 아래 글 (선택)', 'cap', b.cap, 100));
    case 'gallery': return box(h('div', { class: 'pe-thumbs' }, ...b.src.map((s, i) => h('button', { type: 'button', 'aria-label': `${i + 1}번째 사진 빼기`, onclick: () => { put({ src: pics().filter((_, k) => k !== i) }); redraw(); } }, h('img', { src: photoSrc(s), alt: '' }), raw('✕')))), b.src.length < 6 ? btn('사진 더하기', 'btn--ghost', () => choosePhotos(true, (s) => { put({ src: [...pics(), ...s] }); redraw(); })) : null);
    case 'compare': return box(h('p', { class: 'muted' }, '같은 자리에서 찍은 사진 두 장이 좋아요. 첫 장이 전, 둘째 장이 후예요.'), h('div', { class: 'pe-thumbs' }, ...b.src.map((s, i) => h('button', { type: 'button', 'aria-label': i ? '후 사진 빼기' : '전 사진 빼기', onclick: () => { put({ src: pics().filter((_, k) => k !== i) }); redraw(); } }, h('img', { src: photoSrc(s), alt: '' }), raw('✕')))),
      b.src.length < 2 ? btn(b.src.length ? '후 사진 고르기' : '전 사진 고르기', 'btn--ghost', () => choosePhotos(false, ([s]) => { put({ src: [...pics(), s] }); redraw(); })) : btn('전과 후 바꾸기', 'btn--ghost', () => { put({ src: [...pics()].reverse() }); redraw(); }), text('사진 아래 글 (선택)', 'cap', b.cap, 100));
    case 'spots': {
      const now = b.spots.map((x): typeof x => [...x]), send = () => put({ spots: now }), full = now.length >= SPOT_MAX;
      const add = (x: number, y: number) => { if (full) { toast('점은 6개까지예요.', 'err'); return; } now.push([x, y, '', '']); send(); redraw(); };
      const pic = b.src ? h('button', { type: 'button', class: 'pe-spots', 'aria-label': '사진을 눌러 점 찍기' }, h('img', { src: photoSrc(b.src), alt: '' }), ...now.map(([x, y], i) => { const d = h('span', { class: 'num', 'aria-hidden': 'true' }, String(i + 1)); d.style.left = `${x}%`; d.style.top = `${y}%`; return d; })) : null;
      pic?.addEventListener('click', (e) => { const r = pic.getBoundingClientRect(); if (e.detail) add(slidePct(e.clientX, r.left, r.width), slidePct(e.clientY, r.top, r.height)); else add(50, 50); }); // 자판으로 누르면 가운데에
      return box(pic, b.src ? h('p', { class: 'muted' }, '설명할 곳을 사진에서 눌러 점을 찍고, 아래에 이름을 적어 주세요. 이름이 없는 점은 보이지 않아요.') : null, photo(b.src), text('사진 설명 (화면을 못 보는 손님에게 읽어 줘요)', 'alt', b.alt, 100),
        now.length ? h('div', { class: 'pe-rows' }, ...now.map((r, i) => h('div', {}, ...([[2, '이름', 40], [3, '설명 (선택)', 200]] as const).map(([k, l, max]) => { const e = inp(l, r[k], { maxlength: max }); e.setAttribute('aria-label', `${i + 1}. ${tr(l)}`); e.oninput = () => { r[k] = e.value; send(); }; return e; }), h('button', { type: 'button', class: 'icon-btn', 'aria-label': `${i + 1}번째 점 지우기`, onclick: () => { now.splice(i, 1); send(); redraw(); } }, raw('✕'))))) : null);
    }
    case 'side': return box(photo(b.src), text('제목', 'title', b.title, 60), text('글', 'text', b.text, 400, true), flag('사진을 오른쪽에', 'flip', b.flip));
    case 'list': case 'steps': return box(rows('items', b.items.map((x) => [x]), ['내용'], 20));
    case 'table': return box(rows('rows', b.rows, ['항목', '내용'], 30));
    case 'faq': return box(rows('items', b.items, ['묻는 말', '답'], 20));
    case 'box': return box(text('알릴 내용', 'text', b.text, 500, true), pick('색', 'tone', [['plain', '회색'], ['lime', '연두'], ['warn', '주의']], b.tone));
    case 'quote': return box(text('한마디', 'text', b.text, 300, true), text('누가 한 말', 'by', b.by, 40));
    case 'video': return box(text('영상 제목', 'title', b.title, 60), text('영상 주소 (https로 시작)', 'url', b.url, 500), h('p', { class: 'muted' }, '누르면 영상이 있는 사이트가 새 창으로 열려요.'));
    case 'button': return box(text('버튼 글', 'label', b.label, 20), pick('누르면', 'act', [['cart', '장바구니에 담기'], ['ask', '상품 문의'], ['coupon', '할인권 받기'], ['shop', '가게 보기']], b.act));
    case 'go': { const ask = GO[b.to][3], to = pick('어디로', 'to', Object.entries(GO).map(([k, v]) => [k, v[0]]), b.to); to.addEventListener('change', redraw); return box(to, ask ? text(`${ask} 붙여 넣기`, 'id', b.id, 600) : null, text('카드 제목 (비우면 화면 이름)', 'title', b.title, 40), text('한 줄 설명 (선택)', 'text', b.text, 80)); }
    case 'gap': return box(pick('높이', 'h', [['s', '좁게'], ['m', '보통'], ['l', '넓게']], b.h));
    case 'line': return null;
    case 'rich': { const ed = richEditor({ label: '꾸민 글', start: b.paragraphs, cards: ['shop', 'item'] }); ed.area.addEventListener('input', () => put({ paragraphs: ed.read() })); ed.el.addEventListener('click', () => queueMicrotask(() => put({ paragraphs: ed.read() }))); return box(ed.el); }
    case 'discount': return box(text('할인 문구 (예: 오늘만 30% 할인)', 'text', b.text, 200));
  }
}

export function pageEditor(first: readonly Block[], change: (page: Block[]) => void, draft: () => { name: string; category: string; photos: string[]; options: Product['options'] }, id = '') {
  let page = [...first], open = -1, preview = false, typing = -1, versions = !!id; // 저장한 상품만 판 기록이 있다. 서버가 모르면 단추를 숨긴다
  const past: Block[][] = [], el = h('div', { class: 'pe' });
  const keep = () => { past.push(page); if (past.length > 30) past.shift(); };
  const put = (next: Block[], save = true) => { if (save) keep(); typing = -1; page = next; change(page); draw(); };
  const add = (at: number) => {
    const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '블록 넣기'), h('div', { class: 'pe-kinds' }, ...(Object.keys(KINDS) as Kind[]).filter((k) => !PHOTO_KINDS.includes(k) || featureOn('photoblocks')).map((k) => h('button', { type: 'button', onclick: () => {
      m.close(); if (page.length >= PAGE_MAX) { toast('블록은 60개까지예요.', 'err'); return; }
      open = at; put([...page.slice(0, at), newBlock(k), ...page.slice(at)]);
    } }, h('b', {}, KINDS[k][0]), h('small', {}, KINDS[k][1]))))), { label: '블록 넣기' });
  };
  const start = () => {
    const points = [1, 2, 3].map((i) => inp(`좋은 점 ${i}`, '', { maxlength: 100 })), kinds = h('div', { class: 'ml-chips' }); let kind: Template = 'basic';
    const drawKinds = () => set(kinds, ...(Object.keys(TEMPLATES) as Template[]).map((k) => h('button', { type: 'button', 'aria-pressed': String(k === kind), onclick: () => { kind = k; drawKinds(); } }, TEMPLATES[k]))); drawKinds();
    const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '틀로 시작하기'), kinds, h('p', { class: 'muted' }, '상품 이름, 사진, 옵션을 넣어 초안을 만들어요. 빈칸은 나중에 채우면 돼요.'), ...points,
      btn(page.length ? '지금 페이지를 바꾸기' : '만들기', 'btn--block', () => { m.close(); open = -1; put(draftPage(kind, { ...draft(), points: points.map((p) => p.value) })); })), { label: '틀로 시작하기' });
  };
  /** 손잡이를 끌어 옮긴다. 자판과 화면 읽기에는 위·아래 버튼이 있다 */
  const drag = (handle: HTMLElement, li: HTMLElement, i: number) => {
    handle.onpointerdown = (e) => {
      e.preventDefault(); handle.setPointerCapture(e.pointerId); const ol = li.parentElement!, was = li.getBoundingClientRect().top; ol.classList.add('is-moving'); li.classList.add('is-drag'); // 긴 블록을 접어 한눈에 보이게 하고, 잡은 블록은 손가락 아래에 그대로 둔다
      let scroller: Element | null = ol; while (scroller && scroller.scrollHeight <= scroller.clientHeight + 1) scroller = scroller.parentElement; (scroller ?? document.documentElement).scrollTop += li.getBoundingClientRect().top - was;
      const items = [...ol.children] as HTMLElement[]; let to = i;
      handle.onpointermove = (ev) => { const over = items.findIndex((x) => { const r = x.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; }); to = over < 0 ? items.length : over; items.forEach((x, k) => x.classList.toggle('is-over', k === to)); };
      handle.onpointerup = handle.onpointercancel = () => { handle.onpointermove = handle.onpointerup = handle.onpointercancel = null; const at = to > i ? to - 1 : to; open = -1; if (at !== i) put(moveBlock(page, i, at)); else draw(); };
    };
  };
  function item(b: Block, i: number) {
    const name = `${i + 1}번 ${KINDS[b.t][0]}`, tool = (label: string, sign: string, fn: () => void, off = false) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': `${name} ${label}`, disabled: off, onclick: fn }, raw(sign));
    const handle = h('span', { class: 'pe-hold', 'aria-hidden': 'true' }, raw('⠿')), view = h('div', { class: 'pe-peek', inert: true });
    const peek = (x: Block) => set(view, blank(x) ? h('p', { class: 'muted' }, '비어 있어요. 눌러서 채워 주세요.') : blockView(x, () => {})); peek(b);
    const edit = (x: Block) => { if (typing !== i) { keep(); typing = i; } page = page.map((y, k) => k === i ? x : y); change(page); peek(x); }; // 한 블록에서 쓰는 동안은 되돌리기 한 번으로 묶는다
    const li = h('li', { class: `pe-item${open === i ? ' is-open' : ''}` },
      h('div', { class: 'pe-head' }, handle, h('button', { type: 'button', class: 'pe-name', 'aria-expanded': String(open === i), onclick: () => { open = open === i ? -1 : i; typing = -1; draw(); } }, KINDS[b.t][0]),
        tool('위로', '↑', () => { if (open === i) open = i - 1; put(moveBlock(page, i, i - 1)); }, !i), tool('아래로', '↓', () => { if (open === i) open = i + 1; put(moveBlock(page, i, i + 1)); }, i === page.length - 1),
        tool('똑같이 하나 더', '⧉', () => put([...page.slice(0, i + 1), page[i]!, ...page.slice(i + 1)]), page.length >= PAGE_MAX), tool('지우기', '✕', () => { open = -1; put(page.filter((_, k) => k !== i)); })),
      open === i ? blockForm(b, edit, draw) : null, view, h('button', { type: 'button', class: 'pe-add', 'aria-label': `${name} 아래에 블록 넣기`, onclick: () => add(i + 1) }, raw('+')));
    li.onclick = (e) => { if (e.target === li && open !== i) { open = i; typing = -1; draw(); } }; // 미리 보기(inert)를 누르면 여기로 온다
    drag(handle, li, i); return li;
  }
  function draw() {
    const bar = h('div', { class: 'pe-bar' }, btn('틀', 'btn--ghost btn--sm', start), btn('되돌리기', 'btn--ghost btn--sm', () => { const p = past.pop(); if (p) { open = -1; put(p, false); } }, { disabled: !past.length && typing < 0 }), btn(preview ? '고치기' : '미리 보기', 'btn--sm', () => { preview = !preview; draw(); }),
      versions ? btn('임시 저장', 'btn--ghost btn--sm', async () => { try { await mall.saveDraft(id, page); toast('임시로 저장했어요. 손님에게는 아직 안 보여요.'); } catch { versions = false; draw(); toast('이 서버에서는 아직 임시 저장을 쓸 수 없어요.', 'err'); } }) : null,
      versions ? btn('지난 판', 'btn--ghost btn--sm', () => void pastPages()) : null);
    if (preview) { set(el, bar, h('div', { class: 'pe-view' }, pageView(page, () => toast('손님 화면에서 눌려요.')))); return; }
    set(el, bar, page.length ? h('ol', { class: 'pe-list' }, ...page.map(item)) : h('div', { class: 'pe-empty' }, h('p', {}, '틀을 고르면 상세 페이지가 바로 채워져요. 빈 페이지에서 하나씩 쌓아도 돼요.'), btn('틀로 시작하기', 'btn--block', start), btn('블록 넣기', 'btn--ghost btn--block', () => add(0))));
  }
  async function pastPages() {
    let got: Awaited<ReturnType<typeof mall.pages>>; try { got = await mall.pages(id); } catch { versions = false; draw(); toast('이 서버에서는 아직 지난 판을 볼 수 없어요.', 'err'); return; }
    const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '지난 판'), h('p', { class: 'muted' }, '설명만 되돌려요. 값, 재고, 공개 여부는 그대로예요.'),
      got.draft ? btn('임시 저장한 것 불러오기', 'btn--block', () => { m.close(); put(cleanPage(got.draft)); }) : null,
      ...got.versions.slice(0, 20).map((v) => btn(new Date(v.created_at).toLocaleString('ko-KR'), 'btn--ghost btn--block', async () => { const r = await mall.restorePage(id, v.id); m.close(); put(cleanPage(r.page)); toast('그 판으로 되돌렸어요. 저장하면 손님에게 보여요.'); })),
      got.versions.length || got.draft ? null : h('p', {}, '아직 저장한 판이 없어요.')), { label: '지난 판' });
  }
  draw(); return el;
}
