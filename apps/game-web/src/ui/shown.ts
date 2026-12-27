/** 관리자가 바꾼 값을 앱의 글에 쓴다. 서버가 기능 목록과 함께 보내고(Config::shown), 받기 전이나 옛 서버면 처음 값 */
let now: Record<string, number> = {};
export const setShown = (x: unknown) => { now = x && typeof x === 'object' ? x as Record<string, number> : {}; };
export const shown = (key: string, first: number) => Number.isInteger(now[key]) ? now[key] : first;
export const shownNum = (key: string, first: number) => shown(key, first).toLocaleString('ko-KR');
