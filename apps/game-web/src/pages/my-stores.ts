import { api, type MyStore, type MyStores } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { fmtWon, h, set, toast, withBusy } from '../ui/dom.ts';
import type { Page } from '../ui/shell.ts';
import { loading, retryView, showError } from './common.ts';
import { productArt, resetStores } from './play.ts';

const STATUS: Record<MyStore['status'], string> = { APPROVED: '게임 노출 가능', PENDING: '검토 중', HIDDEN: '숨김' };

/** 사진을 정사각형 512px JPEG data URL로 줄인다 (원본은 올리지 않음, 위치 정보 등 메타데이터도 사라짐) */
async function shrink(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('JPG·PNG·WEBP 사진만 올릴 수 있어요');
  if (file.size > 15_000_000) throw new Error('사진이 너무 커요 (15MB까지)');
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height), out = Math.min(512, side);
  const c = document.createElement('canvas'); c.width = out; c.height = out;
  c.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
  bmp.close();
  return c.toDataURL('image/jpeg', 0.82);
}

function field(label: string, input: HTMLElement, hint?: string) {
  return h('label', { class: 'field' }, h('span', { class: 'field__label' }, label), input, hint ? h('small', { class: 'muted' }, hint) : null);
}

export function myStoresPage(): Page {
  const el = h('div', { class: 'mystores' });

  async function load() {
    set(el, loading(3));
    try { render(await api.myStores()); } catch { set(el, retryView(load)); }
  }

  function render(d: MyStores) {
    set(el,
      h('section', { class: 'sheet hero-reg' },
        h('h2', {}, '내 매장을 게임에 올려요'),
        h('p', { class: 'muted' }, `매장 정보와 상품 ${d.minItemsForGames}개 이상을 올리면 카드 뒤집기·상품 격파·쉬운 게임에 내 상품이 나와요.`),
        h('ol', { class: 'steps3' }, h('li', {}, '매장 등록'), h('li', {}, `상품 ${d.minItemsForGames}개+`), h('li', {}, '게임에 노출'))),
      ...d.stores.map((s) => storeCard(s, d)),
      d.stores.length < 3 ? createForm() : h('p', { class: 'notice' }, '매장은 3곳까지 등록할 수 있어요.'),
      h('p', { class: 'notice' }, '직접 찍었거나 사용 권한이 있는 사진만 올려 주세요. 다른 브랜드 로고·남의 사진은 올리면 안 돼요.'));
  }

  function createForm() {
    const name = h('input', { class: 'input', maxlength: '40', autocomplete: 'organization', required: true });
    const type = h('input', { class: 'input', maxlength: '20', placeholder: '예: 베이커리, 카페, 꽃집', required: true });
    const intro = h('textarea', { class: 'input input--area', maxlength: '200', rows: '2' });
    const btn = h('button', { class: 'btn btn--block', type: 'submit' }, '매장 등록');
    const form = h('form', { class: 'sheet form', 'aria-labelledby': 'nf' },
      h('div', { class: 'sheet__head' }, h('h2', { id: 'nf' }, '새 매장 등록')),
      field('매장 이름', name), field('업종', type), field('한 줄 소개 (선택)', intro), btn);
    form.addEventListener('submit', (ev) => { ev.preventDefault(); void withBusy(btn, async () => {
      try { await api.createStore({ name: name.value, type: type.value, intro: intro.value || undefined }); haptic('success'); toast('매장을 등록했어요. 이제 상품을 올려 주세요'); resetStores(); await load(); }
      catch (e) { showError(e); }
    }); });
    return form;
  }

  function storeCard(s: MyStore, d: MyStores) {
    const need = Math.max(0, d.minItemsForGames - s.items.length);
    const meter = h('div', { class: 'meter', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(d.minItemsForGames), 'aria-valuenow': String(Math.min(s.items.length, d.minItemsForGames)), 'aria-label': '게임 연결까지 진행' }, h('span', {}));
    (meter.firstChild as HTMLElement).style.width = `${Math.min(100, (s.items.length / d.minItemsForGames) * 100)}%`;
    const card = h('section', { class: 'sheet mystore' },
      h('div', { class: 'sheet__head' }, h('h2', {}, s.name), h('span', { class: `tag tag--${s.status.toLowerCase()}` }, STATUS[s.status])),
      h('p', { class: 'muted' }, s.type, s.intro ? ` · ${s.intro}` : ''),
      meter,
      h('p', { class: 'muted num' }, need ? `상품 ${need}개를 더 올리면 게임에 나와요` : `게임에 나오고 있어요 · 상품 ${s.items.length}/${d.maxItems}`),
      s.items.length ? h('ul', { class: 'menu' }, ...s.items.map((i) => {
        const del = h('button', { class: 'menu__del', type: 'button', 'aria-label': `${i.name} 삭제` }, '×');
        del.addEventListener('click', () => withBusy(del, async () => { try { await api.removeStoreItem(s.id, i.id); resetStores(); await load(); } catch (e) { showError(e); } }));
        return h('li', {}, productArt(i, s.hue, 'menu__art'), h('p', { class: 'menu__name' }, i.name), h('p', { class: 'menu__price num' }, fmtWon(i.price)), del);
      })) : null,
      need === 0 ? h('div', { class: 'cta-row' }, h('a', { class: 'btn btn--mint btn--block', href: `#/store/${s.id}`, role: 'button' }, '내 매장 게임 보기')) : null,
      s.items.length < d.maxItems ? itemForm(s) : null);
    return card;
  }

  function itemForm(s: MyStore) {
    const name = h('input', { class: 'input', maxlength: '40', required: true });
    const price = h('input', { class: 'input num', inputmode: 'numeric', placeholder: '예: 4500', required: true });
    const file = h('input', { class: 'file', type: 'file', accept: 'image/jpeg,image/png,image/webp' });
    const preview = h('div', { class: 'upload__preview', 'aria-hidden': 'true' }, '＋');
    let image: string | null = null;
    file.addEventListener('change', async () => {
      const f = file.files?.[0]; image = null; preview.replaceChildren('＋');
      if (!f) return;
      try { image = await shrink(f); preview.replaceChildren(h('img', { src: image, alt: '' })); }
      catch (e) { toast(e instanceof Error ? e.message : '사진을 읽지 못했어요', 'err'); file.value = ''; }
    });
    const btn = h('button', { class: 'btn btn--line btn--block', type: 'submit' }, '상품 추가');
    const form = h('form', { class: 'form form--item' },
      h('label', { class: 'upload' }, preview, h('span', {}, '사진'), file),
      h('div', { class: 'form__cols' }, field('상품 이름', name), field('가격(원)', price, '100원 단위')),
      btn);
    form.addEventListener('submit', (ev) => { ev.preventDefault(); void withBusy(btn, async () => {
      const p = Number(price.value.replace(/[^\d]/g, ''));
      try { await api.addStoreItem(s.id, { name: name.value, price: p, image }); haptic('success'); toast('상품을 올렸어요'); resetStores(); await load(); }
      catch (e) { showError(e); }
    }); });
    return form;
  }

  void load();
  return { el, title: '내 매장 등록' };
}
