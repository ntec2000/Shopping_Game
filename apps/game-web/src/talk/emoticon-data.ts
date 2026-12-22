import { APP_FONT } from '../ui/font.ts';
/** 까까바 이모티콘: 직접 그린 캐릭터 여섯에 표정과 소품을 합쳐 만든다. 그림 파일도 남의 그림도 없다 */
export const EMOTICON = 'com.kkakkabatalk.emoticon';
export type Theme = 'day' | 'work' | 'love' | 'meal';
export const THEME: Record<Theme, string> = { day: '매일', work: '회사', love: '마음', meal: '밥과 가족' };
export interface EmoSet { id: string; who: string; theme: Theme; name: string; price: number; tone: string }

const INK = '#20232b', L = `stroke="${INK}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"`;
const c = (x: number, y: number, r: number, fill: string) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const p = (d: string, fill = 'none', line = L) => `<path d="${d}" fill="${fill}" ${line}/>`;
/** 몸. y는 얼굴 높이 */
const BODY: Record<string, { y: number; art: string }> = {
  kabi: { y: 56, art: p('M84 84l28 12-7 8-30-8z', '#2b3346') + p('M50 100v10m20-10v10') + `<ellipse cx="60" cy="62" rx="39" ry="41" fill="#2b3346" ${L}/>` + p('M60 40c15-13 32 2 27 23-4 23-17 35-27 35s-23-12-27-35c-5-21 12-36 27-23z', '#fff', '') + p('M54 61h12l-6 8z', '#ffb02e', `stroke="${INK}" stroke-width="3" stroke-linejoin="round"`) },
  posil: { y: 58, art: p('M34 32c16-18 46-14 55 4 10 20 9 46-7 58s-44 9-54-6c-10-17-8-40 6-56z', '#e6b873') + c(42, 88, 2.5, '#b9833c') + c(50, 94, 2, '#b9833c') + c(84, 46, 2.5, '#b9833c') },
  mungge: { y: 66, art: p('M34 98c-22 0-28-27-9-35-2-22 21-32 36-19 15-13 37-3 35 19 18 8 12 35-9 35z', '#dff0ff') },
  kkumul: { y: 56, art: p('M25 62c0-54 70-54 70 0v26c0 12-13 12-13 1 0 14-15 14-15 1 0 14-16 14-16 0 0 13-14 12-14-1 0 11-12 11-12-1z', '#f7a3c4') + c(38, 32, 3, '#fff') + c(46, 26, 2, '#fff') },
  mallang: { y: 64, art: p('M60 28c34 0 47 24 45 44-2 21-21 27-45 27s-43-6-45-27c-2-20 11-44 45-44z', '#c3e5a6') + c(32, 48, 2.5, '#fff') + c(40, 40, 2, '#fff') + c(90, 82, 2.5, '#fff') },
  kokkok: { y: 52, art: p('M40 70H28c-8 0-10-6-10-12V48', 'none', `stroke="${INK}" stroke-width="18" stroke-linecap="round"`) + p('M40 70H28c-8 0-10-6-10-12V48', 'none', 'stroke="#5cc68a" stroke-width="11" stroke-linecap="round"') + p('M38 90V40c0-30 46-30 46 0v50z', '#5cc68a') + p('M34 84h54l-6 26H40z', '#ff8a5c') + c(61, 15, 7, '#ffd23f') + c(61, 15, 3, '#ff8a5c') },
};
const eye = (x: number, y: number, kind: string): string => ({
  dot: c(x, y, 4.5, INK) + c(x + 1.5, y - 1.5, 1.5, '#fff'), wide: c(x, y, 7, '#fff') + `<circle cx="${x}" cy="${y}" r="7" fill="none" stroke="${INK}" stroke-width="3"/>` + c(x, y, 3, INK),
  happy: p(`M${x - 6} ${y + 2}q6-9 12 0`), shut: p(`M${x - 6} ${y}q6 5 12 0`), heart: p(`M${x} ${y + 7}c-12-8-7-16 0-10 7-6 12 2 0 10z`, '#ff4d6d', ''),
  star: p(`M${x} ${y - 8}l2 6 6 2-6 2-2 6-2-6-6-2 6-2z`, '#ffc21a', `stroke="${INK}" stroke-width="2"`), cry: p(`M${x - 6} ${y}q6 5 12 0`) + p(`M${x} ${y + 6}v16`, 'none', 'stroke="#4aa8ff" stroke-width="6" stroke-linecap="round"'),
  angry: c(x, y + 1, 4.5, INK) + p(x < 60 ? `M${x - 7} ${y - 9}l12 5` : `M${x + 7} ${y - 9}l-12 5`) } as Record<string, string>)[kind] ?? '';
