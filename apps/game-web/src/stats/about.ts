/** 나를 위한 정보(선택): 성별·태어난 해·지역은 통계와 맞춤 광고에, 생일은 생일 할인권에만. 따로 동의하고, 거두면 서버가 바로 지운다 */
import { api } from '../api/index.ts';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { say } from './view.ts';
import { btn } from '../mall/ui.ts';
import { INTERESTS } from '../mall/ad-slots.ts';
import { featureOn, loadFeatures } from '../ui/features.ts';

interface About { agreed: boolean; sex: 'f' | 'm' | null; born: number | null; region: string | null; birthday: string | null; birthdayFrom?: number | null; regions: string[]; interests?: string[] }
export async function aboutSheet(): Promise<HTMLElement | null> {
  await loadFeatures(); if (!featureOn('stats') && !featureOn('regulars')) return null;
  const box = h('section', { class: 'sheet talk-ask' });
  const load = async () => {
    const a = await api.raw<About>('GET', '/v1/me/about'), year = new Date().getFullYear(), pick = (label: string, list: [string, string][], on: string) => { const s = h('select', { class: 'inp', 'aria-label': label }, h('option', { value: '' }, '고르지 않음'), ...list.map(([v, t]) => h('option', { value: v }, t))); s.value = on; return s; };
    const sex = pick('성별', [['f', '여성'], ['m', '남성']], a.sex ?? ''), born = h('input', { class: 'inp num', type: 'number', inputmode: 'numeric', min: year - 110, max: year - 15, value: a.born ?? '', placeholder: '예: 1990', 'aria-label': '태어난 해' }), region = pick('사는 지역', a.regions.map((r) => [r, r]), a.region ?? '');
    const range = (n: number) => Array.from({ length: n }, (_, i) => [String(i + 1).padStart(2, '0'), String(i + 1)] as [string, string]), mo = pick('달', range(12), a.birthday?.slice(0, 2) ?? ''), dd = pick('날', range(31), a.birthday?.slice(3) ?? '');
    const likes = INTERESTS.map(([v, t]) => [v, h('input', { type: 'checkbox', value: v, checked: (a.interests ?? []).includes(v) }) as HTMLInputElement, t] as const), ok3 = h('input', { type: 'checkbox', checked: !!a.interests?.length });
    const ok1 = h('input', { type: 'checkbox', checked: a.agreed }), ok2 = h('input', { type: 'checkbox', checked: !!a.birthday }), row = (label: string, el: HTMLElement) => h('label', { class: 'field' }, label, el);
    set(box, h('h2', {}, '나를 위한 정보 (선택)'), h('p', { class: 'muted' }, '넣지 않아도 모든 기능을 쓸 수 있어요. 누가 넣었는지는 다른 회원과 사장님에게 보이지 않아요.'),
      ...(featureOn('stats') ? [h('h3', {}, '통계와 맞춤 광고'), row('성별', sex), row('태어난 해', born), row('사는 지역', region),
        h('label', { class: 'talk-check' }, ok1, '성별·태어난 해·지역을 합친 통계와 맞춤 광고에 쓰는 데 동의해요'), h('p', { class: 'muted' }, '통계에는 10명 넘게 모인 합계만 보여요. 미성년자에게는 맞춤 광고를 보이지 않아요. 동의를 거두거나 탈퇴하면 바로 지워요.'),
        btn('저장', 'btn--block', async () => {
          if (ok1.checked && !sex.value && !born.value && !region.value) throw new Error(tr('하나 이상 넣어 주세요.')); if (!ok1.checked && !a.agreed) throw new Error(tr('동의에 표시해야 저장할 수 있어요.'));
          await api.raw('POST', '/v1/me/about', ok1.checked ? { agree: true, sex: sex.value || null, born: born.value ? Number(born.value) : null, region: region.value || null } : { agree: false }); void import('../ui/ads.ts').then((x) => x.forgetMine()) // 맞춤 광고를 바로 다시 고르게
; toast(ok1.checked ? '저장했어요.' : '동의를 거두고 정보를 지웠어요.'); await load();
        })] : []),
      ...(featureOn('adtarget') && a.agreed ? [h('h3', {}, '관심사 맞춤 광고'), h('p', { class: 'muted' }, '여기서 직접 고른 것만 써요. 대화 내용이나 본 화면으로 짐작하지 않고, 관심사 화면에 저장한 것과도 따로예요.'),
        h('fieldset', { class: 'ml-check-row' }, h('legend', {}, '관심사'), ...likes.map(([, b, t]) => h('label', { class: 'ml-check' }, b, t))),
        h('label', { class: 'talk-check' }, ok3, '고른 관심사를 맞춤 광고에 쓰는 데 동의해요'), h('p', { class: 'muted' }, '관심사 광고로 가게에 문의하면 가게가 내 관심사를 짐작할 수 있어요.'),
        btn('관심사 저장', 'btn--ghost btn--block', async () => {
          const picked = likes.filter(([, b]) => b.checked).map(([v]) => v); if (picked.length && !ok3.checked) throw new Error(tr('동의에 표시해야 저장할 수 있어요.'));
          await api.raw('POST', '/v1/me/about', ok3.checked && picked.length ? { interests: picked, interestsAgree: true } : { interests: [] }); toast(ok3.checked && picked.length ? '저장했어요.' : '관심사를 지웠어요.'); await load();
        })] : []),
      ...(featureOn('regulars') ? [h('h3', {}, '생일 할인권'), h('div', { class: 'inv-two' }, mo, dd), h('label', { class: 'talk-check' }, ok2, '생일(달과 날)을 생일 할인권을 받는 데 쓰는 데 동의해요'), h('p', { class: 'muted' }, '생일이 든 달에, 가 본 가게의 생일 할인권을 알림함에 넣어 드려요. 가게에는 생일을 알리지 않아요.'), h('p', { class: 'muted' }, a.birthdayFrom ? raw(say('생일은 {0}부터 다시 바꿀 수 있어요.', new Date(a.birthdayFrom).toLocaleDateString(locale()))) : '생일은 1년에 한 번만 바꿀 수 있어요. 넣거나 바꾼 달과 다음 달에는 할인권이 오지 않아요.'),
        btn('생일 저장', 'btn--ghost btn--block', async () => {
          if (ok2.checked && (!mo.value || !dd.value)) throw new Error(tr('달과 날을 골라 주세요.')); if (!ok2.checked && !a.birthday) throw new Error(tr('동의에 표시해야 저장할 수 있어요.'));
          await api.raw('POST', '/v1/me/about', { birthday: ok2.checked ? `${mo.value}-${dd.value}` : null }); toast(ok2.checked ? '저장했어요.' : '생일을 지웠어요.'); await load();
        })] : []));
  };
  try { await load(); } catch { return null; }
  return box;
}
