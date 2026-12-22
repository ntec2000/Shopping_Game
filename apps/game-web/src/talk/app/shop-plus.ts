/** 가게 톡에 더한 규칙: 자동으로 답하기, 오늘 서는 곳, 전문가 소개, 단가표, 공동구매 단계 할인. 화면과 서버는 모른다 */
import { kitError } from '../kit/errors.ts';
import { clean, newQuote, type Ask, type Deal, type Faq, type Pro, type Quote, type Rate, type Shop, type Step, type Stop } from './shop.ts';

const HOUR = 3_600_000;
const COMMON = /^(되나|돼|되|있나|있|없나|인가|얼마|어떻|어떤|언제|어디|무엇|뭐|뭔|하나|가능|혹시|몇|해요|하세|할수|수|좀|제가|저는|안녕|사장|궁금)/;
const words = (t: string) => t.toLowerCase().split(/[^\p{L}\p{N}]+/u).map((w) => w.length > 2 ? w.replace(/(은|는|이|가|을|를|도|에|에서|로|으로|의|요|과|와)$/, '') : w).filter((w) => w.length > 1 && !COMMON.test(w));
/** 손님이 물은 글에 맞는 답. 물음이 아니거나 질문의 낱말이 절반 넘게 들어 있지 않으면 답하지 않는다 */
export function faqHit(faq: readonly Faq[], text: string): Faq | null {
  const t = text.trim(); if (t.length < 2 || t.length > 120 || !/[?？]|나요|까요|가요|는지|은지|인지|얼마|언제|어디|어떻|몇|되나|있나|가능|알려/.test(t)) return null;
  const flat = t.toLowerCase().replace(/\s+/g, ''); let best: Faq | null = null, top = 0;
  for (const f of faq) { const w = words(f.q), n = w.filter((x) => flat.includes(x)).length; if (n && n * 2 >= w.length && n > top) { best = f; top = n; } }
  return best;
}

export const stopNow = (s: Partial<Pick<Shop, 'stop' | 'closed'>>, now: number): Stop | null => !s.closed && s.stop && s.stop.until > now ? s.stop : null;
export function newStop(place: string, from: number, until: number, now: number): Stop {
  if (!(from > now - 12 * HOUR && from < now + 7 * 24 * HOUR && until > now && until > from && until - from <= 16 * HOUR)) throw kitError('invalid', '시작은 7일 안으로, 끝은 시작한 뒤 16시간 안으로 골라 주세요.');
  return { place: clean(place, 60, '어디에 서는지 적어 주세요.'), from, until };
}

export function newPro(years: number, works: string[], certs: string[]): Pro {
  if (!Number.isInteger(years) || years < 0 || years > 70) throw kitError('invalid', '경력은 0년부터 70년까지 숫자로 적어 주세요.');
  if (works.length > 8 || certs.length > 3) throw kitError('limit', '작업 사진은 8장, 자격증 사진은 3장까지예요.');
  return { years, works, certs };
}

/** 요청 글에 이름이 들어 있는 단가. 여럿이면 이름이 긴 것(더 자세한 것) */
export function rateFor(rates: readonly Rate[] | undefined, text: string): Rate | null {
  const flat = (x: string) => x.toLowerCase().replace(/\s+/g, ''), t = flat(text);
  return [...rates ?? []].filter((r) => t.includes(flat(r.name))).sort((a, b) => b.name.length - a.name.length)[0] ?? null;
}
/** 여러 가게 단가표로 본 예상 금액. 맞는 가게가 3곳 미만이면 숨긴다(한두 곳 값은 시세가 아니다) */
export function rangeFor(list: readonly (readonly Rate[] | undefined)[], text: string): { n: number; lo: number; mid: number; hi: number } | null {
  const p = list.map((r) => rateFor(r, text)?.price ?? 0).filter((x) => x > 0).sort((a, b) => a - b);
  return p.length < 3 ? null : { n: p.length, lo: p[0]!, mid: p[Math.floor(p.length / 2)]!, hi: p.at(-1)! };
}
/** 자동 견적은 하루에 이만큼까지(요청이 몰려도 사장님이 감당할 수 있게) */
export const AUTOQ_DAY = 20;
/** 사장님이 켠 자동 견적: 날짜가 있고 단가표에 맞는 요청에만. 나머지는 사장님이 직접 본다 */
export function autoQuote(s: Shop, a: Ask, now: number): Quote | null {
  if (!s.autoq || s.closed || a.q || a.trip || a.start < now + HOUR || (a.until ?? 0) < now) return null;
  const r = rateFor(s.rates, `${a.title} ${a.body}`); return r && r.price > 0 ? newQuote({ price: r.price, start: a.start, lines: `${r.name} (단가표)`, as: '', fee: '', until: now + 7 * 24 * HOUR }, now) : null;
}

/** 지금 모인 사람 수에 맞는 값 */
export const unitAt = (d: Deal, count: number) => (d.steps ?? []).reduce((p, s) => count >= s.goal ? s.now : p, d.now);
/** 다음 단계까지 몇 명이 더 모이면 얼마가 되는지 */
export const nextStep = (d: Deal, count: number): Step | null => d.steps?.find((s) => count < s.goal) ?? null;
/** 더 모이면 더 깎기: 사람은 앞 단계보다 많고, 값은 더 싸야 한다 */
export function newSteps(d: Deal, list: readonly { goal: number; off: number }[]): Deal {
  const steps: Step[] = []; let goal = d.goal, now = d.now;
  for (const s of list) {
    if (!d.goal || !Number.isInteger(s.goal) || s.goal <= goal || s.goal > 500 || !Number.isInteger(s.off) || s.off < 1 || s.off > 90) throw kitError('invalid', '단계 할인은 앞 단계보다 사람이 많고 할인이 더 커야 해요.');
    const price = Math.round(d.was * (100 - s.off) / 1000) * 10; if (price >= now) throw kitError('invalid', '단계 할인은 앞 단계보다 사람이 많고 할인이 더 커야 해요.');
    steps.push({ goal: s.goal, now: price }); goal = s.goal; now = price;
  }
  return steps.length ? { ...d, steps } : d;
}
