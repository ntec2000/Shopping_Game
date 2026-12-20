/**
 * 같은 문서를 함께 고치기. 문서는 방 상태 하나라서 거의 동시에 저장하면 하나만 남는다(서버가 적는 앞뒤 순서도 믿을 수 없다).
 * 그래서 저장할 때 '어느 저장본들을 합친 글인지'(from)를 적고, 갈라진 저장본이 보이면 갈라지기 전 글을 기준으로 합쳐 다시 저장한다.
 * 합친 글은 저장 기록만으로 정해지므로 누가 계산해도 같다.
 */
export interface Save { id: string; from: string[]; g: number; n: string; title: string; body: string }
export const PAGE_MAX = 15000;
const str = (v: unknown) => (typeof v === 'string' ? v : '');
export const readSave = (id: string, v: Record<string, unknown>): Save => ({ id, from: Array.isArray(v.from) ? v.from.filter((x): x is string => typeof x === 'string' && x.length < 100 && x !== id).slice(0, 20) : [], g: typeof v.g === 'number' && Number.isSafeInteger(v.g) && v.g > 0 ? v.g : 0, n: str(v.n), title: str(v.title).slice(0, 60), body: str(v.body).slice(0, PAGE_MAX) });

interface Hunk { from: number; to: number; text: string }
/** a를 b로 바꾸는 고침 목록. 그림 글자가 쪼개지지 않게 글자(코드 포인트) 단위로 센다 */
export function diff(a: readonly string[], b: readonly string[]): Hunk[] {
  let s = 0, ae = a.length, be = b.length;
  while (s < ae && s < be && a[s] === b[s]) s++;
  while (ae > s && be > s && a[ae - 1] === b[be - 1]) { ae--; be--; }
  const n = ae - s, m = be - s;
  if (!n && !m) return [];
  if (!n || !m || n * m > 4_000_000) return [{ from: s, to: ae, text: b.slice(s, be).join('') }]; // shortcut: 아주 크게 바뀐 곳은 통째로 한 번의 고침으로 본다
  const w = m + 1, len = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) len[i * w + j] = a[s + i] === b[s + j] ? len[(i + 1) * w + j + 1]! + 1 : Math.max(len[(i + 1) * w + j]!, len[i * w + j + 1]!);
  const out: Hunk[] = [];
  let i = 0, j = 0, cur: Hunk | null = null;
  while (i < n || j < m) {
    if (i < n && j < m && a[s + i] === b[s + j]) { cur = null; i++; j++; continue; }
    if (!cur) { cur = { from: s + i, to: s + i, text: '' }; out.push(cur); }
    if (j < m && (i === n || len[i * w + j + 1]! >= len[(i + 1) * w + j]!)) cur.text += b[s + j++]!; else { i++; cur.to++; }
  }
  return out;
}

/** base에서 갈라진 두 글을 합친다. 누가 합쳐도 같은 글이 나온다 */
export function merge3(base: string, a: string, b: string): string {
  if (a === b || b === base) return a;
  if (a === base) return b;
  const src = [...base], all = [...diff(src, [...a]), ...diff(src, [...b])].sort((x, y) => x.from - y.from || x.to - y.to || (x.text < y.text ? -1 : x.text > y.text ? 1 : 0));
  const groups: { from: number; to: number; texts: string[] }[] = [];
  for (const x of all) {
    const g = groups.at(-1);
    if (g && (x.from < g.to || (x.from === g.from && x.to === g.to && g.texts.includes(x.text)))) { g.to = Math.max(g.to, x.to); if (!g.texts.includes(x.text)) g.texts.push(x.text); }
    else groups.push({ from: x.from, to: x.to, texts: [x.text] });
  }
  let out = '', at = 0;
  for (const g of groups) { out += src.slice(at, g.from).join('') + g.texts.join(''); at = g.to; }
  return out + src.slice(at).join('');
}

/** 남의 글이 끼어들어도 커서가 보던 글자 옆에 남게 */
export function moveCaret(from: string, to: string, pos: number): number {
  const start = [...from.slice(0, pos)].length, next = [...to];
  let p = start;
  for (const x of diff([...from], next)) { if (x.from >= start) break; p += [...x.text].length - (Math.min(x.to, start) - x.from); }
  return next.slice(0, Math.max(0, p)).join('').length;
}

