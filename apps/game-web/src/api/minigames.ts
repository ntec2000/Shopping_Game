/**
 * 미니게임 판정 규칙 (PHP Services/MiniGames.php와 같은 규칙). mock 서버와 테스트가 쓴다.
 * 화면 코드는 이 판정을 쓰지 않는다: 실제 판정은 서버에서만 한다.
 */
import type { CardItem, PublicItem, QuizKind, QuizQuestion, ShootHit, ShootTarget, Store } from './types.ts';

/** CSPRNG 기반 [0, n) 정수 (거부 표본으로 치우침 제거) */
export function randInt(n: number): number {
  const lim = Math.floor(0x1_0000_0000 / n) * n;
  const b = new Uint32Array(1);
  do crypto.getRandomValues(b); while (b[0]! >= lim);
  return b[0]! % n;
}
export function shuffle<T>(a: T[]): T[] {
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) { const j = randInt(i + 1); [r[i], r[j]] = [r[j]!, r[i]!]; }
  return r;
}

/** 고른 매장 상품을 먼저 넣고 모자라면 다른 매장에서 채운 뒤, 2장씩 섞는다. */
export function memoryLayout(stores: Store[], storeId: string | null, pairs: number): string[] {
  const own = stores.find((s) => s.id === storeId)?.items.map((i) => i.id) ?? [];
  const others = stores.flatMap((s) => s.items.map((i) => i.id)).filter((id) => !own.includes(id));
  const picked = shuffle(own).slice(0, pairs);
  picked.push(...shuffle(others).slice(0, pairs - picked.length));
  return shuffle([...picked, ...picked]);
}

export function shootSchedule(store: Store, n: number, durationMs: number, lifeMs: number): ShootTarget[] {
  const span = Math.max(1, durationMs - lifeMs);
  return Array.from({ length: n }, (_, i) => ({
    t: i, itemId: store.items[randInt(store.items.length)]!.id,
    spawnMs: Math.floor((span * i) / n) + randInt(251), lane: randInt(5), lifeMs: lifeMs - randInt(1201),
  }));
}

/** 유효 명중만 고른다: 있는 표적, 한 번만, 화면에 있던 시각, 경과 시간 이내, 최소 간격 이상. */
export function validHits(targets: ShootTarget[], hits: ShootHit[], elapsedMs: number, minGapMs: number): ShootTarget[] {
  const seen = new Set<number>();
  const out: ShootTarget[] = [];
  let last = -Infinity;
  const list = hits.filter((h) => Number.isInteger(h?.t) && Number.isInteger(h?.at)).sort((a, b) => a.at - b.at);
  for (const h of list) {
    const tg = targets[h.t];
    if (!tg || seen.has(h.t)) continue;
    if (h.at < tg.spawnMs || h.at > tg.spawnMs + tg.lifeMs) continue;
    if (h.at > elapsedMs || h.at - last < minGapMs) continue;
    seen.add(h.t); last = h.at; out.push(tg);
  }
  return out;
}

export const tierPoints = (hits: number, tiers: readonly (readonly [number, number])[]) => tiers.find(([need]) => hits >= need)?.[1] ?? 0;

/** 가격 보기 4개: 정답 + 비슷한 가격 3개 (500원 단위, 서로 다름) */
export function quizChoices(price: number): number[] {
  const opts = [price];
  for (const f of shuffle([0.5, 0.7, 0.8, 1.25, 1.4, 1.8])) {
    const v = Math.max(500, Math.round((price * f) / 500) * 500);
    if (!opts.includes(v)) opts.push(v);
    if (opts.length === 4) break;
  }
  return shuffle(opts);
}

const won = (v: number) => `${new Intl.NumberFormat('ko-KR').format(v)}원`;
/** 정답이 되는 정보를 뺀 공개용 상품 */
export function publicCard(i: CardItem, price = false, store = true): PublicItem {
  const { price: p, storeName, ...rest } = i;
  return { ...rest, ...(price ? { price: p } : {}), ...(store ? { storeName } : {}) };
}

/** 문제 하나와 정답 위치 (PHP MiniGames::question과 같은 규칙) */
export function makeQuestion(kind: QuizKind, items: CardItem[]): [QuizQuestion, number] {
  const ids = shuffle(items);
  const distinct = (n: number) => { const seen = new Set<number>(); const out: CardItem[] = [];
    for (const i of ids) { if (seen.has(i.price)) continue; seen.add(i.price); out.push(i); if (out.length === n) break; } return out; };
  const pick = (list: CardItem[]) => list.map((i) => ({ item: publicCard(i) }));
  switch (kind) {
    case 'quiz': {
      const it = ids[0]!, opts = quizChoices(it.price);
      return [{ prompt: `${it.name}, 얼마일까요?`, item: publicCard(it), choices: opts.map((v) => ({ label: won(v) })) }, opts.indexOf(it.price)];
    }
    case 'hilo': {
      const two = distinct(2);
      return [{ prompt: '더 비싼 상품은?', choices: pick(two) }, two[0]!.price > two[1]!.price ? 0 : 1];
    }
    case 'cheapest': {
      const four = distinct(4);
      const min = four.reduce((m, x, k) => (x.price < four[m]!.price ? k : m), 0);
      return [{ prompt: '가장 싼 상품은?', choices: pick(four) }, min];
    }
    case 'whichstore': {
      const it = ids[0]!, right = it.storeName;
      const wrong = shuffle([...new Set(items.map((x) => x.storeName))].filter((n) => n !== right)).slice(0, 3);
      const opts = shuffle([right, ...wrong]);
      return [{ prompt: '이 상품은 어느 매장 상품일까요?', item: publicCard(it, true, false), choices: opts.map((label) => ({ label })) }, opts.indexOf(right)];
    }
    case 'budget': {
      for (const b of shuffle([5000, 10000, 20000, 50000])) {
        const under = ids.filter((i) => i.price <= b), over = ids.filter((i) => i.price > b);
        if (under.length && over.length >= 3) {
          const opts = shuffle([under[0]!, ...over.slice(0, 3)]);
          return [{ prompt: `${won(b)}으로 살 수 있는 상품은?`, choices: pick(opts) }, opts.indexOf(under[0]!)];
        }
      }
      return makeQuestion('cheapest', items);
    }
    case 'flash': {
      const shown = ids.slice(0, 4), extra = ids[4]!;
      const opts = shuffle([...shown.slice(0, 3), extra]);
      return [{ prompt: '방금 보지 못한 상품은?', show: shown.map((i) => publicCard(i)), showMs: 3000, choices: pick(opts) }, opts.indexOf(extra)];
    }
  }
}
