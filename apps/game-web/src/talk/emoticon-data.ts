import { shown } from '../ui/shown.ts';
import { APP_FONT } from '../ui/font.ts';
import { liveOf, PACKS, type LivePack } from './emo-live-data.ts';
/** 까까바 이모티콘: 직접 그린 캐릭터 열에 표정과 소품을 합쳐 만든다. 그림 파일도 남의 그림도 없다 */
export const EMOTICON = 'com.kkakkabatalk.emoticon';
export type Theme = 'day' | 'work' | 'love' | 'meal' | 'hello' | 'cheer' | 'reply' | 'school' | 'trip' | 'play' | 'weather' | 'party' | 'family' | 'deal';
export const THEME: Record<Theme, string> = { day: '매일', work: '회사', love: '마음', meal: '밥과 가족', hello: '인사', cheer: '응원', reply: '짧은 대답', school: '학교', trip: '나들이', play: '놀이', weather: '날씨', party: '기념일', family: '우리 집', deal: '거래' };
/** 포인트로 받는 묶음의 처음 값. 여기 없는 주제는 무료. 관리자가 바꾸면 서버가 보낸 값을 쓴다(Services/Emoticons.php의 PRICE와 같은 묶음) */
export const PRICE: Partial<Record<Theme | 'live', number>> = { live: 300, day: 200, hello: 200, cheer: 200 };
/** 서버가 지금 포인트로 받는다고 알려 준 묶음. 포인트 샵이 열리기 전에는 비어 있어 모두 무료로 쓴다 */
let paid: ReadonlySet<string> = new Set();
export const setPaid = (v: unknown) => { paid = new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string' && Object.hasOwn(PRICE, x)) : []); };
const priceOf = (t: Theme | 'live') => !paid.has(t) ? 0 : PRICE[t] === 200 ? shown('rules.emoBasic', 200) : shown('rules.emoSpecial', 300);
export const WHO: Record<string, string> = { kabi: '까비', posil: '포실이', mungge: '뭉게', kkumul: '꾸물이', mallang: '말랑이', kokkok: '콕콕이', nyang: '냥냥이', tosun: '토순이', gomgom: '곰곰이', ppiyak: '삐약이' };
export interface EmoSet { id: string; who: string; theme: Theme; name: string; price: number; tone: string; live?: LivePack }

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
  nyang: { y: 60, art: p('M26 66L28 26l18 12q14-4 28 0l18-12 2 40c0 26-16 36-34 36S26 92 26 66z', '#ffd9a8') + p('M54 38v8m12-8v8M20 72l12 2m-12 10l12-4m68-8l-12 2m12 10l-12-4', 'none', `stroke="${INK}" stroke-width="3" stroke-linecap="round"`) },
  tosun: { y: 64, art: p('M48 42C36 26 36 4 46 4s14 20 12 36zM72 42c12-16 12-38 2-38S60 24 62 40z', '#fff') + `<ellipse cx="60" cy="70" rx="37" ry="33" fill="#fff" ${L}/>` + p('M47 32c-4-8-4-18-1-20m27 20c4-8 4-18 1-20', 'none', 'stroke="#ffb3c7" stroke-width="5" stroke-linecap="round"') },
  gomgom: { y: 62, art: p('M20 36a13 13 0 0 1 26-4zM100 36a13 13 0 0 0-26-4z', '#b98a5e') + `<ellipse cx="60" cy="66" rx="41" ry="36" fill="#b98a5e" ${L}/><ellipse cx="60" cy="77" rx="17" ry="12" fill="#f0d9bd"/>` },
  ppiyak: { y: 58, art: p('M60 28c-8-4-8-14-2-16m2 16c2-10 10-12 14-8') + p('M50 100v10m20-10v10', 'none', 'stroke="#ff9f43" stroke-width="5" stroke-linecap="round"') + `<ellipse cx="60" cy="65" rx="38" ry="37" fill="#ffe066" ${L}/>` + p('M22 66c-10 4-10 14-2 18m78-18c10 4 10 14 2 18', '#ffd23f') + p('M54 63h12l-6 8z', '#ff9f43', `stroke="${INK}" stroke-width="3" stroke-linejoin="round"`) },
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
  gift: p('M84 90h28v20H84z', '#ff8a5c') + p('M81 82h34v9H81z', '#ffd23f') + p('M98 82v28m0-28c-12-14-18 0 0 0 18 0 12-14 0 0'), cake: p('M81 94h34v17H81z', '#fff') + p('M83 97q4 7 8 0t8 0 8 0 6 0', 'none', 'stroke="#ff7aa8" stroke-width="5" stroke-linecap="round"') + p('M98 92V82') + c(98, 77, 4.5, '#ffc21a'),
  umb: p('M80 32c2-26 34-26 36 0z', '#4aa8ff') + p('M98 32v16c0 7 9 7 9 0'), rain: p('M88 30c-9 0-9-12 0-13 3-11 18-10 19 0 9 0 9 13 0 13z', '#cfe6ff') + p('M90 38l-3 7m12-7l-3 7m12-7l-3 7', 'none', 'stroke="#4aa8ff" stroke-width="4" stroke-linecap="round"'), snow: p('M100 9v30M87 16l26 16m0-16L87 32', 'none', 'stroke="#6bb8ff" stroke-width="5" stroke-linecap="round"'),
  book: p('M79 90q10-6 19 0v21q-9-6-19 0zM98 90q9-6 19 0v21q-10-6-19 0z', '#fff'), note: p('M96 38V16l17-5v22') + c(91, 38, 6, INK) + c(108, 33, 6, INK), plane: p('M82 27l34-16-10 34-9-11z', '#fff') + p('M97 34l19-23'), game: p('M84 90h28c6 0 6 20 0 20-4 0-5-5-7-5H91c-2 0-3 5-7 5-6 0-6-20 0-20z', '#b48cff') + c(89, 98, 2.5, '#fff') + c(107, 98, 2.5, '#fff'),
  ball: `<circle cx="101" cy="98" r="14" fill="#fff" ${L}/>` + p('M101 91l7 5-3 8h-8l-3-8z', INK, ''), fire: p('M102 9c12 11 15 20 9 28-5 6-16 6-20 0-4-8 1-12 3-18 4 3 5 5 5 8 4-5 5-11 3-18z', '#ff8a3c'), box: p('M81 87h34v23H81z', '#d9a066') + p('M81 95h34m-17-8v11'), money: p('M79 91h38v19H79z', '#5cc68a') + c(98, 100.5, 5, '#fff'), home: p('M84 98h28v13H84z', '#fff') + p('M79 99l19-16 19 16z', '#ff8a5c'),
};
/** 말 | 눈 | 입 | 소품 | 움직임 */
const LINES: Record<Theme, string[]> = {
  day: ['안녕|happy|open|hi|sway', '고마워|happy|smile|hearts|hop', '하하하|happy|open||shake', '엉엉|cry|sad||sway', '최고|star|open|thumb|pop', '미안해|shut|sad|sweat|sway', '잘 자|shut|smile|moon|sway', '뭐 해?|dot|o|ask|sway', '헉|wide|o|bang|pop', '좋아|happy|smile|ok|hop', '싫어|angry|flat||shake', '축하해|happy|open|party|hop'],
  work: ['출근했어요|dot|flat|bag|sway', '퇴근해요|star|open|bag|hop', '네|dot|smile|ok|pop', '확인했어요|happy|smile|ok|hop', '회의 중이에요|shut|flat|clock|sway', '커피가 필요해|shut|o|coffee|sway', '조금만 기다려요|wide|flat|sweat|shake', '수고했어요|happy|smile|spark|hop', '벌써 월요일?|wide|sad|bang|pop', '아직 일해요|cry|flat|clock|sway', '도와주세요|wide|o|sweat|shake', '쉬는 날이에요|happy|open|sun|hop'],
  love: ['사랑해|heart|smile|hearts|hop', '보고 싶어|cry|sad|heart|sway', '안아 줘|shut|smile|hearts|sway', '두근두근|heart|o|heart|pop', '삐졌어|angry|sad||shake', '화났어|angry|flat|mad|shake', '뽀뽀|shut|kiss|heart|pop', '내 편이야|happy|open|thumb|hop', '미안해, 응?|wide|sad|sweat|sway', '꽃 받아|happy|smile|flower|hop', '어디야?|dot|o|ask|sway', '같이 가자|star|open|hi|hop'],
  meal: ['밥 먹었어?|dot|o|bowl|sway', '배고파|cry|sad|bowl|shake', '맛있다|heart|eat|bowl|hop', '잘 먹겠습니다|happy|open|bowl|pop', '배불러|shut|smile|zzz|sway', '커피 한잔?|happy|smile|coffee|sway', '조심히 와|dot|smile|hi|sway', '건강 챙겨|happy|smile|sun|hop', '전화해 줘|wide|o|phone|shake', '사랑해요|happy|smile|hearts|hop', '잘 잤어?|happy|open|sun|sway', '힘내|star|open|spark|pop'],
  hello: ['좋은 아침|happy|open|sun|sway', '반가워요|star|open|hi|hop', '오랜만이야|wide|open|hi|pop', '어서 와요|happy|smile|home|sway', '다녀올게|dot|smile|bag|hop', '다녀왔어|shut|smile|home|sway', '또 만나요|happy|smile|hi|sway', '내일 봐|dot|smile|moon|sway', '잘 지냈어?|dot|o|ask|sway', '처음 뵙겠습니다|dot|smile|flower|sway', '좋은 하루 보내세요|happy|open|spark|hop', '푹 쉬어요|shut|smile|zzz|sway'],
  cheer: ['할 수 있어|star|open|fire|hop', '파이팅|star|open|spark|pop', '괜찮아|shut|smile|heart|sway', '잘하고 있어|happy|smile|thumb|hop', '고생 많았어|shut|smile|coffee|sway', '옆에 있을게|happy|smile|hearts|sway', '천천히 해도 돼|dot|smile|clock|sway', '멋지다|star|o|spark|pop', '한 번 더|angry|smile|fire|shake', '믿고 있어|heart|smile|thumb|sway', '울지 마|wide|sad|flower|sway', '오늘도 힘내|happy|open|sun|hop'],
  reply: ['응|dot|smile||pop', '아니|dot|flat||shake', '알겠어|happy|smile|ok|hop', '글쎄|dot|flat|ask|sway', '진짜?|wide|o|ask|pop', '맞아|star|smile|ok|hop', '잠깐만|wide|o|clock|shake', '지금 갈게|star|open|bang|hop', '나중에 연락할게|dot|smile|phone|sway', '몰라|shut|flat|sweat|shake', '당연하지|happy|open|thumb|pop', '말도 안 돼|wide|open|bang|shake'],
  school: ['공부 중|dot|flat|book|sway', '시험 잘 봐|star|open|book|hop', '숙제 했어?|dot|o|ask|sway', '졸려|shut|o|zzz|sway', '수업 끝|star|open|spark|hop', '지각이다|wide|open|clock|shake', '백 점|happy|open|party|pop', '망했다|cry|sad|sweat|shake', '같이 공부하자|happy|smile|book|hop', '급식 뭐야?|heart|o|bowl|pop', '방학이다|star|open|sun|hop', '집에 가자|happy|smile|home|sway'],
  trip: ['여행 가자|star|open|plane|hop', '출발|happy|open|plane|pop', '도착했어|star|smile|bang|hop', '어디로 갈까?|dot|o|ask|sway', '짐 쌌어?|wide|o|bag|shake', '길이 막혀|shut|flat|clock|sway', '사진 찍자|happy|open|phone|pop', '경치 좋다|star|o|spark|sway', '바다 보러 가자|heart|open|sun|hop', '기념품 사 갈게|happy|smile|gift|hop', '또 가고 싶다|shut|smile|heart|sway', '잘 다녀와|dot|smile|hi|sway'],
  play: ['한 판 할래?|star|smile|game|hop', '이겼다|star|open|party|hop', '졌다|cry|flat|sweat|sway', '다시 하자|angry|smile|game|shake', '노래하자|happy|open|note|sway', '춤추자|heart|open|note|shake', '운동하자|star|smile|ball|hop', '골인|star|open|ball|pop', '심심해|shut|flat||sway', '영화 볼래?|dot|smile|ask|sway', '책 읽는 중|dot|flat|book|sway', '재미있다|happy|open|spark|pop'],
  weather: ['비 온다|dot|flat|rain|sway', '우산 챙겨|wide|o|umb|shake', '눈 온다|star|open|snow|hop', '추워|shut|flat|snow|shake', '더워|shut|o|fire|sway', '날씨 좋다|happy|open|sun|hop', '감기 조심해|dot|smile|heart|sway', '봄이다|happy|smile|flower|sway', '옷 따뜻하게 입어|dot|o|snow|sway', '미세먼지 조심|shut|flat|sweat|shake', '달이 예뻐|star|smile|moon|sway', '산책 가자|happy|open|sun|hop'],
  party: ['생일 축하해|happy|open|cake|hop', '선물이야|heart|smile|gift|pop', '새해 복 많이 받아|happy|smile|sun|sway', '메리 크리스마스|star|open|snow|hop', '합격 축하해|star|open|party|pop', '결혼 축하해|heart|open|hearts|hop', '기념일이야|heart|smile|cake|sway', '건배|happy|open|coffee|pop', '풍성한 한가위|happy|smile|moon|sway', '초대할게|star|smile|home|hop', '고마운 마음|shut|smile|flower|sway', '최고의 날|star|open|spark|hop'],
  family: ['엄마 사랑해요|heart|smile|hearts|hop', '아빠 최고|star|open|thumb|pop', '집에 언제 와?|dot|o|home|sway', '장 보러 가자|happy|smile|bag|hop', '용돈 고마워요|star|open|money|hop', '청소하자|star|smile|spark|shake', '밥 다 됐어|happy|open|bowl|pop', '약 드셨어요?|dot|o|clock|sway', '도착하면 전화해|wide|smile|phone|sway', '아이 재웠어|shut|smile|moon|sway', '우리 가족 최고|happy|open|home|hop', '오래오래 건강하세요|happy|smile|flower|sway'],
  deal: ['아직 있나요?|dot|o|ask|sway', '살게요|star|smile|ok|hop', '팔렸어요|happy|flat|bang|pop', '주문할게요|happy|smile|bag|hop', '택배 보냈어요|star|smile|box|hop', '잘 받았어요|happy|open|box|pop', '감사합니다|happy|smile|flower|sway', '깎아 주세요|heart|sad|money|sway', '예약했어요|dot|smile|clock|hop', '곧 도착해요|star|open|sweat|shake', '마음에 들어요|heart|open|spark|hop', '다음에 또 올게요|happy|smile|hi|sway'],
};
const S = (who: string, theme: Theme, name: string, tone: string): EmoSet => ({ id: `${who}-${theme}`, who, theme, name, get price() { return priceOf(theme); }, tone });
const FIRST: readonly EmoSet[] = [
  S('kokkok', 'work', '콕콕이의 회사 생활', '#ffd9c7'), S('mallang', 'love', '말랑이의 고백', '#dcf2cb'), S('kkumul', 'meal', '꾸물이네 밥상', '#ffdcea'), S('kabi', 'work', '까비는 근무 중', '#d8deee'),
  S('mungge', 'love', '뭉게뭉게 마음', '#cfe6ff'), S('posil', 'meal', '포실이 밥 먹자', '#f9e3bd'), S('kkumul', 'love', '꾸물이는 네 편', '#ffd0e2'), S('mallang', 'work', '말랑 직장인', '#e4f5d4'),
  S('mungge', 'meal', '뭉게네 아침', '#ddefff'), S('kokkok', 'day', '콕콕이의 하루', '#ffe6b8'), S('kabi', 'day', '안녕, 까비', '#e8ecf6'), S('posil', 'day', '포실포실 매일', '#fbe9cd'),
];
const TONE = ['#ffe6b8', '#dcf2cb', '#ffdcea', '#ddefff', '#e8ddff'];
/** 새로 만든 것이 앞. 먼저 만든 열두 세트는 고유한 이름을 그대로 쓴다 */
export const SETS: readonly EmoSet[] = [...(Object.keys(THEME) as Theme[]).reverse().flatMap((t, i) => Object.keys(WHO).reverse().filter((w) => !FIRST.some((s) => s.id === `${w}-${t}`)).map((w, j) => S(w, t, `${WHO[w]}의 ${THEME[t]}`, TONE[(i + j) % TONE.length]!))), ...FIRST];
/** 움직이는 이모티콘: 캐릭터와 글자가 함께 움직인다. 그림은 emo-live.ts가 그린다 */
export const LIVE: readonly EmoSet[] = PACKS.map((p) => ({ id: p.id, who: 'live', theme: 'hello', name: p.name, get price() { return priceOf('live'); }, tone: p.tone, live: p }));
export const EVERY: readonly EmoSet[] = [...LIVE, ...SETS];
export const setOf = (id: unknown) => EVERY.find((s) => s.id === id);
const line = (s: EmoSet, n: number) => LINES[s.theme][n]!.split('|') as [string, string, string, string, string];
export const EACH = 12;
export const emoText = (s: EmoSet, n: number) => s.live ? liveOf(s.live, n).text : line(s, n)[0];
export const emoMotion = (s: EmoSet, n: number) => line(s, n)[4];
export function emoSvg(s: EmoSet, n: number) {
  const [, eyes, lips, prop] = line(s, n), b = BODY[s.who]!, my = b.y + (s.who === 'kabi' || s.who === 'ppiyak' ? 17 : 11), cheek = s.who === 'kokkok' ? 17 : 24;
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
/** 내 이모티콘: 대화방에 보일 묶음과 순서. 고른 적이 없으면 가진 것을 모두 보인다 */
export function chosen(v: Record<string, unknown> | undefined, owned: readonly EmoSet[]): EmoSet[] {
  if (!Array.isArray(v?.use)) return [...owned]; const use = v.use as unknown[]; return [...new Set(use)].flatMap((id) => owned.find((s) => s.id === id) ?? []);
}
/** 즐겨찾기: 별표한 이모티콘. 48개까지 */
export const starOf = (v: Record<string, unknown> | undefined): EmoRef[] => (Array.isArray(v?.star) ? v.star : []).map(readEmo).filter((x) => x !== null).slice(0, 48);
export const starred = (v: Record<string, unknown> | undefined, s: EmoSet, n: number) => starOf(v).some((x) => x.set.id === s.id && x.n === n);
export const toggleStar = (v: Record<string, unknown> | undefined, s: EmoSet, n: number) => { const rest = starOf(v).filter((x) => x.set.id !== s.id || x.n !== n), on = !starred(v, s, n); return { ...v, star: [...(on ? [{ set: s.id, n }] : []), ...rest.map((x) => ({ set: x.set.id, n: x.n }))].slice(0, 48) }; };
export const emoContent = (s: EmoSet, n: number) => ({ msgtype: 'm.text', body: `(이모티콘) ${emoText(s, n)}`, [EMOTICON]: { set: s.id, n } });
/** 최근에 쓴 것이 앞으로, 24개까지 */
export const recentOf = (v: Record<string, unknown> | undefined): EmoRef[] => (Array.isArray(v?.recent) ? v.recent : []).map(readEmo).filter((x) => x !== null).slice(0, 24);
export const usedEmo = (v: Record<string, unknown> | undefined, s: EmoSet, n: number) => ({ ...v, recent: [{ set: s.id, n }, ...recentOf(v).filter((x) => x.set.id !== s.id || x.n !== n).map((x) => ({ set: x.set.id, n: x.n }))].slice(0, 24) });
/** 이모지 전체: 글자표 구간에서 그림으로 보이는 것만 고른다. 목록을 따로 싣지 않아 가볍다 */
const EMOJI_RANGE: [string, number[]][] = [
  ['표정', [0x1f600, 0x1f64f, 0x1f910, 0x1f92f, 0x1f970, 0x1f97a, 0x1f493, 0x1f49f, 0x1f90d, 0x1f90e, 0x1f9e1, 0x1f9e1]], ['사람과 손', [0x1f440, 0x1f450, 0x1f464, 0x1f487, 0x1f90c, 0x1f93e, 0x1f9d0, 0x1f9df]],
  ['동물과 자연', [0x1f400, 0x1f43f, 0x1f980, 0x1f9ae, 0x1f300, 0x1f320, 0x1f330, 0x1f344]], ['먹을거리', [0x1f32d, 0x1f37f, 0x1f950, 0x1f96f, 0x1f9c0, 0x1f9cb]], ['놀이와 축하', [0x1f380, 0x1f3d3, 0x1f940, 0x1f94f]],
  ['탈것과 장소', [0x1f680, 0x1f6d2, 0x1f6eb, 0x1f6fa, 0x1f3e0, 0x1f3f0, 0x1f5fb, 0x1f5ff]], ['물건', [0x1f451, 0x1f463, 0x1f488, 0x1f53d, 0x1f97b, 0x1f97f, 0x1f9e0, 0x1f9ff]], ['기호', [0x2600, 0x27bf, 0x2b1b, 0x2b55, 0x1f54b, 0x1f567]],
];
export const allEmoji = (): [string, string[]][] => { const seen = new Set<string>();
  return EMOJI_RANGE.map(([name, r]) => { const out: string[] = []; for (let i = 0; i < r.length; i += 2) for (let n = r[i]!; n <= r[i + 1]!; n++) { const x = String.fromCodePoint(n); if (/\p{Emoji_Presentation}/u.test(x) && !seen.has(x)) { seen.add(x); out.push(x); } } return [name, out]; }); };
