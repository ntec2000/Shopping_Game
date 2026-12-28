/** 업종 고르기 돕기: 먼저 보여 줄 대분류, 낱말로 찾기, 업종에서 가게 종류(CATS) 정하기 */
import type { BIZ } from './biz.ts';
import type { Cat } from './shop.ts';
type Tree = typeof BIZ;
/** 동네에서 많이 여는 가게부터. 나머지는 원래 순서로 뒤에 붙는다 */
export const FIRST: readonly string[] = ['K01', 'K02', 'K13', 'K17', 'K16', 'K15', 'K14', 'K18', 'K19', 'K04', 'K03', 'K12', 'K21'];
export function findBiz(B: Tree, text: string, max = 12): { code: string; name: string; path: [string, string] }[] {
  const flat = (s: string) => s.toLowerCase().replace(/[\s·]/g, ''), q = flat(text), out: { code: string; name: string; path: [string, string]; at: number }[] = []; if (!q) return [];
  for (const [k, [big, mids]] of Object.entries(B)) mids.forEach(([mid, subs], m) => subs.forEach((name, s) => {
    const i = flat(name).indexOf(q), at = i >= 0 ? i : flat(mid).includes(q) ? 50 : -1; if (at >= 0) out.push({ code: `${k}.${m}.${s}`, name, path: [big, mid], at: at + (FIRST.includes(k) ? FIRST.indexOf(k) / 100 : 1) });
  }));
  return out.sort((a, b) => a.at - b.at).slice(0, max).map(({ code, name, path }) => ({ code, name, path }));
}
const words = (s: string) => s.toLowerCase().split(/[·()]/).map((w) => w.replace(/\s/g, '')).filter(Boolean);
/** 세부 업종 이름(menu/biz-subs.ts)에 드는 가게인지. 등록한 상세 업종으로 먼저 보고, 다르면 가게가 직접 적은 이름·소개·상품에서 찾는다. 한 글자(찜, 회)는 낱말 끝만 본다 */
export function inSub(B: Tree, sub: string, s: { name: string; biz?: string; about: string; goods: { name: string }[] }): boolean {
  const want = words(sub), hit = (list: string[]) => list.some((t) => want.some((w) => t.endsWith(w) || (w.length > 1 && t.includes(w))));
  const [k = '', m = '', n] = (s.biz ?? '').split('.'), mid = B[k]?.[1][Number(m)];
  if (s.biz && mid && (hit(words(mid[0])) || (n !== undefined && hit(words(mid[1][Number(n)] ?? ''))))) return true;
  const own = [s.name, s.about, ...s.goods.map((g) => g.name)]; return hit([...own.flatMap((t) => t.toLowerCase().split(/[\s·,.()/]+/)), ...own.map((t) => t.toLowerCase().replace(/\s/g, ''))].filter(Boolean));
}
/** 가게 종류는 화면 모양(메뉴·견적·예약)을 정하므로 업종에서 가장 가까운 것으로 정한다 */
export function catOf(code: string, B: Tree): Cat {
  const [k = '', m = ''] = code.split('.'), mid = B[k]?.[1][Number(m)]?.[0] ?? '';
  if (mid.includes('푸드트럭') && k === 'K01') return 'truck'; if (mid.includes('전통시장')) return 'market';
  if (k === 'K01' || k === 'K02' || k === 'K03') return 'food'; if (k === 'K05' || k === 'K13') return 'beauty'; if (k === 'K15' || k === 'K16') return 'sport';
  if (k === 'K17') return /인테리어|시공|이사/.test(mid) ? 'move' : 'repair';
  if (k === 'K18') return mid.includes('대여') ? 'car' : 'repair';
  if (k === 'K19') return /숙박|캠핑장/.test(mid) ? 'stay' : 'etc';
  return k === 'K21' && /부동산|임대/.test(mid) ? 'home' : 'etc';
}
