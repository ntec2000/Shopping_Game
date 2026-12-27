/**
 * 받은 파일을 이 기기 안에서 검사한다. 파일은 어디에도 보내지 않는다.
 * 잡는 것: 이름과 속이 다른 파일, 실행 파일, 안드로이드 앱의 위험한 권한, 문서 매크로, 압축 속 실행 파일, 압축 폭탄, PDF·SVG 속 코드, 시험용 바이러스 표본.
 * 한계: 처음 나온 악성 코드는 알아낼 수 없다. 그래서 '안전'이라고 말하지 않고 '찾지 못했다'고 말한다.
 */
export type Level = 'ok' | 'warn' | 'block';
export interface Report { level: Level; /** 실행되는 파일 */ runs: boolean; kind: string; found: string[]; /** 안드로이드 앱이 쓰려는 위험 권한 */ asks: string[]; sha: string }

const RUN = /\.(exe|msi|msix|appx|scr|com|pif|bat|cmd|ps1|psm1|vbs|vbe|js|jse|wsf|wsh|hta|jar|apk|apks|xapk|aab|dex|lnk|reg|dll|sys|cpl|iso|img|vhd|dmg|pkg|app|sh|command|run|deb|rpm|appimage|ipa|chm|scf|url|one)$/i;
export const runsByName = (name: string) => RUN.test(name.trim().replace(/[. ]+$/, ''));
const MACRO = /\.(docm|dotm|xlsm|xltm|xlam|pptm|potm|ppam|ppsm)$/i;
const KIND: Record<string, RegExp> = { // 속 내용 → 어울리는 확장자
  jpg: /\.(jpe?g|jfif)$/i, png: /\.png$/i, gif: /\.gif$/i, webp: /\.webp$/i, pdf: /\.(pdf|ai)$/i, mp3: /\.mp3$/i, mp4: /\.(mp4|m4v|m4a|mov|3gp|heic|heif|avif)$/i,
};
const SAFE_LOOK = /\.(jpe?g|png|gif|webp|bmp|heic|pdf|txt|csv|mp3|m4a|wav|mp4|mov|avi|mkv|docx?|xlsx?|pptx?|hwpx?)$/i;
const latin = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return s; };
/** 앞부분의 표시로 파일의 정체를 안다 */
export function sniff(b: Uint8Array): string {
  const t = latin(b.subarray(0, 600)), at = (s: string, i = 0) => t.startsWith(s, i);
  if (at('MZ')) return 'win'; if (at('\x7fELF')) return 'elf'; if (/^(\xca\xfe\xba\xbe|\xcf\xfa\xed\xfe|\xce\xfa\xed\xfe|\xfe\xed\xfa[\xce\xcf])/.test(t)) return at('\xca\xfe\xba\xbe') && b[7]! > 30 ? 'class' : 'mac';
  if (at('dex\n')) return 'dex'; if (at('#!')) return 'script'; if (at('L\x00\x00\x00\x01\x14\x02')) return 'lnk';
  if (at('PK\x03\x04') || at('PK\x05\x06')) return 'zip'; if (at('\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1')) return 'ole'; if (at('%PDF')) return 'pdf'; if (at('Rar!')) return 'rar'; if (at('7z\xbc\xaf')) return '7z'; if (at('{\\rtf')) return 'rtf';
  if (at('\xff\xd8\xff')) return 'jpg'; if (at('\x89PNG')) return 'png'; if (at('GIF8')) return 'gif'; if (at('RIFF') && at('WEBP', 8)) return 'webp'; if (at('ftyp', 4)) return 'mp4'; if (at('ID3')) return 'mp3';
  if (/^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)?(<!doctype svg|<svg)/i.test(t)) return 'svg'; if (/^\s*(<!doctype html|<html|<script|<head|<body)/i.test(t)) return 'html';
  return '';
}
const RUNS = new Set(['win', 'elf', 'mac', 'dex', 'class', 'script', 'lnk']);

