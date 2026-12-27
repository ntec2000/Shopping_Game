/** 이 기기의 시각으로 센 날짜 'YYYY-MM-DD' */
export const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
