/** 꿈 카드: 꿈에 나온 것을 골라 카드로 푼다. 풀이는 널리 알려진 옛 해몽을 바탕으로 직접 쓴 짧은 문장이고, 모두 기기 안에서만 계산한다 */
export type Tone = 'good' | 'calm' | 'care';
export const KINDS = [['life', '동물'], ['nature', '자연'], ['thing', '물건'], ['body', '몸과 상황']] as const;
export type Kind = (typeof KINDS)[number][0];
/** 고를 수 있는 가장 많은 수 */
export const MAX = 3;
/** 이름, 묶음, 기운, 글에서 찾을 말(~가 붙으면 낱말 가운데서도), 풀이. 그림은 public/dream/<id>.svg */
type Row = readonly [id: string, name: string, kind: Kind, tone: Tone, words: string, line: string];
const ROWS: readonly Row[] = [
  ['pig', '돼지', 'life', 'good', '~돼지', '옛사람들은 돼지를 복이 찾아오는 손님으로 여겼어요.'],
  ['snake', '뱀', 'life', 'calm', '~뱀|~구렁이|독사', '허물을 벗는 뱀처럼 새로워지고 싶은 마음을 뜻해요.'],
  ['dragon', '용', 'life', 'good', '용이|용을|용과|용 |청룡|황룡|드래곤', '품은 뜻이 크다는 신호예요. 하고 싶던 일을 적어 보세요.'],
  ['dog', '강아지', 'life', 'good', '개가|개를|개와|개한테|~강아지|멍멍이', '믿을 수 있는 친구를 뜻해요. 먼저 안부를 전해 보세요.'],
  ['cat', '고양이', 'life', 'calm', '~고양이|야옹이', '혼자만의 시간이 필요하다는 뜻으로 봐요.'],
  ['tiger', '호랑이', 'life', 'good', '~호랑이|범이|백호', '용기와 든든한 도움을 뜻해요. 어깨를 펴도 좋아요.'],
  ['fish', '물고기', 'life', 'good', '~물고기|잉어|~붕어|낚시', '애쓴 일이 손에 잡히는 모습이에요. 조금만 더 이어 가세요.'],
  ['bird', '날아온 새', 'life', 'good', '새가|새를|새들|까치|비둘기|참새|독수리', '기다리던 소식이 날아오는 모습으로 풀어요.'],
  ['butterfly', '나비', 'life', 'good', '나비', '가벼운 변화와 설렘을 뜻해요.'],
  ['water', '깊은 물', 'nature', 'calm', '물이|물에|물을|물속|~바다|강물|강가|파도|홍수|호수', '물은 마음의 깊이예요. 맑은 물이면 개운함, 흐린 물이면 생각이 많다는 뜻으로 봐요.'],
  ['fire', '타는 불', 'nature', 'good', '불이|불을|불에|불길|불꽃|화재|모닥불', '열정이 타오르는 모습이에요. 옛 풀이에서도 좋은 기운으로 봤어요.'],
  ['rain', '내리는 비', 'nature', 'calm', '비가|비를|비에|비 오|소나기|장마|폭우', '묵은 감정을 씻어 내는 시간이에요.'],
  ['snow', '하얀 눈', 'nature', 'calm', '눈이 오|눈이 내|눈이 쌓|눈밭|눈사람|함박눈|흰 눈|하얀 눈', '하얀 눈처럼 새로 시작하고 싶은 마음을 뜻해요.'],
  ['sun', '떠오르는 해', 'nature', 'good', '해가|해를|태양|햇빛|햇살|일출|해돋이', '밝은 앞날을 뜻하는 대표적인 꿈이에요.'],
  ['moon', '둥근 달', 'nature', 'good', '달이|달을|보름달|초승달|달빛', '바라던 일이 천천히 차오르는 모습이에요.'],
  ['star', '빛나는 별', 'nature', 'good', '별이|별을|별똥별|별빛|은하수', '작은 바람 하나를 품고 있다는 뜻이에요.'],
  ['mountain', '높은 산', 'nature', 'calm', '산을|산에|산이|산길|산꼭대기|등산|절벽', '넘고 싶은 목표를 뜻해요. 한 걸음씩 나누어 가 보세요.'],
  ['tree', '큰 나무', 'nature', 'good', '~나무|나뭇가지|~숲', '뿌리를 내리고 자라는 모습이에요. 꾸준함이 힘이 돼요.'],
  ['flower', '핀 꽃', 'nature', 'good', '~꽃', '기쁜 일을 나누고 싶은 마음을 뜻해요.'],
  ['money', '돈 꾸러미', 'thing', 'calm', '돈이|돈을|돈다발|지폐|동전|지갑', '돈은 자신감과 걱정을 함께 보여 줘요. 요즘 무엇을 아끼는지 떠올려 보세요.'],
  ['key', '열쇠', 'thing', 'good', '열쇠|자물쇠|비밀번호', '막힌 일의 실마리를 찾는 모습이에요.'],
  ['ring', '반지', 'thing', 'good', '반지|목걸이|보석', '소중한 약속을 뜻해요.'],
  ['house', '우리 집', 'thing', 'calm', '집에|집이|집을|집안|방에|이사', '집은 나 자신이에요. 방의 모습이 요즘 내 마음과 닮았어요.'],
  ['door', '닫힌 문', 'thing', 'calm', '문이|문을|문 앞|대문|현관|창문', '새로운 선택 앞에 서 있다는 뜻이에요.'],
  ['car', '자동차', 'thing', 'calm', '~자동차|차를 타|차를 몰|차가 |운전|버스|택시|트럭', '내 삶의 속도를 뜻해요. 너무 빠르다면 잠깐 쉬어 가세요.'],
  ['shoe', '신발', 'thing', 'calm', '~신발|구두|운동화|맨발', '앞으로 걸어갈 길을 뜻해요. 잃어버렸다면 준비할 것이 있다는 뜻으로 봐요.'],
  ['food', '음식', 'thing', 'calm', '음식|밥을|먹는|먹었|먹고|과일|떡|국수|라면', '채우고 싶은 것이 있다는 뜻이에요. 맛있는 한 끼로 나를 챙겨 주세요.'],
  ['gift', '선물', 'thing', 'good', '선물|상자를|택배', '고마운 마음이 오가는 모습이에요.'],
  ['tooth', '빠진 이', 'body', 'care', '이가 빠|이가 흔들|이빨|치아|앞니|어금니', '걱정이나 변화를 앞둔 마음을 보여 주는 흔한 꿈이에요.'],
  ['hair', '머리카락', 'body', 'calm', '머리카락|머리를 자|머리를 잘|머리를 감|미용실|삭발', '달라지고 싶은 마음을 뜻해요.'],
  ['fly', '하늘을 날기', 'body', 'good', '날아|날았|날고|날다|하늘을 나|비행기', '답답함에서 벗어나 자유로워지고 싶은 마음이에요.'],
  ['fall', '떨어지기', 'body', 'care', '떨어지|떨어졌|떨어져|추락|굴러', '긴장이 쌓였다는 신호로 봐요. 오늘은 할 일을 하나 덜어 내세요.'],
  ['chase', '쫓기기', 'body', 'care', '쫓기|쫓겨|쫓아|도망|추격', '미뤄 둔 일이 마음에 걸린다는 뜻이에요. 가장 작은 것부터 해 보세요.'],
  ['lost', '길 잃기', 'body', 'care', '길을 잃|길을 못|길을 헤|헤매|헤맸|미로', '고민 중인 선택이 있다는 뜻이에요. 천천히 골라도 괜찮아요.'],
  ['exam', '시험', 'body', 'care', '시험|수능|지각|발표|면접', '잘하고 싶은 마음이 큰 꿈이에요. 이미 충분히 준비했을지도 몰라요.'],
  ['ghost', '귀신', 'body', 'care', '귀신|유령|괴물|좀비|가위에 눌|가위눌', '낯선 일에 대한 두려움을 뜻해요. 이름을 붙이면 작아져요.'],
];
export interface Symbol { id: string; name: string; kind: Kind; tone: Tone; line: string; find: RegExp }
/** 짧은 말은 낱말 첫머리에서만 찾는다: '건물이'의 '물이'는 물이 아니다 */
export const SYMBOLS: readonly Symbol[] = ROWS.map(([id, name, kind, tone, words, line]) => ({ id, name, kind, tone, line, find: new RegExp(words.split('|').map((w) => w[0] === '~' ? w.slice(1) : `(?<![가-힣])${w}`).join('|')) }));

