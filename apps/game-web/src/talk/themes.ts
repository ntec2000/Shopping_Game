/** 준비된 테마 목록. '테마와 색' 화면에서만 쓰므로 첫 화면 파일에 들어가지 않게 own-data.ts와 나눠 둔다. 색 값은 이 파일 한 곳에서만 고친다 */
import type { Colors } from './own-data.ts';
import { mix } from './palette.ts';

/** 이름과 색. 카드와 글자를 비우면 바탕에 맞춰 저절로 정한다(palette.ts) */
export type Theme = readonly [name: string, ...Colors];
/** 옅은 색이 셋인 여섯 색: 진한 것부터 글자·어두운 상자, 단추, 그래프, 어두운 상자 위 강조, 옅은 면, 바탕 */
const soft = (name: string, ink: string, ac: string, mid: string, up: string, wash: string, bg: string): Theme => [name, bg, ac, '', ink, wash, up, mid];
/** 진한 색이 셋인 여섯 색: 진한 것부터 글자, 어두운 상자, 단추, 그래프, 어두운 상자 위 강조, 바탕. 옅은 면은 바탕에 강조색을 섞어 바탕과 갈라 보이게 한다 */
const deep = (name: string, ink: string, box: string, ac: string, mid: string, up: string, bg: string): Theme => [name, bg, ac, '', ink, mix(bg, up, .35), up, mid, box];
/** 색 일곱 개짜리(꽃과 열매): 글자, 어두운 상자, 단추, 그래프, 어두운 상자 위 강조, 옅은 면, 바탕, 나머지 그래프 색 */
const seven = (name: string, ink: string, box: string, ac: string, mid: string, up: string, wash: string, bg: string, c5: string, c6 = ''): Theme => [name, bg, ac, '', ink, wash, up, mid, box, c5, c6];
/** 옅은 색이 없는 묶음은 가진 색을 흰색에 타서 바탕과 옅은 면을 만든다 */
const tint = (c: string, t: number) => mix('#ffffff', c, t);
export const THEMES: Record<string, Theme> = {
  basic: ['기본', '#ffffff', '#d8f34e'], white: ['하양과 검정', '#ffffff', '#1b1b1e'], lemon: ['레몬', '#fffbe6', '#ffd43b'], orange: ['오렌지', '#fff6ee', '#ff9f43'], rose: ['장미', '#fff1f4', '#f0547a'], sky: ['하늘', '#eef6ff', '#7cc4ff'],
  ink: ['먹색', '#f4f4f1', '#101010'], forest: ['짙은 숲', '#f3f6f1', '#1f6f43'], wine: ['와인', '#fbf4f4', '#7a1f2b'], choco: ['초콜릿', '#f8f4f0', '#5a3a22'], teal: ['청록', '#f0f7f7', '#0f6e6e'], plum: ['자두', '#f7f2f7', '#6b2a5e'],
  mint: ['민트', '#effbf6', '#6fe0b8'], peach: ['복숭아', '#fff4ee', '#ffb38a'], lilac: ['라벤더', '#f6f3ff', '#b9a6ff'], candy: ['솜사탕', '#fff3f8', '#ffb3d1'], baby: ['아기 하늘', '#f1f8ff', '#a7d3ff'], butter: ['버터', '#fffbea', '#ffe08a'],
  spring: ['봄 벚꽃', '#fff5f7', '#ff8fab'], summer: ['여름 바다', '#effaff', '#25b4e8'], autumn: ['가을 단풍', '#fff6ef', '#e8742a'], winter: ['겨울 눈', '#f5f8fb', '#7a9cc6'], xmas: ['크리스마스', '#f7faf5', '#d63a3a'], newyear: ['설날', '#fdf8f1', '#c8102e'],
  woods: ['숲속', '#f2f7f0', '#5bb36a'], sand: ['모래', '#faf6ef', '#d6a65c'], moss: ['이끼', '#f4f6ee', '#8aa83b'], ocean: ['바다', '#eef8fa', '#3aa6b9'], sunset: ['노을', '#fff4ee', '#ff7a59'], grape: ['포도', '#f5f1ff', '#7c5ce6'],
  night: ['까만 밤', '#121214', '#d8f34e', '#1e1e21'], coal: ['숯과 노랑', '#1b1a18', '#ffd43b', '#282623'], pine: ['밤 숲', '#0f1a14', '#6fe0b8', '#19281f'], rosenight: ['밤 장미', '#1c1114', '#ff8fab', '#2a1a1f'], lagoon: ['깊은 물', '#0c1c1c', '#5fd6cf', '#162a2a'], cocoa: ['코코아', '#1f1713', '#ffb38a', '#2e231d'],
  paper: ['신문', '#f1ede4', '#1b1b1e', '#faf7f0', '#1f1b16'], mono: ['흑백', '#ffffff', '#101010', '#ffffff', '#101010'], clay: ['찰흙', '#efe3d8', '#b5532f', '#fbf5ef', '#2b1a12'], pistachio: ['피스타치오', '#e6efd9', '#3f6b2a', '#f7fbf0', '#17230f'],
  vip: ['차콜과 샴페인 골드', '#1a1918', '#d6be8a', '#262422', '#faf8f2'], midnight: ['미드나잇 골드', '#0f1420', '#d9c08a', '#1a2030', '#f7f5ef'], forestgold: ['딥 그린 골드', '#0d1a16', '#d8c08c', '#172722', '#f6f6ef'], winegold: ['버건디 골드', '#1c0f13', '#dcbf90', '#2a181e', '#faf4ef'], ivory: ['아이보리 골드', '#fbf8f1', '#c9a65c', '#ffffff', '#241c10'], platinum: ['플래티넘', '#f3f4f5', '#2b2d31', '#ffffff', '#17181b'],
  jade: soft('비취', '#0b3d3b', '#115e59', '#14b8a6', '#5eead4', '#cffafe', '#f0fdfa'), slate: soft('잿빛', '#111827', '#374151', '#6b7280', '#d1d5db', '#e5e7eb', '#f9fafb'), cobalt: soft('새파랑', '#0f172a', '#1d4ed8', '#3b82f6', '#93c5fd', '#dbeafe', '#f8faff'),
  ruby: soft('다홍', '#7f1d1d', '#dc2626', '#f87171', '#fca5a5', '#fee2e2', '#fff5f5'), berry: soft('진분홍', '#9d174d', '#db2777', '#f472b6', '#fda4af', '#fbcfe8', '#fff1f6'), violet: soft('보라', '#4c1d95', '#7c3aed', '#a78bfa', '#c4b5fd', '#ede9fe', '#faf5ff'),
  emerald: deep('에메랄드', '#071d16', '#0e3b2e', '#174d38', '#2e7d5b', '#5ebe97', '#d6f7e8'), coral: deep('산호', '#351016', '#a52e36', '#e25454', '#ff806a', '#ffb29d', '#ffe5de'), ice: deep('빙하', '#0b2a3d', '#104e6f', '#1e7ea0', '#4db6d6', '#a9e4f7', '#e6f8ff'),
  sapphire: deep('사파이어', '#091747', '#0d2c8e', '#1746a2', '#3b82f6', '#7db2ff', '#e6f0ff'), champagne: deep('샴페인', '#2e1a05', '#5c3311', '#a66b2e', '#d1a450', '#f2d7a4', '#fff5e1'), dryrose: deep('마른 장미', '#381a27', '#6e2d40', '#98546d', '#c27c92', '#e7a9ba', '#f7e4e9'),
  neon: deep('형광 라임', '#0b1405', '#1f3d0d', '#4a7c0e', '#8fd728', '#c7f45b', '#eafed6'), aqua: deep('물빛', '#062c30', '#0b6b6e', '#0fa3a8', '#2ed4c7', '#82ece4', '#d9faf6'), copper: deep('구리', '#3b1f0e', '#6a2e14', '#a14e22', '#d2693c', '#e8a067', '#fce9d8'),
  navy: deep('남빛', '#111522', '#1e263b', '#303d59', '#536684', '#98a9c4', '#dce3ef'), burgundy: deep('포도주', '#1d1015', '#421b29', '#702b40', '#a64c61', '#d28b96', '#f1dde0'), sage: deep('세이지', '#17251f', '#344b3a', '#65745a', '#a6a078', '#d6c99a', '#f1ebdd'), mocha: deep('모카', '#211b1a', '#382a28', '#60433d', '#916b60', '#c1a094', '#e8d8ce'),
  cherry: deep('체리', '#2b010b', '#540012', '#8f001a', '#d4193c', '#ff6b7a', '#ffe7ea'), scarlet: deep('선홍', '#5b0a14', '#8f0417', '#e11d3a', '#ff4757', '#ffa3ae', '#ffe8eb'), sorbet: deep('살구', '#7a2e1e', '#c24d33', '#ff7a59', '#ffa98a', '#ffd6c2', '#fff4ef'),
  leaf: deep('연둣잎', '#1b3b1a', '#2e5d2c', '#5b8f43', '#8fcf6a', '#c7e9a5', '#f3fbe6'), olive: deep('올리브', '#2b3a0a', '#4d6b17', '#7a9f2a', '#b4d658', '#d9ec9a', '#f5fae6'), avocado: deep('아보카도', '#0e2010', '#253c1b', '#3e5b2e', '#5b7f49', '#83a56d', '#e5edde'), glacier: deep('맑은 파랑', '#0a1f44', '#0d3e7c', '#1579e6', '#5baff9', '#b9deff', '#eaf6ff'),
  hibiscus: seven('분홍 꽃', '#8b004e', '#2d4d1e', '#e91584', '#ff6bb1', '#ffb6d9', mix('#ffe4f1', '#ffb6d9', .35), '#ffe4f1', '#6b8e23'), bluebloom: seven('하늘 꽃', '#1b4d2e', '#8b0022', '#58b0e6', '#e11d48', '#8ed4f7', mix('#d4f0ff', '#8ed4f7', .35), '#d4f0ff', '#4f8f2d'), redrose: seven('빨간 장미', '#6b0013', '#2e5d2f', '#a80d22', '#e1223b', '#a7c957', '#d7e7b8', tint('#d7e7b8', .3), '#4f8f3a'),
  maple: seven('단풍잎', '#4e3f0c', '#8b0d0d', '#d71919', '#f7931e', '#ffd43b', tint('#f7931e', .2), tint('#ffd43b', .12), '#f04a20', '#8fb326'), mango: seven('망고', '#1f4d1f', '#1f4d1f', '#f57c00', '#f4a261', '#f7d117', tint('#a4c639', .3), tint('#f7d117', .12), '#e30a17', '#4e8f2d'),
  lavender: deep('연보라', '#4b2e83', '#6c44d9', '#9671f6', '#bca6ff', '#ddd0ff', '#f5f2ff'), amethyst: deep('자수정', '#24103d', '#4b1e7a', '#7038a5', '#a56de2', '#d6b6f5', '#f3e8ff'),
};
/** 까까바 앱에서만 보이는 묶음. 보라는 까까바 앱의 색이라 까까바톡에서는 고를 수 없다 */
export const APP_ONLY = '까까바 앱 전용';
/** 테마 묶음(화면에서 이 순서로 보인다). 기본이 든 묶음이 처음, 파랑은 맨 뒤 */
export const THEME_GROUPS: [string, string[]][] = [
  ['밝은', ['basic', 'white', 'lemon', 'orange', 'rose', 'sky']], ['고급', ['vip', 'midnight', 'forestgold', 'winegold', 'ivory', 'platinum']], ['어두운', ['night', 'coal', 'pine', 'rosenight', 'lagoon', 'cocoa']], ['파스텔', ['mint', 'peach', 'lilac', 'candy', 'baby', 'butter']], ['진한', ['ink', 'forest', 'wine', 'choco', 'teal', 'plum']], ['종이', ['paper', 'mono', 'clay', 'pistachio']],
  ['초록과 물빛', ['jade', 'aqua', 'emerald', 'neon', 'leaf', 'olive']], ['빨강과 분홍', ['ruby', 'scarlet', 'cherry', 'berry', 'coral', 'dryrose']], ['흙과 금빛', ['champagne', 'copper', 'sorbet', 'mocha', 'sage', 'slate']], ['꽃과 열매', ['hibiscus', 'redrose', 'maple', 'mango', 'avocado', 'burgundy']],
  ['계절', ['spring', 'summer', 'autumn', 'winter', 'xmas', 'newyear']], ['자연', ['woods', 'sand', 'moss', 'ocean', 'sunset', 'grape']], ['파랑', ['cobalt', 'ice', 'sapphire', 'navy', 'glacier', 'bluebloom']], [APP_ONLY, ['violet', 'amethyst', 'lavender']]];
/** 테마마다 어울리는 모양(고른 뒤 바꿀 수 있다) */
export const THEME_SHAPE: Record<string, string> = { slate: 'square', berry: 'soft', mono: 'square', paper: 'square', coal: 'square', rosenight: 'soft', cocoa: 'soft', white: 'square', ink: 'square', wine: 'square', choco: 'square', candy: 'soft', baby: 'soft', butter: 'soft', lilac: 'soft', peach: 'soft', mint: 'soft' };
