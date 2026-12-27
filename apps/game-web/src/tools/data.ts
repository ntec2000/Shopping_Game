/** 생활 도구의 셈. 화면 없이 시험할 수 있게 따로 둔다 */
/** 단위: 기준 단위로 바꾸는 배수. 평은 400/121㎡(법정 환산) */
export const UNITS: Record<string, [name: string, unit: Record<string, number>]> = {
  length: ['길이', { mm: .001, cm: .01, m: 1, km: 1000, 인치: .0254, 피트: .3048, 야드: .9144, 마일: 1609.344 }],
  area: ['넓이', { '㎡': 1, 평: 400 / 121, 에이커: 4046.8564224, 헥타르: 10000, '㎢': 1e6 }],
  weight: ['무게', { g: .001, kg: 1, 톤: 1000, 돈: .00375, 근: .6, 온스: .028349523125, 파운드: .45359237 }],
  volume: ['부피', { ml: .001, L: 1, 작은술: .005, 큰술: .015, 컵: .2, 되: 1.8039, '㎥': 1000, 갤런: 3.785411784 }],
  temp: ['온도', { '℃': 1, '℉': 1, K: 1 }],
  speed: ['빠르기', { 'm/s': 1, 'km/h': 1 / 3.6, 마일: .44704, 노트: 1852 / 3600 }],
  data: ['자료 크기', { KB: 1, MB: 1024, GB: 1048576, TB: 1073741824 }],
};
export function convert(kind: string, v: number, from: string, to: string): number | null {
  const u = UNITS[kind]?.[1], a = u?.[from], b = u?.[to]; if (!a || !b || !Number.isFinite(v)) return null;
  if (kind !== 'temp') return v * a / b;
  const c = from === '℃' ? v : from === '℉' ? (v - 32) * 5 / 9 : v - 273.15; return to === '℃' ? c : to === '℉' ? c * 9 / 5 + 32 : c + 273.15;
}
/** 대출: 매달 낼 돈(첫 달과 마지막 달)과 이자 합계 */
export type LoanWay = 'even' | 'principal' | 'end';
export function loan(sum: number, yearRate: number, months: number, way: LoanWay): { first: number; last: number; interest: number } | null {
  if (!(sum > 0) || !(yearRate >= 0) || yearRate > 100 || !Number.isInteger(months) || months < 1 || months > 600) return null;
  const r = yearRate / 1200;
  if (way === 'end') return { first: sum * r, last: sum * (1 + r), interest: sum * r * months };
  if (way === 'principal') { const p = sum / months; return { first: p + sum * r, last: p + p * r, interest: sum * r * (months + 1) / 2 }; }
  const pay = r ? sum * r / (1 - (1 + r) ** -months) : sum / months; return { first: pay, last: pay, interest: pay * months - sum };
}
const SETS = { low: 'abcdefghijkmnpqrstuvwxyz', up: 'ABCDEFGHJKLMNPQRSTUVWXYZ', num: '23456789', mark: '!@#$%^&*-_=+?' } as const; // 헷갈리는 l·1·I·O·0은 뺀다
/** 비밀번호: 고른 종류가 하나씩은 꼭 들어간다. pick(n)은 0부터 n-1까지 고른 난수 */
export function password(len: number, kinds: readonly (keyof typeof SETS)[], pick: (n: number) => number): string {
  if (!kinds.length) return ''; const all = kinds.map((k) => SETS[k]).join(''), out = kinds.map((k) => SETS[k][pick(SETS[k].length)]!); while (out.length < len) out.push(all[pick(all.length)]!);
  for (let i = out.length - 1; i > 0; i--) { const j = pick(i + 1); [out[i], out[j]] = [out[j]!, out[i]!]; } return out.slice(0, Math.max(len, kinds.length)).join('');
}
/** 치우치지 않는 난수 */
export function fair(n: number): number { const top = Math.floor(2 ** 32 / n) * n, b = new Uint32Array(1); do crypto.getRandomValues(b); while (b[0]! >= top); return b[0]! % n; }
/** 와이파이 QR의 글. 특수 글자는 앞에 \를 붙인다 */
export const wifiText = (name: string, pass: string) => { const e = (t: string) => t.replace(/[\\;,:"]/g, '\\$&'); return `WIFI:T:${pass ? 'WPA' : 'nopass'};S:${e(name)};${pass ? `P:${e(pass)};` : ''};`; };
/** 이어서 지킨 날 수. 오늘 아직이면 어제부터 센다 */
export function streak(days: readonly string[], today: string): number { const set = new Set(days); let t = Date.parse(`${today}T00:00:00Z`), n = 0; if (!set.has(today)) t -= 864e5; while (set.has(new Date(t).toISOString().slice(0, 10))) { n++; t -= 864e5; } return n; }

export type Pt = [number, number];
/** 네모(0~1)의 점을 사진 속 네 귀퉁이(왼위, 오른위, 오른아래, 왼아래) 안의 자리로 옮기는 식 */
export function quadMap([a, b, c, d]: readonly [Pt, Pt, Pt, Pt]): (u: number, v: number) => Pt {
  const dx1 = b[0] - c[0], dx2 = d[0] - c[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1], det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det, A = b[0] - a[0] + g * b[0], B = d[0] - a[0] + h * d[0], D = b[1] - a[1] + g * b[1], E = d[1] - a[1] + h * d[1];
  return (u, v) => { const w = g * u + h * v + 1; return [(A * u + B * v + a[0]) / w, (D * u + E * v + a[1]) / w]; };
}
/** JPEG 여러 장을 한 PDF로. 쪽마다 사진 비율 그대로, 폭은 A4(595pt) */
export function jpegPdf(pages: readonly { data: Uint8Array; w: number; h: number }[]): Uint8Array {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], at: number[] = []; let size = 0; const put = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; }, obj = (n: number, body: () => void) => { at[n] = size; put(`${n} 0 obj\n`); body(); put('\nendobj\n'); };
  put('%PDF-1.4\n'); obj(1, () => put('<</Type/Catalog/Pages 2 0 R>>')); obj(2, () => put(`<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`));
  pages.forEach((p, i) => { const n = 3 + i * 3, H = Math.round(595 * p.h / p.w), draw = `q 595 0 0 ${H} 0 0 cm /I Do Q`;
    obj(n, () => put(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 ${H}]/Resources<</XObject<</I ${n + 1} 0 R>>>>/Contents ${n + 2} 0 R>>`));
    obj(n + 1, () => { put(`<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.data.length}>>stream\n`); put(p.data); put('\nendstream'); });
    obj(n + 2, () => put(`<</Length ${draw.length}>>stream\n${draw}\nendstream`)); });
  const start = size, count = 3 + pages.length * 3; put(`xref\n0 ${count}\n0000000000 65535 f \n${at.slice(1).map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${count}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`);
  const out = new Uint8Array(size); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
