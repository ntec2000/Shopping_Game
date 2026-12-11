/**
 * 오늘의 운세 계산 (기기 안에서만, 생년월일은 서버로 보내지 않는다).
 * 띠·별자리·일주(60갑자)·오행은 달력 계산이고, 풀이 문장은 모두 직접 쓴 것이다(재미로 보는 운세).
 * 일진: 율리우스 적일(JDN) + 49 를 60으로 나눈 나머지 (2000-01-01 = 무오일).
 */
export type El = '목' | '화' | '토' | '금' | '수';
export const STEMS = ['갑', '을', '병', '정', '무', '기', '경', '신', '임', '계'];
export const BRANCHES = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];
export const ANIMALS = ['쥐', '소', '호랑이', '토끼', '용', '뱀', '말', '양', '원숭이', '닭', '개', '돼지'];
export const STEM_EL: El[] = ['목', '목', '화', '화', '토', '토', '금', '금', '수', '수'];
export const GEN: Record<El, El> = { 목: '화', 화: '토', 토: '금', 금: '수', 수: '목' }; // 생: 앞이 뒤를 돕는다
export const CTRL: Record<El, El> = { 목: '토', 토: '수', 수: '화', 화: '금', 금: '목' }; // 극: 앞이 뒤를 누른다
export const EL_INFO: Record<El, { name: string; word: string; color: string; taste: string }> = {
  목: { name: '나무', word: '자라나는 힘', color: '초록', taste: '신맛' },
  화: { name: '불', word: '타오르는 열정', color: '빨강', taste: '쓴맛' },
  토: { name: '흙', word: '든든한 안정', color: '노랑', taste: '단맛' },
  금: { name: '쇠', word: '단단한 결단', color: '하양', taste: '매운맛' },
  수: { name: '물', word: '유연한 지혜', color: '검정·남색', taste: '짠맛' },
};

export function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
function jdn(y: number, m: number, d: number) {
  const a = Math.floor((14 - m) / 12), yy = y + 4800 - a, mm = m + 12 * a - 3;
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
}
export function dayPillar(y: number, m: number, d: number) {
  const i = (jdn(y, m, d) + 49) % 60;
  return { name: `${STEMS[i % 10]}${BRANCHES[i % 12]}`, el: STEM_EL[i % 10]!, index: i };
}
/** 띠는 입춘(대략 2월 4일)을 기준으로 바뀐다 */
export function zodiacYear(y: number, m: number, d: number) {
  const yy = m < 2 || (m === 2 && d < 4) ? y - 1 : y;
  const i = (((yy - 4) % 60) + 60) % 60;
  return { name: `${STEMS[i % 10]}${BRANCHES[i % 12]}년`, animal: ANIMALS[i % 12]!, el: STEM_EL[i % 10]! };
}

export const SIGNS: [string, number, number, string][] = [ // 이름, 끝나는 월, 끝나는 일, 한 줄
  ['염소자리', 1, 19, '차근차근 쌓은 것이 빛을 봐요. 오늘은 계획표가 든든한 친구예요.'],
  ['물병자리', 2, 18, '엉뚱한 아이디어가 정답일 수 있어요. 떠오른 생각은 메모해 두세요.'],
  ['물고기자리', 3, 20, '마음이 말랑해지는 날. 좋아하는 음악 한 곡이 기분을 살려 줘요.'],
  ['양자리', 4, 19, '먼저 움직이는 사람이 기회를 잡아요. 미루던 연락을 해 보세요.'],
  ['황소자리', 5, 20, '맛있는 것과 편안한 자리가 행운을 불러요. 서두르지 않아도 괜찮아요.'],
  ['쌍둥이자리', 6, 21, '대화 속에 힌트가 있어요. 가볍게 던진 질문이 길을 열어요.'],
  ['게자리', 7, 22, '가까운 사람을 챙기면 그 마음이 두 배로 돌아와요.'],
  ['사자자리', 8, 22, '오늘은 주인공이 되어도 좋아요. 칭찬을 아끼지 마세요.'],
  ['처녀자리', 9, 22, '작은 정리가 큰 여유를 만들어요. 지갑과 책상부터 정돈해 보세요.'],
  ['천칭자리', 10, 23, '균형이 중요한 날. 고민될 땐 두 가지를 모두 적어 비교해 보세요.'],
  ['전갈자리', 11, 22, '집중력이 높아요. 한 가지에 깊이 몰두하면 성과가 나요.'],
  ['사수자리', 12, 21, '새로운 장소가 기운을 북돋아요. 안 가 본 길로 걸어 보세요.'],
];
export function starSign(m: number, d: number) {
  for (const s of SIGNS) if (m < s[1] || (m === s[1] && d <= s[2])) return { name: s[0], line: s[3] };
  return { name: SIGNS[0]![0], line: SIGNS[0]![3] };
}

