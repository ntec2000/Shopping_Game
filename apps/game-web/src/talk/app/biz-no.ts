/** 사업자등록번호 검증식 */
export function bizNoOk(v: string) { const d = v.replace(/\D/g, ''); if (d.length !== 10) return false; const w = [1, 3, 7, 1, 3, 7, 1, 3, 5], n = w.reduce((s, x, i) => s + x * Number(d[i]), 0) + Math.floor(5 * Number(d[8]) / 10); return (10 - n % 10) % 10 === Number(d[9]); }
