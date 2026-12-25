/** 탄생석·탄생화 그림 24개를 그린다(직접 만든 그림, 바깥 자료 없음). 실행: node scripts/birth-art.mjs → public/birth/*.svg */
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = new URL('../public/birth/', import.meta.url), C = 48, { cos, sin, PI, abs, hypot } = Math, D = PI / 180;
const n = (v) => +v.toFixed(1), pt = ([x, y]) => `${n(x)} ${n(y)}`;
const poly = (ps, fill) => `<path fill="${fill}" d="M${ps.map(pt).join('L')}Z"/>`;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** 0(어두움)~1(밝음) → 색 띠 */
const tone = (ramp, t) => { const x = Math.min(.999, Math.max(0, t)) * (ramp.length - 1), i = x | 0, a = rgb(ramp[i]), b = rgb(ramp[i + 1]); return `#${a.map((v, k) => Math.round(v + (b[k] - v) * (x - i)).toString(16).padStart(2, '0')).join('')}`; };
const save = (name, body) => writeFileSync(new URL(`${name}.svg`, OUT), `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="480" viewBox="0 0 96 96">${body}</svg>\n`);
mkdirSync(OUT, { recursive: true });

// ── 보석: 바깥 모양(각도 → 반지름)만 바꿔 같은 방식으로 깎는다
const shape = {
  round: () => 40,
  oval: (a) => 1 / hypot(cos(a) / 34, sin(a) / 42),
  cushion: (a) => 38 / (abs(cos(a)) ** 3.4 + abs(sin(a)) ** 3.4) ** (1 / 3.4),
  pear: (a) => { const up = Math.max(0, -sin(a)); return 34 + 11 * up ** 5 - 3 * up * (1 - up) * 4; },
  marquise: (a) => { const c = abs(cos(a)); return (-c * 22 + (c * c * 484 + 1628) ** .5); },
  hex: (a) => 40 * cos(PI / 6) / cos(((a / D + 720 + 30) % 60 - 30) * D),
};
function brilliant(ramp, kind, dy = 0) {
  const at = (deg, k) => { const a = deg * D, r = shape[kind](a) * k; return [C + cos(a) * r, C + dy + sin(a) * r]; };
  const lit = (deg, base, amp) => base + amp * cos((deg + 125) * D), o = [];
  o.push(poly(Array.from({ length: 48 }, (_, i) => at(i * 7.5, 1)), ramp[1]));
  for (let k = 0; k < 8; k++) {
    const t = k * 45 + 22.5, m = k * 45, flip = k % 2 ? .1 : -.08;
    o.push(poly([at(m, .76), at(m, 1), at(m + 11, 1), at(t, 1)], tone(ramp, lit(m + 11, .4, .3) + flip)));
    o.push(poly([at(m, .76), at(m, 1), at(m - 11, 1), at(t - 45, 1)], tone(ramp, lit(m - 11, .34, .3) - flip)));
    o.push(poly([at(t, .54), at(m, .76), at(t, 1), at(m + 45, .76)], tone(ramp, lit(t, .52, .36) + flip / 2)));
    o.push(poly([at(t - 45, .54), at(t, .54), at(m, .76)], tone(ramp, lit(m, .62, .3) - flip)));
  }
  for (let k = 0; k < 8; k++) { const t = k * 45 + 22.5; o.push(poly([[C, C + dy], at(t, .54), at(t + 45, .54)], tone(ramp, .5 + (k % 2 ? .24 : -.14) + .16 * cos((t + 22) * D - 1)))); }
  for (let k = 0; k < 4; k++) o.push(poly([[C, C + dy], at(k * 90 + 34, .5), at(k * 90 + 45, .3), at(k * 90 + 56, .5)], tone(ramp, k === 2 ? 1 : .8)));
  return o.join('');
}
/** 에메랄드 컷: 모서리를 딴 네모를 층층이 */
function step(ramp) {
  const ring = (k) => { const w = 31 * k, h = 41 * k, c = 11 * k; return [[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]].map(([x, y]) => [C + x, C + y]); };
  const light = [.82, .42, .2, .1, .3, .52, .7, .95], o = [], ks = [1, .83, .66, .48];
  for (let r = 0; r < 3; r++) for (let i = 0; i < 8; i++) { const a = ring(ks[r]), b = ring(ks[r + 1]), j = (i + 1) % 8; o.push(poly([a[i], a[j], b[j], b[i]], tone(ramp, light[i] + (r - 1) * .1))); }
  const t = ring(.48); o.push(poly(t, tone(ramp, .55)), poly([t[7], t[0], t[1], [C + 3, C - 6], [C - 13, C + 12]], tone(ramp, .88)));
  return o.join('');
}
/** 오팔: 비스듬한 격자를 조금씩 흩뜨려 빛깔 조각으로 채운다 */
function opal() {
  const hue = ['#4cc9b0', '#5aa7f0', '#ff9a6b', '#bfe9e2', '#ffd96a', '#f3a6cf', '#7fdc8a', '#cfe3f7', '#9d8df2', '#ff7f8c'], o = [];
  const at = (i, j) => [10 + i * 11 + j * 3 + 4 * sin(i * 3.1 + j * 5.7), 4 + j * 11 - i * 2 + 4 * cos(i * 4.3 + j * 2.9)];
  for (let i = -3; i < 8; i++) for (let j = 0; j < 10; j++) { const c = (k) => hue[abs(i * 7 + j * 3 + k * 4 + i * j) % 10]; o.push(poly([at(i, j), at(i + 1, j), at(i, j + 1)], c(0)), poly([at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], c(1))); }
  return o.join('');
}
const GEMS = {
  1: brilliant(['#3d0510', '#7a0b1e', '#b3162e', '#dd3a48', '#ffa79e'], 'round'),
  2: brilliant(['#2c0f52', '#52208c', '#7d3dc0', '#a871e0', '#e7cfff'], 'cushion'),
  3: brilliant(['#2a7f96', '#4fa9bd', '#83cbd8', '#b4e5ea', '#f2ffff'], 'pear', 3),
  4: brilliant(['#8794a0', '#b3bfc8', '#d3dce2', '#ecf2f5', '#ffffff'], 'round'),
  5: step(['#04402b', '#0a6b45', '#149464', '#4dc48f', '#c4f5dc']),
  6: `<defs><radialGradient id="a" cx=".36" cy=".3" r=".78"><stop offset="0" stop-color="#fff"/><stop offset=".35" stop-color="#fbf1ea"/><stop offset=".68" stop-color="#e5d2ca"/><stop offset=".9" stop-color="#b9a5a6"/><stop offset="1" stop-color="#d9cac6"/></radialGradient></defs><circle cx="48" cy="48" r="37" fill="url(#a)"/><ellipse cx="35" cy="31" rx="9" ry="6" fill="#fff" transform="rotate(-35 35 31)"/><path d="M26 66a29 29 0 0 0 42 3" fill="none" stroke="#f7d9d6" stroke-width="4" stroke-linecap="round" opacity=".7"/>`,
  7: brilliant(['#4f0024', '#92063a', '#cb1150', '#ee4a78', '#ffc0cf'], 'oval'),
  8: brilliant(['#3f5a07', '#668a10', '#8fb824', '#b9da55', '#f1ffc0'], 'hex'),
  9: brilliant(['#071a55', '#0f2f8c', '#1f50c0', '#5684e4', '#cfe0ff'], 'marquise'),
  10: `<defs><radialGradient id="a" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#e6eff0"/><stop offset="1" stop-color="#a9bfca"/></radialGradient><clipPath id="b"><ellipse cx="48" cy="48" rx="32" ry="41"/></clipPath></defs><ellipse cx="48" cy="48" rx="32" ry="41" fill="url(#a)"/><g clip-path="url(#b)" opacity=".62">${opal()}</g><ellipse cx="37" cy="25" rx="11" ry="6" fill="#fff" opacity=".9" transform="rotate(-32 37 25)"/>`,
  11: brilliant(['#7a3a02', '#b8610a', '#e48e1a', '#f8bb4c', '#fff0bf'], 'cushion'),
  12: `<defs><radialGradient id="a" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#8fe6dd"/><stop offset=".5" stop-color="#37bdb6"/><stop offset="1" stop-color="#13807f"/></radialGradient><clipPath id="b"><ellipse cx="48" cy="48" rx="41" ry="33"/></clipPath></defs><ellipse cx="48" cy="48" rx="41" ry="33" fill="url(#a)"/><g clip-path="url(#b)" fill="none" stroke="#5a3d22" stroke-linejoin="round"><path stroke-width="2" d="M4 58l14-4 8 7 13-3 6 9 12 2 5 14M39 58l5-14 12-5 3-12 10-12M56 39l14 6 9-4 12 5"/><path stroke-width="1.1" d="M26 61l-4 12M70 45l2 13-7 11M44 44l-14-5-7-12M72 58l14 6"/></g><ellipse cx="34" cy="30" rx="13" ry="5" fill="#fff" opacity=".75" transform="rotate(-20 34 30)"/>`,
};

