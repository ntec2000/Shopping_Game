/** 자주 쓰는 답을 두는 내 톡 계정 칸 */
export const QUICK = 'com.kkakkabatalk.quick', MAX_QUICK = 20, QUICK_LEN = 300;
export const readQuick = (v: unknown): string[] => { const l = (v as { list?: unknown } | undefined)?.list; return Array.isArray(l) ? [...new Set(l.filter((x): x is string => typeof x === 'string' && !!x.trim()).map((x) => x.slice(0, QUICK_LEN)))].slice(0, MAX_QUICK) : []; };