/* ── 압축 파일 ── */
export interface Entry { name: string; size: number; packed: number; method: number; at: number; locked: boolean }
const bytes = async (f: Blob, from: number, to: number) => new Uint8Array(await f.slice(Math.max(0, from), to).arrayBuffer());
/** 압축을 풀지 않고 목록만 읽는다. 모양이 깨졌으면 null */
export async function zipList(f: Blob): Promise<{ list: Entry[]; more: boolean; dir: number } | null> {
  const tail = await bytes(f, f.size - 65_557, f.size), v = new DataView(tail.buffer); let e = tail.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) return null;
  const count = v.getUint16(e + 10, true), size = v.getUint32(e + 12, true), start = v.getUint32(e + 16, true);
  if (start === 0xffffffff || start + size > f.size) return null;
  const LIMIT = 4_000_000, d = await bytes(f, start, start + Math.min(size, LIMIT)), dv = new DataView(d.buffer), list: Entry[] = [], utf = new TextDecoder(); let p = 0;
  while (p + 46 <= d.length && dv.getUint32(p, true) === 0x02014b50 && list.length < 20_000) {
    const n = dv.getUint16(p + 28, true), x = dv.getUint16(p + 30, true), c = dv.getUint16(p + 32, true); if (p + 46 + n > d.length) break;
    list.push({ name: utf.decode(d.subarray(p + 46, p + 46 + n)), size: dv.getUint32(p + 24, true), packed: dv.getUint32(p + 20, true), method: dv.getUint16(p + 10, true), at: dv.getUint32(p + 42, true), locked: (dv.getUint16(p + 8, true) & 1) === 1 });
    p += 46 + n + x + c;
  }
  return { list, more: list.length < count, dir: start };
}
/** 항목 하나를 푼다. 미리 적힌 크기를 믿지 않고 max에서 멈춘다 */
async function unzip(f: Blob, e: Entry, max: number): Promise<Uint8Array | null> {
  if (e.locked || (e.method !== 0 && e.method !== 8)) return null;
  const head = await bytes(f, e.at, e.at + 30); if (head.length < 30 || latin(head.subarray(0, 4)) !== 'PK\x03\x04') return null;
  const v = new DataView(head.buffer), from = e.at + 30 + v.getUint16(26, true) + v.getUint16(28, true), raw = f.slice(from, from + e.packed);
  const r = (e.method ? raw.stream().pipeThrough(new DecompressionStream('deflate-raw')) : raw.stream()).getReader(), parts: Uint8Array[] = []; let n = 0;
  try { for (;;) { const { done, value } = await r.read(); if (done) break; parts.push(value); n += value.length; if (n > max) { void r.cancel().catch(() => {}); break; } } } catch { return null; }
  const out = new Uint8Array(Math.min(n, max)); let at = 0; for (const x of parts) { const y = x.subarray(0, out.length - at); out.set(y, at); at += y.length; } return out;
}
/** 위험한 권한 → 사람이 알아듣는 말 */
export const ASKS: Record<string, string> = {
  RECEIVE_SMS: '문자를 받아 읽기', READ_SMS: '문자 읽기', SEND_SMS: '문자 보내기', BIND_ACCESSIBILITY_SERVICE: '화면을 읽고 대신 누르기', BIND_DEVICE_ADMIN: '기기 관리자 되기', SYSTEM_ALERT_WINDOW: '다른 앱 위에 그리기',
  REQUEST_INSTALL_PACKAGES: '다른 앱 설치하기', BIND_NOTIFICATION_LISTENER_SERVICE: '모든 알림 읽기', READ_CALL_LOG: '통화 기록 읽기', PROCESS_OUTGOING_CALLS: '거는 전화 가로채기', CALL_PHONE: '전화 걸기', ANSWER_PHONE_CALLS: '전화 대신 받기',
  READ_CONTACTS: '연락처 읽기', RECORD_AUDIO: '소리 녹음', CAMERA: '카메라 쓰기', ACCESS_BACKGROUND_LOCATION: '앱을 닫아도 위치 보기', MANAGE_EXTERNAL_STORAGE: '모든 파일 보기', QUERY_ALL_PACKAGES: '깔린 앱 모두 보기', BIND_VPN_SERVICE: '인터넷 가로채기',
};
/** 보이스피싱 앱이 주로 쓰는 묶음. 하나라도 있으면 크게 알린다 */
const GRAVE = ['RECEIVE_SMS', 'READ_SMS', 'BIND_ACCESSIBILITY_SERVICE', 'BIND_DEVICE_ADMIN', 'BIND_NOTIFICATION_LISTENER_SERVICE', 'PROCESS_OUTGOING_CALLS', 'ANSWER_PHONE_CALLS'];
/** 이진 매니페스트의 글자 묶음에는 UTF-16이나 UTF-8로 이름이 그대로 들어 있다 */
export const readAsks = (manifest: Uint8Array) => { const t = latin(manifest).replace(/\0/g, ''); return Object.keys(ASKS).filter((k) => new RegExp(`android\\.permission\\.${k}(?![A-Z_])`).test(t)); };

