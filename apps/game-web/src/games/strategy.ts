/** 전략 보드 5종의 목록. 규칙·컴퓨터·화면(strat/)은 게임을 열 때만 내려받는다 */
import { h } from '../ui/dom.ts';
import type { GameDef } from './kit.ts';

const G = (id: string, name: string, desc: string, art: string): GameDef => ({ id, cat: 'strat', name, desc, art, unit: '승', better: 'high', run(c) {
  let gone = false; c.onDispose(() => { gone = true; });
  c.stage.replaceChildren(h('p', { class: 'muted', role: 'status' }, '불러오는 중…'));
  import('./strat/ui.ts').then((m) => { if (!gone) m.openBoard(id, c); }, () => { if (!gone) c.stage.replaceChildren(h('p', { class: 'muted', role: 'alert' }, '게임을 불러오지 못했어요. 인터넷을 확인하고 다시 열어 주세요.')); });
} });
export const STRATEGY: GameDef[] = [
  G('bgisle', '섬 개척', '자원을 모으고 바꿔 마을을 넓혀요', 'board'),
  G('bgmarket', '시장 골목', '가게를 사서 자리 좋은 골목을 꾸며요', 'board'),
  G('bgwar', '고지 점령', '다섯 부대로 깃발 고지를 차지해요', 'board'),
  G('bgshadow', '그림자 추적', '보이지 않는 상대를 쫓거나 달아나요', 'board'),
  G('bgland', '영토 넓히기', '깃발을 세워 옆 땅을 내 것으로 만들어요', 'board'),
];
