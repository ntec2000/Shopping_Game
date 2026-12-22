/** 쇼핑몰 표(CSV): 상품과 송장을 한꺼번에 넣고, 주문과 매출을 받는다. 보내기 전에 줄마다 살피고, 마지막 검사는 서버가 한다 */
import { COURIERS } from '../talk/app/parcel.ts';
import { CATEGORIES, cleanProduct, type Product } from './product.ts';
import type { MallOrder } from './api.ts';

/** 한 번에 받는 줄 수. 일 줄(malljobs)이 켜지면 2,000줄 */
export const ROWS = { max: 200 };
export interface Bad { row: number; why: string }
/** 엑셀이 만든 표를 읽는다. 따옴표 안의 쉼표와 줄바꿈도 한 칸으로 본다 */
export function readCsv(text: string): string[][] {
  const out: string[][] = []; let row: string[] = [], cell = '', q = false;
  const s = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'), end = () => { row.push(cell.replace(/^'(?=[=+\-@\t])/, '').trim()); cell = ''; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (q) { if (c !== '"') cell += c; else if (s[i + 1] === '"') { cell += c; i++; } else q = false; }
    else if (c === '"' && !cell) q = true; else if (c === ',') end(); else if (c === '\n') { end(); out.push(row); row = []; } else cell += c;
  }
  end(); out.push(row); return out.filter((r) => r.some(Boolean));
}
/** 엑셀에서 그냥 저장하면 옛 한글 방식(euc-kr)이라 둘 다 읽는다 */
export function decodeCsv(bytes: ArrayBuffer): string { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('euc-kr').decode(bytes); } }
const table = (text: string, need: readonly string[]) => {
  const [head = [], ...rows] = readCsv(text), miss = need.filter((n) => !head.includes(n));
  if (miss.length) throw new Error(`첫 줄에 ${miss.join(', ')} 칸이 있어야 해요. 받은 표를 고쳐서 올려 주세요.`);
  if (!rows.length || rows.length > ROWS.max) throw new Error(ROWS.max > 200 ? '한 번에 1줄부터 2,000줄까지 올릴 수 있어요.' : '한 번에 1줄부터 200줄까지 올릴 수 있어요.');
  return rows.map((r, i) => ({ row: i + 2, at: (n: string) => r[head.indexOf(n)] ?? '' }));
};
const won = (v: string) => v === '' ? 0 : /^\d{1,3}(,\d{3})+$|^\d+$/.test(v) ? Number(v.replaceAll(',', '')) : -1;

export const ITEM_HEAD = ['상품 번호', '상품 이름', '분류', '정상가', '할인가', '재고', '준비 시간(분)', '찾는 말'];
export const itemRows = (list: readonly Product[]) => [ITEM_HEAD, ...list.map((p) => [p.id, p.name, p.category, String(p.price), p.sale ? String(p.sale) : '', p.variants.length ? '옵션마다 다름' : String(p.stock), String(p.prep), p.keywords.join(', ')])];
/** 번호가 있는 줄은 그 상품의 적은 칸만 바꾸고, 없는 줄은 임시 저장 상품으로 새로 만든다(사진과 상세 설명은 나중에) */
export function readItems(text: string, mine: readonly Product[]): { ok: { row: number; item: Product }[]; bad: Bad[] } {
  const ok: { row: number; item: Product }[] = [], bad: Bad[] = [], by = new Map(mine.map((p) => [p.id, p])), used = new Set<string>();
  for (const { row, at } of table(text, ['상품 이름', '정상가'])) {
    const id = at('상품 번호'), old = by.get(id), name = at('상품 이름'), price = won(at('정상가')), sale = won(at('할인가')), cat = at('분류') || old?.category || '생활', stock = old?.variants.length ? old.stock : at('재고') === '' ? old?.stock ?? 0 : won(at('재고')), prep = at('준비 시간(분)') === '' ? old?.prep ?? 60 : won(at('준비 시간(분)'));
    const why = id && !old ? '내 가게에 없는 상품 번호예요.' : id && used.has(id) ? '같은 상품 번호가 두 번 있어요.' : !name || [...name].length > 80 ? '상품 이름은 1자부터 80자까지예요.' : price < 100 || price % 10 ? '정상가는 100원부터, 10원 단위예요.' : sale < 0 || (sale && sale >= price) ? '할인가는 정상가보다 낮아야 해요.' : !(CATEGORIES as readonly string[]).includes(cat) ? '분류 이름이 목록에 없어요.' : stock < 0 || stock > 99_999 ? '재고를 확인해 주세요.' : prep < 10 || prep > 10_080 ? '준비 시간은 10분부터예요.' : '';
    if (why) { bad.push({ row, why }); continue; }
    if (id) used.add(id);
    const keywords = at('찾는 말') || !old ? at('찾는 말').split(',') : old.keywords, base = old ?? cleanProduct({ status: 'draft' });
    ok.push({ row, item: { ...cleanProduct({ ...base, name, category: cat, price, sale, stock, prep, keywords }), id, status: base.status } });
  }
  return { ok, bad };
}

