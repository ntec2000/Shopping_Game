/**
 * 가게 열기 쉬운 단계: 한 화면에 하나씩 묻는다(업종 → 이름 → 동네 → 해 드리는 일 → 사진 → 짧은 영상 → 완료).
 * 처음 여는 사람만 쓴다. 고칠 때와 자세한 칸(영업시간·메뉴·판매자 정보)은 shops.ts shopForm에서 한다.
 * 사업자등록번호는 묻지 않는다. 저장은 shopForm과 같은 saveShop을 쓴다.
 */
import { h, raw, set, toast, tr, withBusy } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { push } from '../ui/turn.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { KitError } from '../talk/kit/errors.ts';
import { CATS, SVC, clean, type Cat } from '../talk/app/shop.ts';
import { catOf, findBiz, FIRST } from '../talk/app/biz-find.ts';
import { biz, bizPath, needAdult, saveShop } from './shops.ts';
import { celebrate } from '../ui/alive.ts';

export async function openShopEasy(c: MatrixClient) {
  needAdult(c, '가게는 19세 이상만 열 수 있어요.');
  const B = await biz(), box = h('div', { class: 'so-step' }), bar = h('progress', { class: 'so-bar', max: 7, value: 1 });
  const st = { photo: null as Blob | null, name: '', cat: '' as Cat | '', biz: '', svc: new Set<string>(), area: '', about: '', intro: null as { url: string; thumb: string } | null };
  const m = openModal(h('div', { class: 'sheet so' }, h('h2', {}, '내 가게 열기'), bar, box), { label: '내 가게 열기' });
  const nav = (back: (() => void) | null, next: () => void | Promise<void>, nextLabel = '다음', skip?: () => void) => h('div', { class: 'so-nav' },
    back ? h('button', { type: 'button', class: 'btn btn--ghost', onclick: back }, '이전') : null,
    skip ? h('button', { type: 'button', class: 'btn btn--ghost', onclick: skip }, '건너뛰기') : null,
    h('button', { type: 'button', class: 'btn', onclick: (e: Event) => void withBusy(e.currentTarget as HTMLButtonElement, async () => { try { await next(); } catch (err) { toast(err instanceof Error ? err.message : String(err), 'err'); } }) }, nextLabel));
  let was = 0, deep = 0; // 업종은 한 단계 안에서도 대분류 → 중분류 → 소분류로 들어간다
  const step = (n: number, q: string, hint: string, ...body: (HTMLElement | null)[]) => { const at = n + deep / 10, by = at - was; was = at; deep = 0; bar.value = n; push(box, () => { set(box, h('h3', { class: 'so-q' }, q), hint ? h('p', { class: 'muted' }, hint) : null, ...body); box.querySelector<HTMLElement>('[data-first], input:not([type=search]), button')?.focus(); }, by); };

  const photo = () => {
    const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', capture: 'environment', class: 'sr-only', id: 'so-photo' }) as HTMLInputElement, see = h('div', { class: 'so-photo' }, h('span', {}, '사진 없음'));
    // 미리보기는 data: 주소로(앱 보안 설정 img-src가 blob:을 막는다)
    const show = (f: Blob) => { const r = new FileReader(); r.onload = () => { if (st.photo === f) set(see, h('img', { src: String(r.result), alt: '고른 가게 사진' })); }; r.readAsDataURL(f); };
    if (st.photo) show(st.photo);
    file.onchange = () => { const f = file.files?.[0]; if (!f) return; if (f.size > 10 * 1024 * 1024) return toast('사진은 10MB까지예요.', 'err'); st.photo = f; show(f);
      // 열리지 않는 파일(깨진 사진)은 올리기 전에 막는다. 그사이 다른 사진을 골랐으면 그대로 둔다
      void createImageBitmap(f).then((b) => b.close(), () => { if (st.photo !== f) return; st.photo = null; file.value = ''; set(see, h('span', {}, '사진 없음')); toast('이 사진은 열 수 없어요. 다른 사진을 골라 주세요.', 'err'); }); };
    step(5, '가게 사진을 찍어 주세요', '간판이나 가게 안, 파는 물건 사진이면 좋아요.', see, h('label', { class: 'btn btn--line btn--block', for: 'so-photo' }, '사진 찍기·고르기'), file, nav(talent, video, '다음', video));
  };
  const name = () => {
    const inp = h('input', { class: 'inp so-big', maxlength: 40, value: st.name, 'aria-label': '가게 이름', placeholder: '예: 골목 반찬가게' }) as HTMLInputElement;
    step(2, '가게 이름은 무엇인가요?', '', inp, nav(() => st.biz ? trade() : what(), () => { st.name = clean(inp.value, 40, '가게 이름을 적어 주세요.'); area(); }));
  };
  /** 목록에 없을 때만: 큰 종류 하나 */
  const what = () => { deep = 1; step(1, '가장 가까운 종류를 골라 주세요', '업종은 나중에 판매자센터에서 고를 수 있어요.', h('div', { class: 'so-grid' }, ...Object.entries(CATS).map(([k, n]) => h('button', { type: 'button', class: `so-pick${!st.biz && st.cat === k ? ' is-on' : ''}`, 'aria-pressed': String(!st.biz && st.cat === k), onclick: () => { st.biz = ''; st.cat = k as Cat; name(); } }, n))), h('div', { class: 'so-nav' }, h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => { st.cat = ''; trade(); } }, '업종 다시 보기'))); };
  /** 대분류 → 중분류 → 소분류를 눌러서 고른다. 낱말로 바로 찾을 수도 있다 */
  const trade = (at: string[] = []) => {
    const [a, m] = at, mids = a ? B[a]![1] : [], subs = m ? mids[Number(m)]![1] : [], done = (code: string) => { st.biz = code; st.cat = catOf(code, B); name(); };
    const pick = (text: string | Node, on: boolean, run: () => void, first = false) => h('button', { type: 'button', class: `so-pick${on ? ' is-on' : ''}`, 'aria-pressed': String(on), ...(first && { 'data-first': '' }), onclick: run }, text);
    const list = h('div', { class: `so-grid${a ? '' : ' so-grid--3'}` }, ...(m ? subs.map((t, i) => pick(raw(t), st.biz === `${a}.${m}.${i}`, () => done(`${a}.${m}.${i}`), !i)) : a ? mids.map(([t], i) => pick(t, st.biz.startsWith(`${a}.${i}.`), () => trade([a, String(i)]), !i)) : [...FIRST, ...Object.keys(B).filter((k) => !FIRST.includes(k))].map((k, i) => pick(B[k]![0], st.biz.startsWith(`${k}.`), () => trade([k]), !i))));
    const q = h('input', { class: 'inp', type: 'search', maxlength: 20, placeholder: '업종 찾기 (예: 김밥, 세차, 네일)', 'aria-label': '업종 찾기', autocomplete: 'off' }) as HTMLInputElement, hits = h('div', { class: 'so-hits', role: 'status' });
    q.oninput = () => { const v = q.value.trim(), got = findBiz(B, v); list.hidden = !!v; set(hits, ...(v ? got.length ? got.map((x) => h('button', { type: 'button', class: 'so-hit', onclick: () => done(x.code) }, h('b', {}, raw(x.name)), h('small', {}, h('span', {}, x.path[0]), ' › ', h('span', {}, x.path[1])))) : [h('p', { class: 'muted' }, '찾는 업종이 없어요. 다른 말로 찾거나 아래에서 골라 주세요.')] : [])); };
    deep = at.length; step(1, m ? '정확히 어떤 일인가요?' : a ? '조금 더 자세히 골라 주세요' : '어떤 가게인가요?', a ? '' : '가까운 것을 누르면 자세한 업종이 나와요.', a ? h('p', { class: 'so-path' }, h('b', {}, B[a]![0]), ...(m ? [' › ', h('b', {}, mids[Number(m)]![0])] : [])) : q, a ? null : hits, list,
      h('div', { class: 'so-nav' }, a ? h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => trade(m ? [a] : []) }, '이전') : null, h('button', { type: 'button', class: 'btn btn--ghost', onclick: what }, '맞는 업종이 없어요')));
  };
  const talent = () => step(4, '해 드리는 일이 있나요?', '여러 개 골라도 돼요. 없으면 건너뛰어요.', h('div', { class: 'so-grid' }, ...SVC.map((n) => { const b = h('button', { type: 'button', class: `so-pick${st.svc.has(n) ? ' is-on' : ''}`, 'aria-pressed': String(st.svc.has(n)), onclick: () => { if (st.svc.has(n)) st.svc.delete(n); else st.svc.add(n); b.classList.toggle('is-on'); b.setAttribute('aria-pressed', String(st.svc.has(n))); } }, n); return b; })), nav(area, photo, '다음', () => { st.svc.clear(); photo(); }));
  const area = () => {
    const inp = h('input', { class: 'inp so-big', maxlength: 40, value: st.area, 'aria-label': '동네', placeholder: '예: 독산동' }) as HTMLInputElement, about = h('textarea', { class: 'inp', maxlength: 300, rows: 3, 'aria-label': '가게 소개 (선택)', placeholder: '가게 소개 한두 줄 (선택)' }, st.about) as HTMLTextAreaElement;
    step(3, '어느 동네에 있나요?', '여러 곳이면 쉼표로 적어요.', inp, about, nav(name, () => { st.area = clean(inp.value, 40, '동네를 적어 주세요.'); st.about = clean(about.value, 300); talent(); }));
  };
  const video = () => {
    const pick = h('button', { type: 'button', class: 'btn btn--line btn--block' }, st.intro ? '다른 영상 고르기' : '1분 영상 고르기');
    pick.onclick = () => void import('./video-up.ts').then(({ pickVideo, sendVideo }) => pickVideo(async (p, body, close) => { try { st.intro = await sendVideo(c, p, body); close(); toast('영상을 올렸어요.'); video(); } catch (e) { toast(e instanceof Error ? e.message : String(e), 'err'); } }));
    step(6, '짧은 소개 영상이 있나요?', '1분까지 올려요. 없으면 건너뛰어요.', st.intro ? h('p', { role: 'status' }, '영상을 골랐어요.') : null, pick, nav(photo, done, '다음', () => { st.intro = null; done(); }));
  };
  const done = () => step(7, '이대로 가게를 열까요?', '영업시간, 메뉴, 판매자 정보는 판매자센터에서 언제든 더 적을 수 있어요.',
    h('dl', { class: 'sh-dl' }, h('dt', {}, '가게 이름'), h('dd', {}, st.name), h('dt', {}, '업종'), h('dd', {}, st.biz ? raw(bizPath(B, st.biz).map((x, i) => i < 2 ? tr(x) : x).join(' › ')) : st.cat ? CATS[st.cat] : ''), h('dt', {}, '동네'), h('dd', {}, st.area), ...(st.svc.size ? [h('dt', {}, '해 드리는 일'), h('dd', {}, [...st.svc].join(', '))] : [])),
    nav(video, async () => {
      if (!st.cat) throw new KitError('required', '가게 종류를 골라 주세요.');
      const v = { cat: st.cat, biz: st.biz, area: st.area, about: st.about, hours: '', quote: st.svc.size > 0, goods: [], faq: [], deals: [], closed: false, dlv: null, time: null, seller: null, ...(st.svc.size && { svc: [...st.svc] }), ...(st.intro && { intro: st.intro }) };
      await saveShop(c, B, st.name, v, undefined, st.photo); celebrate(box); m.close();
    }, '가게 열기'));
  trade();
}
