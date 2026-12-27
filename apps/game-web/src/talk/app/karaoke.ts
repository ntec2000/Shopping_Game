/** 노래방(화면 없음, 시험: test/karaoke.test.ts): 예약 순서, 유튜브 주소, 음표 파일 읽기와 점수 */
import { embedOf } from './clip-link.ts';
import { classDist } from '../../games/sing-rules.ts';

export const KARAOKE = 'karaoke', SONG = 'com.kkakkabatalk.sing', NOW = 'com.kkakkabatalk.sing.now', MAX_EACH = 5;
export interface Song { key: string; id: string; title: string; who: string; ts: number }
/** 유튜브 주소나 영상 번호만. 짧은 영상 주소도 된다 */
export const ytId = (v: string): string => { const s = v.trim(); if (/^[\w-]{11}$/.test(s)) return s; const e = embedOf(s); return e?.from === '유튜브' ? e.id : ''; };

/** 남은 곡의 순서. 공정: 지금까지 적게 부른 사람 먼저, 같으면 먼저 예약한 사람. 아니면 예약한 차례대로 */
export function order(songs: readonly Song[], done: ReadonlySet<string>, now: string, fair: boolean): Song[] {
  const sorted = [...songs].sort((a, b) => a.ts - b.ts || (a.key < b.key ? -1 : 1)), left = sorted.filter((s) => !done.has(s.key) && s.key !== now); if (!fair) return left;
  const turn = new Map<string, number>(); for (const s of sorted) if (done.has(s.key) || s.key === now) turn.set(s.who, (turn.get(s.who) ?? 0) + 1);
  const at = new Map<string, number>(); for (const s of left) { const n = turn.get(s.who) ?? 0; at.set(s.key, n); turn.set(s.who, n + 1); }
  return left.sort((a, b) => at.get(a.key)! - at.get(b.key)! || a.ts - b.ts);
}

/** 음표 파일(UltraStar 글자 양식): 음 높이와 길이, 노랫말. 사용자가 가진 파일을 이 기기에서만 읽는다 */
export interface Note { at: number; end: number; midi: number; word: string; free: boolean }
export interface Sheet { title: string; artist: string; notes: Note[]; lines: { at: number; end: number; notes: Note[] }[] }
export function readSheet(text: string): Sheet | null {
  if (text.length > 400_000) return null;
  const head = new Map<string, string>(), notes: Note[] = [], lines: Sheet['lines'] = []; let cur: Note[] = [], bpm = 0, gap = 0;
  const num = (v = '') => Number(v.replace(',', '.')), cut = () => { if (cur.length) lines.push({ at: cur[0]!.at, end: cur.at(-1)!.end, notes: cur }); cur = []; };
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const tag = /^#([A-Z0-9]+):(.*)$/i.exec(raw); if (tag) { head.set(tag[1]!.toUpperCase(), tag[2]!.trim()); if (/^(BPM|GAP|VIDEOGAP)$/i.test(tag[1]!)) { bpm = num(head.get('BPM')); gap = (num(head.get('GAP') ?? '0') || 0) - (num(head.get('VIDEOGAP') ?? '0') || 0) * 1000; } continue; }
    if (raw.startsWith('-')) { cut(); continue; } if (raw.startsWith('E')) break;
    const n = /^([:*FRG]) ?(-?\d+) (\d+) (-?\d+) ?(.*)$/.exec(raw); if (!n || !(bpm > 0 && bpm < 2000)) continue;
    const beat = 60 / (bpm * 4), at = gap / 1000 + Number(n[2]) * beat, note = { at, end: at + Math.max(1, Number(n[3])) * beat, midi: 60 + Number(n[4]), word: n[5]!.slice(0, 40), free: 'FRG'.includes(n[1]!) };
    notes.push(note); cur.push(note); if (notes.length > 5000) return null;
  }
  cut(); return notes.some((x) => !x.free) ? { title: (head.get('TITLE') ?? '').slice(0, 80), artist: (head.get('ARTIST') ?? '').slice(0, 80), notes, lines } : null;
}
/** 지금 불러야 할 음과 줄 */
export const noteAt = (s: Sheet, t: number) => s.notes.find((n) => t >= n.at && t < n.end);
export const lineAt = (s: Sheet, t: number) => { const i = s.lines.findIndex((l) => t < l.end + 0.3); return i < 0 ? [] : s.lines.slice(i, i + 2); };
/** 점수: 불러야 할 시간 가운데 옥타브와 상관없이 반음 하나 안으로 맞은 몫 */
export class Score {
  private hit = 0; private all = 0; private last = -1;
  add(s: Sheet, t: number, midi: number) { const dt = t - this.last; this.last = t; if (dt <= 0 || dt > 0.5) return; const n = noteAt(s, t); if (!n || n.free) return; this.all += dt; if (midi && classDist(midi, n.midi) <= 1) this.hit += dt; }
  get value() { return this.all < 5 ? null : Math.round((this.hit / this.all) * 100); } // 5초도 안 불렀으면 점수를 내지 않는다
}

