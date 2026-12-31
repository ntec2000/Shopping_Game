/** 미니게임 한 판: 안내 → 시작(서버가 씨앗을 줌) → 놀이 → 동작 기록을 서버로 보내 확인받기 */
import { api } from '../../api/index.ts';
import { fmtNum, h, toast, tr } from '../../ui/dom.ts';
import { emoji3d } from '../../ui/emoji3d.ts';
import { featureOn, loadFeatures } from '../../ui/features.ts';
import { refreshPoints } from '../../ui/shell.ts';
import { btn, dirs, pad, type GameCtx } from '../kit.ts';
import { open, W } from './engine.ts';
import { Candle, CANDLE, Cross, CROSS, create, Juice, JUICE, MAX_LOG, Pop, POP, Tiles, type Log, type MiniId, type Sim } from './rules.ts';
import { CANDLE_H, CandleView, CROSS_H, CrossView, JUICE_H, JuiceView, POP_H, POP_ICONS, PopView, TILES_H, TILE_ICONS, TilesView, type View } from './views.ts';

const INFO: Record<MiniId, { em: string; how: string[]; goal: string; height: number; icons: string[]; size: number }> = {
  pmcross: { em: '🧸', how: ['누르면 앞으로 한 칸, 밀면 그쪽으로 한 칸 가요', '차를 피해 40줄 위 가게까지 가요'], goal: `${CROSS.pass}줄 이상 가면`, height: CROSS_H, icons: ['1f9f8', '1f3ea'], size: 38 },
  pmcandle: { em: '🎂', how: ['누르면 초가 날아가 케이크에 꽂혀요', '먼저 꽂힌 초에 부딪히면 끝나요'], goal: `초를 ${CANDLE.pass}개 이상 꽂으면`, height: CANDLE_H, icons: [], size: 1 },
  pmpop: { em: '🌷', how: ['이어진 같은 그림 두 개 이상을 눌러요', '한 번에 많이 없앨수록 점수가 커요'], goal: `${POP.pass}점 이상이면`, height: POP_H, icons: POP_ICONS, size: 32 },
  pmjuice: { em: '🥂', how: ['컵을 누르고, 옮길 컵을 눌러요', '같은 색 위나 빈 컵에만 부을 수 있어요'], goal: '한 컵에 한 색씩 모으면', height: JUICE_H, icons: [], size: 1 },
  pmtiles: { em: '🔍', how: ['같은 그림 두 개를 차례로 눌러요', '두 번까지 꺾인 길로 이어지면 사라져요'], goal: '6분 안에 모두 없애면', height: TILES_H, icons: TILE_ICONS, size: 32 },
};
interface Ticket { seed: number; points: number; left: number }
interface Result { score: number; passed: boolean; credited: number; left: number; balance: number }

/** 서버 씨앗. 포인트 기능이 꺼졌거나 연결이 안 되면 null: 포인트 없이 놀이만 한다 */
async function ticket(game: MiniId): Promise<Ticket | null> {
  try { await loadFeatures(); return featureOn('activity') && featureOn('pointmini') ? await api.raw<Ticket>('POST', '/v1/activity/mini-start', { game }) : null; } catch { return null; }
}

export function mini(c: GameCtx, id: MiniId) {
  const info = INFO[id]; let dead = false; c.onDispose(() => { dead = true; });
  const go = btn('시작', 'btn btn--block btn--lg'), goal = h('p', { class: 'pm-goal' }, h('b', {}, info.goal), ' ');
  c.stage.replaceChildren(h('div', { class: 'pm-intro' }, emoji3d(info.em, 88, 'is-now'), h('ul', {}, ...info.how.map((t) => h('li', {}, t))),
    goal, go));
  void loadFeatures().catch(() => {}).then(() => goal.append(featureOn('activity') && featureOn('pointmini') ? h('span', {}, '포인트를 받아요. 같은 게임은 하루 3판까지, 그다음은 1P씩이에요.') : h('span', {}, '성공이에요. 지금은 재미로만 해요.')));
  go.addEventListener('click', () => {
    go.disabled = true; go.textContent = tr('불러오는 중…');
    void run(c, id, () => dead).catch(() => { if (dead) return; go.disabled = false; go.textContent = tr('다시 시도'); toast('게임을 불러오지 못했어요. 연결을 확인해 주세요.', 'err'); });
  });
}

