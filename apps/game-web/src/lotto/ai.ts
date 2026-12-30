/**
 * AI 통계 추천 (재미용). 기기 안에서만 계산하고 서버·외부 AI를 부르지 않는다.
 * 1) 번호 묶기: 번호마다 [역대 비율, 최근 비율, 쉰 회차]를 재서 k-평균으로 3묶음(강세·보통·휴식)으로 나눈다.
 * 2) 패턴 배우기: 역대 회차의 홀짝·고저·합계·번호대 모양·연속·이월수가 얼마나 자주 나왔는지 센다.
 * 3) 후보 만들기: 고른 방식의 번호 무게로 후보 줄을 많이 뽑고, 역대 패턴과 닮은 정도(로그 확률)로 점수를 매겨
 *    서로 많이 겹치지 않게 위에서부터 고른다.
 * 로또는 매 회 무작위라 이 점수가 당첨 확률을 뜻하지 않는다. 화면에도 "통계 기반 추천"으로만 적는다.
 */
import { MAX, PICK, secureInt, type Rng } from './lotto.ts';
import { weightedPick, type DrawRow } from './stats.ts';
import { features, lineFeat, type DrawFeat } from './classify.ts';

export type Group = 0 | 1 | 2; // 0 강세 · 1 보통 · 2 휴식
export const GROUPS = ['강세', '보통', '휴식'] as const;
export type Style = 'balance' | 'hot' | 'cold';
export const STYLES: [Style, string][] = [['balance', '고르게'], ['hot', '강세 위주'], ['cold', '휴식 위주']];

export interface NumFeat { n: number; all: number; recent: number; gap: number; group: Group }
export interface Model {
  total: number; recentN: number; nums: NumFeat[]; groups: number[][];
  dist: Record<string, Map<string, number>>; prev: number[];
  /** 역대 실제 회차들의 패턴 점수 (줄 점수를 백분위로 바꿀 때 씀), 오름차순 */
  ref: number[];
}
/** met: 고른 조건(ok)과 겹침 제한을 모두 지킨 줄인가 */
export interface Pick { nums: number[]; fit: number; reasons: string[]; met: boolean }

const PATTERNS: [string, (f: ReturnType<typeof lineFeat>) => string, string][] = [
  ['odd', (f) => `홀${f.odd}:짝${6 - f.odd}`, '홀짝'], ['high', (f) => `저${6 - f.high}:고${f.high}`, '고저'], ['sum', (f) => f.sumBand, '합계'],
  ['bands', (f) => f.bands, '번호대'], ['consec', (f) => String(Math.min(2, f.consec)), '연속'], ['carry', (f) => String(Math.min(3, f.carry)), '이월'],
];

/** 아주 작은 k-평균 (k=3, 정해진 시작점이라 결과가 항상 같음) */
export function kmeans(pts: number[][], k = 3, iters = 25): number[] {
  const order = pts.map((p, i) => [p[0]! + p[1]!, i] as [number, number]).sort((a, b) => b[0] - a[0]);
  let cent = Array.from({ length: k }, (_, c) => [...pts[order[Math.floor(((c + 0.5) / k) * order.length)]![1]]!]);
  let lab = new Array<number>(pts.length).fill(0);
  for (let it = 0; it < iters; it++) {
    lab = pts.map((p) => { let best = 0, bd = Infinity; cent.forEach((c, j) => { const d = p.reduce((s, v, i) => s + (v - c[i]!) ** 2, 0); if (d < bd) { bd = d; best = j; } }); return best; });
    const next = cent.map((c, j) => { const m = pts.filter((_, i) => lab[i] === j); return m.length ? c.map((_, d) => m.reduce((s, p) => s + p[d]!, 0) / m.length) : c; });
    if (next.every((c, j) => c.every((v, d) => Math.abs(v - cent[j]![d]!) < 1e-9))) break;
    cent = next;
  }
  return lab;
}

export function buildModel(rows: readonly DrawRow[], recentN = 30): Model {
  const feats: DrawFeat[] = features(rows), total = feats.length, latest = feats.at(-1)?.round ?? 0;
  const all = new Array<number>(MAX + 1).fill(0), rec = new Array<number>(MAX + 1).fill(0), last = new Array<number>(MAX + 1).fill(0);
  for (const f of feats) for (const n of f.nums) { all[n]!++; last[n] = f.round; if (f.round > latest - recentN) rec[n]!++; }
  const recentCount = feats.filter((f) => f.round > latest - recentN).length || 1;
  const raw = Array.from({ length: MAX }, (_, i) => { const n = i + 1; return { n, all: all[n]! / Math.max(1, total), recent: rec[n]! / recentCount, gap: last[n] ? latest - last[n]! : total }; });
  // 크기를 맞춰(평균 0·표준편차 1) 묶는다. 쉰 회차는 클수록 "휴식"이라 부호를 뒤집는다
  const z = (k: 'all' | 'recent' | 'gap') => { const v = raw.map((x) => x[k]), m = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) || 1; return v.map((x) => (x - m) / sd); };
  const za = z('all'), zr = z('recent'), zg = z('gap');
  const lab = total ? kmeans(raw.map((_, i) => [za[i]! * 0.6, zr[i]! - zg[i]! * 0.5])) : new Array<number>(MAX).fill(1);
  // 묶음 이름: 최근 비율 평균이 높은 순서로 강세·보통·휴식
  const heat = [0, 1, 2].map((g) => { const m = raw.filter((_, i) => lab[i] === g); return m.length ? m.reduce((s, x) => s + x.recent - x.gap / Math.max(1, total), 0) / m.length : -Infinity; });
  const rank = [0, 1, 2].sort((a, b) => heat[b]! - heat[a]!), toGroup = (l: number) => rank.indexOf(l) as Group;
  const nums = raw.map((x, i) => ({ ...x, group: toGroup(lab[i]!) }));
  const groups = [0, 1, 2].map((g) => nums.filter((x) => x.group === g).map((x) => x.n));

  const dist: Model['dist'] = {};
  for (const [k, fn] of PATTERNS) { const m = new Map<string, number>(); for (const f of feats) { const v = fn(f); m.set(v, (m.get(v) ?? 0) + 1); } dist[k] = m; }
  const model: Model = { total, recentN, nums, groups, dist, prev: feats.at(-1)?.nums ?? [], ref: [] };
  model.ref = feats.map((f, i) => patternScore(model, f.nums, i ? feats[i - 1]!.nums : undefined)).sort((a, b) => a - b);
  return model;
}

