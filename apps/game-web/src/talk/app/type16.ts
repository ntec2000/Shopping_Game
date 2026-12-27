/** 16가지 성격 유형(MBTI식) 재미 테스트. 질문·풀이·그림은 직접 만들었다. 계산은 기기 안에서만 한다 */
export const AXES = ['EI', 'SN', 'TF', 'JP'] as const;
export const FN = ['Se', 'Si', 'Ne', 'Ni', 'Te', 'Ti', 'Fe', 'Fi'] as const;
export type Fn = typeof FN[number];
export const FN_NAME: Record<Fn, string> = { Se: '지금을 느끼는 감각', Si: '겪은 일을 떠올리는 감각', Ne: '이리저리 뻗는 상상', Ni: '한 줄로 꿰는 직감', Te: '밖을 정리하는 생각', Ti: '속으로 따지는 생각', Fe: '함께 맞추는 마음', Fi: '나를 지키는 마음' };
export interface Ask { ax: 0 | 1 | 2 | 3; q: string; a: string; b: string; /** a, b를 골랐을 때 드러나는 인지기능 */ fa?: Fn; fb?: Fn }
export const ASKS: readonly Ask[] = [
  { ax: 0, q: '긴 한 주가 끝난 금요일 저녁이에요.', a: '사람들을 만나야 힘이 나요', b: '혼자 조용히 쉬어야 힘이 나요' },
  { ax: 0, q: '처음 보는 사람이 많은 모임에 왔어요.', a: '먼저 말을 걸고 다녀요', b: '누가 말을 걸 때까지 둘러봐요' },
  { ax: 0, q: '풀리지 않는 고민이 생겼어요.', a: '누구에게든 말하면서 정리해요', b: '혼자 충분히 생각한 뒤 말해요' },
  { ax: 0, q: '단체 대화방에 글이 쏟아져요.', a: '바로 끼어들어 같이 떠들어요', b: '쭉 읽고 필요한 말만 해요' },
  { ax: 0, q: '약속이 갑자기 취소됐어요.', a: '다른 사람에게 연락해 봐요', b: '속으로 조금 반가워요' },
  { ax: 0, q: '친구를 사귀는 방식은요?', a: '넓게 두루 알고 지내요', b: '적은 사람과 깊이 지내요' },
  { ax: 1, q: '처음 가는 식당에서 메뉴를 골라요.', a: '먹어 본 것 중에 골라요', b: '이름이 낯선 새 메뉴를 골라요', fa: 'Si', fb: 'Ne' },
  { ax: 1, q: '친구가 여행 이야기를 해 달래요.', a: '본 것과 먹은 것을 차례로 말해요', b: '여행에서 든 생각과 뜻을 말해요', fa: 'Se', fb: 'Ni' },
  { ax: 1, q: '새로 산 물건을 조립해요.', a: '설명서 순서대로 따라 해요', b: '이것저것 끼워 보며 알아내요', fa: 'Si', fb: 'Ne' },
  { ax: 1, q: '동네를 걸을 때 나는요?', a: '가게 간판과 냄새가 눈에 들어와요', b: '딴생각을 하다 지나칠 때가 많아요', fa: 'Se', fb: 'Ni' },
  { ax: 1, q: '새로운 일을 맡았어요.', a: '전에 어떻게 했는지부터 찾아요', b: '나중에 어떻게 될지부터 그려 봐요', fa: 'Si', fb: 'Ni' },
  { ax: 1, q: '더 재미있는 이야기는요?', a: '지금 실제로 있는 일', b: '만약에 이랬다면 하는 일', fa: 'Se', fb: 'Ne' },
  { ax: 2, q: '친구가 일하다 실수했다고 털어놔요.', a: '어떻게 고칠지 함께 찾아요', b: '많이 속상했겠다고 먼저 말해요', fa: 'Te', fb: 'Fe' },
  { ax: 2, q: '서로 의견이 부딪쳤어요.', a: '앞뒤가 맞는지 따져 봐요', b: '마음이 상하지 않게 맞춰요', fa: 'Ti', fb: 'Fe' },
  { ax: 2, q: '물건을 하나 사려고 해요.', a: '값과 성능을 비교해 골라요', b: '왠지 마음이 가는 것을 골라요', fa: 'Te', fb: 'Fi' },
  { ax: 2, q: '더 듣고 싶은 칭찬은요?', a: '정확하게 잘 봤다는 말', b: '진심이 느껴진다는 말', fa: 'Ti', fb: 'Fi' },
  { ax: 2, q: '여럿이 일을 나눠야 해요.', a: '잘하는 사람에게 맡겨요', b: '모두 괜찮은지 먼저 물어요', fa: 'Te', fb: 'Fe' },
  { ax: 2, q: '결정이 어려울 때 믿는 것은요?', a: '내가 세운 기준과 이유', b: '옳다고 느끼는 내 마음', fa: 'Ti', fb: 'Fi' },
  { ax: 3, q: '여행을 떠나기 전날이에요.', a: '날마다 할 일을 정해 뒀어요', b: '가서 마음 가는 대로 할 거예요' },
  { ax: 3, q: '할 일을 일주일 뒤까지 내야 해요.', a: '미리 나눠서 끝내요', b: '날짜가 가까워야 힘이 나요' },
  { ax: 3, q: '쉬는 날 아침이에요.', a: '오늘 할 일을 적어 봐요', b: '일어나서 그때 생각해요' },
  { ax: 3, q: '계획이 갑자기 바뀌었어요.', a: '새 계획을 세워야 마음이 놓여요', b: '그것도 재미있겠다고 생각해요' },
  { ax: 3, q: '내 가방 속은요?', a: '물건마다 자리가 있어요', b: '어디 있는지는 나만 알아요' },
  { ax: 3, q: '고를 것이 많을 때는요?', a: '빨리 정하고 다음으로 가요', b: '끝까지 열어 두고 살펴봐요' },
];
/** 이름, 한 줄 풀이, 이 사람과 대화할 때 */
export const TYPES = {
  INTJ: ['골목 지도를 그리는 사람', '멀리 보고 길을 먼저 그려 둬요. 빈틈을 잘 찾고, 정한 일은 조용히 끝까지 해요.', '이유와 목표를 먼저 말해 주면 금방 통해요.'],
  INTP: ['라디오를 고치는 연구가', '왜 그런지 알 때까지 뜯어봐요. 엉뚱한 질문에서 좋은 답을 찾아내요.', '답을 재촉하지 말고 생각할 틈을 주세요.'],
  ENTJ: ['시장을 이끄는 번영회장', '할 일이 보이면 사람을 모으고 앞장서요. 큰 그림과 차례를 함께 챙겨요.', '돌려 말하지 말고 핵심부터 이야기해 보세요.'],
  ENTP: ['새 메뉴를 만드는 요리사', '남들이 안 해 본 것을 해 볼 때 눈이 반짝여요. 말씨름도 놀이처럼 즐겨요.', '반대 의견도 재미있게 받아 주면 신나게 이야기해요.'],
  INFJ: ['등불을 든 상담지기', '말하지 않은 마음까지 알아차려요. 조용하지만 옳다고 믿는 일에는 단단해요.', '짧은 안부보다 진짜 고민을 나눌 때 가까워져요.'],
  INFP: ['다락방의 시인', '마음속에 넓은 세상이 있어요. 작은 것에서 뜻을 찾고, 나다운 길을 가요.', '고치라고 하기 전에 마음을 먼저 물어봐 주세요.'],
  ENFJ: ['동네 합창단 지휘자', '사람마다 잘하는 것을 찾아 주고 함께 가게 해요. 응원을 참 잘해요.', '고맙다는 말을 또렷하게 해 주면 큰 힘이 돼요.'],
  ENFP: ['축제를 여는 기획자', '새로운 사람과 일에 금방 마음이 열려요. 주변을 밝게 만드는 힘이 있어요.', '떠오른 생각을 바로 자르지 말고 같이 부풀려 보세요.'],
  ISTJ: ['장부를 챙기는 총무', '맡은 일은 틀림없이 해내요. 약속과 차례를 지키며 믿음을 쌓아요.', '날짜와 할 일을 분명하게 말해 주면 편안해해요.'],
  ISFJ: ['반찬을 나누는 이웃', '누가 무엇을 좋아하는지 기억해요. 티 내지 않고 곁을 챙겨요.', '괜찮다고 해도 한 번 더 물어봐 주세요.'],
  ESTJ: ['아침을 여는 가게 사장', '해야 할 일을 바로 정리하고 움직여요. 규칙과 책임을 소중히 여겨요.', '약속을 바꿀 때는 미리, 이유와 함께 알려 주세요.'],
  ESFJ: ['잔치를 여는 통장', '모두가 즐거운지 살피고 자리를 따뜻하게 만들어요. 소식도 제일 빨라요.', '작은 도움에도 바로 반응해 주면 좋아해요.'],
  ISTP: ['자전거를 고치는 손', '말보다 손이 먼저 답을 찾아요. 급한 일이 생겨도 차분하게 풀어요.', '길게 설명하기보다 함께 해 보자고 해 보세요.'],
  ISFP: ['꽃집의 화가', '예쁜 것과 편안한 순간을 잘 알아봐요. 조용히 자기 색을 지켜요.', '하고 싶은 것을 고를 자유를 주면 마음을 열어요.'],
  ESTP: ['번개처럼 달리는 배달 달인', '몸으로 부딪치며 배워요. 눈앞의 기회를 놓치지 않아요.', '바로 해 볼 수 있는 이야기를 꺼내 보세요.'],
  ESFP: ['시장 무대의 가수', '지금 이 순간을 함께 즐기게 해요. 처음 본 사람도 금방 친구가 돼요.', '크게 웃고 반응해 주면 더 많이 보여 줘요.'],
} as const satisfies Record<string, readonly [string, string, string]>;
export type T16 = keyof typeof TYPES;
export const isT16 = (v: unknown): v is T16 => typeof v === 'string' && Object.hasOwn(TYPES, v);
export const T16S = Object.keys(TYPES) as T16[];

