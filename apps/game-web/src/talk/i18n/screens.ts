import { ko, type Dict, type Key } from './ko.ts';
import { screensEn } from './screens-en.ts';

const HOLE = /\{\w+\}/g;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 한국어 화면 글을 고른 언어로 바꾸는 함수. 그 언어의 공통 문구 → 영어 순서로 찾고, 없으면 그대로 둔다 */
export function screenText(dict: Dict): (s: string) => string {
  const exact = new Map(Object.entries(screensEn));
  for (const k of Object.keys(ko) as Key[]) exact.set(ko[k], dict[k]);
  const patterns = [...exact].filter(([k]) => /\{\w+\}/.test(k)).map(([k, to]) => {
    const fixed = k.replace(HOLE, ''), hole = (fixed.match(/[가-힣]/g) ?? []).length < 3 ? '([\\d,.]+)' : '(.*?)'; // 짧은 말은 숫자일 때만 (다른 글을 잘못 바꾸지 않게)
    return { re: new RegExp(`^${k.split(HOLE).map(esc).join(hole)}$`, 's'), names: k.match(HOLE)!, to, size: fixed.length };
  }).filter((p) => /[가-힣]/.test(p.re.source)).sort((a, b) => b.size - a.size);
  const one = (s: string): string | undefined => {
    const hit = exact.get(s); if (hit !== undefined) return hit;
    for (const p of patterns) {
      const m = p.re.exec(s);
      if (m) return p.to.replace(HOLE, (h) => { const v = m[p.names.indexOf(h) + 1] ?? ''; return exact.get(v) ?? v; });
    }
    return undefined;
  };
  return (s) => !/[가-힣]/.test(s) ? s : one(s) ?? (s.includes(' · ') ? s.split(' · ').map((x) => one(x) ?? x).join(' · ') : s);
}
