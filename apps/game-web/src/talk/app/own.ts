/** 명함, 가계부, 반려동물 기록의 규칙. 화면과 저장소는 모른다 */
export const str = (v: unknown, n: number) => typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, n) : '';
const id = (v: unknown) => typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : crypto.randomUUID();
export const photoOf = (v: unknown) => typeof v === 'string' && v.length < 3_000_000 && /^data:image\/jpeg;base64,[\w+/=]+$/.test(v) ? v : '';
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
type Raw = Record<string, unknown>;

/* ── 명함 ── */
export const CARD_FIELDS = { name: '이름', en: '영문 이름', company: '회사', title: '직함', phone: '휴대전화', tel: '회사 전화', email: '이메일', address: '주소', web: '누리집', sns: 'SNS 주소' } as const;
export type CardField = keyof typeof CARD_FIELDS;
/** 명함 모양: 바탕(밝게·어둡게), 색, 왼쪽 위 로고(작은 그림). 대화로 보낼 때 함께 간다 */
export const CARD_LOOKS = { light: '밝은 명함', dark: '어두운 명함' } as const;
export const CARD_TONES = { violet: '보라', green: '초록', lime: '연두', red: '빨강', gold: '금색', mono: '검정' } as const;
export interface CardLook { look: keyof typeof CARD_LOOKS; tone: keyof typeof CARD_TONES; logo: string }
export const LOGO_MAX = 40_000; // 메시지 하나에 담기는 크기(64KB)를 넘지 않게
const own = <T extends object>(o: T, v: unknown, or: keyof T) => typeof v === 'string' && Object.hasOwn(o, v) ? v as keyof T : or;
export const cardLook = (v: Raw): CardLook => ({ look: own(CARD_LOOKS, v.look, 'light'), tone: own(CARD_TONES, v.tone, 'violet'), logo: typeof v.logo === 'string' && v.logo.length <= LOGO_MAX && /^data:image\/(png|webp|jpeg);base64,[\w+/=]+$/.test(v.logo) ? v.logo : '' });
export type CardInfo = Record<CardField, string>;
/** 만나거나 연락한 기록 */
export interface Met { d: string; place: string; note: string }
/** birth: 생일 'MM-DD', every: 안부를 전할 간격(달, 0이면 알리지 않음) */
export interface NameCard extends CardInfo, CardLook { id: string; tags: string[]; memo: string; photo: string; user: string; at: number; mine: boolean; birth: string; every: number; met: Met[] }
export const EVERY = { 0: '알리지 않음', 1: '한 달마다', 3: '석 달마다', 6: '여섯 달마다', 12: '한 해마다' } as const;
const birth = (v: unknown) => typeof v === 'string' && /^\d\d-\d\d$/.test(v) && isDay(`2000-${v}`) ? v : '';
const metOf = (v: unknown): Met[] => (Array.isArray(v) ? v as Raw[] : []).flatMap((x) => x && isDay(x.d) ? [{ d: x.d, place: str(x.place, 60).replace(/\n/g, ' '), note: str(x.note, 200) }] : []).sort((a, b) => b.d.localeCompare(a.d)).slice(0, 50);
const F = Object.keys(CARD_FIELDS) as CardField[];
export const cardInfo = (v: Raw): CardInfo => Object.fromEntries(F.map((k) => [k, str(v[k], k === 'address' ? 120 : 80).replace(/\n/g, ' ')])) as CardInfo;
export const cleanCard = (v: Raw): NameCard => ({ ...cardInfo(v), ...cardLook(v), id: id(v.id), tags: [...new Set((Array.isArray(v.tags) ? v.tags : []).map((t) => str(t, 16)).filter(Boolean))].slice(0, 10), memo: str(v.memo, 500), photo: photoOf(v.photo), user: /^@[^\s/#?]{1,200}:[^\s/#?]{1,200}$/.test(String(v.user)) ? String(v.user) : '', at: Number(v.at) || Date.now(), mine: v.mine === true, birth: birth(v.birth), every: Object.hasOwn(EVERY, String(v.every)) ? Number(v.every) : 0, met: metOf(v.met) });
const TITLES = /(대표이사|대표|이사장|이사|사장|회장|부장|차장|과장|대리|주임|사원|팀장|실장|본부장|센터장|원장|점장|지점장|매니저|디자이너|개발자|연구원|교수|변호사|세무사|노무사|회계사|공인중개사|기자|CEO|CTO|CFO|Manager|Director|Engineer|Designer)/i;
const COMPANY = /(주식회사|\(주\)|㈜|유한회사|회사|법인|재단|협회|연구소|병원|의원|약국|학교|대학|은행|상사|상회|물산|산업|전자|건설|기획|컴퍼니|스튜디오|\b(?:Inc|Corp|Co|Ltd|LLC|Company|Studio|Lab)\b)/i;
const unesc = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;:\\])/g, '$1').trim();
/** 다른 앱으로 보낼 명함: 전화·이메일은 고른 것만 넣는다 */
export const pickCard = (c: CardInfo, keep: { phone: boolean; email: boolean }): CardInfo => ({ ...c, phone: keep.phone ? c.phone : '', tel: keep.phone ? c.tel : '', email: keep.email ? c.email : '' });
/** 명함 글자(사진에서 읽은 글, QR의 vCard·MECARD)를 칸에 나눠 넣는다. 짐작이므로 화면에서 꼭 고칠 수 있게 펼친다 */
export function parseCard(text: string): Partial<CardInfo> {
  const t = text.slice(0, 4000).trim(), out: Partial<CardInfo> = {}, me = /^MECARD:/i.test(t);
  if (me || /^BEGIN:VCARD/i.test(t)) {
    for (const r of me ? t.slice(7).split(/(?<!\\);/) : t.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
      const i = r.indexOf(':'); if (i < 1) continue;
      const k = r.slice(0, i).toUpperCase(), n = k.split(';')[0]!.replace(/^.*\./, ''), v = unesc(r.slice(i + 1).replace(/(?<!\\);+/g, ' ')); if (!v) continue;
      if (n === 'FN' || (n === 'N' && !out.name)) out.name = v; else if (n === 'NICKNAME') out.en = v; else if (n === 'ORG') out.company = v; else if (n === 'TITLE') out.title = v; else if (n === 'EMAIL') out.email ??= v; else if (n === 'ADR') out.address = v.replace(/\s+/g, ' '); else if (n === 'URL') { if (out.web) out.sns ??= v; else out.web = v; }
      else if (n === 'TEL') { const p = /^(\+82[-\s]?1|01)\d/.test(v.replace(/[()]/g, '')) || k.includes('CELL') ? 'phone' : 'tel'; out[p] ??= v; }
    }
    return out;
  }
  const lines = t.split(/\r?\n/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean), used = new Set<string>();
  for (const l of lines) {
    const mail = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(l)?.[0]; if (mail) { out.email ??= mail; used.add(l); }
    const web = /\b(?:https?:\/\/|www\.)[^\s,]+/i.exec(l)?.[0]; if (web) { out.web ??= web; used.add(l); }
    for (const m of l.matchAll(/(?:\+82[-.\s]?|0)\d{1,2}[-.)\s]{0,2}\d{3,4}[-.\s]?\d{4}/g)) {
      used.add(l); if (/(fax|팩스|\bF\b)/i.test(l.slice(Math.max(0, m.index - 8), m.index))) continue;
      const n = m[0].replace(/[.)\s]+/g, '-').replace(/--+/g, '-'); out[/^(\+82-?1|01)/.test(n) ? 'phone' : 'tel'] ??= n;
    }
    if (!used.has(l) && /[가-힣]+(시|도|구|군)\s.*\d/.test(l) && /(로|길|동|읍|면|번지|층|호)/.test(l)) { out.address ??= l; used.add(l); }
  }
  const company = lines.find((l) => !used.has(l) && COMPANY.test(l)); if (company) { out.company = company; used.add(company); }
  const job = lines.find((l) => !used.has(l) && TITLES.test(l));
  if (job) { // "홍 길 동 / 영업팀 과장"처럼 이름과 직함이 한 줄에 있으면 나눈다
    used.add(job); const who = /^([가-힣](?:\s?[가-힣]){1,3})(?:\s*[/·|,]\s*|\s+)(.+)$/.exec(job);
    if (who && !TITLES.test(who[1]!) && TITLES.test(who[2]!)) { out.name = who[1]!.replace(/\s/g, ''); out.title = who[2]!; } else out.title = job;
  }
  const name = out.name ? undefined : lines.find((l) => !used.has(l) && (/^[가-힣](?:\s?[가-힣]){1,3}$/.test(l) || /^[A-Z][a-z]+(?: [A-Z][a-z.]+){1,2}$/.test(l)));
  if (name) out.name = /[가-힣]/.test(name) ? name.replace(/\s/g, '') : name;
  return out;
}
const esc = (s: string) => s.replace(/[\\,;]/g, '\\$&').replace(/\r?\n/g, '\\n');
export function toVcard(c: CardInfo) {
  const row = (k: string, v: string) => v ? [`${k}:${esc(v)}`] : [];
  return ['BEGIN:VCARD', 'VERSION:3.0', `N:${esc(c.name)};;;;`, `FN:${esc(c.name)}`, ...row('NICKNAME', c.en), ...row('ORG', c.company), ...row('TITLE', c.title), ...row('TEL;TYPE=CELL', c.phone), ...row('TEL;TYPE=WORK', c.tel), ...row('EMAIL', c.email), ...(c.address ? [`ADR;TYPE=WORK:;;${esc(c.address)};;;;`] : []), ...row('URL', c.web), ...row('URL', c.sns ?? ''), 'END:VCARD'].join('\r\n');
}
/** 마지막으로 만나거나 연락한 날. 기록이 없으면 명함을 넣은 날 */
export const lastMet = (c: NameCard) => c.met?.[0]?.d ?? new Date(c.at + 9 * 3_600_000).toISOString().slice(0, 10);
export interface Care { card: NameCard; kind: 'birthday' | 'hello'; left: number }
/** 챙길 사람: 이레 안에 생일인 사람과 안부 전할 날이 된 사람. today는 'YYYY-MM-DD' */
export function careOf(rows: readonly NameCard[], today: string): Care[] {
  const n = (d: string) => Date.parse(d) / 86_400_000, now = n(today), y = Number(today.slice(0, 4)), out: Care[] = [];
  for (const card of rows) {
    if (card.mine) continue;
    if (card.birth) { const on = (yy: number) => n(isDay(`${yy}-${card.birth}`) ? `${yy}-${card.birth}` : `${yy}-02-28`), left = (on(y) >= now ? on(y) : on(y + 1)) - now; if (left <= 7) out.push({ card, kind: 'birthday', left }); }
    if (card.every) { const at = new Date(`${lastMet(card)}T00:00:00Z`), d = at.getUTCDate(); at.setUTCDate(1); at.setUTCMonth(at.getUTCMonth() + card.every); at.setUTCDate(Math.min(d, new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 0)).getUTCDate())); const left = at.getTime() / 86_400_000 - now; if (left <= 0) out.push({ card, kind: 'hello', left }); }
  }
  return out.sort((a, b) => Number(a.kind === 'hello') - Number(b.kind === 'hello') || a.left - b.left);
}
const flat = (s: string) => s.toLowerCase().replace(/[\s-]/g, '');
export const findCards = (rows: readonly NameCard[], q: string, tag = '') => rows.filter((c) => !c.mine && (!tag || c.tags.includes(tag)) && [...F.map((k) => c[k]), c.memo, ...c.tags, ...(c.met ?? []).flatMap((x) => [x.place, x.note])].some((v) => flat(v).includes(flat(q)))).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
export const NAMECARD = 'com.kkakkabatalk.namecard';
export function cardOf(content: unknown): (CardInfo & CardLook) | null { const v = (content as Raw | null)?.[NAMECARD]; if (!v || typeof v !== 'object' || Array.isArray(v)) return null; const c = { ...cardInfo(v as Raw), ...cardLook(v as Raw) }; return c.name ? c : null; }

