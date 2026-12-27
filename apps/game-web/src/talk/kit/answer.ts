/**
 * AI가 쓴 글을 표·순서·체크 목록 같은 정해진 모양으로만 나눈다(화면은 talk/answer-ui.ts).
 * AI 글은 믿지 않는다: HTML은 만들지도 실행하지도 않고, 태그와 링크·그림 주소는 뺀다.
 * 생각은 Answer me with HTML(github.com/QingYunA/answer-me-with-html, MIT)에서 얻었고 코드는 가져오지 않았다.
 */
export interface Item { text: string; sub: string[]; on?: boolean }
export type Block =
  | { t: 'p' | 'h' | 'sum' | 'code'; text: string }
  | { t: 'table'; head: string[]; rows: string[][] }
  | { t: 'ol'; start: number; items: Item[] }
  | { t: 'ul'; items: Item[] }
  | { t: 'check'; items: Item[] };
export interface Bit { text: string; as?: 'b' | 'em' | 'code' }

const TAGS = 'a|abbr|article|audio|b|base|blockquote|body|button|canvas|center|code|dd|details|div|dl|dt|em|embed|font|footer|form|frame|h[1-6]|head|header|hr|html|i|iframe|img|input|li|link|main|math|meta|nav|object|ol|option|p|pre|s|script|section|select|small|source|span|strong|style|sub|summary|sup|svg|table|tbody|td|template|textarea|tfoot|th|thead|title|tr|u|ul|video';
const TAG = new RegExp(`<!--[\\s\\S]*?-->|<!doctype[^>]*>|<\\/?(?:${TAGS})(?:\\s+[\\w:@-]+\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s"'<>]+))*\\s*\\/?>`, 'gi');
/** 내용까지 버릴 것 */
const RUN = /<(script|style|iframe|object|svg|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
// 주소는 영문·숫자·기호만 본다: 바로 붙은 우리말 조사("…com에서")는 남는다
const URL_ = /<?(?:\b(?:https?|ftp|file|intent|market|blob):\/\/|\bwww\.|\b(?:javascript|vbscript):|\bdata:[a-z]+\/[\w.+-]+[;,])[!#-&*-;=?-Z\\\]^_a-z{}~]*[\w/=&#%+-]>?/gi;
const MD_LINK = /!?\[([^\]\n]*)\]\(\s*<?[^)\s]*[:/.#][^)\s]*>?(?:\s+["'][^"'\n]*["'])?\s*\)/g;

/** 태그와 주소를 뺀 글과, 뺀 주소 수. hole은 주소가 있던 자리에 남길 말 */
export function clean(text: string, hole = '', code = false): { text: string; cut: number } {
  let cut = 0;
  const url = (s: string) => s.replace(URL_, () => { cut++; return hole; });
  if (code) return { text: url(text), cut }; // 소스 코드 칸은 글자로만 보이므로 태그를 남긴다
  const out = text.replace(RUN, '').replace(MD_LINK, (_, name: string) => { if (/^\s*$/.test(name)) { cut++; return hole; } const shown = url(name); if (shown === name) cut++; return shown; });
  return { text: url(out).split('\n').map((l) => l.replace(/<br\s*\/?>/gi, l.includes('|') ? ' ' : '\n')).join('\n').replace(TAG, ''), cut };
}

const RULE = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/, OL = /^\s{0,3}(\d{1,3})[.)]\s+(.+)$/, UL = /^(\s*)[-*+•]\s+(.+)$/, BOX = /^\[([ xX✓])\]\s+(.+)$/;
const SUM = /^(?:\*\*)?(?:결론|한 줄 답|conclusion|bottom line|結論|结论|kết luận|konklusyon)(?:\*\*)?\s*[:：]/i;
const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));

function lines(text: string, out: Block[]) {
  const ls = text.split('\n'); let para: string[] = [], end = 0;
  const flush = () => { const t = para.join('\n').trim(); para = []; if (t) out.push({ t: SUM.test(t) ? 'sum' : 'p', text: t }); };
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i]!.trimEnd(); let m: RegExpExecArray | null;
    if (!l.trim()) { flush(); continue; }
    if (l.includes('|') && ls[i + 1]?.includes('|') && RULE.test(ls[i + 1]!)) {
      flush(); const head = cells(l), rows: string[][] = [];
      for (i += 2; i < ls.length && ls[i]!.includes('|') && ls[i]!.trim(); i++) { const r = cells(ls[i]!); while (r.length < head.length) r.push(''); rows.push([...r.slice(0, head.length - 1), r.slice(head.length - 1).filter((c, k) => !k || c).join(' | ')]); }
      i--; out.push({ t: 'table', head, rows }); continue;
    }
    if (/^\s*(?:[-*_]\s*){3,}$/.test(l)) { flush(); continue; }
    if ((m = /^\s{0,3}#{1,6}\s+(.+?)\s*#*$/.exec(l) ?? /^\*\*([^*]+)\*\*[:：]?$/.exec(l))) { flush(); out.push({ t: 'h', text: m[1]!.replace(/\*\*/g, '') }); continue; }
    // 순서는 1부터이거나 앞 순서에 이어질 때만: "12. 25 모임" 같은 날짜를 목록으로 바꾸지 않는다
    const ol = OL.exec(l), ul = UL.exec(l);
    if ((ol && (Number(ol[1]) === 1 || Number(ol[1]) === end + 1)) || ul) {
      flush(); const items: Item[] = [], start = ol ? Number(ol[1]) : 0, base = ul?.[1]!.length ?? 0;
      for (; i < ls.length; i++) {
        const x = ls[i]!.trimEnd(), last = items.at(-1);
        if (!x.trim()) { const n = ls.slice(i).find((y) => y.trim()); if (n && ((ol ? OL.test(n) : UL.test(n)) || /^\s{2,}\S/.test(n))) continue; break; }
        const o = OL.exec(x), u = UL.exec(x);
        if (last && /^\s/.test(x) && !(ol && o) && (!u || u[1]!.length > base)) { last.sub.push((u?.[2] ?? x).trim()); continue; }
        const head = ol ? o?.[2] : u?.[2]; if (!head) break;
        const b = ol ? null : BOX.exec(head); items.push(b ? { text: b[2]!, sub: [], on: b[1] !== ' ' } : { text: head, sub: [] });
      }
      i--; if (ol) { end = start + items.length - 1; out.push({ t: 'ol', start, items }); } else out.push({ t: items.every((x) => x.on !== undefined) ? 'check' : 'ul', items });
      continue;
    }
    para.push(l.replace(/^\s*>\s?/, ''));
  }
  flush();
}

