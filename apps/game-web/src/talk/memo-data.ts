/** 회의·통화·대화 정리의 규칙: 글을 나누고, AI에 보낼 만큼 묶고, 파일로 만든다 */
import { paged, pptx, xlsx } from './office.ts';

export interface Memo { title: string; text: string; sum: string }
/** 대화방이나 여행 일정에서 넘겨받아 정리 화면에서 이어 쓴다. 이 화면을 새로 열 때까지만 기억한다 */
export const memo: { v: Memo; file: File | null } = { v: { title: '', text: '', sum: '' }, file: null };
export const TEXT_MAX = 60_000, PART = 80, PARTS_MAX = 4;

export const linesOf = (text: string) => text.split(/\n|(?<=[.!?。])\s+/).map((x) => x.trim()).filter(Boolean);
/** 짧은 줄은 모으고 긴 줄은 나눠 한 줄 200자 안으로. 서버가 한 번에 80줄을 받으므로 그만큼씩 끊는다 */
export function partsOf(text: string): { parts: string[][]; cut: boolean } {
  const rows: string[] = [];
  for (const l of linesOf(text)) for (let i = 0; i < l.length; i += 200) { const x = l.slice(i, i + 200), last = rows.at(-1); if (rows.length >= PART && last !== undefined && last.length + x.length < 199) rows[rows.length - 1] = `${last} ${x}`; else rows.push(x); }
  while (rows.length && rows.length < 3) rows.push('-'); // 서버는 세 줄부터 받는다
  const parts: string[][] = []; for (let i = 0; i < rows.length && parts.length < PARTS_MAX; i += PART) parts.push(rows.slice(i, i + PART));
  const last = parts.at(-1); if (last && parts.length > 1 && last.length < 3) while (last.length < 3) last.push('-');
  return { parts, cut: rows.length > PART * PARTS_MAX };
}
export const fileName = (t: string) => (t.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim() || '정리').slice(0, 60);
/** names: 화면에서 고른 말로 옮긴 이름표 */
export type Names = { sum: string; all: string; no: string; text: string };
export const toText = (m: Memo, when: string, n: Names) => `\ufeff${m.title}\r\n${when}\r\n\r\n${m.sum ? `[${n.sum}]\r\n${m.sum.replace(/\n/g, '\r\n')}\r\n\r\n` : ''}[${n.all}]\r\n${m.text.replace(/\r?\n/g, '\r\n')}\r\n`;
export const toSlides = (m: Memo, when: string, n: Names) => pptx([{ title: m.title, lines: [when] }, ...paged(n.sum, linesOf(m.sum)), ...paged(n.all, linesOf(m.text)).slice(0, 60)]); // shortcut: 전체 내용은 60장까지, 넘으면 글 파일을 쓴다
export const toSheet = (m: Memo, when: string, n: Names) => xlsx([{ name: n.sum, wide: [6, 100], rows: [[n.no, `${m.title} · ${when}`], ...linesOf(m.sum).map((l, i) => [String(i + 1), l])] }, { name: n.all, wide: [6, 100], rows: [[n.no, n.text], ...linesOf(m.text).map((l, i) => [String(i + 1), l])] }]);