/* ── 가계부 ── */
export const CATS = { food: '식비', cafe: '카페·간식', shop: '장보기', cloth: '옷·미용', home: '집·생활', move: '교통', health: '병원·약', play: '취미·여행', study: '공부', gift: '경조사·선물', phone: '통신', etc: '기타', pay: '월급', side: '부수입', back: '돌려받음' } as const;
export type Cat = keyof typeof CATS;
export const INCOME: readonly Cat[] = ['pay', 'side', 'back'];
export interface Money { id: string; date: string; amount: number; cat: Cat; memo: string; photo: string; budget?: number }
export const BUDGET = 'budget'; // 한 달 예산을 담는 줄
export function cleanMoney(v: Raw): Money {
  const amount = Math.round(Number(String(v.amount ?? '').replace(/[,\s원]/g, '')));
  if (!(amount > 0 && amount <= 1e11)) throw new Error('금액을 숫자로 적어 주세요.'); if (!isDay(v.date)) throw new Error('날짜를 골라 주세요.');
  return { id: id(v.id), date: v.date, amount, cat: Object.hasOwn(CATS, String(v.cat)) ? v.cat as Cat : 'etc', memo: str(v.memo, 100), photo: photoOf(v.photo) };
}
export function monthOf(rows: readonly Money[], ym: string) {
  const list = rows.filter((x) => x.id !== BUDGET && x.date.startsWith(ym)).sort((a, b) => b.date.localeCompare(a.date)), by = new Map<Cat, number>(); let got = 0, out = 0;
  for (const x of list) if (INCOME.includes(x.cat)) got += x.amount; else { out += x.amount; by.set(x.cat, (by.get(x.cat) ?? 0) + x.amount); }
  const budget = rows.find((x) => x.id === BUDGET)?.budget ?? 0;
  return { list, in: got, out, by: [...by].sort((a, b) => b[1] - a[1]), budget, left: budget ? budget - out : 0 };
}
const nums = (l: string) => [...l.matchAll(/(?<![\d-])\d{1,3}(?:,\s?\d{3})+(?!\d)|(?<![\d,.-])\d{3,9}(?![\d,-])/g)].map((m) => Number(m[0].replace(/[,\s]/g, '')));
/** 영수증 글자에서 가게, 날짜, 합계. 못 찾은 칸은 비워 둔다 */
export function parseReceipt(text: string): { memo?: string; date?: string; amount?: number } {
  const lines = text.slice(0, 8000).split(/\r?\n/).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean); let amount = 0;
  for (const re of [/(받을|결제|청구|승인)\s*금\s*액/, /(합\s*계|총\s*액|총\s*금\s*액|total)/i]) { lines.forEach((l, i) => { if (re.test(l)) amount = Math.max(amount, ...(nums(l).length ? nums(l) : nums(lines[i + 1] ?? ''))); }); if (amount) break; }
  const date = [...lines.join('\n').matchAll(/(?<![\d-])(20\d\d|\d\d)\s?[-./년]\s?(\d{1,2})\s?[-./월]\s?(\d{1,2})(?!\d)/g)].map((d) => `${d[1]!.length === 2 ? '20' : ''}${d[1]}-${d[2]!.padStart(2, '0')}-${d[3]!.padStart(2, '0')}`).find(isDay);
  const memo = lines.map((l) => /^(?:매장명|상호명?|가맹점명?)\s*[:：]?\s*(.+)$/.exec(l)?.[1]).find(Boolean) ?? lines.find((l) => /[가-힣A-Za-z]{2}/.test(l) && !/(영수증|신용|카드|승인|사업자|전화|주소|대표|고객)/.test(l) && !nums(l).length);
  return { ...(memo ? { memo: memo.slice(0, 100) } : {}), ...(date ? { date } : {}), ...(amount ? { amount } : {}) };
}
/** 표 프로그램이 식으로 읽지 않게 = + - @ 로 시작하는 글 앞에 작은따옴표를 붙인다 */
export const csv = (rows: readonly (readonly string[])[]) => '\ufeff' + rows.map((r) => r.map((v) => `"${v.replace(/^(?=[=+\-@\t])/, "'").replaceAll('"', '""')}"`).join(',')).join('\r\n');
export const moneyCsv = (rows: readonly Money[]) => csv([['날짜', '구분', '종류', '금액', '메모'], ...rows.filter((x) => x.id !== BUDGET).sort((a, b) => a.date.localeCompare(b.date)).map((x) => [x.date, INCOME.includes(x.cat) ? '들어온 돈' : '나간 돈', CATS[x.cat], String(x.amount), x.memo])]);

