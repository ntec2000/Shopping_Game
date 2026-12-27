/** 쇼핑 글 칸(후기·문의·답변·가게 알림)에 '글 꾸미기'를 붙인다. 서버 스위치 mallrich가 켜졌을 때만 단추와 꾸민 모양이 나온다 */
import { h, raw } from '../ui/dom.ts';
import { featureOn } from '../ui/features.ts';
import { plainRich, readRich, renderRich, styled, type Para } from '../ui/rich.ts';
import { showError } from '../pages/common.ts';

/** 꾸민 글이 있으면 그 모양으로, 없으면 글로 */
export const said = (text: string, rich?: unknown, cls = '') => { const ps = featureOn('mallrich') ? readRich(rich) : []; if (!ps.length) return h('p', { class: cls || undefined }, raw(text)); const el = renderRich(ps); if (cls) el.classList.add(cls); return el; };

/** 글 칸 하나. body()는 서버로 보낼 값: 꾸몄으면 { text, rich }, 아니면 { text } */
export function richField(t: HTMLTextAreaElement, label: string, had?: unknown) {
  let rich: Para[] = featureOn('mallrich') ? readRich(had) : [];
  const shown = h('div', { class: 'ml-rich', hidden: true }), open = h('button', { type: 'button', class: 'btn btn--ghost btn--sm' });
  const draw = () => { const on = rich.length > 0; t.hidden = on; shown.hidden = !on; shown.replaceChildren(...(on ? [renderRich(rich)] : [])); open.textContent = on ? '꾸민 글 고치기' : '글 꾸미기'; };
  open.onclick = () => void (async () => {
    const [{ richEditor }, { writer }, { maskRich }] = await Promise.all([import('../ui/rich-editor.ts'), import('../pages/club.ts'), import('../talk/app/safety.ts')]);
    const ed = richEditor({ label, start: rich.length ? rich : t.value.trim() ? plainRich(t.value) : [], media: {} });
    writer(label, [ed.el], ed.bar, async () => {
      const text = ed.text().trim(), ps = maskRich(ed.read()), max = t.maxLength; if (max > 0 && text.length > max) throw new Error(`${max}자까지 쓸 수 있어요.`);
      t.value = text; rich = styled(ps) ? ps : []; draw();
    }, '넣기'); ed.area.focus();
  })().catch(showError);
  draw();
  return { el: featureOn('mallrich') ? h('div', { class: 'ml-rf' }, t, shown, open) : t, empty: () => !rich.length && !t.value.trim(), body: () => ({ text: t.value.trim(), ...(rich.length ? { rich } : {}) }) };
}
