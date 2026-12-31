/** 펫 키우기(#/buddy): 알에서 어른까지. 이 기기에만 저장하고, 무료이며 포인트나 보상과 이어지지 않는다 */
import '../club.css';
import '../life.css';
import { h, prefersReducedMotion, raw, set, toast, tr } from '../ui/dom.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { play as sound } from '../ui/sfx-game.ts';
import { client, talkPage } from '../talk/session.ts';
import type { Page } from '../ui/shell.ts';
import { action, confirmAction, field } from './club.ts';
import { habitArt } from './garden.ts';
import { day } from '../life/day.ts';
import { loadHabits } from '../life/habits.ts';
import { act, canLeave, CARES, giveSnacks, GRADUATE, GROW, leave, needOf, newPet, pass, PETS, readSave, stageOf, STAGES, typeOf, type Act, type Need, type Pet, type PetKind, type Save } from '../life/pet.ts';
import { petArt, petPic, type Look } from '../life/pet-art.ts';

const hour = (t: number) => new Date(t).getHours(), night = (t: number) => hour(t) >= 23 || hour(t) < 7;
const SAY: Record<Need, string> = { egg: '톡톡 두드려 따뜻하게 해 주세요', sick: '몸이 안 좋아요. 약을 주세요', asleep: '쿨쿨 자고 있어요', food: '배고파요', clean: '씻고 싶어요', energy: '졸려요', mood: '같이 놀아요', fine: '오늘도 좋은 날이에요' };
const DOS: [Act, string, LucideName, Need][] = [['feed', '밥 주기', 'utensils', 'food'], ['snack', '간식', 'cookie', 'fine'], ['play', '공 놀이', 'gamepad-2', 'mood'], ['wash', '씻기기', 'bath', 'clean'], ['sleep', '재우기', 'bed', 'energy'], ['heal', '약 주기', 'pill', 'sick']];
const STATS = [['food', '배부름'], ['mood', '기분'], ['clean', '깨끗함'], ['energy', '기운']] as const;