async function run(c: GameCtx, id: MiniId, dead: () => boolean) {
  const info = INFO[id], got = await ticket(id); if (dead()) return;
  const seed = got?.seed ?? 1 + Math.floor(Math.random() * 2147483645), log: Log = [];
  let sim: Sim = create(id, seed), view: View | null = null, t = 0, ended = false;
  const hud = h('div', { class: 'gx-hud num' }), box = h('div', { class: 'pm-box' }), css = getComputedStyle(c.stage);
  const act = (a: number | null): boolean => {
    if (a === null || ended || !view || log.length >= MAX_LOG || t < 1 || log.at(-1)?.[0] === t) return false;
    const wasStage = sim instanceof Tiles ? sim.shuffled : 0;
    if (!sim.act(t, a)) return false;
    log.push([t, a]); view.done(a);
    c.sfx(sim instanceof Cross ? 'jump' : sim instanceof Candle ? 'wood' : sim instanceof Juice ? 'flip' : 'correct');
    if (sim instanceof Tiles && sim.shuffled !== wasStage) toast('이을 짝이 없어서 그림을 섞었어요');
    return true;
  };
  let shown = '', warned = 99;
  const paint = () => {
    if (sim instanceof Tiles && !ended) { const left = Math.ceil((sim.max - t) / 60); if (left < warned && left > 0 && left <= 10) c.sfx(left <= 5 ? 'heart' : 'tick'); warned = left; } // 막판 10초는 두근두근
    const s = sim, kv: [string, string | number][] = s instanceof Cross ? [['간 줄', s.score], ['가게까지', CROSS.goal - s.y]] : s instanceof Candle ? [['꽂은 초', s.score], ['케이크', `${s.stage + 1}/${CANDLE.stages}`]]
      : s instanceof Pop ? [['점수', s.score], ['목표', POP.pass]] : s instanceof Juice ? [['옮긴 횟수', s.score]] : s instanceof Tiles ? [['남은 그림', s.left], ['남은 시간', `${Math.max(0, Math.ceil((s.max - t) / 60))}초`]] : [];
    const key = kv.join(); if (key === shown) return; shown = key; hud.replaceChildren(...kv.map(([k, v]) => h('span', {}, k, ' ', h('b', {}, String(v)))));
  };
  const finish = () => {
    ended = true; c.sfx(sim.cleared || sim.passed() ? 'win' : 'lose'); const end = t;
    // 마지막 장면을 잠깐 보여 준 뒤 결과를 낸다
    const wait = new Promise((r) => setTimeout(r, 700));
    const sent = got ? api.raw<Result>('POST', '/v1/activity/mini-finish', { game: id, log, end }).catch(() => null) : Promise.resolve(null);
    void Promise.all([sent, wait]).then(([r]) => {
      if (r?.credited) { toast(`미니게임 포인트 ${fmtNum(r.credited)}P`); void refreshPoints(r.balance); }
      if (dead()) return;
      const low = sim instanceof Juice || sim instanceof Tiles;
      c.end(low && !sim.cleared ? 0 : r?.score ?? sim.score, got && !r ? '연결이 끊겨 포인트를 확인하지 못했어요' : low && !sim.cleared ? '시간이 다 됐어요. 다시 해 볼까요?' : undefined, true);
    });
  };
  const close = await open(box, {
    height: info.height, icons: info.icons, iconSize: info.size, background: parseInt((css.getPropertyValue('--surface-2').trim().slice(1) || 'f3f3f3'), 16), label: '게임 화면', ink: css.getPropertyValue('--on-lime').trim() || 'black',
    ready(p) { view = sim instanceof Cross ? new CrossView(p, sim) : sim instanceof Candle ? new CandleView(p, sim) : sim instanceof Pop ? new PopView(p, sim) : sim instanceof Juice ? new JuiceView(p, sim) : new TilesView(p, sim as Tiles); },
    frame(n) {
      if (!view) return;
      for (; n > 0 && !sim.over; n--) sim.step(++t);
      if (sim.over && !ended) finish();
      view.draw(t); paint();
    },
  });
  if (dead()) return close();
  c.onDispose(close); paint();
  const cv = box.querySelector('canvas')!, free = h('span', {}), slide = id === 'pmcross';
  if (!slide) cv.style.touchAction = 'manipulation';
  let down: [number, number] | null = null;
  const point = (e: PointerEvent): [number, number] => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * info.height / r.height]; };
  // 초 꽂기는 누르는 순간, 나머지는 손을 뗄 때(밀기와 구별)
  cv.addEventListener('pointerdown', (e) => { if (!e.isPrimary) return; down = point(e); if (id === 'pmcandle') act(0); });
  cv.addEventListener('pointerup', (e) => { const at = point(e), d = down; down = null; if (!e.isPrimary || !d || !view || id === 'pmcandle' || Math.hypot(at[0] - d[0], at[1] - d[1]) > 16) return; const a = view.tap(...at); if (a === null) { if (!slide) c.sfx('tap'); } else act(a); });
  dirs(c, slide ? cv : free, (d) => { if (view) act(view.key(d)); });
  const extra: Node[] = [];
  if (slide) extra.push(pad((d) => { if (view) act(view.key(d)); }));
  if (sim instanceof Juice) {
    const undo = btn('되돌리기', 'btn btn--ghost', () => {
      if (ended || !log.length) return; log.pop(); const s = create(id, seed) as Juice; for (const [at, a] of log) s.act(at, a);
      sim = s; (view as JuiceView).swap(s); more.disabled = s.extra; c.sfx('flip');
    });
    const more = btn('빈 컵 하나 더', 'btn btn--ghost', () => { if (act(JUICE.extra)) more.disabled = true; });
    extra.push(h('div', { class: 'pm-tools' }, undo, more));
  }
  if (sim instanceof Tiles) { let n = 3; const b = btn(`힌트 ${n}`, 'btn btn--ghost', () => { if (ended || !n) return; (view as TilesView).hint(); b.textContent = tr(`힌트 ${--n}`); b.disabled = !n; }); extra.push(h('div', { class: 'pm-tools' }, b)); }
  c.stage.replaceChildren(hud, box, ...extra);
  c.stage.scrollIntoView({ block: 'start' }); // 휴대폰에서 판 아래쪽이 하단 메뉴에 가리지 않게
}