/** 역대 패턴과 닮은 정도 (로그 확률 합, 라플라스 보정) */
export function patternScore(m: Model, line: readonly number[], prev: readonly number[] | undefined = m.prev): number {
  const f = lineFeat(line, prev);
  return PATTERNS.reduce((s, [k, fn]) => { const d = m.dist[k]!; return s + Math.log(((d.get(fn(f)) ?? 0) + 1) / (m.total + d.size + 1)); }, 0);
}
/** 점수를 역대 실제 회차와 견준 백분위(0~100). 높을수록 "흔한 모양" */
export const fitOf = (m: Model, score: number) => { if (!m.ref.length) return 50; let i = 0; while (i < m.ref.length && m.ref[i]! <= score) i++; return Math.min(99, Math.round((i / m.ref.length) * 100)); };

const weightOf = (m: Model, style: Style) => (n: number) => {
  const x = m.nums[n - 1]!, hot = x.all * 20 + x.recent * 30 + 0.2, cold = Math.log1p(x.gap) + 0.3;
  return style === 'hot' ? hot : style === 'cold' ? cold : hot / 2 + cold / 2 + 0.6;
};

/** 왜 이 줄인지 짧은 설명 (역대에서 같은 모양이 나온 비율) */
export function reasons(m: Model, line: readonly number[]): string[] {
  const f = lineFeat(line, m.prev), pct = (k: string, v: string) => Math.round(((m.dist[k]!.get(v) ?? 0) / Math.max(1, m.total)) * 100);
  const g = [0, 0, 0]; for (const n of line) g[m.nums[n - 1]!.group]!++;
  const odd = `홀${f.odd}:짝${6 - f.odd}`;
  return [`${odd} (역대 ${pct('odd', odd)}%)`, `합계 ${f.sum} (${f.sumBand} 구간 ${pct('sum', f.sumBand)}%)`, `번호대 ${f.bands} (${pct('bands', f.bands)}%)`,
    `강세 ${g[0]}·보통 ${g[1]}·휴식 ${g[2]}`];
}

/** 추천 k줄. fixed는 꼭 넣고 excluded는 뺀다. 서로 3개 넘게 겹치지 않게 고른다. ok는 홀짝·합계 같은 조건: 맞는 줄을 먼저 쓰고, 모자란 만큼만 다른 줄로 채워 met을 false로 둔다 */
export function recommend(m: Model, k: number, style: Style = 'balance', opt: { fixed?: number[]; excluded?: number[]; tries?: number; overlap?: number; ok?: (line: readonly number[]) => boolean } = {}, rng: Rng = secureInt): Pick[] {
  const fixed = [...new Set(opt.fixed ?? [])].slice(0, PICK - 1), ex = new Set(opt.excluded ?? []);
  const pool = Array.from({ length: MAX }, (_, i) => i + 1).filter((n) => !ex.has(n) && !fixed.includes(n));
  if (pool.length < PICK - fixed.length) throw new Error('제외한 번호가 너무 많아요');
  const w = weightOf(m, style), seen = new Set<string>(), cand: { nums: number[]; s: number; ok: boolean }[] = [];
  for (let i = 0; i < (opt.tries ?? 1200); i++) {
    const nums = [...fixed, ...weightedPick(pool, w, PICK - fixed.length, rng)].sort((a, b) => a - b), key = nums.join(',');
    if (seen.has(key)) continue; seen.add(key);
    const s = patternScore(m, nums) + nums.reduce((a, n) => a + Math.log(w(n)), 0) * 0.15;
    cand.push({ nums, s, ok: opt.ok?.(nums) ?? true });
  }
  cand.sort((a, b) => Number(b.ok) - Number(a.ok) || b.s - a.s);
  const pick = (c: { nums: number[] }, met: boolean): Pick => ({ nums: c.nums, fit: fitOf(m, patternScore(m, c.nums)), reasons: reasons(m, c.nums), met });
  const out: Pick[] = [];
  for (const c of cand) {
    if (out.length >= k || !c.ok) break;
    if (out.some((o) => o.nums.filter((n) => c.nums.includes(n)).length > (opt.overlap === undefined ? Math.max(3, fixed.length) : opt.overlap + fixed.length))) continue;
    out.push(pick(c, true));
  }
  for (const c of cand) { if (out.length >= k) break; if (!out.some((o) => o.nums.join() === c.nums.join())) out.push(pick(c, c.ok && opt.overlap === undefined)); }
  return out;
}