/** AI 답 전체를 모양 묶음으로. cut은 뺀 링크·그림 주소 수 */
export function parseAnswer(text: string, hole = ''): { blocks: Block[]; cut: number } {
  const blocks: Block[] = []; let cut = 0, buf: string[] = [], code: string[] | null = null;
  const put = () => { const c = clean(buf.join('\n'), hole); buf = []; cut += c.cut; lines(c.text, blocks); };
  const shut = () => { if (!code) return; const c = clean(code.join('\n'), hole, true); code = null; cut += c.cut; if (c.text.trim()) blocks.push({ t: 'code', text: c.text }); };
  let md = false; // ```markdown 으로 감싼 답은 속을 그대로 읽는다
  for (const l of text.replace(/\r\n?/g, '\n').split('\n')) {
    const f = /^\s*```+\s*([\w-]*)\s*$/.exec(l);
    if (!f) (code ?? buf).push(l);
    else if (code) shut(); else if (md) md = false; else if (/^(md|markdown)$/i.test(f[1]!)) md = true; else { put(); code = []; }
  }
  put(); shut();
  return { blocks, cut };
}

/** 굵게, 기울임, 짧은 코드만 알아본다 */
export function bits(text: string): Bit[] {
  const out: Bit[] = []; let at = 0;
  for (const m of text.matchAll(/\*\*(\S(?:[^*\n]*\S)?)\*\*|`([^`\n]+)`|(?<![\w*])\*(\S(?:[^*\n]*\S)?)\*(?![\w*])/g)) {
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push(m[1] ? { text: m[1], as: 'b' } : m[2] ? { text: m[2], as: 'code' } : { text: m[3]!, as: 'em' }); at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}

/** 복사할 글: 꾸밈 기호 없이. 표는 엑셀에 붙도록 탭으로 나눈다 */
export function plain(blocks: readonly Block[]): string {
  const p = (s: string) => bits(s).map((b) => b.text).join('');
  const list = (items: readonly Item[], mark: (x: Item, i: number) => string) => items.map((x, i) => [`${mark(x, i)} ${p(x.text)}`, ...x.sub.map((s) => `  - ${p(s)}`)].join('\n')).join('\n');
  return blocks.map((b) => b.t === 'table' ? [b.head, ...b.rows].map((r) => r.map(p).join('\t')).join('\n') : b.t === 'ol' ? list(b.items, (_, i) => `${b.start + i}.`)
    : b.t === 'ul' ? list(b.items, () => '-') : b.t === 'check' ? list(b.items, (x) => (x.on ? '[x]' : '[ ]')) : b.t === 'code' ? b.text : p(b.text)).join('\n\n');
}

/** 틀리면 손해가 큰 이야기인지. 넘치게 알리는 편이 낫다 */
const RISKY = /계약|세금|세무|세율|소득세|부가세|양도세|연말정산|상속|증여|법률|소송|고소|변호사|보증금|전세|임대차|대출|투자|주식|보험|의료|병원|의사|진단|처방|복용|약물|부작용|증상|치료|수술|임신|통증|\b(?:contracts?|lease|tax(?:es)?|legal|lawsuits?|lawyers?|medical|medicines?|medications?|diagnos\w+|prescriptions?|symptoms?|dosage|loans?|insurance|invest\w*)\b|契約|契约|税|法律|訴訟|诉讼|合同|医療|医疗|病院|医院|診断|诊断|処方|处方|症状|薬|药|hợp đồng|thuế|pháp luật|luật sư|bác sĩ|thuốc|triệu chứng|\b(?:kontrata|buwis|abogado|gamot|doktor|sintomas)\b/i;
export const isRisky = (...texts: string[]) => texts.some((t) => RISKY.test(t.normalize('NFC')));
