/** 카드·포스터 만들기: 틀을 고르고 바탕, 내 사진, 글, 클립아트를 넣어 한 장으로 만든다. 사진은 기기 안에서만 합치고, 보내기를 눌러야 톡으로 나간다 */
import '../ui/photo-edit.css';
import '../card.css';
import { acts, h, raw, set, toast, tr } from '../ui/dom.ts';
import { LETTER_FACES } from '../ui/font.ts';
import { icClose } from '../ui/icons.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { loadPostFonts } from '../ui/rich.ts';
import { saveFile } from '../ui/app-shell.ts';
import { mediaName } from '../talk/media-name.ts';
import { actBtn, client, message, talkPage } from '../talk/session.ts';
import { artSrc, bgSrc, DECOS, drawCard, LAYOUTS, needs, picSrc, SHAPES, SIZES, type Bg, type Box, type CardState, type Deco, type Face, type Layout, type Pics, type Shape, type Size } from '../ui/card-draw.ts';
import { METALS } from '../ui/card-lux.ts';
import { CLIPS, fromTpl, GROUPS, INKS, PAPERS, TPLS, type Tpl } from '../ui/card-tpl.ts';

const store = new Map<string, HTMLImageElement>();
const load = (src: string) => new Promise<void>((ok) => { if (store.has(src)) { ok(); return; } const i = new Image(); i.onload = () => { store.set(src, i); ok(); }; i.onerror = () => ok(); i.src = src; });
const get = (src: string) => store.get(src) ?? null;
const ready = async (s: CardState, photo = false) => { loadPostFonts(); const [, family, weight] = LETTER_FACES[s.face], text = `${s.title}${s.body}${s.date}${s.place}가`; await Promise.all([...needs(s, photo).map(load), document.fonts.load(`${weight} 40px ${family}`, text).catch(() => []), document.fonts.load(`400 40px ${family}`, text).catch(() => [])]); };
function render(cv: HTMLCanvasElement, s: CardState, p: Pics, width: number): Box { const [, W, H] = SIZES[s.size], k = width / W; const w = Math.round(width), hh = Math.round(H * k); if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; } const g = cv.getContext('2d')!; g.setTransform(k, 0, 0, k, 0, 0); return drawCard(g, s, p); }
const none: Pics = { photo: null, cut: null, get };
/** 작은 견본. 보일 때 그린다 */
const thumb = (t: Tpl, run: () => void, on = false) => { const cv = h('canvas', { width: 216, height: 270 }), b = h('button', { type: 'button', class: `cm-tpl${t.size === 'wallet' ? ' cm-tpl--w' : ''}`, 'aria-pressed': String(on), onclick: run }, cv, h('span', {}, t.name)); const io = new IntersectionObserver((e) => { if (!e.some((x) => x.isIntersecting)) return; io.disconnect(); const s = fromTpl(t, tr, true); void ready(s).then(() => render(cv, s, none, 216)); }, { rootMargin: '200px' }); io.observe(b); return b; };

async function picture(f: Blob): Promise<HTMLCanvasElement> { const b = await createImageBitmap(f), k = Math.min(1, 1800 / Math.max(b.width, b.height)), c = h('canvas', { width: Math.round(b.width * k), height: Math.round(b.height * k) }); c.getContext('2d')!.drawImage(b, 0, 0, c.width, c.height); b.close(); return c; }
const TABS: [string, string, LucideName][] = [['tpl', '틀', 'layout-grid'], ['bg', '바탕', 'palette'], ['photo', '사진', 'images'], ['text', '글', 'type'], ['clip', '그림', 'sticker'], ['size', '크기', 'maximize']];

