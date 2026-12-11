/**
 * 사주·토정비결·궁합·주역 계산 (기기 안에서만). 간지·절기·괘는 달력 계산, 풀이 문장은 직접 쓴 것(재미로 보는 운세).
 * 월주는 절기 경계를 해마다 같은 날짜로 어림해서 계산한다(실제 절입 시각과 하루 차이가 날 수 있음).
 */
import { ANIMALS, BRANCHES, CTRL, dayPillar, fnv, GEN, GUA, MONTH_LINES, STEM_EL, STEMS, type El } from './calc.ts';

export const STEM_H = '甲乙丙丁戊己庚辛壬癸';
export const BR_H = '子丑寅卯辰巳午未申酉戌亥';
export const BR_EL: El[] = ['수', '토', '목', '목', '토', '화', '화', '토', '금', '금', '토', '수'];
export const HOURS = ['자시 (밤 11시~1시)', '축시 (1~3시)', '인시 (3~5시)', '묘시 (5~7시)', '진시 (7~9시)', '사시 (9~11시)',
  '오시 (11~13시)', '미시 (13~15시)', '신시 (15~17시)', '유시 (17~19시)', '술시 (19~21시)', '해시 (21~23시)'];
const mod = (a: number, n: number) => ((a % n) + n) % n;

export interface Pillar { label: string; stem: number; branch: number; ko: string; hanja: string; els: [El, El] }
const pillar = (label: string, stem: number, branch: number): Pillar =>
  ({ label, stem, branch, ko: STEMS[stem]! + BRANCHES[branch]!, hanja: STEM_H[stem]! + BR_H[branch]!, els: [STEM_EL[stem]!, BR_EL[branch]!] });

/** 절기(절) 시작 어림 날짜 → 월지 (0=인월). 소한 1/6, 입춘 2/4, 경칩 3/6, 청명 4/5, 입하 5/6, 망종 6/6, 소서 7/7, 입추 8/8, 백로 9/8, 한로 10/8, 입동 11/7, 대설 12/7 */
const JEOL: [number, number, number][] = [[1, 6, 11], [2, 4, 0], [3, 6, 1], [4, 5, 2], [5, 6, 3], [6, 6, 4], [7, 7, 5], [8, 8, 6], [9, 8, 7], [10, 8, 8], [11, 7, 9], [12, 7, 10]];
function sajuMonth(m: number, d: number) {
  let k = 10; // 1월 6일 전은 자월
  for (const [jm, jd, kk] of JEOL) if (m > jm || (m === jm && d >= jd)) k = kk;
  return k;
}

/** 양력 생일(+태어난 시, 모르면 -1) → 사주 네 기둥 */
export function fourPillars(y: number, m: number, d: number, hour: number) {
  const sy = m < 2 || (m === 2 && d < 4) ? y - 1 : y; // 해는 입춘에 바뀐다
  const ys = mod(sy - 4, 10), yb = mod(sy - 4, 12);
  const k = sajuMonth(m, d);
  const ms = mod((ys % 5) * 2 + 2 + k, 10), mb = (k + 2) % 12;
  const dp = dayPillar(y, m, d), ds = dp.index % 10, db = dp.index % 12;
  const out = [pillar('년주', ys, yb), pillar('월주', ms, mb), pillar('일주', ds, db)];
  if (hour >= 0) out.push(pillar('시주', mod((ds % 5) * 2 + hour, 10), hour));
  const count: Record<El, number> = { 목: 0, 화: 0, 토: 0, 금: 0, 수: 0 };
  for (const p of out) for (const e of p.els) count[e]++;
  return { pillars: out, count, dayStem: ds, animal: ANIMALS[yb]!, yearBranch: yb };
}