export function petPage(): Page {
  let root: HTMLElement | null = null, timer = 0;
  const page = talkPage('펫 키우기', () => {
    if (root) return [root];
    const me = client?.session.userId ?? '', key = `kkb-pet:${me}`, body = h('div', { class: 'club life pt' }); root = body;
    let s: Save = { pet: null, album: [] }; try { s = readSave(JSON.parse(localStorage.getItem(key) ?? 'null')); } catch { /* 처음부터 */ }
    const save = () => { try { localStorage.setItem(key, JSON.stringify(s)); } catch { toast('이 기기에 저장하지 못했어요. 저장 공간을 확인해 주세요.', 'err'); } };
    const stand = h('button', { class: 'pt-stand', type: 'button' }), say = h('p', { class: 'pt-say', role: 'status' }), dirt = h('div', { class: 'pt-dirt', 'aria-hidden': 'true' }), sill = h('div', { class: 'pt-sill', 'aria-hidden': 'true' }), top = h('div', { class: 'pt-top' }), stats = h('dl', { class: 'pt-stats' }), dos = h('div', { class: 'pt-do' }), foot = h('div', { class: 'life' });
    const room = h('div', { class: 'pt-room' }, h('div', { class: 'pt-window', 'aria-hidden': 'true' }), sill, say, dirt, stand); let mood: Look | undefined, back = 0;
    const show = () => {
      const p = s.pet; if (!p) { hello(); return; }
      const st = stageOf(p), need = needOf(p), next = GROW[st + 1], at = hour(Date.now());
      room.dataset.sky = at >= 19 || at < 6 ? 'night' : at >= 17 ? 'dusk' : 'day';
      stand.setAttribute('aria-label', st ? tr('쓰다듬기') : tr('알 품기')); set(stand, petPic(p, mood)); set(say, st === 4 && need === 'fine' ? `나는 ${CARES[typeOf(p)]}예요` : SAY[need]);
      set(dirt, ...Array.from({ length: st && p.clean < 60 ? p.clean < 20 ? 3 : p.clean < 40 ? 2 : 1 : 0 }, () => h('i')));
      set(top, h('h2', {}, raw(p.name)), h('span', {}, STAGES[st]!, next ? h('span', {}, raw(' · '), `다음까지 ${next - p.xp}`) : null));
      stats.hidden = !st; set(stats, ...STATS.map(([k, t]) => { const v = Math.round(p[k]); return h('div', { class: v < 30 ? 'is-low' : undefined }, h('dt', {}, t), h('dd', {}, raw(String(v))), bar(v)); }));
      dos.hidden = !st; const near = document.activeElement?.closest<HTMLElement>('.pt-do button')?.dataset.do;
      set(dos, ...DOS.filter(([a]) => a !== 'heal' || p.sick).filter(([a]) => a !== 'snack' || !p.sick).map(([a, t, ic, n]) => h('button', { type: 'button', 'data-do': a, class: need === n && n !== 'fine' ? 'is-need' : undefined, onclick: () => (a === 'play' ? ball() : go(a)) }, lucide(ic), h('span', {}, a === 'sleep' && p.asleep ? '깨우기' : t, a === 'snack' ? h('small', {}, raw(` ${p.snacks}`)) : null))));
      if (near) dos.querySelector<HTMLElement>(`[data-do=${near}]`)?.focus();
      set(foot, canLeave(p) ? h('section', { class: 'lf-lead' }, h('h2', {}, '다 자랐어요'), h('p', {}, '계속 함께 지내도 되고, 앨범에 남기고 새 알을 맞아도 돼요.'), action('앨범에 남기고 새 알 받기', async () => confirmAction('지금 모습을 앨범에 남기고 새 알을 받을까요?', async () => { s = leave(s, Date.now()); save(); show(); }))) : st === 4 ? h('p', { class: 'muted' }, `함께 더 놀면 앨범에 남길 수 있어요 (${p.xp}/${GRADUATE})`) : null, album(),
        h('details', {}, h('summary', {}, '펫은 이렇게 자라요'), h('ul', {}, ...['하루에 자라는 양이 정해져 있어 급하게 하지 않아도 돼요.', '오래 비워도 죽거나 떠나지 않아요. 밤에는 절반만 배고파져요.', '습관 정원에서 오늘 습관을 지키면 간식이 생겨요.', '가장 많이 해 준 돌봄에 따라 어른이 된 모습이 달라져요.', '무료이고, 포인트나 보상과는 이어지지 않아요. 이 기기에만 저장돼요.'].map((x) => h('li', {}, x)))));
      if (!body.contains(room)) set(body, room, top, stats, dos, foot);
    };
    const bar = (v: number) => { const i = h('i'); i.style.width = `${v}%`; return h('div', { class: 'pt-bar', 'aria-hidden': 'true' }, i); };
    const album = () => s.album.length ? h('section', { class: 'life' }, h('h2', {}, '앨범'), h('ul', { class: 'pt-album' }, ...s.album.map((x) => h('li', {}, petArt({ kind: x.kind, stage: 4, look: 'fine', wear: x.type, label: x.name }), h('b', {}, raw(x.name)), h('small', {}, CARES[x.type]))))) : null;
    const face = (l: Look, ms = 1600) => { mood = l; clearTimeout(back); back = window.setTimeout(() => { mood = undefined; show(); }, ms); };
    const go = (a: Act, score = 0) => {
      const p = s.pet; if (!p) return; const was = stageOf(p);
      try { s = { ...s, pet: act(p, a, Date.now(), score) }; } catch (e) { toast((e as Error).message, 'err'); return; }
      const now = stageOf(s.pet!); if (a === 'feed' || a === 'snack') face('eat'); else if (a !== 'sleep' && a !== 'warm') face('happy'); save(); show();
      if (now > was) { sound('win'); toast(now === 1 ? '알에서 태어났어요!' : `${STAGES[now]!} 모습으로 자랐어요!`); if (now === 1) face('happy', 2400); }
      else if (a === 'warm') { stand.classList.remove('is-warm'); void stand.offsetWidth; stand.classList.add('is-warm'); }
    };
    stand.addEventListener('click', () => { const p = s.pet; if (!p) return; if (p.asleep && stageOf(p)) { toast('자고 있어요. 조용히 해 주세요.'); return; } go(stageOf(p) ? 'love' : 'warm'); });
    /** 공 받기: 공이 연두 칸에 왔을 때 누른다. 세 번 */
    const ball = () => {
      const p = s.pet!; try { act(p, 'play', Date.now()); } catch (e) { toast((e as Error).message, 'err'); return; }
      const dot = h('i'), track = h('div', { class: 'pt-field', 'aria-hidden': 'true' }, dot), hits = h('div', { class: 'pt-hits', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), msg = h('p', { role: 'status' }, '공이 연두색 칸에 왔을 때 받아 주세요'), slow = prefersReducedMotion() ? 2 : 1; let n = 0, got = 0, raf = 0, from = performance.now(), end = false;
      const at = (t: number) => { const k = ((t - from) / ((1500 - n * 200) * slow)) % 2; return k < 1 ? k : 2 - k; }, step = (t: number) => { dot.style.transform = `translateX(${at(t) * (track.clientWidth - 28)}px)`; raf = requestAnimationFrame(step); };
      const hit = h('button', { class: 'btn btn--primary btn--block', type: 'button', onclick: () => { if (end) return; const x = at(performance.now()), ok = Math.abs((x * (track.clientWidth - 28) + 14) / track.clientWidth - .5) <= .14; if (ok) got++; hits.children[n]!.classList.toggle('is-on', ok); n++; set(msg, ok ? '받았어요!' : '아쉬워요'); sound(ok ? 'popup' : 'tap'); from = performance.now(); if (n === 3) { end = true; cancelAnimationFrame(raf); setTimeout(() => m.close(), 700); } } }, '받기');
      // 닫기로 나가도 한 번이라도 받아 봤으면 논 것으로 친다
      const m = openModal(h('div', { class: 'sheet club' }, h('h2', {}, '공 놀이'), h('div', { class: 'lf-sheet life pt' }, msg, track, hits, hit)), { label: '공 놀이', onClose: () => { cancelAnimationFrame(raf); if (n) go('play', got); } }); raf = requestAnimationFrame(step);
    };
    const hello = () => {
      let kind: PetKind = 'cat'; const name = field('이름 (예: 콩이)', 12), kinds = h('div', { class: 'pt-pick', role: 'group', 'aria-label': '종류' }, ...(Object.keys(PETS) as PetKind[]).map((k) => h('button', { type: 'button', 'aria-pressed': String(k === kind), onclick: (e: Event) => { kind = k; for (const x of kinds.children) x.setAttribute('aria-pressed', String(x === e.currentTarget)); } }, petArt({ kind: k, stage: 1, look: 'fine', label: '' }), h('span', {}, PETS[k]))));
      set(body, h('div', { class: 'lf-lead' }, h('b', {}, '어떤 친구와 지낼까요?'), h('p', {}, '알을 품어 태어나면 밥, 놀이, 목욕, 잠을 챙겨 주세요. 오래 비워도 떠나지 않아요.')), kinds, h('label', { class: 'lf-sheet' }, '이름', name), action('알 받기', async () => { const v = name.value.trim(); if (!v) throw new Error('이름을 지어 주세요.'); s = { ...s, pet: newPet(kind, v, Date.now(), day()) }; tick(); show(); }, 'btn--primary btn--block'), album());
    };
    /** 지난 시간을 셈하고, 오늘 지킨 습관만큼 간식을 넣는다 */
    const tick = () => { if (!s.pet) return; const list = loadHabits(me), t = day(), next: Pet = pass(s.pet, Date.now(), t, night), gift = giveSnacks(next, list.filter((x) => x.days.includes(t)).length); s = { ...s, pet: gift.pet }; save(); if (gift.n) toast(`지킨 습관 덕분에 간식 ${gift.n}개가 생겼어요!`);
      const best = list.map((x, i) => [x, i] as const).sort((a, b) => b[0].days.length - a[0].days.length)[0]; set(sill, best ? habitArt(best[0], best[1], t) : null); };
    tick(); show(); timer = window.setInterval(() => { if (!document.hidden && !mood && s.pet) { tick(); show(); } }, 60_000);
    return [body];
  });
  return { ...page, dispose: () => { clearInterval(timer); page.dispose?.(); } };
}
