/** 정식 견적서(톡 메시지 com.kkakkabatalk.quotedoc). 금액은 받는 쪽도 품목으로 다시 계산한다(보낸 합계 칸은 믿지 않는다).
 *  고치면 같은 번호의 새 판(rev)을 보낸다. 보낸 메시지는 바뀌지 않으니 보낸 값은 그대로 남는다 */
export const QDOC = 'com.kkakkabatalk.quotedoc', QDOC_ANS = 'com.kkakkabatalk.quotedoc.ans', QFORMS = 'com.kkakkabatalk.quote-forms';
export type FieldKind = 'text' | 'number' | 'date' | 'choice' | 'photo' | 'check' | 'sign';
export interface Field { id: string; label: string; kind: FieldKind; value: string; hidden?: boolean; customer?: boolean }
export interface Item { name: string; qty: number; unit: string; price: number; free?: boolean }
export interface Supplier { name: string; ceo: string; bizNo: string; addr: string; tel: string }
export interface QuoteDoc { no: string; rev: number; title: string; tpl: string; items: Item[]; vat: 'excl' | 'incl'; round: 1 | 10 | 100 | 1000; off: number; rush: number; validDays: number; pay: string; deliver: string; as: string; fields: Field[]; supplier: Supplier; stamp?: string; at: number }
export type Act = 'ok' | 'fix' | 'no';

const T = (name: string, items: [string, number, string, number][], fields: [string, FieldKind, boolean?][]) => ({ name, items: items.map(([n, q, u, p]): Item => ({ name: n, qty: q, unit: u, price: p })), fields: fields.map(([label, kind, customer], i): Field => ({ id: `f${i}`, label, kind, value: '', ...(customer ? { customer: true } : {}) })) });
/** 기본 양식: 고쳐서 '내 양식'으로 저장해 쓴다 */
export const TEMPLATES: Record<string, ReturnType<typeof T>> = {
  clean: T('청소', [['입주 청소', 1, '평', 15000], ['베란다·창틀', 1, '식', 50000]], [['평수', 'number', true], ['방문 날짜', 'date', true], ['주소', 'text', true]]),
  move: T('이사', [['이사 차량', 1, '대', 300000], ['작업 인력', 2, '명', 150000], ['포장재', 1, '식', 50000]], [['출발지', 'text', true], ['도착지', 'text', true], ['이사 날짜', 'date', true], ['엘리베이터 있음', 'check', true]]),
  interior: T('인테리어', [['철거', 1, '식', 500000], ['도배', 1, '평', 30000], ['장판', 1, '평', 40000]], [['현장 주소', 'text', true], ['공사 기간', 'text']]),
  print: T('인쇄', [['명함', 200, '장', 50], ['전단지', 1000, '장', 80]], [['크기', 'choice'], ['파일 받는 날', 'date']]),
  supply: T('납품', [['품목', 1, '개', 10000]], [['납품 장소', 'text', true], ['납품일', 'date']]),
  service: T('용역', [['기본 용역', 1, '식', 1000000]], [['기간', 'text'], ['범위', 'text']]),
  blank: T('빈 양식', [], []),
};

/** 합계: 할인·급한 할증을 품목 합에 곱한 뒤 부가세 10%(포함이면 안에서 나눔), 면세 품목은 부가세 없음, 마지막에 원 단위 절사 */
export function totals(d: Pick<QuoteDoc, 'items' | 'vat' | 'round' | 'off' | 'rush'>) {
  const k = (1 - d.off / 100) * (1 + d.rush / 100);
  const sum = (free: boolean) => d.items.filter((i) => !!i.free === free).reduce((n, i) => n + i.qty * i.price, 0) * k;
  const taxed = Math.round(sum(false)), free = Math.round(sum(true));
  const supply = d.vat === 'excl' ? taxed : Math.round(taxed / 1.1), vat = d.vat === 'excl' ? Math.floor(taxed * 0.1) : taxed - supply;
  const raw = supply + vat + free, total = Math.floor(raw / d.round) * d.round;
  return { supply, vat, free, cut: raw - total, total };
}

const str = (v: unknown, n: number) => typeof v === 'string' ? v.slice(0, n) : '';
const num = (v: unknown, lo: number, hi: number) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
const KINDS: FieldKind[] = ['text', 'number', 'date', 'choice', 'photo', 'check', 'sign'];
/** 받은 메시지를 읽는다. 틀린 곳이 있으면 null(보여 주지 않는다) */
export function readDoc(v: unknown): QuoteDoc | null {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, s = (x.supplier ?? {}) as Record<string, unknown>;
  if (!Array.isArray(x.items) || x.items.length > 100 || !Array.isArray(x.fields) || x.fields.length > 40) return null;
  const items: Item[] = [];
  for (const i of x.items as Record<string, unknown>[]) { const qty = num(i?.qty, 0, 1_000_000), price = num(i?.price, 0, 10_000_000_000); if (qty === null || price === null || !str(i.name, 80)) return null; items.push({ name: str(i.name, 80), qty, unit: str(i.unit, 10), price, ...(i.free === true ? { free: true } : {}) }); }
  const fields: Field[] = [];
  for (const f of x.fields as Record<string, unknown>[]) { if (!KINDS.includes(f?.kind as FieldKind)) return null; fields.push({ id: str(f.id, 20), label: str(f.label, 40), kind: f.kind as FieldKind, value: str(f.value, 300), ...(f.hidden === true ? { hidden: true } : {}), ...(f.customer === true ? { customer: true } : {}) }); }
  const rev = num(x.rev, 1, 999), off = num(x.off, 0, 90), rush = num(x.rush, 0, 100), validDays = num(x.validDays, 1, 365), at = num(x.at, 0, 1e14), round = [1, 10, 100, 1000].includes(x.round as number) ? x.round as QuoteDoc['round'] : null;
  if (!/^Q-\d{6}-[0-9A-Z]{4}$/.test(str(x.no, 20)) || rev === null || off === null || rush === null || validDays === null || at === null || round === null || (x.vat !== 'excl' && x.vat !== 'incl')) return null;
  return { no: str(x.no, 20), rev, title: str(x.title, 80) || '견적서', tpl: str(x.tpl, 20), items, vat: x.vat, round, off, rush, validDays, pay: str(x.pay, 200), deliver: str(x.deliver, 200), as: str(x.as, 200), fields,
    supplier: { name: str(s.name, 60), ceo: str(s.ceo, 30), bizNo: str(s.bizNo, 12), addr: str(s.addr, 100), tel: str(s.tel, 20) }, ...(/^mxc:\/\/[\w.:-]+\/[\w-]+$/.test(str(x.stamp, 300)) ? { stamp: str(x.stamp, 300) } : {}), at };
}
export const newNo = (now: number, rnd = Math.random) => `Q-${new Date(now + 9 * 3_600_000).toISOString().slice(2, 10).replace(/-/g, '')}-${Array.from({ length: 4 }, () => '0123456789ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(rnd() * 34)]).join('')}`;
/** 상태: 보냄 → 승인·고쳐 달라·거절(받는 사람만), 유효기간이 지나면 만료. 새 판이 오면 예전 판의 답은 그 판에만 */
export function statusOf(d: QuoteDoc, answers: readonly { sender: string; no: string; rev: number; act: Act }[], sender: string, now: number): 'sent' | Act | 'expired' {
  const a = answers.filter((x) => x.no === d.no && x.rev === d.rev && x.sender !== sender).at(-1);
  return a ? a.act : now > d.at + d.validDays * 86_400_000 ? 'expired' : 'sent';
}
