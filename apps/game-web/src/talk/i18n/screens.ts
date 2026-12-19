import { ko, type Dict, type Key } from './ko.ts';

const HOLE = /\{\w+\}/g;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 한국어 화면 글을 고른 언어로 바꾸는 함수. 그 언어의 공통 문구 → 화면 글 표(table) 순서로 찾고, 없으면 그대로 둔다 */
export function screenText(dict: Dict, table: Record<string, string>): (s: string) => string {
  const exact = new Map(Object.entries(table));
  for (const k of Object.keys(ko) as Key[]) exact.set(ko[k], dict[k]);
  const patterns = [...exact].filter(([k]) => /\{\w+\}/.test(k) && /[가-힣]/.test(k)).map(([k, to]) => {
    const fixed = k.replace(HOLE, ''), hole = (fixed.match(/[가-힣]/g) ?? []).length < 3 ? '([\\d,.:%+\\-원PA-F ]+)' : '(.*?)'; // 짧은 말은 숫자일 때만 (다른 글을 잘못 바꾸지 않게)
    return { re: new RegExp(`^${k.split(HOLE).map(esc).reduce((a, b) => a + (/^분[ .]/.test(b) ? '([\\d,.]+)' : hole) + b)}$`, 's'), names: k.match(HOLE)!, to, size: fixed.length };
  }).sort((a, b) => b.size - a.size);
  const one = (s: string): string | undefined => {
    const hit = exact.get(s); if (hit !== undefined) return hit;
    for (const p of patterns) {
      const m = p.re.exec(s);
      if (m) return p.to.replace(HOLE, (h) => { const v = m[p.names.indexOf(h) + 1] ?? ''; return one(v) ?? v; });
    }
    const lead = /^([^\p{L}\d]+)(\S.*)$/su.exec(s); // 앞에 붙은 이모지·기호는 그대로 두고 뒤의 글만 찾는다
    const rest = lead && one(lead[2]!);
    return rest === undefined || rest === null ? undefined : lead![1] + rest;
  };
  const seen = new Map<string, string>(); // 같은 글을 화면마다 다시 찾지 않게
  return (s) => {
    if (!/[가-힣]/.test(s)) return s;
    let to = seen.get(s);
    if (to === undefined) { to = one(s) ?? (s.includes(' · ') ? s.split(' · ').map((x) => one(x) ?? x).join(' · ') : s); if (seen.size > 2000) seen.clear(); seen.set(s, to); }
    return to;
  };
}