const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join('');
const HASH_MAX = 300_000_000, LOOK = 8_000_000;
async function hashOf(f: Blob) { if (f.size > HASH_MAX) return ''; return [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join(''); }

export async function scanFile(f: Blob, name: string): Promise<Report> {
  const found: string[] = [], asks: string[] = []; let level: Level = 'ok', runs = runsByName(name), kind = '파일';
  const warn = (t: string) => { if (!found.includes(t)) found.push(t); if (level === 'ok') level = 'warn'; }, block = (t: string) => { if (!found.includes(t)) found.unshift(t); level = 'block'; };
  const head = await bytes(f, 0, Math.min(f.size, LOOK)), is = sniff(head), text = latin(head);
  if (text.slice(0, 200).includes(EICAR)) block('바이러스 시험 표본이 들어 있어요.');
  if (/[\u202a-\u202e\u2066-\u2069\u200e\u200f]/.test(name)) block('글자 방향을 뒤집는 숨은 글자로 이름을 속였어요.'); // 'photo\u202egpj.exe' 같은 이름
  if (RUNS.has(is)) { runs = true; kind = '실행 파일'; if (SAFE_LOOK.test(name)) block('이름은 문서나 사진인데 속은 실행 파일이에요.'); }
  if (/\.(jpe?g|png|gif|pdf|docx?|xlsx?|hwpx?|txt|mp4)\s*\.[a-z0-9]{2,5}$/i.test(name) && runsByName(name)) block('다른 파일처럼 보이게 이름을 두 겹으로 지었어요.');
  if (KIND[is] && !KIND[is].test(name) && SAFE_LOOK.test(name)) warn('이름과 속 내용이 달라요.');
  if ((is === 'zip' || is === 'html' || is === 'svg') && /\.(jpe?g|png|gif|webp|mp3|mp4|pdf|txt)$/i.test(name)) (is === 'html' ? block : warn)('이름과 속 내용이 달라요.');
  if (is === 'zip') {
    kind = '압축 파일'; const z = await zipList(f), list = z?.list ?? [];
    if (!z) warn('압축이 깨졌거나 너무 커서 속을 다 볼 수 없어요.'); else if (z.more) warn('파일이 너무 많아 속을 다 보지 못했어요.');
    const manifest = list.find((e) => e.name === 'AndroidManifest.xml');
    if (manifest && list.some((e) => /^classes\d*\.dex$/.test(e.name))) {
      kind = '안드로이드 앱'; runs = true; if (!/\.(apk|apks|xapk|aab)$/i.test(name)) block('안드로이드 앱인데 다른 파일인 척해요.');
      const m = await unzip(f, manifest, 4_000_000); if (m) asks.push(...readAsks(m)); else warn('앱이 어떤 권한을 쓰는지 읽지 못했어요.');
      const sign = z!.dir >= 24 && latin(await bytes(f, z!.dir - 16, z!.dir)) === 'APK Sig Block 42' || list.some((e) => /^META-INF\/[^/]+\.(RSA|DSA|EC)$/i.test(e.name));
      if (!sign) block('만든 사람의 서명이 없는 앱이에요.');
      const grave = asks.filter((a) => GRAVE.includes(a)).length; if (grave) warn(grave > 1 ? '문자나 화면, 전화를 가로챌 수 있는 앱이에요. 보이스피싱에 자주 쓰여요.' : '개인 정보를 볼 수 있는 강한 권한을 써요.');
    } else {
      const office = list.some((e) => e.name === '[Content_Types].xml');
      if (office) kind = '문서';
      if (list.some((e) => /(^|\/)vbaProject\.bin$/i.test(e.name))) (MACRO.test(name) ? warn : block)(MACRO.test(name) ? '문서 안에 자동으로 움직이는 코드(매크로)가 있어요.' : '매크로를 숨긴 문서예요.');
      if (office && list.some((e) => /embeddings\/.*\.bin$|activeX\//i.test(e.name))) warn('문서 안에 다른 파일이 들어 있어요.');
      const inner = list.filter((e) => runsByName(e.name)); if (inner.length && !/\.jar$/i.test(name)) warn(`압축 속에 실행 파일이 ${inner.length}개 있어요.`);
      if (list.some((e) => /(^|[\\/])\.\.([\\/]|$)|^[\\/]|^[a-z]:/i.test(e.name))) block('풀면 다른 폴더를 덮어쓰도록 만든 압축이에요.');
    }
    for (const e of list.filter((x) => !x.locked && x.size > 0 && !x.name.endsWith('/')).slice(0, 60)) { // 앞의 60개는 앞부분만 풀어 속을 본다
      const b = await unzip(f, e, 600); if (!b) continue; const k = sniff(b), t = latin(b);
      if (t.slice(0, 200).includes(EICAR)) block('바이러스 시험 표본이 들어 있어요.'); if (RUNS.has(k) && SAFE_LOOK.test(e.name)) block('압축 속에 문서나 사진인 척하는 실행 파일이 있어요.');
    }
    if (list.some((e) => e.locked)) warn('비밀번호가 걸려 속을 검사하지 못했어요.');
    const full = list.reduce((n, e) => n + e.size, 0), packed = list.reduce((n, e) => n + e.packed, 0); if (full > 1e9 && full > packed * 200) block('풀면 저장 공간을 가득 채우는 압축이에요.');
  } else if (is === 'ole') { kind = '문서'; if (/V\0B\0A\0|_\0V\0B\0A\0_|M\0a\0c\0r\0o\0s\0/.test(text)) warn('문서 안에 자동으로 움직이는 코드(매크로)가 있어요.'); if (/\.msi$/i.test(name)) runs = true; }
  else if (is === 'pdf') { kind = 'PDF'; if (/\/(JavaScript|JS)\b/.test(text)) warn('PDF 안에 코드가 들어 있어요.'); if (/\/Launch\b/.test(text)) block('열면 다른 프로그램을 켜는 PDF예요.'); if (/\/EmbeddedFile\b/.test(text)) warn('PDF 안에 다른 파일이 들어 있어요.'); }
  else if (is === 'svg') { kind = '그림'; if (/<script|\son[a-z]+\s*=|javascript:|<foreignObject/i.test(text)) warn('그림 안에 코드가 들어 있어요.'); }
  else if (is === 'html' || /\.(html?|mht|mhtml|xhtml)$/i.test(name)) { kind = '웹 문서'; warn('열면 가짜 로그인 화면이 나올 수 있는 웹 문서예요.'); }
  else if (is === 'rtf') { kind = '문서'; if (/\\objdata|\\objupdate/i.test(text)) block('문서를 열 때 몰래 움직이는 코드가 있어요.'); }
  else if (is === 'rar' || is === '7z' || /\.(rar|7z|alz|egg|gz|tar)$/i.test(name)) { kind = '압축 파일'; warn('이 압축은 속을 볼 수 없어요. 푼 뒤에 다시 조심하세요.'); }
  if (runs) { if (kind === '파일') kind = '실행 파일'; warn('기기에서 실행되는 파일이에요. 보낸 사람에게 직접 확인한 뒤에만 여세요.'); }
  return { level, runs, kind, found, asks: asks.map((a) => ASKS[a]!), sha: await hashOf(f) };
}
