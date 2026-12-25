/**
 * 마니또 뽑기 규칙. 코드는 직접 만들었고, 규칙(자기 자신 빼기, 서로 안 되는 짝)만 공개 마니또 앱들을 참고했다.
 * 짝짓기는 '늘려 가는 길'(이분 매칭)로 풀어, 되는 짝이 하나라도 있으면 반드시 찾고 없으면 바로 안다.
 */
export const MIN = 3, MAX = 60;
/** 0 이상 n 미만의 고른 난수 (치우치지 않게 넘치는 값은 버린다) */
export function rand(n: number): number { const top = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0]! >= top); return a[0]! % n; }
export function shuffle<T>(list: readonly T[], r = rand): T[] { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = r(i + 1); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; }

/** ban: 서로 뽑히면 안 되는 두 사람. 돌려주는 값은 [챙기는 사람 → 받는 사람]. 불가능하면 null */
export function draw(people: readonly string[], ban: readonly (readonly [string, string])[] = [], r = rand): Map<string, string> | null {
  if (people.length < MIN || people.length > MAX || new Set(people).size !== people.length) return null;
  const no = new Set(ban.flatMap(([a, b]) => [`${a}\n${b}`, `${b}\n${a}`])), once = () => {
    const from = new Map<string, string>(); // 받는 사람 → 챙기는 사람
    const seek = (g: string, order: Map<string, string[]>, seen: Set<string>): boolean => {
      for (const t of order.get(g)!) { if (seen.has(t)) continue; seen.add(t); const had = from.get(t); if (had === undefined || seek(had, order, seen)) { from.set(t, g); return true; } }
      return false;
    };
    const order = new Map(people.map((g) => [g, shuffle(people.filter((t) => t !== g && !no.has(`${g}\n${t}`)), r)]));
    for (const g of shuffle(people, r)) if (!seek(g, order, new Set())) return null;
    return new Map([...from].map(([t, g]) => [g, t]));
  };
  let best: Map<string, string> | null = null;
  // 둘이 서로를 챙기는 짝은 재미가 덜해 되도록 피한다. 피할 수 없으면 그대로 쓴다
  for (let i = 0; i < 60; i++) { const x = once(); if (!x) return null; best = x; if (![...x].some(([g, t]) => x.get(t) === g)) break; }
  return best;
}

export const MISSIONS = ['이름을 부르며 먼저 인사하기', '좋아하는 간식 몰래 두기', '칭찬 한마디 적어 전하기', '요즘 듣는 노래 하나 추천하기', '커피나 차 한 잔 건네기', '힘들어 보일 때 응원 글 남기기', '사진 한 장 예쁘게 찍어 주기', '이야기 끝까지 들어 주기', '짐 들어 주기', '재미있는 이야기 하나 해 주기', '작은 일 하나 대신해 주기', '손으로 쓴 쪽지 남기기'] as const;
/** 오늘의 미션: 같은 사람에게는 하루 동안 같은 것 */
export function missionOf(id: string, day: string): string { let n = 7; for (const ch of `${id}|${day}`) n = (n * 31 + ch.codePointAt(0)!) >>> 0; return MISSIONS[n % MISSIONS.length]!; }