/** 적은 꿈에서 카드를 찾는다. 글에 먼저 나온 순서로 세 장까지 */
export function findSymbols(text: string): Symbol[] {
  return SYMBOLS.map((s) => ({ s, at: ` ${text} `.search(s.find) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at).slice(0, MAX).map((x) => x.s);
}
/** 꿈이 기억나지 않을 때 겹치지 않게 뽑는다. rnd(n)은 0 이상 n 미만 */
export function drawSymbols(rnd: (n: number) => number, n = MAX): Symbol[] {
  const left = [...SYMBOLS], out: Symbol[] = [];
  while (out.length < n && left.length) out.push(...left.splice(rnd(left.length), 1));
  return out;
}

export const MOODS = [['joy', '기뻤어요', '좋았던 느낌을 한 줄로 적어 두면 하루가 가벼워져요.'], ['fear', '무서웠어요', '꿈은 지나갔어요. 물 한 잔 마시고 숨을 천천히 쉬어 보세요.'],
  ['sad', '슬펐어요', '마음이 쓰이는 사람이 있다면 짧게 안부를 전해 보세요.'], ['odd', '이상했어요', '이상한 꿈일수록 이야깃거리가 돼요. 친구에게 들려주세요.']] as const;
export type Mood = (typeof MOODS)[number][0];
export const tipOf = (m: Mood) => MOODS.find((x) => x[0] === m)![2];
/** 고른 카드의 기운을 모아 한 줄 제목을 정한다. 조심할 카드가 절반을 넘을 때만 쉬어 가라고 한다 */
export function titleOf(list: readonly Symbol[]): string {
  const n = (t: Tone) => list.filter((s) => s.tone === t).length;
  if (n('care') * 2 > list.length) return '한 박자 쉬어 가는 꿈';
  if (n('good') * 2 > list.length) return '기분 좋게 시작하는 꿈';
  return '내 마음을 들여다보는 꿈';
}
