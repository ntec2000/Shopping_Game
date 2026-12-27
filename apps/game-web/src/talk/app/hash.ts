/** 톡 입력창 # 바로가기의 셈: 계산기, 날짜, 사다리, 환율, 텍스트콘 줄 나누기, 맞춤법 문제. 화면 없이 돌아간다 */

const FN: Record<string, (x: number) => number> = { sin: (x) => Math.sin(x * Math.PI / 180), cos: (x) => Math.cos(x * Math.PI / 180), tan: (x) => Math.tan(x * Math.PI / 180), ln: Math.log, log: Math.log10, '√': Math.sqrt };
/** 식을 셈한다. 각도는 도(°). 틀린 식이면 null */
export function calc(src: string): number | null {
  const s = src.replace(/\s|,/g, '').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-'); let i = 0;
  if (!s || s.length > 200) return null;
  const bad = () => { throw new Error('식'); };
  const atom = (): number => {
    if (s[i] === '-') { i++; return -power(); } if (s[i] === '+') { i++; return power(); }
    if (s[i] === '(') { i++; const v = sum(); if (s[i] === ')') i++; else if (i < s.length) bad(); return v; } // 끝의 닫는 괄호는 빠뜨려도 된다
    if (s[i] === 'π') { i++; return Math.PI; }
    const f = /^(?:sin|cos|tan|ln|log|√)/.exec(s.slice(i))?.[0]; if (f) { i += f.length; return FN[f]!(atom()); }
    const n = /^(?:\d+\.?\d*|\.\d+)/.exec(s.slice(i))?.[0]; if (!n) return bad() as never; i += n.length; return Number(n);
  };
  const tail = (): number => { let v = atom(); while (s[i] === '%') { i++; v /= 100; } return v; };
  const power = (): number => { const v = tail(); if (s[i] === '^') { i++; return v ** power(); } return v; };
  const mul = (): number => { let v = power(); for (;;) { const c = s[i]; if (c === '*') { i++; v *= power(); } else if (c === '/') { i++; v /= power(); } else if (c && /[(π√a-z]/.test(c)) v *= power(); else return v; } };
  const sum = (): number => { let v = mul(); for (;;) { if (s[i] === '+') { i++; v += mul(); } else if (s[i] === '-') { i++; v -= mul(); } else return v; } };
  try { const v = sum(); return i === s.length && Number.isFinite(v) ? Number(v.toPrecision(12)) : null; } catch { return null; }
}
/** 괄호 하나로 열고 닫기: 열린 것이 있고 앞이 수나 닫는 괄호면 닫는다 */
export const nextParen = (s: string) => [...s].filter((c) => c === '(').length > [...s].filter((c) => c === ')').length && /[\d.)%π]$/.test(s) ? ')' : '(';
export const showNum = (v: number) => Math.abs(v) >= 1e15 || (v !== 0 && Math.abs(v) < 1e-9) ? v.toExponential(6) : v.toLocaleString('en-US', { maximumFractionDigits: 10 });

const DAY = 86_400_000, utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
/** 두 날짜 사이의 날수 (iso는 2026-12-25 꼴) */
export const daysTo = (from: string, to: string) => Math.round((utc(to) - utc(from)) / DAY);
export const addDays = (iso: string, n: number) => new Date(utc(iso) + n * DAY).toISOString().slice(0, 10);
export const dLabel = (n: number) => n > 0 ? `D-${n}` : n === 0 ? 'D-DAY' : `D+${-n}`;

/** 사다리: 줄마다 가로 막대가 놓인 칸 번호. 이웃한 막대는 붙지 않고, 모든 세로줄 사이에 막대가 하나는 있다 */
export function ladder(n: number, rnd: () => number = Math.random, rows = 10): number[][] {
  const out = Array.from({ length: rows }, () => { const r: number[] = []; for (let c = 0; c < n - 1; c++) if (r.at(-1) !== c - 1 && rnd() < .42) r.push(c); return r; });
  for (let c = 0; c < n - 1; c++) if (!out.some((r) => r.includes(c))) { const at = out[Math.floor(rnd() * rows)]!, k = at.filter((x) => x !== c - 1 && x !== c + 1); at.splice(0, at.length, ...k, c); at.sort((a, b) => a - b); }
  return out;
}
/** 위 칸에서 내려온 자리들. 맨 끝이 도착 칸 */
export function walk(rungs: readonly number[][], from: number): number[] { let c = from; return [c, ...rungs.map((r) => c = r.includes(c) ? c + 1 : r.includes(c - 1) ? c - 1 : c)]; }

