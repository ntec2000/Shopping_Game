/** 오락실 6종. 목록 정보만 여기 두고, 규칙·화면(arc/)은 게임을 열 때만 내려받는다 */
import { h } from '../ui/dom.ts';
import type { GameCtx, GameDef } from './kit.ts';

type Run = (c: GameCtx) => void;
const G = (id: string, name: string, desc: string, load: () => Promise<Run>, unit = '점'): GameDef => ({ id, cat: 'adv', name, desc, art: 'game', unit, better: 'high', run(c) {
  let gone = false; c.onDispose(() => { gone = true; });
  c.stage.replaceChildren(h('p', { class: 'muted', role: 'status' }, '불러오는 중…'));
  load().then((run) => { if (!gone) run(c); }).catch(() => { if (!gone) c.stage.replaceChildren(h('p', { class: 'empty', role: 'alert' }, '게임을 불러오지 못했어요. 연결을 확인하고 다시 열어 주세요.')); });
} });
export const ARCADE: GameDef[] = [
  G('arcrane', '종이학 편대', '줄지어 날아드는 종이학을 쏘아 떨어뜨려요', () => import('./arc/crane.ts').then((m) => m.crane)),
  G('arccook', '골목 식당', '주문대로 끓이고 얹어 손님께 내요', () => import('./arc/cook.ts').then((m) => m.cook)),
  G('arcthief', '너구리 도둑 잡기', '창문에 나타난 도둑만 콕 집어 잡아요', () => import('./arc/thief.ts').then((m) => m.thief)),
  G('arcfish', '방파제 낚시 대회', '2분 30초 동안 큰 물고기 다섯 마리를 겨뤄요', () => import('./arc/fish.ts').then((m) => m.fishing), 'cm'),
  G('arcramen', '한 그릇 라면집', '물과 면, 간까지 손님 말대로 맞춰 끓여요', () => import('./arc/ramen.ts').then((m) => m.ramen)),
  G('arcquiz', '지도 탐험 퀴즈', '지도에 핀을 꽂고 순서를 맞춰요', () => import('./arc/quiz.ts').then((m) => m.quiz)),
];
