/** 엑셀(.xlsx)과 파워포인트(.pptx) 파일을 기기에서 만든다. 글은 어디로도 보내지 않는다 */
const enc = new TextEncoder(), X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n; });
export const crc32 = (b: Uint8Array) => { let c = ~0; for (const x of b) c = TABLE[(c ^ x) & 255]! ^ (c >>> 8); return ~c >>> 0; };
/** XML에 넣을 수 없는 글자는 빼고 나머지는 바꿔 적는다 */
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 압축하지 않고 묶기만 한 zip */
export function zip(files: readonly (readonly [name: string, text: string])[]): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [], dir: Uint8Array[] = []; let at = 0;
  const head = (sig: number, mid: number[], b: Uint8Array, name: Uint8Array, tail: number[]) => {
    const v = new DataView(new ArrayBuffer(4 + mid.length * 2 + 26 + tail.length * 2)); let p = 0; const u16 = (n: number) => { v.setUint16(p, n, true); p += 2; }, u32 = (n: number) => { v.setUint32(p, n, true); p += 4; };
    u32(sig); mid.forEach(u16); u16(20); u16(0x800); u16(0); u16(0); u16(0x21); u32(crc32(b)); u32(b.length); u32(b.length); u16(name.length); u16(0); tail.forEach(u16); return new Uint8Array(v.buffer);
  };
  for (const [n, text] of files) {
    const b = enc.encode(text), name = enc.encode(n), local = head(0x04034b50, [], b, name, []);
    dir.push(head(0x02014b50, [20], b, name, [0, 0, 0, 0, 0, at & 0xffff, at >>> 16]), name); parts.push(local, name, b); at += local.length + name.length + b.length;
  }
  const size = dir.reduce((a, x) => a + x.length, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  const all = [...parts, ...dir, new Uint8Array(end.buffer)], out = new Uint8Array(at + size + 22); let p = 0; for (const x of all) { out.set(x, p); p += x.length; } return out;
}
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006';
const rels = (list: readonly (readonly [type: string, to: string])[]) => `${X}<Relationships xmlns="${PKG}/relationships">${list.map(([t, to], i) => `<Relationship Id="rId${i + 1}" Type="${REL}/${t}" Target="${to}"/>`).join('')}</Relationships>`;
const types = (list: readonly (readonly [part: string, type: string])[]) => `${X}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${list.map(([p, t]) => `<Override PartName="/${p}" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`).join('')}</Types>`;