/** 환율표는 1유로에 얼마인지로 적혀 있다 */
export const MONEY: Record<string, string> = { KRW: '한국 원', USD: '미국 달러', JPY: '일본 엔', EUR: '유로', CNY: '중국 위안', PHP: '필리핀 페소', THB: '태국 밧', GBP: '영국 파운드', AUD: '호주 달러', CAD: '캐나다 달러', HKD: '홍콩 달러', SGD: '싱가포르 달러', MYR: '말레이시아 링깃', IDR: '인도네시아 루피아', INR: '인도 루피', CHF: '스위스 프랑', NZD: '뉴질랜드 달러' };
export const exchange = (rates: Record<string, number>, n: number, from: string, to: string): number | null => rates[from] && rates[to] && Number.isFinite(n) ? n / rates[from]! * rates[to]! : null;
export const showMoney = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: v >= 1000 ? 0 : v >= 1 ? 2 : 4 });

/** 텍스트콘: 한 줄 12글자, 네 줄까지. 낱말이 잘리지 않게 나누고, 넘치는 글은 버리지 않고 false로 알린다 */
export function conLines(text: string, per = 12, max = 4): { lines: string[]; fits: boolean } {
  const out: string[] = [];
  for (const row of text.split('\n')) { let cur = '';
    for (const word of row.trim().split(/\s+/)) { let w = [...word]; const room = [...cur].length;
      if (cur && room + 1 + w.length <= per) { cur += ` ${word}`; continue; }
      if (cur) { out.push(cur); cur = ''; } while (w.length > per) { out.push(w.slice(0, per).join('')); w = w.slice(per); } cur = w.join(''); }
    if (cur) out.push(cur); }
  return { lines: out.slice(0, max), fits: out.length <= max };
}

/** [빈칸 글, 맞는 말, 틀린 말, 풀이] 직접 적은 문제 */
export const SPELL: readonly [string, string, string, string][] = [
  ['감기 빨리 ___.', '나으세요', '낳으세요', '병이 좋아지는 것은 ‘낫다’예요. ‘낳다’는 아기를 낳을 때 써요.'], ['이게 ___ 떡이야?', '웬', '왠', '‘어찌 된’이라는 뜻은 ‘웬’이에요.'],
  ['___ 기분이 좋아.', '왠지', '웬지', '‘왜인지’가 줄어서 ‘왠지’예요.'], ['시험이 ___ 남았어?', '며칠', '몇일', '언제나 ‘며칠’로 써요.'], ['소문이 ___ 퍼졌다.', '금세', '금새', '‘금시에’가 줄어서 ‘금세’예요.'],
  ['그러면 안 ___.', '돼', '되', '‘되어’로 바꿔 말이 되면 ‘돼’예요.'], ['밥 먹고 ___를 했다.', '설거지', '설겆이', '‘설거지’가 표준어예요.'], ['정말 ___가 없네.', '어이', '어의', '기가 막힐 때는 ‘어이없다’예요.'],
  ['정말 ___이야!', '오랜만', '오랫만', '‘오래간만’이 줄어서 ‘오랜만’이에요.'], ['각자 맡은 ___을 하자.', '역할', '역활', '‘나눌 할(割)’을 써서 ‘역할’이에요.'], ['___한 일이 다 있네.', '희한', '희안', '드물다는 뜻의 ‘희한하다’예요.'],
  ['문을 꼭 ___ 나갔다.', '잠그고', '잠구고', '기본형이 ‘잠그다’예요.'], ['점심은 김치___ 어때?', '찌개', '찌게', '‘찌개’가 맞아요.'], ['매콤한 ___가 당긴다.', '떡볶이', '떡볶기', '볶은 음식의 이름은 ‘떡볶이’예요.'],
  ['___ 늦게 온 거야?', '일부러', '일부로', '‘알면서도 마음먹고’는 ‘일부러’예요.'], ['손을 ___ 씻자.', '깨끗이', '깨끗히', '끝소리가 분명히 ‘이’로 나면 ‘이’로 써요.'], ['___ 생각해 봤어.', '곰곰이', '곰곰히', '‘곰곰이’가 맞아요.'],
  ['___ 저녁에 전화할게.', '이따가', '있다가', '‘조금 지난 뒤에’는 ‘이따가’예요.'], ['내일 ___.', '봬요', '뵈요', '‘뵈어요’가 줄어서 ‘봬요’예요.'], ['내가 먼저 ___.', '할게', '할께', '소리는 ‘께’지만 ‘할게’로 써요.'],
  ['___를 베고 잤다.', '베개', '배게', '머리에 ‘베는’ 것이라 ‘베개’예요.'], ['오늘은 ___을 끓였다.', '육개장', '육계장', '소고기로 끓이는 국은 ‘육개장’이에요.'], ['수박을 ___ 샀다.', '통째로', '통채로', '‘그대로 전부’는 ‘-째’예요.'],
  ['추위를 ___ 달렸다.', '무릅쓰고', '무릎쓰고', '참고 견딘다는 뜻은 ‘무릅쓰다’예요.'],
];