/** 만들기 화면. done이 있으면 만든 그림을 그쪽으로 넘기고, 없으면 저장·공유·보내기를 고른다 */
export function openCardMaker(done?: (f: File) => void, start: Tpl = TPLS[0]!) {
  let s = fromTpl(start, tr), tpl = start, tab = 'tpl', group: string = start.group, on = 0, frame = 0, n = 100, spot: Box = { x: 0, y: 0, w: 1, h: 1 }, touched = false; const pics: { photo: HTMLCanvasElement | null; cut: HTMLCanvasElement | null; get: Pics['get'] } = { photo: null, cut: null, get };
  const cv = h('canvas', { role: 'img', 'aria-label': '만드는 카드' }), panel = h('div', { class: 'pe-panel' });
  const paint = () => {
    frame = 0; const [, W] = SIZES[s.size]; spot = render(cv, s, pics, 720); const k = 720 / W, i = s.stickers.find((x) => x.id === on);
    if (i) { const g = cv.getContext('2d')!, w = W * i.size / 100; g.save(); g.setTransform(k, 0, 0, k, 0, 0); g.translate(i.x * W, i.y * SIZES[s.size][2]); g.rotate(i.rot * Math.PI / 180); g.setLineDash([12, 9]); g.lineWidth = 3; g.strokeStyle = 'white'; g.shadowColor = 'black'; g.shadowBlur = 4; g.strokeRect(-w / 2 - 8, -w / 2 - 8, w + 16, w + 16); g.restore(); }
  };
  const soon = () => { frame ||= requestAnimationFrame(paint); }, fresh = () => { touched = true; void ready(s, !!pics.photo).then(soon); soon(); };
  const row = (label: string, ...kids: (HTMLElement | null)[]) => h('div', { class: 'pe-row', role: 'group', 'aria-label': label }, ...kids);
  const chip = (label: string, pressed: boolean, run: () => void, pic?: LucideName) => h('button', { type: 'button', class: 'pe-chip', 'aria-pressed': String(pressed), onclick: () => { run(); draw(); fresh(); } }, pic ? lucide(pic) : null, label);
  const slide = (label: string, min: number, max: number, value: number, put: (v: number) => void) => { const o = h('output', {}, String(value)), i = h('input', { type: 'range', min, max, value: String(value), 'aria-label': label, oninput: () => { o.textContent = i.value; put(Number(i.value)); touched = true; soon(); } }); return h('label', { class: 'pe-slide' }, h('span', {}, label), i, o); };
  const swatch = (label: string, css: string, pressed: boolean, run: () => void) => { const b = h('button', { type: 'button', class: 'cm-sw', 'aria-label': label, 'aria-pressed': String(pressed), onclick: () => { run(); draw(); fresh(); } }); b.style.background = METALS[css] ? `linear-gradient(135deg, ${METALS[css]!.join(', ')})` : css; return b; };
  const pickPhoto = () => { const i = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true }); i.onchange = () => { const f = i.files?.[0]; i.remove(); if (f) void picture(f).then((c) => { pics.photo = c; pics.cut = null; s.zoom = 1; s.px = s.py = 0; if (s.shape === 'cut') void cutOut(); draw(); fresh(); }, () => toast('이 사진은 쓸 수 없어요.', 'err')); }; document.body.append(i); i.click(); };
  const cutOut = async () => { if (!pics.photo || pics.cut) return; const from = pics.photo; toast('사람만 남기는 중이에요. 처음에는 조금 걸려요.'); try { const c = await (await import('../talk/video-fx.ts')).cutPerson(from); if (pics.photo !== from) return; if (c) pics.cut = c; else { s.shape = 'round'; toast('사진에서 사람을 찾지 못했어요.', 'err'); } } catch { s.shape = 'round'; toast('이 기기에서는 사람만 남기기를 쓸 수 없어요.', 'err'); } draw(); soon(); };
  const same = (a: Bg, b: Bg) => JSON.stringify(a) === JSON.stringify(b);
  const field = (label: string, key: 'title' | 'body' | 'date' | 'place', max: number, hint: string, rows = 0) => { const i = rows ? h('textarea', { class: 'inp', rows, maxlength: max, placeholder: hint, 'aria-label': label }) : h('input', { class: 'inp', maxlength: max, placeholder: hint, 'aria-label': label }); i.value = s[key]; i.oninput = () => { s[key] = i.value; fresh(); }; return h('label', { class: 'cm-field' }, h('span', {}, label), i); };
  function draw() {
    for (const b of bar.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.t === tab)); const top = panel.scrollTop, side = panel.querySelector('.is-keep')?.scrollLeft ?? 0;
    if (tab === 'tpl') set(panel, row('종류', ...GROUPS.map((g) => h('button', { type: 'button', class: 'pe-chip', 'aria-pressed': String(g === group), onclick: () => { group = g; draw(); } }, g))), row('틀', ...TPLS.filter((t) => t.group === group).map((t) => thumb(t, () => {
      const keep = touched ? { size: s.size, title: s.title === tr(tpl.title) ? '' : s.title, body: s.body === tr(tpl.body) ? '' : s.body, date: s.date, place: s.place } : null; s = fromTpl(t, tr); if (keep) { s.size = keep.size; s.date = keep.date; s.place = keep.place; if (keep.title) s.title = keep.title; if (keep.body) s.body = keep.body; } tpl = t; on = 0; draw(); void ready(s, !!pics.photo).then(soon);
    }, t === tpl))));
    else if (tab === 'bg') set(panel, h('div', { class: 'pe-row is-keep', role: 'group', 'aria-label': '바탕 색' }, ...PAPERS.map((b, i) => 'a' in b ? swatch(`${tr('바탕 색')} ${i + 1}`, `linear-gradient(${b.a}, ${b.b})`, same(s.bg, b), () => { s.bg = b; }) : null)),
      row('바탕 사진', ...Array.from({ length: 29 }, (_, i) => String(i).padStart(2, '0')).map((k, i) => { const b = swatch(`${tr('바탕 사진')} ${i + 1}`, `center / cover url(${bgSrc(k)})`, 'photo' in s.bg && s.bg.photo === k, () => { s.bg = k === '27' ? { photo: k, light: true } : { photo: k }; }); b.classList.add('is-pic'); return b; })),
      row('꾸밈', ...(Object.entries(DECOS) as [Deco, string][]).map(([k, v]) => chip(v, s.deco === k, () => { s.deco = k; }))));
    else if (tab === 'photo') set(panel, row('내 사진', chip(pics.photo ? '사진 바꾸기' : '사진 고르기', false, pickPhoto, 'images'), pics.photo ? chip('사진 빼기', false, () => { pics.photo = pics.cut = null; }) : null),
      ...(pics.photo ? [row('사진 모양', ...(Object.entries(SHAPES) as [Shape, string][]).map(([k, v]) => chip(v, s.shape === k && s.layout !== 'full', () => { s.shape = k; if (s.layout === 'full') s.layout = 'mid'; if (k === 'cut') void cutOut(); })), chip('사진 가득', s.layout === 'full', () => { s.layout = 'full'; })), slide('확대', 100, 300, Math.round(s.zoom * 100), (v) => { s.zoom = v / 100; }), h('p', { class: 'muted' }, '카드 위에서 사진을 끌면 자리가 바뀌어요.')]
        : [row('그림', chip('그림 없음', !s.art, () => { s.art = ''; }), ...TPLS.flatMap((t) => t.art ? [t.art] : []).filter((a, i, l) => l.indexOf(a) === i).map((a) => { const b = swatch(`${tr('그림')} ${a}`, `center / cover url(${artSrc(a)})`, s.art === a, () => { s.art = a; }); b.classList.add('is-pic'); return b; })), h('p', { class: 'muted' }, '사진은 이 기기 안에서만 합쳐요. 보내기를 누르기 전에는 밖으로 나가지 않아요.')]));
    else if (tab === 'text') set(panel, field('제목', 'title', 40, tr('제목'), 1), field('내용', 'body', 200, tr('내용'), 2), field('날짜', 'date', 40, tr(tpl.date ?? '없으면 비워 두세요')), field('장소', 'place', 60, tr(tpl.place ?? '없으면 비워 두세요')),
      row('글꼴', ...(Object.entries(LETTER_FACES) as [Face, typeof LETTER_FACES[Face]][]).map(([k, v]) => { const b = chip(v[0], s.face === k, () => { s.face = k; }); b.style.fontFamily = LETTER_FACES[k][1]; return b; })), row('글자색', ...INKS.map((x, i) => swatch(`${tr('글자색')} ${i + 1}`, x, s.ink === x, () => { s.ink = x; }))), slide('글자 크기', 60, 140, s.big, (v) => { s.big = v; }));
    else if (tab === 'clip') { const i = s.stickers.find((x) => x.id === on); set(panel, h('div', { class: 'pe-row is-keep', role: 'group', 'aria-label': '클립아트' }, ...CLIPS.map((k) => h('button', { type: 'button', class: 'pe-pic', 'aria-label': `${tr('그림')} ${k}`, onclick: () => { if (s.stickers.length >= 20) { toast('그림은 20개까지 넣을 수 있어요.', 'err'); return; } on = ++n; s.stickers.push({ id: on, pic: k, x: .5, y: .5, size: 20, rot: 0 }); draw(); fresh(); } }, h('img', { src: picSrc(k), alt: '', width: 40, height: 40, loading: 'lazy' })))),
      ...(i ? [slide('크기', 5, 80, i.size, (v) => { i.size = v; }), slide('기울기', -180, 180, i.rot, (v) => { i.rot = v; }), row('고른 그림', chip('지우기', false, () => { s.stickers = s.stickers.filter((x) => x !== i); on = 0; }), chip('맨 앞으로', false, () => { s.stickers = [...s.stickers.filter((x) => x !== i), i]; }))] : [h('p', { class: 'muted' }, '그림을 눌러 넣고, 카드 위에서 끌어 옮겨요. 넣은 그림을 누르면 크기를 바꿀 수 있어요.')])); }
    else set(panel, row('크기', ...(Object.entries(SIZES) as [Size, typeof SIZES[Size]][]).map(([k, v]) => chip(v[0], s.size === k, () => { s.size = k; }))), row('배치', ...(Object.entries(LAYOUTS) as [Layout, string][]).map(([k, v]) => chip(v, s.layout === k, () => { s.layout = k; if (k === 'full' && !pics.photo) toast('사진을 고르면 화면 가득 채워요.'); }))));
    panel.scrollTop = top; const keep = panel.querySelector('.is-keep'); if (keep) keep.scrollLeft = side;
  }
  const bar = h('div', { class: 'pe-tabs', role: 'group', 'aria-label': '만들기' }, ...TABS.map(([id, name, pic]) => h('button', { type: 'button', 'data-t': id, onclick: () => { tab = id; if (id !== 'clip') on = 0; panel.scrollTop = 0; draw(); soon(); } }, lucide(pic), h('span', {}, name))));

  // 끌기: 그림 위면 그림을, 아니면 사진을 옮긴다. 두 손가락이면 크기와 기울기
  const hands = new Map<number, [number, number]>(); let was: { x: number; y: number; far: number; turn: number; size: number; rot: number; zoom: number } | null = null;
  const at = (e: PointerEvent): [number, number] => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; };
  const pair = () => { const [a, b] = [...hands.values()], dx = (b![0] - a![0]) * cv.width, dy = (b![1] - a![1]) * cv.height; return { far: Math.hypot(dx, dy) || 1, turn: Math.atan2(dy, dx) * 180 / Math.PI }; };
  const grab = () => { const i = s.stickers.find((x) => x.id === on), q = hands.size > 1 ? pair() : { far: 1, turn: 0 }, [x, y] = [...hands.values()][0]!; was = { x, y, ...q, size: i?.size ?? 0, rot: i?.rot ?? 0, zoom: s.zoom }; };
  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur?.(); cv.setPointerCapture(e.pointerId); hands.set(e.pointerId, at(e)); if (hands.size === 1) { const [x, y] = at(e), r = cv.height / cv.width, hit = [...s.stickers].reverse().find((i) => Math.hypot(x - i.x, (y - i.y) * r) < Math.max(.045, i.size / 200)); if ((hit?.id ?? 0) !== on || (hit && tab !== 'clip')) { on = hit?.id ?? 0; if (hit) tab = 'clip'; draw(); soon(); } } grab(); });
  cv.addEventListener('pointermove', (e) => {
    if (!hands.has(e.pointerId) || !was) return; hands.set(e.pointerId, at(e)); touched = true; const i = s.stickers.find((x) => x.id === on);
    if (hands.size > 1) { const q = pair(); if (i) { i.size = Math.max(5, Math.min(80, Math.round(was.size * q.far / was.far))); i.rot = Math.round(((was.rot + q.turn - was.turn + 540) % 360) - 180); } else s.zoom = Math.max(1, Math.min(3, was.zoom * q.far / was.far)); soon(); return; }
    const [x, y] = at(e), dx = x - was.x, dy = y - was.y; was.x = x; was.y = y; const lim = (v: number) => Math.max(-1, Math.min(1, v));
    if (i) { i.x = Math.max(0, Math.min(1, i.x + dx)); i.y = Math.max(0, Math.min(1, i.y + dy)); }
    else if (pics.photo) { const [, W, H] = SIZES[s.size]; if (s.shape === 'cut' && pics.cut && s.layout !== 'full') { s.px = lim(s.px + dx / .3); s.py = lim(s.py + dy * H / (spot.h * .3)); } else { const c = pics.photo, k = Math.max(spot.w / c.width, spot.h / c.height) * s.zoom, rx = (c.width * k - spot.w) / 2, ry = (c.height * k - spot.h) / 2; if (rx > 1) s.px = lim(s.px + dx * W / rx); if (ry > 1) s.py = lim(s.py + dy * H / ry); } }
    soon();
  });
  const up = (e: PointerEvent) => { if (!hands.delete(e.pointerId)) return; if (hands.size) grab(); else { was = null; if (on || tab === 'photo') draw(); } }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);

  const make = async () => { if (!s.title.trim() && !s.body.trim() && !pics.photo && !s.art) throw new Error(tr('글이나 사진을 먼저 넣어 주세요.')); on = 0; await ready(s, !!pics.photo); const c = h('canvas', {}); render(c, s, pics, SIZES[s.size][1]); const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', .93)); if (!b) throw new Error(tr('그림을 만들지 못했어요. 크기를 줄여 다시 해 주세요.')); return new File([b], mediaName('image/jpeg'), { type: 'image/jpeg' }); };
  const ok = h('button', { type: 'button', class: 'pen-ok', onclick: () => { ok.disabled = true; void make().then((f) => { if (done) { saved = true; m.close(); done(f); } else finish(f); }).catch((e: unknown) => toast(message(e), 'err')).finally(() => { ok.disabled = false; }); } }, done ? '보내기' : '완료'); let saved = false;
  const finish = (f: File) => {
    const url = URL.createObjectURL(f), see = h('canvas', { class: 'cm-out', role: 'img', 'aria-label': '완성한 카드' }); void createImageBitmap(f).then((b) => { see.width = b.width; see.height = b.height; see.getContext('2d')!.drawImage(b, 0, 0); b.close(); }); const can = typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] }), c = client;
    const box = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '카드를 완성했어요'), see, actBtn('저장하기', 'btn--primary btn--block', async () => { await saveFile(f.name, f); saved = true; toast('카드를 기기에 저장했어요.'); }),
      acts(c ? actBtn('톡으로 보내기', 'btn--line', async () => { const { openSendPicture } = await import('../talk/room-tools.ts'); openSendPicture(c, f, () => { saved = true; box.close(); }); }) : null, can ? actBtn('다른 앱으로 공유', 'btn--line', async () => { try { await navigator.share({ files: [f] }); saved = true; } catch { /* 닫음 */ } }) : null,
        actBtn('더 꾸미기', 'btn--line', async () => { const x = await (await import('../ui/photo-edit.ts')).openEdit(f); if (x) { box.close(); finish(new File([x], f.name, { type: x.type })); } }))), { label: '완성한 카드', onClose: () => URL.revokeObjectURL(url) });
  };
  const root = h('div', { class: 'pen pe cm' }, h('div', { class: 'pen-top' }, h('button', { type: 'button', class: 'pen-ic', 'aria-label': '닫기', onclick: () => { if (saved || !touched || confirm(tr('만들던 카드를 버리고 닫을까요?'))) m.close(); } }, icClose()), h('b', {}, '카드 만들기'), ok), h('div', { class: 'pen-stage' }, cv), h('div', { class: 'pen-tray' }, panel, bar));
  const vv = window.visualViewport, fit = () => { if (vv && vv.scale < 1.02) root.style.height = innerHeight - vv.height > 80 ? `${Math.round(vv.height)}px` : ''; }; vv?.addEventListener('resize', fit); // 자판이 올라오면 카드와 입력 칸을 보이는 높이에 맞춘다
  const m = openModal(root, { label: '카드 만들기', onClose: () => { cancelAnimationFrame(frame); vv?.removeEventListener('resize', fit); } }); m.box.parentElement!.classList.add('mdl--pen'); draw(); paint(); void ready(s).then(soon);
}

function shelf() {
  let group = ''; const list = h('div', { class: 'cm-grid' }), chips = h('div', { class: 'pe-row', role: 'group', 'aria-label': '종류' });
  const draw = () => { set(chips, ...['', ...GROUPS].map((g) => h('button', { type: 'button', class: 'pe-chip', 'aria-pressed': String(g === group), onclick: () => { group = g; draw(); } }, g || '전체'))); list.classList.toggle('is-w', group === '멤버십·VIP'); set(list, ...TPLS.filter((t) => !group || t.group === group).map((t) => thumb(t, () => openCardMaker(undefined, t)))); };
  draw(); return h('div', { class: 'cm-page' }, h('p', { class: 'muted' }, '틀을 고르고 내 사진과 글을 넣으면 한 장으로 만들어 드려요. 저장하거나 톡으로 보낼 수 있어요.'), chips, list, h('p', { class: 'muted small' }, raw(tr('그림은 직접 그린 것과 무료 자료예요. 3D 그림: Fluent Emoji(MIT), 바탕 사진: WordPress Photos(CC0)와 Unsplash, 글꼴: OFL.'))));
}
export const cardPage = () => { let el: HTMLElement | null = null; return talkPage('카드·포스터 만들기', () => [el ??= shelf()]); };