const mouth = (y: number, kind: string): string => ({ smile: p(`M53 ${y}q7 7 14 0`), open: p(`M51 ${y - 1}h18q-2 13-9 13t-9-13z`, '#ff6b7d'), flat: p(`M54 ${y + 2}h12`), sad: p(`M53 ${y + 5}q7-7 14 0`), o: `<ellipse cx="60" cy="${y + 4}" rx="4" ry="5.5" fill="#ff6b7d" ${L}/>`, kiss: p(`M58 ${y - 1}q6 2 0 4 6 2 0 4`), eat: p(`M50 ${y}q10 12 20 0z`, '#ff6b7d') } as Record<string, string>)[kind] ?? '';
const T = (x: number, y: number, size: number, text: string, fill = INK) => `<text x="${x}" y="${y}" font-family="${APP_FONT}" font-weight="800" font-size="${size}" fill="${fill}" stroke="#fff" stroke-width="4" paint-order="stroke">${text}</text>`;
const heart = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})">${p('M0 8c-16-10-9-21 0-13 9-8 16 3 0 13z', '#ff4d6d')}</g>`;
const PROP: Record<string, string> = {
  '': '', hi: p('M98 46c-4-12 2-18 8-12s4 16-4 18z', '#ffe1c2') + p('M112 22l4-6m-12 2l0-7'), heart: heart(100, 24, 1), hearts: heart(100, 24, 1) + heart(20, 34, .7), zzz: T(88, 34, 16, 'z') + T(100, 20, 20, 'Z'), sweat: p('M98 24c8 11 8 18 0 18s-8-7 0-18z', '#7cc8ff'),
  spark: p('M100 14l4 10 10 4-10 4-4 10-4-10-10-4 10-4z', '#ffd23f') + p('M18 30l2 5 5 2-5 2-2 5-2-5-5-2 5-2z', '#ffd23f', ''), party: p('M96 44l8-28 14 14z', '#b48cff') + c(92, 12, 4, '#ff4d6d') + c(22, 22, 4, '#4aa8ff') + c(34, 10, 3, '#ffc21a') + c(12, 40, 3, '#5cc68a'),
  bowl: p('M34 92h52c0 18-12 24-26 24s-26-6-26-24z', '#ff5d5d') + p('M38 92q22-18 44 0z', '#fff'), bag: p('M82 84h30v26H82z', '#a86a3d') + p('M90 84v-6h14v6'), moon: p('M106 12a16 16 0 1 0 8 26 18 18 0 0 1-8-26z', '#ffd23f'), mad: p('M94 18q8 2 6 10m14-10q-8 2-6 10m-8 12q2-8-6-8m14 8q-2-8 6-8', 'none', 'stroke="#ff3b3b" stroke-width="4" stroke-linecap="round"'),
  bang: T(94, 38, 34, '!', '#ff3b3b'), ask: T(92, 38, 32, '?', '#3b6dff'), thumb: p('M92 92h-6v22h22c8 0 10-22 4-22h-10c4-12-4-16-6-10z', '#ffe1c2'), coffee: p('M84 88h24l-3 26H87z', '#fff') + p('M86 96h20l-1 9H88z', '#a86a3d', '') + p('M92 82q-4-5 0-9m9 9q-4-5 0-9'), flower: p('M98 72v38') + c(90, 62, 7, '#ff7aa8') + c(106, 62, 7, '#ff7aa8') + c(98, 54, 7, '#ff7aa8') + c(98, 70, 7, '#ff7aa8') + c(98, 62, 6, '#ffd23f'),
  ok: p('M86 20l10 12 18-22', 'none', 'stroke="#18a957" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"'), phone: p('M88 76h18v36H88z', '#3b4a6b') + p('M92 82h10v20H92z', '#bfe4ff', ''), clock: c(100, 26, 14, '#fff') + `<circle cx="100" cy="26" r="14" fill="none" ${L}/>` + p('M100 18v8l6 4'), sun: c(100, 26, 10, '#ffc21a') + p('M100 8v4m0 28v4m18-18h-4m-28 0h-4m29-13l-3 3m-20 20l-3 3m26 0l-3-3m-20-20l-3-3', 'none', 'stroke="#ffc21a" stroke-width="4" stroke-linecap="round"'),
};
/** 말 | 눈 | 입 | 소품 | 움직임 */
const LINES: Record<Theme, string[]> = {
  day: ['안녕|happy|open|hi|sway', '고마워|happy|smile|hearts|hop', '하하하|happy|open||shake', '엉엉|cry|sad||sway', '최고|star|open|thumb|pop', '미안해|shut|sad|sweat|sway', '잘 자|shut|smile|moon|sway', '뭐 해?|dot|o|ask|sway', '헉|wide|o|bang|pop', '좋아|happy|smile|ok|hop', '싫어|angry|flat||shake', '축하해|happy|open|party|hop'],
  work: ['출근했어요|dot|flat|bag|sway', '퇴근해요|star|open|bag|hop', '네|dot|smile|ok|pop', '확인했어요|happy|smile|ok|hop', '회의 중이에요|shut|flat|clock|sway', '커피가 필요해|shut|o|coffee|sway', '조금만 기다려요|wide|flat|sweat|shake', '수고했어요|happy|smile|spark|hop', '벌써 월요일?|wide|sad|bang|pop', '아직 일해요|cry|flat|clock|sway', '도와주세요|wide|o|sweat|shake', '쉬는 날이에요|happy|open|sun|hop'],
  love: ['사랑해|heart|smile|hearts|hop', '보고 싶어|cry|sad|heart|sway', '안아 줘|shut|smile|hearts|sway', '두근두근|heart|o|heart|pop', '삐졌어|angry|sad||shake', '화났어|angry|flat|mad|shake', '뽀뽀|shut|kiss|heart|pop', '내 편이야|happy|open|thumb|hop', '미안해, 응?|wide|sad|sweat|sway', '꽃 받아|happy|smile|flower|hop', '어디야?|dot|o|ask|sway', '같이 가자|star|open|hi|hop'],
  meal: ['밥 먹었어?|dot|o|bowl|sway', '배고파|cry|sad|bowl|shake', '맛있다|heart|eat|bowl|hop', '잘 먹겠습니다|happy|open|bowl|pop', '배불러|shut|smile|zzz|sway', '커피 한잔?|happy|smile|coffee|sway', '조심히 와|dot|smile|hi|sway', '건강 챙겨|happy|smile|sun|hop', '전화해 줘|wide|o|phone|shake', '사랑해요|happy|smile|hearts|hop', '잘 잤어?|happy|open|sun|sway', '힘내|star|open|spark|pop'],
};
const S = (who: string, theme: Theme, name: string, price: number, tone: string): EmoSet => ({ id: `${who}-${theme}`, who, theme, name, price, tone });
/** 새로 만든 것이 앞 */
export const SETS: readonly EmoSet[] = [
  S('kokkok', 'work', '콕콕이의 회사 생활', 300, '#ffd9c7'), S('mallang', 'love', '말랑이의 고백', 300, '#dcf2cb'), S('kkumul', 'meal', '꾸물이네 밥상', 200, '#ffdcea'), S('kabi', 'work', '까비는 근무 중', 300, '#d8deee'),
  S('mungge', 'love', '뭉게뭉게 마음', 300, '#cfe6ff'), S('posil', 'meal', '포실이 밥 먹자', 200, '#f9e3bd'), S('kkumul', 'love', '꾸물이는 네 편', 300, '#ffd0e2'), S('mallang', 'work', '말랑 직장인', 300, '#e4f5d4'),
  S('mungge', 'meal', '뭉게네 아침', 200, '#ddefff'), S('kokkok', 'day', '콕콕이의 하루', 200, '#ffe6b8'), S('kabi', 'day', '안녕, 까비', 0, '#e8ecf6'), S('posil', 'day', '포실포실 매일', 0, '#fbe9cd'),
];
export const setOf = (id: unknown) => SETS.find((s) => s.id === id);
const line = (s: EmoSet, n: number) => LINES[s.theme][n]!.split('|') as [string, string, string, string, string];
export const EACH = 12;
export const emoText = (s: EmoSet, n: number) => line(s, n)[0];
export const emoMotion = (s: EmoSet, n: number) => line(s, n)[4];
export function emoSvg(s: EmoSet, n: number) {
  const [, eyes, lips, prop] = line(s, n), b = BODY[s.who]!, my = b.y + (s.who === 'kabi' ? 17 : 11), cheek = s.who === 'kokkok' ? 17 : 24;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">${b.art}<g fill="#ff8fa3" opacity=".55"><circle cx="${60 - cheek}" cy="${b.y + 9}" r="5"/><circle cx="${60 + cheek}" cy="${b.y + 9}" r="5"/></g>${eye(47, b.y, eyes)}${eye(73, b.y, eyes)}${mouth(my, lips)}${PROP[prop] ?? ''}</svg>`;
}
export interface EmoRef { set: EmoSet; n: number }
/** 가진 묶음에서 글이나 묶음 이름으로 찾기. say는 고른 말로 옮긴 글 */
export function findEmo(q: string, sets: readonly EmoSet[], say: (t: string) => string = (t) => t): EmoRef[] {
  const f = (t: string) => t.toLowerCase().replace(/\s/g, ''), k = f(q); if (!k) return [];
  const all = sets.flatMap((set) => Array.from({ length: EACH }, (_, n) => ({ set, n }))), has = (t: string) => f(t).includes(k) || f(say(t)).includes(k), said = all.filter((x) => has(emoText(x.set, x.n)));
  return (said.length ? said : all.filter((x) => has(x.set.name))).slice(0, 48);
}
export function readEmo(v: unknown): EmoRef | null {
  const x = v as { set?: unknown; n?: unknown } | null | undefined, set = setOf(x?.set); return set && Number.isInteger(x!.n) && (x!.n as number) >= 0 && (x!.n as number) < EACH ? { set, n: x!.n as number } : null;
}
export const emoContent = (s: EmoSet, n: number) => ({ msgtype: 'm.text', body: `(이모티콘) ${emoText(s, n)}`, [EMOTICON]: { set: s.id, n } });
/** 최근에 쓴 것이 앞으로, 24개까지 */
export const recentOf = (v: Record<string, unknown> | undefined): EmoRef[] => (Array.isArray(v?.recent) ? v.recent : []).map(readEmo).filter((x) => x !== null).slice(0, 24);
export const usedEmo = (v: Record<string, unknown> | undefined, s: EmoSet, n: number) => ({ ...v, recent: [{ set: s.id, n }, ...recentOf(v).filter((x) => x.set.id !== s.id || x.n !== n).map((x) => ({ set: x.set.id, n: x.n }))].slice(0, 24) });
