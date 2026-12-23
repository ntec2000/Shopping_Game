/**
 * 판매자센터 › 가게 정보 › 사업자등록증 (쇼핑 서버 스위치 shopdocs가 켜졌을 때만).
 * 사진은 기기에서 긴 쪽 1800px JPEG로 줄여 보낸다. 서버가 암호화해 보관하고, 확인 뒤 30일·미확인 90일 뒤 지운다.
 * 사장님에게는 사진을 다시 보여 주지 않는다(서버가 돌려주지 않음): 올렸는지, 확인됐는지, 언제 지워지는지만.
 */
import { api } from '../api/index.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';
import { h, set, toast, tr } from '../ui/dom.ts';
import type { MatrixClient } from '../talk/matrix.ts';
import { confirmAction } from './club.ts';

interface State { doc: { id: string; createdMs: number; checked: boolean; expiresMs: number } | null; retention: { checkedDays: number; uncheckedDays: number } }
const day = (ms: number) => new Date(ms).toLocaleDateString();

/** 긴 쪽 1800px JPEG(base64)로. 열 수 없는 사진은 거절 */
async function shrink(f: File): Promise<string> {
  const bmp = await createImageBitmap(f).catch(() => { throw new Error(tr('이 사진은 열 수 없어요. 다른 사진을 골라 주세요.')); });
  const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k); cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close();
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/jpeg', 0.85)); if (!blob) throw new Error(tr('사진을 줄이지 못했어요. 다시 해 주세요.'));
  const bytes = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** 가게를 닫을 때 등록증도 지운다(쇼핑 서버에는 가게 닫기가 따로 없다). 꺼져 있거나 없으면 그냥 지나간다 */
export async function dropDocs(sid: string | undefined) {
  if (!sid) return; await loadFeatures(); if (!featureOn('shopdocs')) return;
  try { const st = await api.raw<State>('GET', `/v1/shop-docs?shopId=${encodeURIComponent(sid)}`); if (st.doc) await api.raw('POST', `/v1/shop-docs/${st.doc.id}/remove`, {}); } catch { /* 기한이 되면 서버가 지운다 */ }
}

export async function docsSection(c: MatrixClient, room: string, name: string): Promise<HTMLElement | null> {
  await loadFeatures(); if (!featureOn('shopdocs')) return null;
  const box = h('section', { class: 'sc-card sd', 'aria-labelledby': 'sd-h' });
  const sid = await (await import('../talk/shop-server.ts')).register(c, room, name).catch(() => undefined);
  if (!sid) { set(box, h('h2', { id: 'sd-h' }, '사업자등록증'), h('p', { class: 'muted' }, '주문 모으기가 켜진 가게만 올릴 수 있어요.')); return box; }
  const draw = async () => {
    let st: State; try { st = await api.raw<State>('GET', `/v1/shop-docs?shopId=${encodeURIComponent(sid)}`); } catch { set(box, h('h2', { id: 'sd-h' }, '사업자등록증'), h('p', { class: 'muted' }, '지금은 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.')); return; }
    const { checkedDays: cd, uncheckedDays: ud } = st.retention;
    const why = h('p', { class: 'muted' }, tr('가게 확인에만 써요. 암호화해 보관하고, 운영자가 확인한 날부터 {0}일, 확인하지 않으면 올린 날부터 {1}일 뒤 지워요. 언제든 직접 지울 수 있어요.').replace('{0}', String(cd)).replace('{1}', String(ud)));
    const agree = h('input', { type: 'checkbox', id: 'sd-ok' }) as HTMLInputElement, file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'sr-only', id: 'sd-file' }) as HTMLInputElement;
    file.onchange = async () => { const f = file.files?.[0]; file.value = ''; if (!f) return;
      if (!agree.checked) { toast('보관 기간과 쓰는 곳을 읽고 동의해 주세요.', 'err'); return; }
      try { const photo = await shrink(f); await api.raw('POST', '/v1/shop-docs', { shopId: sid, photo, consent: true }); toast('등록증을 올렸어요. 운영자가 확인하면 여기에 표시돼요.'); await draw(); }
      catch (e) { toast(e instanceof Error ? e.message : String(e), 'err'); } };
    const pick = h('label', { class: 'btn btn--line btn--block', for: 'sd-file' }, st.doc ? '다시 올리기' : '사진 찍기·고르기');
    const del = st.doc ? h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => { const id = st.doc?.id; if (id) confirmAction('등록증 사진을 지울까요? 지우면 되돌릴 수 없어요.', async () => { await api.raw('POST', `/v1/shop-docs/${id}/remove`, {}); toast('등록증 사진을 지웠어요.'); await draw(); }); } }, '지우기') : null;
    set(box, h('h2', { id: 'sd-h' }, '사업자등록증'),
      st.doc ? h('p', { role: 'status' }, h('b', {}, st.doc.checked ? '운영자가 확인했어요.' : '확인을 기다려요.'), ' ', tr('{0}에 지워져요.').replace('{0}', day(st.doc.expiresMs))) : h('p', {}, '올리면 운영자가 가게를 확인해요. 꼭 올리지 않아도 가게는 열 수 있어요.'),
      why, h('p', { class: 'muted' }, '주민등록번호 뒷자리가 보이면 가리고 찍어 주세요.'),
      h('label', { class: 'sd-agree', for: 'sd-ok' }, agree, h('span', {}, '읽고 동의해요')), pick, file, del);
  };
  await draw(); return box;
}