/** 일간(나를 뜻하는 글자) 풀이: 직접 쓴 문장 */
export const DAY_MASTER = [
  ['갑목', '큰 나무', '곧게 뻗는 큰 나무처럼 목표가 분명하고 앞장서는 힘이 있어요. 한 번 정하면 밀고 나가지만, 가끔은 바람에 휘는 유연함도 필요해요.'],
  ['을목', '풀과 덩굴', '어디서든 뿌리내리는 풀처럼 적응력이 좋고 사람 사이를 부드럽게 이어요. 남을 맞춰 주다 지치지 않게 내 몫도 챙기세요.'],
  ['병화', '태양', '해처럼 밝고 따뜻해 주변을 환하게 만들어요. 솔직하고 시원시원하지만, 너무 뜨거우면 쉬어 가는 것도 지혜예요.'],
  ['정화', '촛불', '촛불처럼 섬세하고 깊은 마음으로 가까운 사람을 비춰요. 집중력이 좋고, 작은 것에서 의미를 찾는 눈이 있어요.'],
  ['무토', '큰 산', '산처럼 듬직하고 믿음을 주는 사람이에요. 쉽게 흔들리지 않지만, 변화가 필요할 땐 한 걸음 먼저 움직여 보세요.'],
  ['기토', '기름진 밭', '밭처럼 무엇이든 길러 내는 포근함이 있어요. 꼼꼼하고 실속을 챙기며, 사람을 키우는 데 재주가 있어요.'],
  ['경금', '무쇠', '단단한 쇠처럼 결단력과 의리가 있어요. 맺고 끊음이 분명하니, 말에 부드러움을 더하면 더 큰 사람을 얻어요.'],
  ['신금', '보석', '빛나는 보석처럼 감각이 예민하고 깔끔한 것을 좋아해요. 완벽을 바라는 마음을 조금 내려놓으면 편안해져요.'],
  ['임수', '큰 바다', '바다처럼 생각이 넓고 지혜로워요. 큰 그림을 잘 보니, 작은 실천을 꾸준히 이어 가면 큰 결실이 와요.'],
  ['계수', '이슬비', '이슬처럼 조용히 스며들어 마음을 적셔요. 눈치가 빠르고 상상력이 풍부하니, 생각을 글이나 그림으로 남겨 보세요.'],
] as const;
export const EL_MORE: Record<El, string> = {
  목: '나무 기운이 많으면 시작은 힘차지만 끝맺음이 약할 수 있어요. 마무리 점검표를 써 보세요.',
  화: '불 기운이 많으면 열정이 넘치지만 쉽게 지칠 수 있어요. 충분히 자고 물을 자주 마셔요.',
  토: '흙 기운이 많으면 든든하지만 고집이 셀 수 있어요. 새로운 의견에 귀를 열어 보세요.',
  금: '쇠 기운이 많으면 결단력이 좋지만 날카로워질 수 있어요. 말끝을 부드럽게 해 보세요.',
  수: '물 기운이 많으면 생각이 깊지만 걱정도 많아질 수 있어요. 가벼운 산책이 도움이 돼요.',
};
export const EL_LESS: Record<El, string> = {
  목: '나무 기운이 적어요. 초록 식물을 곁에 두고 아침 산책으로 새 기운을 채워 보세요.',
  화: '불 기운이 적어요. 밝은 색 옷과 햇볕 쬐기, 따뜻한 음식이 기운을 올려 줘요.',
  토: '흙 기운이 적어요. 규칙적인 식사와 정리 정돈이 마음을 단단하게 해 줘요.',
  금: '쇠 기운이 적어요. 하루 계획을 짧게 정하고 지키는 연습이 힘이 돼요.',
  수: '물 기운이 적어요. 충분한 휴식과 독서, 물 한 잔의 여유가 지혜를 채워 줘요.',
};

