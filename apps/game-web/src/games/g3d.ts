/**
 * 3D 게임 5종. 목록 정보만 여기 두고, three.js와 게임 코드는 열 때 내려받는다.
 * 포인트·할인권과 연결하지 않는다(다른 라운지 게임과 같이 기록만 이 기기에 저장).
 * 볼링 핀은 물리 엔진(cannon-es)으로 넘어지고, 레이싱·골프의 차·나무·건물은 Kenney 모델(CC0)이다.
 * HexGL은 핵심 코드 파일마다 CC BY-NC 3.0(비상업) 표시가 남아 있어 넣지 않고, 같은 장르 레이싱을 새로 만들었다.
 */
import { h, tr } from '../ui/dom.ts';
import type { GameCtx, GameDef } from './kit.ts';

type Mod = { run(c: GameCtx): void | Promise<void> };
/** 3D(WebGL 2)를 그릴 수 있는 기기인지 */
const canWebGL = () => { try { const g = document.createElement('canvas').getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; } };
/** 게임 코드를 내려받는 동안 '불러오는 중'을 보이고, 그 사이 화면을 떠나면 시작하지 않는다 */
function lazy(load: () => Promise<Mod>) {
  return (c: GameCtx) => {
    let gone = false; c.onDispose(() => { gone = true; });
    const wait = h('p', { class: 'muted gx-note' }, '3D 게임을 불러오는 중…'); c.stage.append(wait);
    load().then(async (m) => { if (gone) return; if (!canWebGL()) { wait.textContent = tr('이 기기에서는 3D 화면을 그릴 수 없어요. 브라우저를 최신판으로 바꾸고 다시 열어 주세요.'); return; } await m.run(c); wait.remove(); })
      .catch(() => { if (!gone) wait.textContent = tr('불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요.'); });
  };
}
const G = (id: string, name: string, desc: string, art: string, unit: string, better: 'high' | 'low', run: (c: GameCtx) => void, credit?: string): GameDef => ({ id, cat: '3d', name, desc, art, unit, better, run, credit });

export const G3D: GameDef[] = [
  G('race3d', '네온 레이싱', '해 질 녘 도시 트랙 3바퀴, 컴퓨터 차 3대와 경주', 'game', '초', 'low', lazy(() => import('./3d/racing.ts'))),
  G('maze3d', '3D 미로 굴리기', '끌어서 기울이면 공이 굴러가요. 6단계', 'board', '단계', 'high', lazy(() => import('./3d/maze.ts')), 'Astray 놀이 방식 참고 (wwwtyro, 공공 도메인)'),
  G('bowling3d', '3D 볼링', '위로 밀어 던져요. 10프레임 정식 점수', 'game', '점', 'high', lazy(() => import('./3d/bowling.ts'))),
  G('darts3d', '3D 다트', '조준하고 떼면 던져요. 8라운드 점수 합계', 'game', '점', 'high', lazy(() => import('./3d/darts.ts'))),
  G('golf3d', '3D 미니 골프', '뒤로 끌었다 놓아 쳐요. 6홀', 'game', '타', 'low', lazy(() => import('./3d/golf.ts'))),
];
