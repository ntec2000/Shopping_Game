import { svg } from './dom.ts';

const P = (d: string) => svg('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
const icon = (...paths: string[]) => () => {
  const s = svg('svg', { viewBox: '0 0 24 24', width: 24, height: 24, 'aria-hidden': 'true' }, ...paths.map(P));
  return s;
};
export const icBack = icon('M15 5l-7 7 7 7');
export const icHome = icon('M4 11l8-7 8 7', 'M6 10v10h12V10');
export const icGame = icon('M7 8h10a4 4 0 0 1 4 4v1a4 4 0 0 1-7 2.6h-4A4 4 0 0 1 3 13v-1a4 4 0 0 1 4-4z', 'M7.5 10.5v3', 'M6 12h3', 'M15.5 11.5h0', 'M17.5 13h0');
export const icPlay = icon('M8 5v14l11-7z');
export const icPause = icon('M9 5v14', 'M15 5v14');
export const icList = icon('M8 6h12', 'M8 12h12', 'M8 18h12', 'M4 6h0', 'M4 12h0', 'M4 18h0');
export const icSound = icon('M4 10v4h4l5 4V6L8 10z', 'M17 9a4 4 0 0 1 0 6');
export const icMute = icon('M4 10v4h4l5 4V6L8 10z', 'M17 10l4 4', 'M21 10l-4 4');
export const icCC = icon('M3 6h18v12H3z', 'M10 10H8v4h2', 'M16 10h-2v4h2');
export const icFlag = icon('M5 21V4', 'M5 4h11l-2 4 2 4H5');
export const icClock = icon('M12 7v5l3 2', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z');
export const icGavel = icon('M14 4l6 6', 'M11 7l6 6', 'M12.5 5.5l-6 6 4 4 6-6', 'M8.5 13.5L3 19', 'M13 20h8');
export const icUser = icon('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5');
export const icUp = icon('M6 15l6-6 6 6');
export const icDown = icon('M6 9l6 6 6-6');
export const icClose = icon('M6 6l12 12', 'M18 6L6 18');