/** 토정비결 방식(상·중·하 세 수로 괘를 만듦)을 빌린 한 해 풀이. 괘 수 계산과 문장은 이 앱이 정한 것 */
const UP = ['', '하늘이 맑으니 크게 펼칠 해', '연못에 물이 차듯 기쁨이 모이는 해', '불이 밝으니 이름이 알려지는 해', '천둥이 치듯 새 일이 시작되는 해',
  '바람이 불어 멀리 소식이 닿는 해', '물이 흐르듯 지혜로 고비를 넘는 해', '산처럼 멈추어 내실을 다지는 해', '땅처럼 너그러이 품어 거두는 해'];
const MID = ['', '봄에는 사람 덕을 보고', '봄에는 작은 재물이 들고', '봄에는 몸을 아끼고', '봄에는 배움이 늘고', '봄에는 집안이 편하고', '봄에는 옛 일을 정리하고'];
const LOW = ['', '가을에는 노력한 만큼 거둔다.', '가을에는 뜻밖의 도움이 온다.', '가을에는 욕심을 줄이면 편하다.'];
const MONTH_MORE = [
  '집 밖에서 귀인을 만나니 웃을 일이 생긴다.', '새로 시작한 일은 작게 해야 오래간다.', '물가를 조심하고 약속은 미리 챙겨라.', '가까운 사람의 말에 답이 들어 있다.',
  '돈이 들어오는 길과 나가는 길을 함께 살펴라.', '몸이 가벼우니 운동을 시작하기 좋다.', '서쪽에서 기쁜 소식이 있다.', '말 한마디가 복을 부르니 칭찬을 아끼지 마라.',
  '잃었던 물건을 찾듯 잊었던 기회가 돌아온다.', '쉬어 가는 것도 길이니 서두르지 마라.', '배움에 힘쓰면 문서의 기쁨이 있다.', '가족과의 식사가 큰 힘이 된다.',
];
export function tojeong(lunar: { y: number; m: number; d: number }, year: number) {
  const age = year - lunar.y + 1; // 세는나이
  const up = mod(age + mod(year - 4, 60), 8) || 8;
  const mid = mod(lunar.m * 2 + year, 6) || 6;
  const low = mod(lunar.d + dayPillar(year, 1, 1).index, 3) || 3;
  const code = up * 100 + mid * 10 + low;
  const pool = [...MONTH_LINES, ...MONTH_MORE];
  const months = Array.from({ length: 12 }, (_, i) => pool[fnv(`tj:${code}:${year}:${i}`) % pool.length]!);
  return { code, age, title: UP[up]!, body: `${MID[mid]}, ${LOW[low]}`, months };
}

/** 궁합: 띠(삼합·육합·충·원진) + 일간 오행 + 별자리 원소 */
const SAMHAP = [[8, 0, 4], [11, 3, 7], [2, 6, 10], [5, 9, 1]];
const pairIn = (list: number[][], a: number, b: number) => list.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
const YUKHAP = [[0, 1], [2, 11], [3, 10], [4, 9], [5, 8], [6, 7]];
const CHUNG = [[0, 6], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11]];
const WONJIN = [[0, 7], [1, 6], [2, 9], [3, 8], [4, 11], [5, 10]];
const SIGN_EL: Record<string, string> = { 양자리: '불', 사자자리: '불', 사수자리: '불', 황소자리: '흙', 처녀자리: '흙', 염소자리: '흙',
  쌍둥이자리: '공기', 천칭자리: '공기', 물병자리: '공기', 게자리: '물', 전갈자리: '물', 물고기자리: '물' };
