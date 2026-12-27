/**
 * 메뉴 그림(클립아트) — 직접 그린 SVG. 선은 currentColor, 강조 면은 라임(--lime).
 * 한눈에 무엇인지 알아보도록 이모지 대신 이 그림을 쓴다. 정적 문자열만 넣는다(사용자 데이터 없음).
 */
const L = 'var(--lime)';
const S = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
export const ART = {
  lotto: `<circle cx="24" cy="21" r="15" ${S}/><circle cx="18" cy="25" r="5" fill="${L}"/><circle cx="28" cy="17" r="4.5" fill="#4fa8f0"/><circle cx="29" cy="28" r="4" fill="#ff5f55"/><path d="M24 36v5M15 43h18" ${S}/><path d="M13 14a13 13 0 0 1 8-6" ${S} opacity=".6"/>`,
  fortune: `<circle cx="24" cy="22" r="13" ${S}/><path d="M24 9a13 13 0 0 1 0 26 6.5 6.5 0 0 1 0-13 6.5 6.5 0 0 0 0-13z" fill="${L}"/><circle cx="24" cy="15.5" r="2" fill="currentColor"/><circle cx="24" cy="28.5" r="2" fill="${L}" stroke="currentColor" stroke-width="1.5"/><path d="M14 42h20" ${S}/>`,
  game: `<rect x="6" y="15" width="36" height="20" rx="10" ${S}/><path d="M15 21v8M11 25h8" ${S}/><circle cx="31" cy="23" r="2.6" fill="${L}"/><circle cx="35" cy="28" r="2.6" fill="currentColor"/>`,
  casino: `<rect x="9" y="8" width="30" height="34" rx="5" ${S}/><rect x="13" y="15" width="22" height="12" rx="2" fill="${L}"/><path d="M19 15v12M29 15v12" stroke="#101010" stroke-width="1.6"/><path d="M39 14h4v10" ${S}/><circle cx="43" cy="12" r="2.5" fill="#ff5f55"/><path d="M15 34h18" ${S}/>`,
  board: `<rect x="7" y="7" width="34" height="34" rx="4" ${S}/><path d="M7 18h34M7 30h34M18 7v34M30 7v34" ${S} opacity=".5"/><circle cx="18" cy="18" r="4.5" fill="currentColor"/><circle cx="30" cy="30" r="4.5" fill="${L}" stroke="currentColor" stroke-width="1.6"/><circle cx="30" cy="18" r="4.5" fill="${L}" stroke="currentColor" stroke-width="1.6"/>`,
  cards: `<rect x="8" y="10" width="20" height="28" rx="3" ${S} transform="rotate(-10 18 24)"/><rect x="20" y="9" width="20" height="28" rx="3" fill="${L}" stroke="currentColor" stroke-width="2.2" transform="rotate(8 30 23)"/><path d="M30 18l-3 5h6l-3 5" stroke="#101010" stroke-width="2" fill="none" transform="rotate(8 30 23)"/>`,
  auction: `<path d="M27 8l13 13M21 14l13 13M24 11l-9 9 8 8 9-9" ${S}/><path d="M18 24L7 35" ${S}/><path d="M24 42h18" stroke="${L}" stroke-width="5" stroke-linecap="round"/>`,
  quiz: `<rect x="7" y="7" width="34" height="34" rx="10" fill="${L}"/><path d="M19 19a5 5 0 1 1 7 4.6c-1.3.6-2 1.6-2 3v1" stroke="#101010" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="24" cy="33" r="2.2" fill="#101010"/>`,
  shop: `<path d="M7 18l3-9h28l3 9" ${S}/><path d="M7 18a5.7 5.7 0 0 0 11.3 0 5.7 5.7 0 0 0 11.4 0 5.7 5.7 0 0 0 11.3 0" fill="${L}" stroke="currentColor" stroke-width="2"/><path d="M10 24v16h28V24M20 40v-9h8v9" ${S}/>`,
  video: `<rect x="6" y="11" width="36" height="26" rx="6" ${S}/><path d="M21 18v12l10-6z" fill="${L}" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>`,
  show: `<path d="M8 10h32v6a6 6 0 0 0 0 12v6H8v-6a6 6 0 0 0 0-12z" ${S}/><path d="M20 15l2 4 4.5.6-3.3 3 .8 4.4-4-2.2-4 2.2.8-4.4-3.3-3 4.5-.6z" fill="${L}"/><path d="M31 14v20" ${S} stroke-dasharray="3 3"/>`,
  farm: `<path d="M24 40V22" ${S}/><path d="M24 26c-9 0-12-6-12-12 7 0 12 3 12 12zM24 22c0-8 5-12 13-12 0 7-4 12-13 12z" fill="${L}" stroke="currentColor" stroke-width="2"/><path d="M10 40h28" ${S}/>`,
  rank: `<path d="M17 40V24h14v16M7 40V30h10M31 40V20h10v20M5 40h38" ${S}/><path d="M24 8l2.2 4.5 5 .7-3.6 3.5.8 5-4.4-2.4-4.4 2.4.8-5-3.6-3.5 5-.7z" fill="${L}" stroke="currentColor" stroke-width="1.6"/>`,
  gift: `<rect x="8" y="20" width="32" height="20" rx="3" ${S}/><rect x="6" y="14" width="36" height="7" rx="2" fill="${L}" stroke="currentColor" stroke-width="2"/><path d="M24 14v26" ${S}/><path d="M24 14c-3-6-10-6-9-1M24 14c3-6 10-6 9-1" ${S}/>`,
  sun: `<circle cx="24" cy="24" r="8" fill="${L}"/><path d="M24 6v5M24 37v5M6 24h5M37 24h5M11 11l3.5 3.5M33.5 33.5L37 37M11 37l3.5-3.5M33.5 14.5L37 11" ${S}/>`,
  cloud: `<path d="M14 36h20a8 8 0 0 0 0-16 11 11 0 0 0-21 3 6.5 6.5 0 0 0 1 13z" ${S}/><circle cx="31" cy="14" r="5" fill="${L}"/>`,
  rain: `<path d="M14 30h20a8 8 0 0 0 0-16 11 11 0 0 0-21 3 6.5 6.5 0 0 0 1 13z" ${S}/><path d="M17 36l-2 5M25 36l-2 5M33 36l-2 5" stroke="#4fa8f0" stroke-width="2.6" stroke-linecap="round"/>`,
  snow: `<path d="M14 30h20a8 8 0 0 0 0-16 11 11 0 0 0-21 3 6.5 6.5 0 0 0 1 13z" ${S}/><circle cx="17" cy="38" r="2" fill="${L}"/><circle cx="25" cy="41" r="2" fill="${L}"/><circle cx="33" cy="38" r="2" fill="${L}"/>`,
  air: `<path d="M6 18h22a5 5 0 1 0-5-5M6 26h30a5 5 0 1 1-5 5M6 34h14" ${S}/>`,
  news: `<rect x="7" y="9" width="30" height="30" rx="4" ${S}/><path d="M37 17h4v18a4 4 0 0 1-4 4" ${S}/><rect x="12" y="15" width="10" height="9" rx="1.5" fill="${L}"/><path d="M26 16h6M26 22h6M12 30h20M12 34h14" ${S}/>`,
  all: `<rect x="8" y="8" width="13" height="13" rx="3.5" ${S}/><rect x="27" y="8" width="13" height="13" rx="3.5" fill="${L}"/><rect x="8" y="27" width="13" height="13" rx="3.5" ${S}/><rect x="27" y="27" width="13" height="13" rx="3.5" ${S}/>`,
  coin: `<circle cx="24" cy="24" r="15" fill="${L}"/><circle cx="24" cy="24" r="15" ${S}/><path d="M20 30V18h5a4 4 0 0 1 0 8h-5" ${S}/>`,
  ticket: `<path d="M6 14h36v6a4 4 0 0 0 0 8v6H6v-6a4 4 0 0 0 0-8z" ${S}/><path d="M30 14v20" stroke-dasharray="3 3" ${S}/><path d="M13 24h10" stroke="${L}" stroke-width="5" stroke-linecap="round"/>`,
  user: `<circle cx="24" cy="17" r="8" fill="${L}"/><circle cx="24" cy="17" r="8" ${S}/><path d="M9 41c0-8 7-12 15-12s15 4 15 12" ${S}/>`,
  bell: `<path d="M13 33V22a11 11 0 0 1 22 0v11l3 4H10z" ${S}/><path d="M20 40a4 4 0 0 0 8 0" ${S}/><circle cx="35" cy="12" r="5" fill="${L}"/>`,
  heart: `<path d="M24 40S7 30 7 18a8.5 8.5 0 0 1 17-2 8.5 8.5 0 0 1 17 2c0 12-17 22-17 22z" fill="${L}"/><path d="M24 40S7 30 7 18a8.5 8.5 0 0 1 17-2 8.5 8.5 0 0 1 17 2c0 12-17 22-17 22z" ${S}/>`,
  stamp: `<circle cx="24" cy="24" r="16" ${S}/><circle cx="24" cy="24" r="10" fill="${L}"/><path d="M19 24l4 4 7-8" ${S}/>`,
  chart: `<path d="M7 40h34M7 8v32" ${S}/><path d="M12 32l8-9 6 5 11-13" ${S}/><circle cx="37" cy="15" r="4" fill="${L}"/>`,
  friends: `<circle cx="17" cy="18" r="6" ${S}/><circle cx="32" cy="16" r="6" fill="${L}"/><path d="M5 38c0-6 5-10 12-10s12 4 12 10M27 27c8-1 16 3 16 10" ${S}/>`,
  pin: `<path d="M24 42s-13-12-13-22a13 13 0 0 1 26 0c0 10-13 22-13 22z" ${S}/><circle cx="24" cy="20" r="5" fill="${L}"/>`,
  list: `<rect x="8" y="6" width="32" height="36" rx="5" ${S}/><path d="M15 16h18M15 24h18M15 32h10" ${S}/><circle cx="34" cy="33" r="4" fill="${L}"/>`,
  medal: `<path d="M16 6l6 12M32 6l-6 12" ${S}/><circle cx="24" cy="29" r="12" fill="${L}"/><circle cx="24" cy="29" r="12" ${S}/><path d="M24 23v12" ${S}/>`,
} as const;
export type ArtKey = keyof typeof ART;

const parser = typeof DOMParser !== 'undefined' ? new DOMParser() : null;
/** 그림 하나를 SVG 요소로 만든다 */
export function art(k: ArtKey, size = 32): SVGSVGElement {
  const doc = parser!.parseFromString(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="${size}" height="${size}" aria-hidden="true">${ART[k]}</svg>`, 'image/svg+xml');
  return document.importNode(doc.documentElement, true) as unknown as SVGSVGElement;
}
