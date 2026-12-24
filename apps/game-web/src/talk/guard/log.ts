/** 주고받은 파일의 검사 기록. 이 기기에만 100개까지 남고 서버로 가지 않는다 */
import type { Level } from './scan.ts';
export interface FileLog { at: number; way: 'in' | 'out'; name: string; size: number; level: Level; kind: string; sha: string; /** 저장했거나 보냈는지 */ done: boolean }
const key = (me: string) => `kkb-files:${me}`, MAX = 100;
export function cleanFiles(v: unknown): FileLog[] {
  return (Array.isArray(v) ? v : []).filter((x): x is FileLog => !!x && typeof x === 'object' && Number.isFinite(x.at) && (x.way === 'in' || x.way === 'out') && typeof x.name === 'string' && ['ok', 'warn', 'block'].includes(x.level)).slice(0, MAX);
}
export const readFiles = (me: string): FileLog[] => { try { return cleanFiles(JSON.parse(localStorage.getItem(key(me)) ?? '[]')); } catch { return []; } };
export function addFile(me: string, x: FileLog) { try { localStorage.setItem(key(me), JSON.stringify([x, ...readFiles(me)].slice(0, MAX))); } catch { /* 자리가 없으면 기록만 쉰다 */ } }
export const clearFiles = (me: string) => { try { localStorage.removeItem(key(me)); } catch { /* 없음 */ } };