/* ── 곡 목록 ── */
export const KINDS = ['인기', '최신', '애창곡', '일본곡'] as const;
/** 노래방 회사. 태진은 유튜브 영상을 다른 앱에서 틀지 못하게 막아 두어 곡 이름만 보여 준다. ''는 회원이 더한 곡 */
export const COS: Record<string, string> = { ky: '금영', assa: '아싸', es: '은성', tj: '태진', '': '회원 추가' }, SHUT = 'tj';
/** id가 비면 아직 영상을 모르는 곡(찾기로 넘어간다). how: 남자키·코러스 같은 반주 갈래. ky: 금영 번호(다른 회사는 0) */
export interface Track { title: string; singer: string; ky: number; kind: number; id: string; how: string; co: string }
type Name = Omit<Track, 'id' | 'kind'>;
/** 회사마다 다른 영상 제목에서 곡 정보만. 노래방 곡 제목이 아니면 null
 *  금영 '[남자키] 가시 - 버즈 (KY.69033) / KY Karaoke' · 아싸 '[아싸매직씽] 가수 - 제목 karaoke | MAGICSING' · 은성 '[악보] 제목 - 가수 / 노래방 / …' · 태진 '[TJ노래방 / 여자키] 제목 - 가수 / TJ Karaoke' */
