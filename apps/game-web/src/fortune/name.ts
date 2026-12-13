/**
 * 성명학 (재미로 보는 풀이). 한자 획수는 원획(부수를 본디 글자로 셈, Unihan 부수·획수에서 계산)이고,
 * 수리 길흉은 널리 쓰이는 81수리 길수 목록, 발음오행은 초성 기준(ㄱㅋ 목, ㄴㄷㄹㅌ 화, ㅇㅎ 토, ㅅㅈㅊ 금, ㅁㅂㅍ 수) 방식이다.
 */
import { GEN, CTRL, type El } from './calc.ts';

let table: Record<string, string> | null = null;
export async function hanjaTable() { return (table ??= (await import('./hanja-name.json')).default as Record<string, string>); }

const L = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const V = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const split = (s: string) => { const c = s.charCodeAt(0) - 0xac00; return c < 0 || c > 11171 ? null : { l: Math.floor(c / 588), v: Math.floor((c % 588) / 28), t: c % 28 }; };
const join = (l: number, v: number, t: number) => String.fromCharCode(0xac00 + l * 588 + v * 28 + t);
/** 두음법칙 앞의 본디 음 (예: 이 → 리, 여 → 려·녀, 나 → 라) */
function originals(s: string): string[] {
  const p = split(s); if (!p) return [];
  const out = [s], vv = V[p.v]!;
  if (L[p.l] === 'ㅇ' && 'ㅑㅕㅖㅛㅠㅣ'.includes(vv)) out.push(join(L.indexOf('ㄹ'), p.v, p.t), join(L.indexOf('ㄴ'), p.v, p.t));
  if (L[p.l] === 'ㄴ' && !'ㅑㅕㅖㅛㅠㅣ'.includes(vv)) out.push(join(L.indexOf('ㄹ'), p.v, p.t));
  return out;
}
export async function candidates(s: string) {
  const t = await hanjaTable();
  return originals(s).flatMap((k) => (t[k] ? t[k]!.split(' ') : [])).map((x) => ({ ch: x[0]!, strokes: +x.slice(1) }));
}

const ONSET_EL: Record<string, El> = { ㄱ: '목', ㄲ: '목', ㅋ: '목', ㄴ: '화', ㄷ: '화', ㄸ: '화', ㄹ: '화', ㅌ: '화', ㅇ: '토', ㅎ: '토', ㅅ: '금', ㅆ: '금', ㅈ: '금', ㅉ: '금', ㅊ: '금', ㅁ: '수', ㅂ: '수', ㅃ: '수', ㅍ: '수' };
export const soundEl = (s: string) => { const p = split(s); return p ? ONSET_EL[L[p.l]!]! : null; };

const GOOD = new Set([1, 3, 5, 6, 7, 8, 11, 13, 15, 16, 17, 18, 21, 23, 24, 25, 29, 31, 32, 33, 35, 37, 38, 39, 41, 45, 47, 48, 52, 57, 61, 63, 65, 67, 68, 81]);
const norm = (n: number) => (n > 81 ? ((n - 1) % 80) + 1 : n);
export const isGood = (n: number) => GOOD.has(norm(n));

const GEOK = {
  원격: '어린 시절과 바탕 (이름 글자의 합)', 형격: '청년기와 사회생활 (성 + 이름 첫 글자)', 이격: '중년기와 가정 (성 + 이름 나머지)', 정격: '전체 흐름과 말년 (모든 글자의 합)',
};
/** surname/given: 글자별 획수 (한자를 고른 글자만) */
export function suri(sur: number[], given: number[]) {
  const s = sur.reduce((a, b) => a + b, 0), g = given;
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const won = g.length === 1 ? g[0]! : sum(g), hyeong = s + g[0]!, i = g.length === 1 ? s : s + sum(g.slice(1)), jeong = s + sum(g);
  return ([['원격', won], ['형격', hyeong], ['이격', i], ['정격', jeong]] as const).map(([k, n]) => ({ k, n, good: isGood(n), about: GEOK[k] }));
}

export function flow(els: El[]) {
  const steps = els.slice(1).map((e, i) => {
    const p = els[i]!;
    return p === e ? 'same' : GEN[p] === e || GEN[e] === p ? 'gen' : CTRL[p] === e || CTRL[e] === p ? 'ctrl' : 'same';
  });
  const bad = steps.filter((x) => x === 'ctrl').length;
  return { steps, text: bad === 0 ? '소리의 기운이 서로 돕거나 이어져 부르기 편안한 이름이에요.' : bad === 1 ? '한 곳에서 기운이 부딪히지만 전체 흐름은 무난해요.' : '소리 기운이 여러 번 부딪혀요. 별명이나 애칭으로 부드럽게 불러 보세요.' };
}

export function yinYang(strokes: number[]) {
  const odd = strokes.filter((n) => n % 2).length;
  return { marks: strokes.map((n) => (n % 2 ? '양' : '음')), text: odd === 0 || odd === strokes.length ? '획수가 모두 ' + (odd ? '홀수(양)' : '짝수(음)') + '라 한쪽으로 기울어 있어요.' : '홀수(양)와 짝수(음)가 섞여 균형이 좋아요.' };
}