export function gunghap(a: { yb: number; ds: number; sign: string }, b: { yb: number; ds: number; sign: string }) {
  const notes: { k: string; v: string; s: number }[] = [];
  const an = ANIMALS[a.yb]!, bn = ANIMALS[b.yb]!;
  if (SAMHAP.some((g) => g.includes(a.yb) && g.includes(b.yb)) && a.yb !== b.yb) notes.push({ k: '띠', v: `${an}띠와 ${bn}띠는 삼합이라 손발이 잘 맞아요.`, s: 14 });
  else if (pairIn(YUKHAP, a.yb, b.yb)) notes.push({ k: '띠', v: `${an}띠와 ${bn}띠는 육합이라 서로 끌리는 사이예요.`, s: 12 });
  else if (pairIn(CHUNG, a.yb, b.yb)) notes.push({ k: '띠', v: `${an}띠와 ${bn}띠는 충이라 부딪힐 때가 있어요. 한 박자 쉬고 말해 보세요.`, s: -10 });
  else if (pairIn(WONJIN, a.yb, b.yb)) notes.push({ k: '띠', v: `${an}띠와 ${bn}띠는 원진이라 서운함이 쌓이기 쉬워요. 고마움을 자주 말해 주세요.`, s: -6 });
  else notes.push({ k: '띠', v: `${an}띠와 ${bn}띠는 무난한 사이예요.`, s: 4 });
  const ea = STEM_EL[a.ds]!, eb = STEM_EL[b.ds]!;
  if (ea === eb) notes.push({ k: '오행', v: `둘 다 ${ea}의 기운이라 생각이 비슷해요.`, s: 6 });
  else if (GEN[ea] === eb || GEN[eb] === ea) notes.push({ k: '오행', v: `${ea}와(과) ${eb}는 서로 살려 주는 상생 관계예요.`, s: 12 });
  else if (CTRL[ea] === eb || CTRL[eb] === ea) notes.push({ k: '오행', v: `${ea}와(과) ${eb}는 서로 누르는 관계라 역할을 나누면 좋아요.`, s: -4 });
  const sa = SIGN_EL[a.sign], sb = SIGN_EL[b.sign];
  const good = sa === sb || [sa, sb].sort().join() === '공기,불' || [sa, sb].sort().join() === '물,흙';
  notes.push({ k: '별자리', v: good ? `${a.sign}와 ${b.sign}는 잘 어울리는 원소(${sa}·${sb})예요.` : `${a.sign}와 ${b.sign}는 서로 다른 매력이 있어요.`, s: good ? 8 : 2 });
  const score = Math.max(42, Math.min(98, 66 + notes.reduce((t, n) => t + n.s, 0)));
  const title = score >= 88 ? '찰떡궁합이에요' : score >= 76 ? '잘 맞는 편이에요' : score >= 62 ? '서로 맞춰 가면 좋아요' : '차이를 이해하면 더 단단해져요';
  return { score, title, notes };
}

/** 주역 64괘: 아래 효부터 위로 1=양, 0=음 (문왕 순서) */
export const GUA_BITS = ('111111 000000 100010 010001 111010 010111 010000 000010 111011 110111 111000 000111 101111 111101 001000 000100 ' +
  '100110 011001 110000 000011 100101 101001 000001 100000 100111 111001 100001 011110 010010 101101 001110 011100 ' +
  '001111 111100 000101 101000 101011 110101 001010 010100 110001 100011 111110 011111 000110 011000 010110 011010 ' +
  '101110 011101 100100 001001 001011 110100 101100 001101 011011 110110 010011 110010 110011 001100 101010 010101').split(' ');
/** 동전 세 개 던지기 6번 → 본괘·변괘 (6=노음, 7=소양, 8=소음, 9=노양) */
export function castGua(lines: number[]) {
  const bits = lines.map((v) => (v === 7 || v === 9 ? '1' : '0')).join('');
  const chg = lines.map((v) => (v === 6 ? '1' : v === 9 ? '0' : v === 7 ? '1' : '0')).join('');
  const no = GUA_BITS.indexOf(bits) + 1, cno = GUA_BITS.indexOf(chg) + 1;
  return { no, name: GUA[no - 1]![0], theme: GUA[no - 1]![1], moving: lines.map((v, i) => (v === 6 || v === 9 ? i + 1 : 0)).filter(Boolean),
    changed: cno !== no ? { no: cno, name: GUA[cno - 1]![0], theme: GUA[cno - 1]![1] } : null };
}