// 주역 64괘 (이름은 전통 명칭, 풀이 낱말은 직접 줄여 쓴 것). 조심이 필요한 괘 번호는 CAREFUL
export const GUA: [string, string][] = [
  ['중천건', '굳센 시작'], ['중지곤', '너그럽게 받아들임'], ['수뢰둔', '어려운 첫걸음'], ['산수몽', '배우는 때'], ['수천수', '때를 기다림'], ['천수송', '다툼을 피함'],
  ['지수사', '사람을 이끎'], ['수지비', '서로 돕기'], ['풍천소축', '조금씩 모으기'], ['천택리', '조심스러운 걸음'], ['지천태', '막힘없이 통함'], ['천지비', '잠시 막힘'],
  ['천화동인', '뜻을 같이함'], ['화천대유', '크게 얻음'], ['지산겸', '겸손이 힘'], ['뇌지예', '즐겁게 준비'], ['택뢰수', '흐름을 따름'], ['산풍고', '바로잡기'],
  ['지택림', '다가가기'], ['풍지관', '살펴보기'], ['화뢰서합', '매듭짓기'], ['산화비', '보기 좋게 꾸밈'], ['산지박', '덜어내고 정리'], ['지뢰복', '다시 돌아옴'],
  ['천뢰무망', '꾸밈없는 마음'], ['산천대축', '크게 쌓음'], ['산뢰이', '몸과 마음 기르기'], ['택풍대과', '지나침 조심'], ['중수감', '거듭된 고비'], ['중화리', '밝게 빛남'],
  ['택산함', '마음이 통함'], ['뇌풍항', '꾸준함'], ['천산돈', '한 걸음 물러섬'], ['뇌천대장', '힘이 넘침'], ['화지진', '앞으로 나아감'], ['지화명이', '빛을 감춤'],
  ['풍화가인', '집안의 화목'], ['화택규', '생각이 엇갈림'], ['수산건', '막힌 길 앞 멈춤'], ['뇌수해', '풀려나감'], ['산택손', '덜어서 얻음'], ['풍뢰익', '더해서 넉넉함'],
  ['택천쾌', '과감한 결단'], ['천풍구', '뜻밖의 만남'], ['택지췌', '사람이 모임'], ['지풍승', '차츰 오름'], ['택수곤', '잠시 곤궁함'], ['수풍정', '마르지 않는 샘'],
  ['택화혁', '새롭게 바꿈'], ['화풍정', '새 틀을 세움'], ['중뢰진', '놀라도 침착하게'], ['중산간', '멈출 때를 앎'], ['풍산점', '차근차근'], ['뇌택귀매', '순서를 지킴'],
  ['뇌화풍', '풍성함'], ['화산려', '낯선 곳의 나그네'], ['중풍손', '부드럽게 스며듦'], ['중택태', '함께 기뻐함'], ['풍수환', '흩어진 것을 모음'], ['수택절', '알맞게 절제'],
  ['풍택중부', '믿음이 통함'], ['뇌산소과', '작은 일에 정성'], ['수화기제', '이미 이룸, 마무리 점검'], ['화수미제', '아직 남은 한 걸음'],
];
export const CAREFUL = new Set([3, 6, 12, 23, 28, 29, 36, 38, 39, 47, 54, 59]);

export const MONTH_LINES = [ // 이달의 한 줄 (토정비결처럼 짧게, 직접 쓴 문장)
  '동쪽에서 반가운 소식이 오니 문을 활짝 열어 두라.', '작은 샘이 모여 강이 되니 꾸준함이 재물이 된다.', '구름이 걷히면 달이 밝으니 기다림 끝에 웃는다.',
  '좋은 벗이 곁에 있으니 함께 가면 길이 넓어진다.', '서두르면 넘어지고 천천히 가면 멀리 간다.', '손에 쥔 것을 아끼면 새는 곳이 막힌다.',
  '봄바람에 꽃이 피듯 새 일이 순하게 열린다.', '입은 무겁게, 귀는 가볍게 하면 다툼이 없다.', '집안이 편하면 바깥일도 술술 풀린다.',
  '높은 산도 한 걸음씩 오르면 정상에 닿는다.', '옛 인연이 다시 찾아와 도움을 주리라.', '마음을 비우니 오히려 채워지는 달이다.',
];