// ── 꽃: 꽃잎 하나를 돌려 놓는다
const petal = (len, w, tip = 1) => `M0 0C${n(-w)} ${n(-len * .35)} ${n(-w * tip)} ${n(-len)} 0 ${n(-len)}S${n(w)} ${n(-len * .35)} 0 0Z`;
const spin = (count, d, fill, { from = 0, x = C, y = C, k = 1, stroke = '' } = {}) => Array.from({ length: count }, (_, i) => `<path d="${d}" fill="${Array.isArray(fill) ? fill[i % fill.length] : fill}"${stroke ? ` stroke="${stroke}" stroke-width=".8"` : ''} transform="translate(${x} ${y})rotate(${n(from + i * 360 / count)})${k === 1 ? '' : `scale(${k})`}"/>`).join('');
const dot = (x, y, r, fill) => `<circle cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${fill}"/>`;
const seeds = (count, r, fill, size = 1.3) => Array.from({ length: count }, (_, i) => dot(C + cos(i * 2.4) * r * (i / count) ** .5, C + sin(i * 2.4) * r * (i / count) ** .5, size, fill)).join('');
const stem = (d, w = 3) => `<path d="${d}" fill="none" stroke="#4f8a3a" stroke-width="${w}" stroke-linecap="round"/>`;
/** 가장자리가 톱니인 부채꼴(카네이션) */
const frill = (cx, cy, r, from, to, teeth, fill) => { const ps = [[cx, cy]]; for (let i = 0; i <= teeth * 2; i++) { const a = (from + (to - from) * i / (teeth * 2)) * D, q = i % 2 ? r : r * .88; ps.push([cx + cos(a) * q, cy + sin(a) * q]); } return poly(ps, fill); };
const bell = (x, y, k, r) => `<g transform="translate(${x} ${y})rotate(${r})scale(${k})"><path d="M0 0C-8 1-8 9-9 14c2 1 3 0 5-2 1 2 3 3 4 3s3-1 4-3c2 2 3 3 5 2C8 9 8 1 0 0Z" fill="#fff" stroke="#b9c7ae" stroke-width=".9"/><path d="M-4 3c-2 3-2 6-2.4 8" fill="none" stroke="#dfe8d8" stroke-width="1.6" stroke-linecap="round"/></g>`;
const floret = (x, y, k, r, a, b) => `<g transform="translate(${x} ${y})rotate(${r})scale(${k})">${spin(3, petal(15, 9, 1.1), a, { x: 0, y: 0, from: 60 })}${spin(3, petal(15, 8, 1.1), b, { x: 0, y: 0 })}<path d="M0 0L-2 5M0 0L2 5M0 0V6" stroke="#fff3c4" stroke-width="1.2" stroke-linecap="round"/></g>`;
const holly = (x, y, r, a, b) => `<g transform="translate(${x} ${y})rotate(${r})"><path d="M0 0C-4-3-9-2-12-6-8-9-9-13-13-17-8-18-8-23-10-28-5-27-2-32 0-38 2-32 5-27 10-28 8-23 8-18 13-17 9-13 8-9 12-6 9-2 4-3 0 0Z" fill="${a}"/><path d="M0 0C4-3 9-2 12-6 8-9 9-13 13-17 8-18 8-23 10-28 5-27 2-32 0-38Z" fill="${b}"/><path d="M0-2V-33" stroke="#cfe8b8" stroke-width="1.2" stroke-linecap="round"/></g>`;
const rose = (r, a, fill) => { const ps = Array.from({ length: 5 }, (_, i) => { const t = (a + i * 72) * D; return `<circle cx="${n(C + cos(t) * r * .5)}" cy="${n(C + sin(t) * r * .5)}" r="${n(r * .58)}" fill="${fill[i % 2]}"/>`; }); return ps.join(''); };
const FLOWERS = {
  1: stem('M48 62V92') + `<path d="M48 88c-8-2-13-8-15-16 9 1 14 7 15 16ZM48 84c8-2 12-6 15-13-9 0-14 5-15 13Z" fill="#6fa858"/>` + frill(48, 58, 45, 198, 342, 13, '#e0567c') + frill(47, 58, 37, 188, 300, 9, '#f07f9c') + frill(50, 58, 35, 246, 354, 8, '#d9436c') + frill(48, 59, 27, 205, 335, 8, '#f79db3') + frill(48, 60, 18, 215, 325, 5, '#e0567c') + `<path d="M39 55h18c0 9-3 15-9 17-6-2-9-8-9-17Z" fill="#4f8a3a"/><path d="M39 55l4 4 5-4 5 4 4-4-2 9H41Z" fill="#6fa858"/>`,
  2: `<path d="M48 48C22 40 14 24 26 12c12-6 22 12 22 36ZM48 48c26-8 34-24 22-36-12-6-22 12-22 36Z" fill="#5f3aa8"/><path d="M47 48C34 34 12 36 8 50c2 14 26 14 39-2ZM49 48c13-14 35-12 39 2-2 14-26 14-39-2Z" fill="#7d55c7"/><path d="M48 46c-14 8-20 24-14 36 6 6 9 2 14 6 5-4 8 0 14-6 6-12 0-28-14-36Z" fill="#9a78db"/><path d="M48 52v22M44 53l-6 16M52 53l6 16M40 49l-16 2M56 49l16 2" stroke="#3d1f7a" stroke-width="1.4" stroke-linecap="round" fill="none"/><path d="M43 46c2-5 8-5 10 0l-5 8Z" fill="#ffd24a"/>`,
  3: spin(3, petal(43, 19), '#f5c518', { from: 60 }) + spin(3, petal(43, 19), '#ffdc4d') + spin(6, 'M0-14V-34', 'none', { stroke: '#e0a90c' }) + frill(48, 48, 19, 0, 360, 14, '#ee8412') + dot(48, 48, 13, '#ffab2e') + dot(48, 48, 9, '#c95f06') + spin(3, petal(7, 2), '#ffe27a') ,
  4: spin(16, petal(42, 7), '#dfe6ea', { from: 11 }) + spin(16, petal(41, 7), '#ffffff', { stroke: '#c6d0d6' }) + dot(48, 48, 12.5, '#e8a80f') + dot(47, 47, 11, '#ffc928') + seeds(22, 10, '#e09a08', .9),
  5: `<path d="M40 92C12 78 10 40 26 12c20 22 24 54 14 80Z" fill="#5d9a48"/><path d="M40 92C30 66 25 40 26 12M34 88C22 68 19 44 23 24" fill="none" stroke="#8cc173" stroke-width="1.5"/>` + stem('M42 92C44 60 50 30 78 16', 2.6) + stem('M47 60l8 3M51 46l9 3M57 35l9 2M66 24l7 3', 1.6) + bell(56, 62, 1.1, 0) + bell(61, 48, 1, 0) + bell(68, 36, .9, 0) + bell(75, 26, .75, 0) + dot(81, 18, 3.4, '#eef5e6') + dot(78, 15.5, 2.6, '#dcebcf'),
  6: `<path d="M40 60C26 62 12 70 8 88c18 2 30-8 32-28ZM56 60c14 2 28 10 32 28-18 2-30-8-32-28Z" fill="#4f8a3a"/><path d="M36 64L14 84M60 64l22 20" stroke="#8cc173" stroke-width="1.4"/>` + rose(38, 18, ['#a90f2c', '#b91533']) + rose(31, 50, ['#c91f3d', '#d62c49']) + rose(24, 14, ['#b4122f', '#de3a55']) + rose(17, 46, ['#d62c49', '#e8536b']) + rose(10, 10, ['#b4122f', '#c91f3d']) + `<path d="M48 42c5 0 7 5 4 8-4 4-11 1-10-5 1-7 10-9 15-4 6 7 1 17-8 17" fill="none" stroke="#8a0a22" stroke-width="1.8" stroke-linecap="round"/>`,
  7: `<path d="M6 72c4-10 24-15 42-15s38 5 42 15c-4 10-24 15-42 15S10 82 6 72Z" fill="#4c8f5a"/><path d="M48 72L30 87M48 72l24 13M48 72H8M48 72h40" stroke="#7bb886" stroke-width="1.3"/>` + [[-78, '#e78fb8', 39], [78, '#e78fb8', 39], [-54, '#efa5c6', 44], [54, '#efa5c6', 44], [-30, '#e78fb8', 48], [30, '#e78fb8', 48], [0, '#efa5c6', 51], [-64, '#f9cfe0', 32], [64, '#f9cfe0', 32], [-40, '#f5bcd4', 36], [40, '#f5bcd4', 36], [-16, '#fbdbe8', 39], [16, '#fbdbe8', 39]].map(([r, c, l]) => `<path d="M0 0C${-l * .22} ${-l * .3} ${-l * .17} ${-l * .75} 0 ${-l}C${n(l * .17)} ${n(-l * .75)} ${n(l * .22)} ${n(-l * .3)} 0 0Z" fill="${c}" transform="translate(48 72)rotate(${r})"/>`).join('') + [-32, -16, 0, 16, 32].map((r) => `<path d="M0 0V-17" stroke="#f3b21a" stroke-width="3" stroke-linecap="round" transform="translate(48 71)rotate(${r})"/>`).join(''),
  8: `<path d="M50 94C34 74 26 50 24 20c14 22 24 46 26 74ZM52 94c10-16 18-30 26-40 0 16-10 32-26 40Z" fill="#5d9a48"/>` + stem('M52 94C52 60 54 30 58 6', 3) + floret(44, 76, 1.12, -14, '#d9412f', '#f26a4f') + floret(62, 64, 1.05, 12, '#d9412f', '#f26a4f') + floret(46, 52, .95, -12, '#e0533c', '#f77f63') + floret(62, 41, .82, 12, '#e0533c', '#f77f63') + floret(51, 31, .66, -8, '#e86a50', '#fb9a80') + `<path d="M55 22c-5-2-5-8-1-11 4 3 5 8 1 11ZM59 15c5-1 6-6 3-9-4 1-6 6-3 9Z" fill="#7fb562"/>`,
  9: spin(26, petal(43, 4.2), ['#7f6bd6', '#6a55c4']) + spin(20, petal(33, 3.8), ['#a898ec', '#9583e2'], { from: 7 }) + dot(48, 48, 11, '#e09a08') + seeds(34, 10.5, '#ffd24a', 1.5),
  10: spin(8, 'M0 0C-7-10-15-26-12-37l5 1 2.5-4 4.5 3 4.5-3 2.5 4 5-1C15-26 7-10 0 0Z', ['#f290ba', '#e872a5'], { stroke: '#c94a83' }) + spin(8, 'M0-12V-33M-4-13L-8-31M4-13L8-31', 'none', { stroke: '#c94a83' }) + dot(48, 48, 8.5, '#e09a08') + seeds(20, 7.5, '#ffe07a', 1.3),
  11: [[22, 43, 6.5, '#d99206', 0], [20, 36, 6.2, '#eba810', 9], [18, 29, 5.8, '#f6bd2a', 0], [14, 22, 5.2, '#fccc48', 12], [11, 15, 4.4, '#f6bd2a', 0], [7, 9, 3.4, '#ffe08a', 20]].map(([c, l, w, f, a]) => spin(c, petal(l, w), f, { from: a, stroke: '#c98605' })).join(''),
  12: holly(45, 58, -58, '#2f7a45', '#3f9457') + holly(51, 58, 58, '#2f7a45', '#3f9457') + holly(48, 54, 0, '#276b3b', '#37864d') + [[40, 63, 9], [57, 64, 9], [48, 76, 9.5]].map(([x, y, r]) => dot(x, y, r, '#a91222') + dot(x - .8, y - .8, r - 1.5, '#d3263a') + dot(x - 3, y - 3.5, 2, '#ffb3ba')).join(''),
};
for (let m = 1; m <= 12; m++) { save(`gem-${m}`, GEMS[m]); save(`flower-${m}`, FLOWERS[m]); }
