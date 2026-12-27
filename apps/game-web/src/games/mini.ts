/**
 * 포인트 미니게임 5종. 목록 정보만 여기 두고, Phaser(MIT)와 게임 코드는 열 때 내려받는다.
 * 점수는 서버가 동작 기록을 다시 돌려 정한다(mini/rules.ts, 서버 Services/MiniPlay.php).
 */
import { h } from '../ui/dom.ts';
import type { GameCtx, GameDef } from './kit.ts';
import type { MiniId } from './mini/rules.ts';

const G = (id: MiniId, name: string, desc: string, unit: string, better: 'high' | 'low'): GameDef => ({ id, cat: 'mini', name, desc, art: 'game', unit, better, credit: 'Phaser 4 (MIT)', run: lazy(id) });
const lazy = (id: MiniId) => (c: GameCtx) => {
  let dead = false; c.onDispose(() => { dead = true; });
  c.stage.replaceChildren(h('p', { class: 'muted' }, '불러오는 중…'));
  import('./mini/play.ts').then((m) => { if (!dead) m.mini(c, id); }).catch(() => { if (!dead) c.stage.replaceChildren(h('p', { class: 'empty' }, '게임을 불러오지 못했어요. 연결을 확인하고 다시 열어 주세요.')); });
};
export const MINI: GameDef[] = [
  G('pmcross', '길 건너 가게 가기', '차를 피해 40줄 위 가게까지 가요', '줄', 'high'),
  G('pmcandle', '케이크 초 꽂기', '도는 케이크에 초를 겹치지 않게 꽂아요', '개', 'high'),
  G('pmpop', '꽃밭 묶음 팡', '이어진 같은 그림을 한 번에 없애요', '점', 'high'),
  G('pmjuice', '주스 나눠 담기', '한 컵에 한 색만 남게 옮겨 담아요', '번', 'low'),
  G('pmtiles', '그림 짝 잇기', '같은 그림 두 개를 길로 이어 없애요', '초', 'low'),
];