/* ── 반려동물 ── */
export const LOGS = { weight: '몸무게', walk: '산책', meal: '밥·물', shot: '예방접종', vet: '병원', diary: '일기' } as const;
export type LogKind = keyof typeof LOGS;
export interface Pet { id: string; t: 'pet'; name: string; kind: string; birth: string; photo: string }
export interface PetLog { id: string; t: 'log'; pet: string; kind: LogKind; date: string; value: number; next: string; note: string; photo: string }
export function cleanPet(v: Raw): Pet { const name = str(v.name, 20); if (!name) throw new Error('이름을 적어 주세요.'); return { id: id(v.id), t: 'pet', name, kind: str(v.kind, 20), birth: isDay(v.birth) ? v.birth : '', photo: photoOf(v.photo) }; }
export function cleanLog(v: Raw): PetLog {
  if (!isDay(v.date)) throw new Error('날짜를 골라 주세요.'); const kind = Object.hasOwn(LOGS, String(v.kind)) ? v.kind as LogKind : 'diary', value = Number(v.value ?? 0), next = isDay(v.next) ? v.next : '';
  if (!(value >= 0 && value <= 10_000)) throw new Error('숫자를 확인해 주세요.'); if (kind === 'weight' && !value) throw new Error('몸무게를 적어 주세요.'); if (next && next <= v.date) throw new Error('다음 날짜는 기록한 날보다 뒤로 정해 주세요.');
  return { id: id(v.id), t: 'log', pet: id(v.pet), kind, date: v.date, value, next, note: str(v.note, 1000), photo: photoOf(v.photo) };
}
/** 다음에 갈 날: 같은 종류를 그 뒤에 다시 적었으면 끝난 것으로 본다 */
export const petDue = (logs: readonly PetLog[], pet: string) => logs.filter((x) => x.pet === pet && x.next && !logs.some((y) => y.pet === pet && y.kind === x.kind && y.date > x.date)).sort((a, b) => a.next.localeCompare(b.next));