export const SHIP_HEAD = ['주문 번호', '상품', '우편번호', '택배사', '송장번호'];
export const shipRows = (list: readonly MallOrder[]) => [SHIP_HEAD, ...list.filter((o) => o.shipping && o.status === 'accepted').map((o) => [o.id, o.lines.map((l) => `${l.name} × ${l.qty}`).join(', '), o.shipping!.zip, '', ''])];
export function readShips(text: string, orders: readonly MallOrder[]): { ok: { row: number; id: string; carrier: string; no: string }[]; bad: Bad[] } {
  const ok: { row: number; id: string; carrier: string; no: string }[] = [], bad: Bad[] = [], wait = new Set(orders.filter((o) => o.shipping && o.status === 'accepted').map((o) => o.id)), names = new Map(Object.entries(COURIERS).flatMap(([k, v]) => [[k, k], [v[0], k]]));
  for (const { row, at } of table(text, ['주문 번호', '택배사', '송장번호'])) {
    const id = at('주문 번호'), raw = at('송장번호'), no = raw.replace(/[\s-]/g, ''), carrier = names.get(at('택배사').replace(/\s/g, '')) ?? names.get(at('택배사')); if (!raw && !at('택배사')) continue; // 아직 안 보낸 줄
    const why = !wait.has(id) ? '보낼 차례인 주문이 아니에요.' : !carrier ? '택배사 이름을 확인해 주세요.' : /e\+/i.test(raw) ? '엑셀이 송장번호를 줄였어요. 그 칸을 글자로 바꾸고 다시 적어 주세요.' : !/^\d{8,14}$/.test(no) ? '송장번호는 숫자 8자리부터 14자리까지예요.' : '';
    if (why) bad.push({ row, why }); else { wait.delete(id); ok.push({ row, id, carrier: carrier!, no }); }
  }
  return { ok, bad };
}
/** 서버가 받지 않은 줄의 까닭 */
export const CODES: Record<string, string> = { BAD_NAME: '상품 이름을 확인해 주세요.', NOT_FOUND: '없는 번호예요.', BAD_STATUS: '지금은 바꿀 수 없는 상태예요.', STOCK_CHANGED: '그사이 팔려서 재고가 달라졌어요. 표를 다시 받아 주세요.', ITEM_LIMIT: '올릴 수 있는 상품 수를 넘었어요.' };
export const orderRows = (list: readonly MallOrder[], status: Record<string, string>) => [['주문 번호', '주문한 때', '상태', '받는 방법', '상품', '할인', '배송비', '합계', '남긴 말'], ...list.map((o) => [o.id, new Date(Date.parse(o.createdAt) + 9 * 3_600_000).toISOString().slice(0, 16).replace('T', ' '), status[o.status] ?? o.status, o.shipping ? '택배' : '찾아가기', o.lines.map((l) => `${l.name} × ${l.qty}`).join(', '), String(o.off), String(o.shipping?.total ?? 0), String(o.total), o.memo])];

export interface Sale { date: string; count: number; total: number }
/** 매출이 없는 날을 0으로 채운다 */
export function fillSales(rows: readonly Sale[], from: string, to: string): Sale[] {
  const by = new Map(rows.map((r) => [r.date, r])), out: Sale[] = [];
  for (let t = Date.parse(from); t <= Date.parse(to) && out.length < 92; t += 86_400_000) { const date = new Date(t).toISOString().slice(0, 10); out.push(by.get(date) ?? { date, count: 0, total: 0 }); }
  return out;
}
/** 저장된 값은 지난번에 본 새 주문 번호. 처음에는 알리지 않고 적어만 둔다 */
export const fresh = (now: readonly string[], was: string | null): string[] => was === null || was === '' ? [] : now.filter((x) => !was.split(',').includes(x));