export class LiveDoc {
  text = '';
  title = '';
  private done = new Set<string>();
  private saves = new Map<string, Save>();
  private heads: string[] = []; // 다른 저장본에 아직 합쳐지지 않은 저장본들
  private shared = ''; // heads를 모두 합친 글
  private sharedTitle = '';
  private sent: { n: string; text: string } | null = null; // 보냈지만 아직 확인하지 못한 내 글
  private lastSent = '';
  private fetchSave: (id: string) => Promise<Save>;
  constructor(fetchSave: (id: string) => Promise<Save>) { this.fetchSave = fetchSave; }
  private async get(id: string) { const s = this.saves.get(id) ?? await this.fetchSave(id); this.saves.set(id, s); return s; }
  /** 두 쪽이 함께 거쳐 온 마지막 저장본들. 나중 것(g가 큰 것)부터 거슬러 올라간다 */
  private async common(a: readonly string[], b: readonly string[]): Promise<string[]> {
    const mark = new Map<string, number>(), wait = new Map<string, Save>(), out: string[] = [];
    const add = async (id: string, bits: number) => { if (!mark.has(id)) wait.set(id, await this.get(id)); mark.set(id, (mark.get(id) ?? 0) | bits); };
    for (const id of a) await add(id, 1);
    for (const id of b) await add(id, 2);
    for (let i = 0; wait.size && i < 500; i++) {
      const s = [...wait.values()].reduce((x, y) => (y.g > x.g ? y : x)), bits = mark.get(s.id)!;
      wait.delete(s.id);
      if (bits < 3) { for (const p of s.from) await add(p, bits); continue; }
      if (bits === 3) out.push(s.id);
      for (const p of s.from) if (mark.has(p)) mark.set(p, mark.get(p)! | 4);
    }
    return out;
  }
  private async textOf(ids: readonly string[]): Promise<string> {
    const [first, ...rest] = [...ids].sort(), seen = [first!];
    if (!first) return '';
    let text = (await this.get(first)).body;
    for (const id of rest) { text = merge3(await this.textOf(await this.common(seen, [id])), text, (await this.get(id)).body); seen.push(id); }
    return text;
  }
  /** 저장본 하나를 받아들인다. 지워진 문서면 false */
  async follow(id: string): Promise<boolean> {
    if (this.done.has(id)) return true;
    const s = await this.get(id); if (!s.title) return false;
    let heads = [id], next = s.body;
    if (s.from.length && this.heads.length) {
      const old = await this.common(this.heads, [id]);
      if (old.includes(id)) { this.done.add(id); return true; } // 이미 합쳐진 옛 저장본이 늦게 보인 것
      heads = [...this.heads.filter((x) => !old.includes(x)), id]; next = await this.textOf(heads);
    } // from이 없으면 처음 만든 것이거나 옛 앱이 저장한 것: 그대로 따른다
    // 여기서부터는 기다리지 않는다: 합치는 도중에 쓴 글이 화면의 옛 글로 덮이지 않게
    const was = this.shared;
    if (!this.heads.length) this.text = next;
    else if (this.sent && s.n === this.sent.n) { this.text = merge3(this.sent.text, this.text, next); this.sent = null; }
    else if (this.sent) { const moved = merge3(was, this.sent.text, next); this.text = merge3(this.sent.text, this.text, moved); this.sent.text = moved; }
    else this.text = merge3(was, this.text, next);
    if (!this.heads.length || this.title === this.sharedTitle) this.title = s.title;
    this.sharedTitle = s.title; this.shared = next; this.heads = heads; this.done.add(id);
    return true;
  }
  /** 내가 고친 것이 남아 있다 */
  get dirty() { return this.text !== this.shared || (!!this.title && this.title !== this.sharedTitle); }
  /** 갈라진 저장본이 남아 있다: 나중에 여는 사람을 위해 누군가 합친 글을 저장해야 한다 */
  get loose() { return this.heads.some((x) => this.saves.get(x)!.body !== this.shared); }
  /** 합친 글을 먼저 저장할 차례가 나다 */
  get mine() { const s = this.saves.get([...this.heads].sort()[0] ?? ''); return !!s && !!s.n && s.n === this.lastSent; }
  /** 저장본을 보낸다. 한 번에 하나만. 돌려준 id로 follow를 부른다 */
  async save(put: (v: Omit<Save, 'id'>) => Promise<string>, n: string): Promise<string> {
    this.sent = { n, text: this.text }; this.lastSent = n;
    return put({ title: this.title || this.sharedTitle, body: this.text, from: [...this.heads], g: Math.max(...this.heads.map((x) => this.saves.get(x)!.g)) + 1, n });
  }
}
