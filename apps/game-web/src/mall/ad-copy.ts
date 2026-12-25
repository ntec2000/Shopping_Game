/** 가게 광고 문구 8칸(화면 없음, 시험은 test/ad-copy.test.ts). 문장을 지어 내지 않고, 사장님이 적은 말과 사실만 순서대로 잇는다. */
import { risky } from './ad-words.ts';

export type Money = 'won' | 'free' | 'none';
export interface Copy {
  hook: string; tell: string; item: string; money: Money; price: number; was: number; wasOk: boolean;
  guide1: string; from: string; to: string; open: boolean; guide2: string; limit: string; end: string;
}
/** 칸 번호(1~8)와 까닭. word는 걸린 말 */
export interface Bad { cell: number; say: string; word?: string }
export interface Made { title: string; body: string; full: string; bad: Bad | null }

/** 본문 사이 안내. 궁금하게 만드는 낚시 문구 대신, 어디서 확인하는지만 알린다 */
export const GUIDES = ['자세한 내용은 가게에서 확인해 주세요.', '궁금한 점은 가게에 물어봐 주세요.'];
export const BODY_MAX = 80;
export const blankCopy = (from: string): Copy => ({ hook: '', tell: '', item: '', money: 'won', price: 0, was: 0, wasOk: false, guide1: GUIDES[0]!, from, to: '', open: false, guide2: GUIDES[1]!, limit: '', end: '' });

const RATE = /\d+(?:\.\d+)?\s*(?:%|퍼센트)|반값|반액/;
const BOAST = /최저가|최고|최상급|1위|일등|유일|(?:세계|국내|업계)\s*최초|완벽|무조건|보장/;
const EFFECT = /효과|효능|치료|완치|예방|면역력|해독|살\s*빠|체중\s*감량|부작용/;
const BAIT = /충격|대박|후회|마감\s*임박|마지막\s*기회|클릭/;
/** 사실인지 확인할 수 없는 말. 할인율은 손으로 적지 못하고 두 가격으로만 셈한다. 안내용이고 마지막 판단은 관리자가 한다 */
export function unproven(text: string): { say: string; word: string; rate: boolean } | null {
  const t = text.normalize('NFKC');
  for (const [re, say] of [
    [RATE, '할인율은 직접 적을 수 없어요. 3번 칸에 원래 가격을 적으면 셈해서 보여 드려요.'],
    [BOAST, '사실인지 확인할 수 없는 말이에요. 빼고 적어 주세요.'],
    [EFFECT, '효과를 확인할 수 없는 말이에요. 빼고 적어 주세요.'],
    [BAIT, '낚시처럼 보이는 말이에요. 빼고 적어 주세요.'],
  ] as const) { const m = re.exec(t); if (m) return { say, word: m[0], rate: re === RATE }; }
  return null;
}

/** 원래 가격을 확인했을 때만 할인율을 낸다. 1%보다 작거나 올랐으면 0. 부풀지 않게 소수는 버린다 */
export const offRate = (c: Pick<Copy, 'money' | 'price' | 'was' | 'wasOk'>) => c.money === 'won' && c.wasOk && c.price > 0 && c.was > c.price ? Math.floor((c.was - c.price) * 100 / c.was) : 0;

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;
const day = (d: string, year: boolean) => { const [y, m, n] = d.split('-').map(Number); return `${year ? `${y}년 ` : ''}${m}월 ${n}일`; };
const span = (c: Copy) => { const y = !c.open && c.from.slice(0, 4) !== c.to.slice(0, 4); return c.open ? `${day(c.from, false)}부터` : c.from === c.to ? `${day(c.from, false)} 하루` : `${day(c.from, false)}~${day(c.to, y)}`; };

/** 8칸을 띠 광고 두 줄과 전체 글로 잇는다. lastDay는 광고가 나가는 마지막 날 */
export function makeCopy(raw: Copy, lastDay: string): Made {
  const c: Copy = { ...raw }; for (const k of ['hook', 'tell', 'item', 'limit', 'end'] as const) c[k] = raw[k].replace(/\s+/g, ' ').trim();
  const off = offRate(c), cost = c.money === 'free' ? '무료' : c.money === 'won' && c.price > 0 ? won(c.price) : '';
  const goods = [c.item, cost].filter(Boolean).join(' '), when = c.from && (c.open || c.to) ? span(c) : '';
  const body = [goods && off ? `${goods} (${off}% 할인)` : goods, when, c.limit].filter(Boolean).join(' · ');
  const full = ['[광고]', c.hook, c.tell, goods && off ? `${goods} (원래 ${won(c.was)}, ${off}% 할인)` : goods, c.guide1, when && `기간: ${when}`, c.guide2, c.limit && `조건: ${c.limit}`, c.end].filter(Boolean).join('\n');
  return { title: c.hook, body, full, bad: check(c, body, lastDay) };
}

function check(c: Copy, body: string, lastDay: string): Bad | null {
  const texts: [number, string][] = [[1, c.hook], [2, c.tell], [3, c.item], [7, c.limit], [8, c.end]];
  if (!c.hook) return { cell: 1, say: '첫 줄을 적어 주세요.' };
  if (!c.item) return { cell: 3, say: '무엇을 파는지 적어 주세요.' };
  if (c.money === 'won') {
    if (!Number.isInteger(c.price) || c.price < 1 || c.price > 99_999_999) return { cell: 3, say: '가격을 원 단위 숫자로 적어 주세요.' };
    if (c.was && (!Number.isInteger(c.was) || c.was <= c.price || c.was > 99_999_999)) return { cell: 3, say: '원래 가격은 지금 가격보다 커야 해요. 할인이 아니면 비워 주세요.' };
    if (c.was && !c.wasOk) return { cell: 3, say: '원래 가격이 맞는지 확인하고 표시해 주세요. 아니면 비워 주세요.' };
  }
  if (!c.from) return { cell: 5, say: '시작하는 날을 골라 주세요.' };
  if (!c.open) {
    if (!c.to) return { cell: 5, say: '끝나는 날을 골라 주세요.' };
    if (c.to < c.from) return { cell: 5, say: '끝나는 날이 시작하는 날보다 빨라요.' };
    if (c.to < lastDay) return { cell: 5, say: '광고가 나가는 동안 행사가 끝나요. 끝나는 날을 확인해 주세요.' };
  }
  if (!c.limit) return { cell: 7, say: '조건을 적어 주세요. 없으면 \'조건 없음\'이라고 적어 주세요.' };
  for (const [cell, t] of texts) { const u = unproven(t); if (u) return { cell, say: u.say, word: u.word }; }
  for (const [cell, t] of texts) if (risky(t)) return { cell, say: '광고할 수 없는 말이 들어 있어요. 도박, 대출, 성인, 약물 같은 말은 쓸 수 없어요.' };
  if (body.length > BODY_MAX) return { cell: 7, say: '띠 광고 설명이 80자를 넘어요. 상품 이름이나 조건을 줄여 주세요.' };
  return null;
}