export interface Sheet { name: string; wide: number[]; rows: string[][] }
/** 모든 칸을 글로 적는다(=로 시작하는 글이 수식으로 실행되지 않는다). 첫 줄은 굵게 */
export function xlsx(sheets: readonly Sheet[]) {
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', col = (i: number) => String.fromCharCode(65 + i);
  const sheet = (s: Sheet) => `${X}<worksheet xmlns="${NS}"><cols>${s.wide.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => `<c r="${col(x)}${y + 1}" t="inlineStr" s="${y ? 1 : 2}"><is><t xml:space="preserve">${esc(v.slice(0, 32_000))}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`;
  return zip([['[Content_Types].xml', types([['xl/workbook.xml', 'spreadsheetml.sheet.main'], ['xl/styles.xml', 'spreadsheetml.styles'], ...sheets.map((_, i) => [`xl/worksheets/sheet${i + 1}.xml`, 'spreadsheetml.worksheet'] as const)])],
    ['_rels/.rels', rels([['officeDocument', 'xl/workbook.xml']])],
    ['xl/workbook.xml', `${X}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.replace(/[\\/?*[\]:']/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', rels([...sheets.map((_, i) => ['worksheet', `worksheets/sheet${i + 1}.xml`] as const), ['styles', 'styles.xml']])],
    ['xl/styles.xml', `${X}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s)] as const)]);
}

export interface Slide { title: string; lines: string[] }
/** 한 장에 일곱 줄까지, 긴 줄은 두 줄로 센다 */
export function paged(title: string, lines: readonly string[], max = 7): Slide[] {
  const out: Slide[] = []; let now: string[] = [], n = 0;
  for (const l of lines) { const w = Math.max(1, Math.ceil(l.length / 42)); if (now.length && n + w > max) { out.push({ title, lines: now }); now = []; n = 0; } now.push(l); n += w; }
  if (now.length) out.push({ title, lines: now }); return out.map((s, i) => out.length > 1 ? { ...s, title: `${title} (${i + 1}/${out.length})` } : s);
}
export function pptx(slides: readonly Slide[]) {
  const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="' + REL + '" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"', DML = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  const tree = (kids: string) => `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${kids}</p:spTree></p:cSld>`;
  const run = (t: string, size: number, bold = false) => `<a:p><a:pPr><a:spcAft><a:spcPts val="900"/></a:spcAft></a:pPr><a:r><a:rPr lang="ko-KR" sz="${size}"${bold ? ' b="1"' : ''}/><a:t>${esc(t)}</a:t></a:r></a:p>`;
  const box = (id: number, name: string, y: number, h: number, ps: string, ph = '') => `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/><p:cNvSpPr/><p:nvPr>${ph}</p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="${y}"/><a:ext cx="10820400" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square"><a:normAutofit/></a:bodyPr><a:lstStyle/>${ps || '<a:p/>'}</p:txBody></p:sp>`;
  const slide = (s: Slide, i: number) => `${X}<p:sld ${NS}>${tree(i ? box(2, 'Title', 457200, 1000000, run(s.title, 3000, true), '<p:ph type="title"/>') + box(3, 'Body', 1600200, 4800000, s.lines.map((l) => run(l, 2000)).join('')) : box(2, 'Title', 2286000, 1300000, run(s.title, 4400, true), '<p:ph type="title"/>') + box(3, 'Body', 3700000, 1600000, s.lines.map((l) => run(l, 2000)).join('')))}</p:sld>`;
  const fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>', line = `<a:ln w="6350">${fill}</a:ln>`, fx = '<a:effectStyle><a:effectLst/></a:effectStyle>', clr = (n: string, v: string) => `<a:${n}><a:srgbClr val="${v}"/></a:${n}>`, font = '<a:latin typeface="맑은 고딕"/><a:ea typeface="맑은 고딕"/><a:cs typeface=""/>';
  return zip([['[Content_Types].xml', types([['ppt/presentation.xml', 'presentationml.presentation.main'], ['ppt/slideMasters/slideMaster1.xml', 'presentationml.slideMaster'], ['ppt/slideLayouts/slideLayout1.xml', 'presentationml.slideLayout'], ['ppt/theme/theme1.xml', 'theme'], ...slides.map((_, i) => [`ppt/slides/slide${i + 1}.xml`, 'presentationml.slide'] as const)])],
    ['_rels/.rels', rels([['officeDocument', 'ppt/presentation.xml']])],
    ['ppt/presentation.xml', `${X}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`],
    ['ppt/_rels/presentation.xml.rels', rels([['slideMaster', 'slideMasters/slideMaster1.xml'], ...slides.map((_, i) => ['slide', `slides/slide${i + 1}.xml`] as const)])],
    ['ppt/slideMasters/slideMaster1.xml', `${X}<p:sldMaster ${NS}>${tree(box(2, 'Title', 457200, 1000000, '', '<p:ph type="title"/>'))}<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`],
    ['ppt/slideMasters/_rels/slideMaster1.xml.rels', rels([['slideLayout', '../slideLayouts/slideLayout1.xml'], ['theme', '../theme/theme1.xml']])],
    ['ppt/slideLayouts/slideLayout1.xml', `${X}<p:sldLayout ${NS}>${tree(box(2, 'Title', 457200, 1000000, '', '<p:ph type="title"/>'))}</p:sldLayout>`],
    ['ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['slideMaster', '../slideMasters/slideMaster1.xml']])],
    ['ppt/theme/theme1.xml', `${X}<a:theme xmlns:a="${DML}" name="kkb"><a:themeElements><a:clrScheme name="kkb">${[['dk1', '17151F'], ['lt1', 'FFFFFF'], ['dk2', '3A3647'], ['lt2', 'F3F1F8'], ['accent1', '6B4EFF'], ['accent2', '168A4A'], ['accent3', 'D92D48'], ['accent4', 'FFD84D'], ['accent5', '2F80ED'], ['accent6', '8A8599'], ['hlink', '2F80ED'], ['folHlink', '6B4EFF']].map(([n, v]) => clr(n!, v!)).join('')}</a:clrScheme><a:fontScheme name="kkb"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme><a:fmtScheme name="kkb"><a:fillStyleLst>${fill.repeat(3)}</a:fillStyleLst><a:lnStyleLst>${line.repeat(3)}</a:lnStyleLst><a:effectStyleLst>${fx.repeat(3)}</a:effectStyleLst><a:bgFillStyleLst>${fill.repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`],
    ...slides.flatMap((s, i) => [[`ppt/slides/slide${i + 1}.xml`, slide(s, i)], [`ppt/slides/_rels/slide${i + 1}.xml.rels`, rels([['slideLayout', '../slideLayouts/slideLayout1.xml']])]] as const)]);
}