const RELATION = {
  same: { title: '비슷한 기운이 만나 힘이 붙는 날', tone: 1 },
  helped: { title: '도움의 손길이 들어오는 날', tone: 2 },
  giving: { title: '내 것을 나누면 더 크게 돌아오는 날', tone: 0 },
  winning: { title: '노력한 만큼 손에 쥐는 날', tone: 1 },
  pressed: { title: '천천히, 조심스럽게 가면 좋은 날', tone: -1 },
} as const;

export interface Birth { y: number; m: number; d: number }
export interface Food { name: string; type: string }
const FOODS: Record<El, Food[]> = {
  목: [{ name: '나물 비빔밥', type: '한식당' }, { name: '쌈밥 정식', type: '한식당' }, { name: '제철 과일', type: '과일가게' }, { name: '샐러드', type: '디저트 카페' }],
  화: [{ name: '김치찌개', type: '한식당' }, { name: '떡볶이', type: '분식집' }, { name: '양념치킨', type: '치킨집' }, { name: '따뜻한 커피', type: '커피숍' }],
  토: [{ name: '된장찌개', type: '한식당' }, { name: '단호박죽', type: '반찬가게' }, { name: '꿀떡', type: '떡집' }, { name: '카스텔라', type: '베이커리' }],
  금: [{ name: '닭백숙', type: '정육점' }, { name: '두부 요리', type: '반찬가게' }, { name: '칼국수', type: '한식당' }, { name: '짬뽕', type: '중식당' }],
  수: [{ name: '해물탕', type: '수산물' }, { name: '미역국', type: '한식당' }, { name: '짜장면', type: '중식당' }, { name: '김밥', type: '분식집' }],
};

/** 생일 없이 볼 수 있는 오늘의 공통 운세 (오늘 일진 기준) */
export function todayCommon(now: Date) {
  const [y, m, d] = kstYmd(now);
  const p = dayPillar(y, m, d), info = EL_INFO[p.el];
  return { pillar: p.name, el: p.el, line: `오늘은 ${p.name}일, ${info.name}(${p.el})의 기운이 도는 날이에요. ${info.word}을 살리면 하루가 가벼워져요.` };
}
export function kstYmd(now: Date): [number, number, number] {
  const k = new Date(now.getTime() + 9 * 3600_000);
  return [k.getUTCFullYear(), k.getUTCMonth() + 1, k.getUTCDate()];
}

export function personal(b: Birth, now: Date) {
  const [ty, tm, td] = kstYmd(now);
  const me = dayPillar(b.y, b.m, b.d), today = dayPillar(ty, tm, td);
  const rel: keyof typeof RELATION = me.el === today.el ? 'same' : GEN[today.el] === me.el ? 'helped' : GEN[me.el] === today.el ? 'giving' : CTRL[me.el] === today.el ? 'winning' : 'pressed';
  const seed = `${b.y}-${b.m}-${b.d}:${ty}-${tm}-${td}`;
  const tone = RELATION[rel].tone;
  const score = (k: string) => Math.max(1, Math.min(5, 2 + (fnv(`${k}:${seed}`) % 3) + (tone > 0 ? 1 : tone < 0 ? -1 : 0)));
  const areas = [{ k: '재물', v: score('money') }, { k: '건강', v: score('health') }, { k: '사람', v: score('people') }, { k: '일·공부', v: score('work') }];
  const gi = fnv(`gua:${seed}`) % 64, gua = GUA[gi]!;
  // 오늘 채우면 좋은 기운: 눌리는 날엔 나를 돕는 기운, 그 밖엔 오늘 기운을 이어 주는 기운
  const need: El = rel === 'pressed' || rel === 'giving' ? (Object.keys(GEN) as El[]).find((e) => GEN[e] === me.el)! : GEN[today.el] === me.el ? today.el : me.el;
  const foods = [...FOODS[need]].sort((a, c) => fnv(a.name + seed) - fnv(c.name + seed)).slice(0, 3);
  return {
    zodiac: zodiacYear(b.y, b.m, b.d), sign: starSign(b.m, b.d), me, today, relation: RELATION[rel], areas,
    gua: { no: gi + 1, name: gua[0], theme: gua[1], careful: CAREFUL.has(gi + 1) },
    month: MONTH_LINES[fnv(`${b.y}${b.m}:${ty}-${tm}`) % 12]!,
    lucky: { color: EL_INFO[need].color, number: (fnv(`n:${seed}`) % 9) + 1 },
    need, needInfo: EL_INFO[need], foods,
  };
}