/** 대답: -2 꼭 a, -1 조금 a, 1 조금 b, 2 꼭 b */
export type Pick = -2 | -1 | 1 | 2;
export type Said = readonly (readonly [number, Pick])[]; // [질문 번호, 대답]
const GRID = Array.from({ length: 41 }, (_, i) => (i - 20) / 7), LEAST = 3, SURE = .9;
/** 한 축의 어림: 뒤쪽 글자일 가능성(p)과 평균 위치(m). 대답마다 가능성을 고쳐 간다(적응형 검사와 같은 방식, 문항 값은 실제 응답으로 맞춘 것이 아니다) */
export function axisOf(said: Said, ax: number) {
  let n = 0; const w = GRID.map((x) => Math.exp(-x * x / 2));
  for (const [i, v] of said) if (ASKS[i]?.ax === ax) { n++; const k = Math.abs(v) === 2 ? 2 : .9, s = Math.sign(v); GRID.forEach((x, j) => { w[j]! *= 1 / (1 + Math.exp(-k * s * x)); }); }
  const sum = w.reduce((a, b) => a + b, 0), mid = GRID.length >> 1;
  return { n, p: (w.slice(mid + 1).reduce((a, b) => a + b, 0) + w[mid]! / 2) / sum, m: GRID.reduce((a, x, j) => a + x * w[j]!, 0) / sum };
}
/** 다음 질문. 축마다 세 개는 묻고, 그다음은 가장 헷갈리는 축만 더 묻는다. 끝났으면 -1 */
export function nextAsk(said: Said, order: readonly number[]): number {
  const used = new Set(said.map((x) => x[0])), last = ASKS[said.at(-1)?.[0] ?? -1]?.ax;
  const open = AXES.map((_, ax) => ({ ax, ...axisOf(said, ax), left: order.filter((i) => ASKS[i]!.ax === ax && !used.has(i)) })).filter((x) => x.left.length && (x.n < LEAST || Math.max(x.p, 1 - x.p) < SURE));
  if (!open.length) return -1;
  const rank = (x: typeof open[number]) => (x.n < LEAST ? x.n - 10 : Math.max(x.p, 1 - x.p)) + (x.ax === last && open.length > 1 ? .9 : 0);
  return open.sort((a, b) => rank(a) - rank(b))[0]!.left[0]!;
}
export const shuffled = (rnd: () => number = Math.random) => { const a = ASKS.map((_, i) => i); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
/** 유형마다 앞서는 인지기능 여덟 개 차례 */
export function stackOf(t: T16): Fn[] {
  const [e, s, f, j] = [...t] as [string, 'S' | 'N', 'T' | 'F', string], other = { S: 'N', N: 'S', T: 'F', F: 'T' } as const, out = e === 'E';
  const per = `${s}${j === 'J' ? 'i' : 'e'}` as Fn, jud = `${f}${j === 'J' ? 'e' : 'i'}` as Fn, lead = (j === 'J') === out ? jud : per, aux = lead === jud ? per : jud;
  const turn = (x: Fn, swap = true) => `${swap ? other[x[0] as 'S'] : x[0]}${x[1] === 'e' ? 'i' : 'e'}` as Fn, four = [lead, aux, turn(aux), turn(lead)];
  return [...four, ...four.map((x) => turn(x, false))];
}
export interface Result { t: T16; at: number; /** 축마다 뒤쪽 글자 쪽으로 기운 정도 0~100 */ ax: number[]; fn: Record<Fn, number> | null }
export function resultOf(said: Said, at: number): Result {
  const a = AXES.map((_, i) => axisOf(said, i)), t = AXES.map((x, i) => x[a[i]!.m > 0 ? 1 : 0]).join('') as T16, stack = stackOf(t), got: Partial<Record<Fn, [number, number]>> = {};
  for (const [i, v] of said) { const q = ASKS[i]!; if (!q.fa || !q.fb) continue; for (const [f, mine] of [[q.fa, v < 0], [q.fb, v > 0]] as const) { const g = got[f] ??= [0, 0]; g[1] += 2; if (mine) g[0] += Math.abs(v); } }
  const base = [1, .82, .6, .4, .5, .4, .28, .18], fn = Object.fromEntries(FN.map((f) => { const g = got[f]; return [f, Math.round(100 * (.3 * (g ? g[0] / g[1] : .5) + .7 * base[stack.indexOf(f)]!))]; })) as Record<Fn, number>;
  return { t, at, ax: a.map((x) => Math.round(Math.max(5, Math.min(95, 50 + x.m * 32)))), fn };
}
/** 저장한 결과를 읽는다. 모양이 틀리면 없는 것으로 */
export function readResult(v: unknown): Result | null {
  const o = v as Result | null; if (!o || typeof o !== 'object' || !isT16(o.t) || !Number.isFinite(o.at)) return null;
  const pct = (x: unknown): x is number => typeof x === 'number' && x >= 0 && x <= 100, ax = Array.isArray(o.ax) && o.ax.length === 4 && o.ax.every(pct) ? o.ax : [];
  return { t: o.t, at: o.at, ax, fn: o.fn && typeof o.fn === 'object' && FN.every((f) => pct(o.fn![f])) ? o.fn : null };
}
/** 공개 프로필에 켠 유형 */
export const typeOf = (extra: unknown): T16 | '' => { const t = (extra as { t16?: unknown } | null | undefined)?.t16; return isT16(t) ? t : ''; };
/** 글에 함께 적는 글쓴이 유형 */
export const TYPE_MARK = 'com.kkakkabatalk.type16';
export const sameLetters = (a: T16, b: T16) => [...a].filter((x, i) => x === b[i]).length;