export function trackOf(name: string, co = 'ky'): Name | null {
  const tag = /^\[([^\]]{1,20})\]/.exec(name)?.[1] ?? '', body = name.replace(/^\s*\[[^\]]+\]\s*/, ''), split = (s: string) => { const i = s.includes(' - ') ? s.indexOf(' - ') : s.indexOf('-'); return i < 1 ? null : [s.slice(0, i).trim(), s.slice(i).replace(/^[\s-]+/, '').trim()] as const; };
  if (co === 'ky') {
    const ky = Number(/KY\.?\s*(\d+)/.exec(name)?.[1] ?? 0), p = ky ? split(body.replace(/\s*\(KY\.?\s*\d+\).*$/, '')) : null, singer = p?.[1].replace(/\s*\(.*\s-.*$/, '').trim() ?? '';
    return p && p[0] && singer ? { title: p[0], singer, ky, how: /고음질/.test(tag) ? '' : tag.slice(0, 12), co } : null;
  }
  if (co === 'assa') {
    const p = /아싸|매직씽/.test(tag) ? split(body.replace(/\s*(노래방\s*\(karaoke\)|karaoke\b|\[?악보 ?버전).*$/i, '')) : null, singer = p?.[0].replace(/\s+\(.*$/, '') ?? '';
    return p && p[1] && singer ? { title: p[1], singer, ky: 0, how: /악보 ?버전/.test(body) ? '악보' : '', co } : null;
  }
  if (co !== 'es' && co !== 'tj') return null; if (!/\s\/\s/.test(body) || co === 'tj' && !tag.startsWith('TJ')) return null;
  const p = split(body.replace(/\s+\/\s.*$/, '')), singer = p?.[1].replace(/\s+노래$/, '') ?? '', how = co === 'tj' ? tag.split('/')[1]?.trim() ?? '' : tag === '악보' ? tag : '';
  return p && p[0] && singer ? { title: p[0], singer, ky: 0, how, co } : null;
}
/** 회원이 넣은 영상의 제목에서 가수와 곡명을 미리 채워 준다. 모르는 모양이면 앞을 곡명으로 본다 */
export function guess(name: string): { title: string; singer: string } {
  for (const co of ['ky', 'assa', 'tj', 'es']) { const t = trackOf(name, co); if (t) return t; }
  const p = name.replace(/\[[^\]]*\]|\([^)]*(?:MR|inst|karaoke|노래방|반주)[^)]*\)/gi, '').split(/\s+[-–]\s+/); return { title: (p[1] ? p[0]! : '').trim().slice(0, 80), singer: (p[1] ?? '').replace(/\s*[/|].*$/, '').trim().slice(0, 60) };
}
export interface Live { co?: string; kind: number; items: readonly (readonly [string, string])[] }
/** 처음 자료에, 서버가 모은 회사별 영상과 회원이 더한 곡을 합친다. 한 회사 안에서 같은 곡·같은 반주 갈래는 하나만 */
export function book(seed: string, live: readonly Live[], added: readonly (readonly [string, string, string, string])[] = []): Track[] {
  const out = new Map<string, Track>(), key = (t: Name) => `${t.co}|${t.ky || flat(t.title) + '|' + flat(t.singer)}|${t.how}`;
  for (const [id, title, singer] of added) if (ytId(id)) out.set(`+${id}`, { title, singer, ky: 0, kind: 1, id, how: '', co: '' });
  for (const l of live) for (const [id, name] of l.items) { const co = l.co ?? 'ky', t = trackOf(name, co); if (t && ytId(id) && !out.has(key(t))) out.set(key(t), { ...t, id: co === SHUT ? '' : id, kind: l.kind }); }
  const have = new Set([...out.values()].map((t) => t.ky).filter(Boolean)); let n = 0;
  for (const row of seed.split('\n')) { const [k, title = '', singer = '', no] = row.split('|'), ky = Number(no) || 0; if (title && !have.has(ky)) out.set(`s${n++}`, { title, singer, ky, kind: Number(k), id: '', how: '', co: 'ky' }); }
  return [...out.values()];
}
/** 고른 회사의 곡. 전체(all)에는 앱에서 못 트는 회사의 곡을 넣지 않는다 */
export const ofCo = (all: readonly Track[], co: string): Track[] => all.filter((t) => co === 'all' ? t.co !== SHUT : t.co === co);
const flat = (s: string) => s.normalize('NFC').toLowerCase().replace(/[\s()[\],.'"!?·-]/g, '');
/** 가수·제목·번호로 찾기. 띄어쓰기와 기호는 보지 않고, 가수나 제목이 그 말로 시작하는 곡을 먼저. 여러 낱말이면 모두 든 곡 */
export function findTracks(all: readonly Track[], q: string): Track[] {
  const words = q.trim().split(/\s+/).map(flat).filter(Boolean), one = flat(q); if (!one) return [];
  return all.map((t) => ({ t, a: flat(t.singer), b: flat(t.title) })).filter(({ t, a, b }) => String(t.ky) === one || (a + b).includes(one) || (b + a).includes(one) || words.every((w) => a.includes(w) || b.includes(w)))
    .sort((x, y) => Number(!(x.a.startsWith(one) || x.b.startsWith(one))) - Number(!(y.a.startsWith(one) || y.b.startsWith(one)))).map((x) => x.t);
}
/** 가수별로 묶기: 곡이 많은 가수 먼저. '아이유(IU)'와 '아이유'는 한 가수 */
export function singers(all: readonly Track[]): { name: string; tracks: Track[] }[] {
  const by = new Map<string, { name: string; tracks: Track[] }>();
  for (const t of all) { const name = t.singer.replace(/\s*\(.*$/, '').replace(/\s*!$/, '').trim() || t.singer, k = flat(name) || name, g = by.get(k); if (g) g.tracks.push(t); else by.set(k, { name, tracks: [t] }); }
  return [...by.values()].sort((a, b) => b.tracks.length - a.tracks.length || a.name.localeCompare(b.name, 'ko'));
}

/**
 * 음표가 없는 노래의 점수: 원곡 가락과 견주지 않고 목소리만 본다. 음이 반음 자리에 얼마나 또렷한지(4), 흔들리지 않고 이어지는지(3), 얼마나 불렀는지(3).
 * 노래방 기계처럼 40점에서 시작한다. 8초도 안 불렀으면 점수를 내지 않는다.
 */
export class VoiceScore {
  private all = 0; private sung = 0; private clear = 0; private held = 0; private last = 0;
  add(dt: number, midi: number) {
    if (!(dt > 0 && dt <= 0.5)) return; this.all += dt;
    if (midi) { this.sung += dt; this.clear += dt * (1 - 2 * Math.abs(midi - Math.round(midi))); if (this.last && Math.abs(midi - this.last) < 0.5) this.held += dt; } this.last = midi;
  }
  get parts() { const n = this.sung || 1, p = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 100); return { clear: p((this.clear / n - 0.4) / 0.4), held: p(this.held / n / 0.8), sung: p(this.sung / (this.all || 1) / 0.35) }; }
  get value() { const { clear, held, sung } = this.parts; return this.sung < 8 ? null : Math.round(40 + 0.6 * (clear * 0.4 + held * 0.3 + sung * 0.3)); }
}
