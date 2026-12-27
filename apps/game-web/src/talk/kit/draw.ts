/** 그림 맞히기: 선을 짧은 글로 담고, 답은 해시로만 보낸다(그린 사람 기기에만 답이 남는다). 재미용이라 해시는 낱말 목록으로 풀릴 수 있다 */
export const DRAW = 'com.kkakkabatalk.drawguess';
/** 문제 낱말: 그리기 쉬운 것으로 직접 고름 */
export const WORDS = ['사과', '바나나', '수박', '포도', '딸기', '당근', '고양이', '강아지', '토끼', '거북이', '물고기', '오리', '펭귄', '기린', '코끼리', '뱀', '나비', '달팽이', '거미', '문어',
  '자동차', '자전거', '비행기', '기차', '배', '로켓', '우산', '안경', '모자', '신발', '양말', '시계', '열쇠', '가위', '연필', '책', '컵', '숟가락', '냄비', '의자',
  '침대', '집', '나무', '꽃', '해', '달', '별', '구름', '비', '눈사람', '무지개', '산', '바다', '섬', '화산', '다리', '성', '텐트', '등대', '풍선',
  '케이크', '피자', '햄버거', '아이스크림', '도넛', '김밥', '라면', '떡볶이', '치킨', '빵', '왕관', '하트', '전구', '휴대폰', '텔레비전', '기타', '피아노', '북', '축구공', '야구',
  '로봇', '유령', '공룡', '용', '외계인', '마녀', '해적', '천사', '눈', '코', '입', '손', '발', '귀', '치아', '머리카락', '선물', '편지', '태극기', '돈가방'];
export type Pt = [number, number];
/** 선을 0~999 정수 글로: "x,y x,y|x,y…" 획은 |로 나눈다. 점은 3000개까지 */
export function encode(strokes: readonly (readonly Pt[])[]): string {
  let left = 3000; const q = (v: number) => Math.max(0, Math.min(999, Math.round(v * 999)));
  return strokes.map((s) => { const p = s.slice(0, Math.max(0, left)); left -= p.length; return p.map(([x, y]) => `${q(x)},${q(y)}`).join(' '); }).filter(Boolean).join('|');
}
/** 받은 글을 다시 0~1 좌표로. 틀린 조각은 버린다 */
export function decode(v: unknown): Pt[][] {
  if (typeof v !== 'string' || v.length > 30_000) return [];
  return v.split('|').map((s) => s.split(' ').map((p) => p.split(',').map(Number)).filter((p) => p.length === 2 && p.every((n) => Number.isInteger(n) && n >= 0 && n <= 999)).map(([x, y]) => [x! / 999, y! / 999] as Pt)).filter((s) => s.length > 0).slice(0, 300);
}
/** 답 비교: 띄어쓰기와 끝 문장부호는 무시 */
export const norm = (s: string) => s.normalize('NFC').replace(/[\s.!?~·]+/g, '').toLowerCase().slice(0, 20);
export async function hashOf(salt: string, answer: string) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}|${norm(answer)}`)));
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export interface Draw { id: string; strokes: Pt[][]; n: number; hash: string; salt: string }
export function readDraw(v: unknown): Draw | null {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, strokes = decode(x.strokes), n = x.n;
  return typeof x.id === 'string' && /^[\w-]{6,40}$/.test(x.id) && strokes.length && typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 20 && typeof x.hash === 'string' && /^[0-9a-f]{64}$/.test(x.hash) && typeof x.salt === 'string' && /^[\w-]{8,40}$/.test(x.salt)
    ? { id: x.id, strokes, n, hash: x.hash, salt: x.salt } : null;
}
/** 처음 맞힌 사람(그린 사람 빼고). 답 글은 문제 뒤에 온 것만 본다 */
export async function firstRight<M extends { sender: string; ts: number; body: string }>(d: Draw, drawer: string, after: number, msgs: readonly M[]): Promise<M | null> {
  for (const m of msgs) if (m.ts > after && m.sender !== drawer && m.body.length <= 40 && await hashOf(d.salt, m.body) === d.hash) return m;
  return null;
}
