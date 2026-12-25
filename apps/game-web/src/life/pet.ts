/** 펫 키우기 규칙. 화면 없는 순수 함수. 펫은 죽거나 떠나지 않고, 오래 못 돌보면 기운이 없거나 아플 뿐이다. 무료이고 포인트나 보상과 이어지지 않는다 */
export const PETS = { cat: '고양이', dog: '강아지', bird: '병아리' } as const;
export type PetKind = keyof typeof PETS;
/** 한 시간에 줄어드는 값. 종류마다 조금씩 다르다 */
const LOSS: Record<PetKind, { food: number; mood: number; clean: number; energy: number }> = { cat: { food: 4.5, mood: 3, clean: 2, energy: 3.5 }, dog: { food: 5, mood: 4.5, clean: 3, energy: 4 }, bird: { food: 6, mood: 3.5, clean: 2.5, energy: 3 } };
export const STAGES = ['알', '아기', '어린이', '청소년', '어른'] as const;
export const GROW = [0, 5, 60, 160, 320] as const;
export const DAY_CAP = 40, GRADUATE = 480;
export const CARES = { food: '든든이', play: '개구쟁이', wash: '반짝이', love: '다정이' } as const;
export type Care = keyof typeof CARES;
export interface Past { name: string; kind: PetKind; type: Care; born: number; left: number }
export interface Pet { kind: PetKind; name: string; born: number; at: number; food: number; mood: number; clean: number; energy: number; asleep: boolean; sick: boolean; /** 돌봄이 끊긴 시간 */ bad: number; xp: number; day: string; today: number; snacks: number; /** 오늘 습관으로 받은 간식 */ got: number; care: Record<Care, number>; loved: number }
export interface Save { pet: Pet | null; album: Past[] }

const lim = (n: number) => Math.min(100, Math.max(0, n));
export const stageOf = (p: Pet) => GROW.filter((n) => p.xp >= n).length - 1;
/** 어른이 되면 가장 많이 해 준 돌봄이 성격이 된다 */
export const typeOf = (p: Pet): Care => (Object.keys(CARES) as Care[]).reduce((a, b) => p.care[b] > p.care[a] ? b : a);
export const newPet = (kind: PetKind, name: string, now: number, day: string): Pet => ({ kind, name, born: now, at: now, food: 70, mood: 70, clean: 90, energy: 80, asleep: false, sick: false, bad: 0, xp: 0, day, today: 0, snacks: 2, got: 0, care: { food: 0, play: 0, wash: 0, love: 0 }, loved: 0 });

const STEP = 900_000, FAR = 72 * 3_600_000; // 15분씩, 사흘까지만 셈한다
/** 지난 시간만큼 지낸다. night: 그 시각이 밤인지(밤에는 절반만 줄어든다) */
export function pass(p: Pet, now: number, day: string, night: (t: number) => boolean): Pet {
  const x: Pet = { ...p, care: { ...p.care } }; if (x.day !== day) { x.day = day; x.today = 0; x.got = 0; }
  if (now <= x.at) { x.at = now; return x; } // 기기 시계를 뒤로 돌려도 멈추지 않게
  if (stageOf(x) === 0) { x.at = now; return x; } // 알은 기다려 준다
  const n = Math.floor(Math.min(now - x.at, FAR) / STEP); if (!n) return x;
  const from = now - x.at > FAR ? now - FAR : x.at, loss = LOSS[x.kind];
  for (let i = 1; i <= n; i++) {
    const k = (night(from + i * STEP) ? .5 : 1) / 4;
    x.food = lim(x.food - loss.food * k * (x.asleep ? .5 : 1)); x.clean = lim(x.clean - loss.clean * k); x.mood = lim(x.mood - loss.mood * k * (x.sick ? 1.5 : x.asleep ? .3 : 1));
    x.energy = lim(x.energy + (x.asleep ? 14 / 4 : -loss.energy * k)); if (x.asleep && x.energy >= 100) x.asleep = false;
    x.bad = x.food < 10 || x.clean < 10 ? x.bad + .25 : 0; if (x.bad >= 8) x.sick = true;
  }
  x.at = now - x.at > FAR ? now : x.at + n * STEP; return x;
}

export type Act = 'warm' | 'feed' | 'snack' | 'play' | 'wash' | 'love' | 'sleep' | 'heal';
/** 한 가지를 해 준다. 지금 할 수 없으면 까닭을 오류로 알린다. score: 놀이에서 맞힌 수(0~3) */
export function act(p: Pet, a: Act, now: number, score = 0): Pet {
  const x: Pet = { ...p, care: { ...p.care } }, egg = stageOf(p) === 0, no = (t: string): never => { throw new Error(t); };
  const grow = (n: number) => { const g = Math.min(n, DAY_CAP - x.today); if (g > 0) { x.xp += g; x.today += g; } };
  if (a === 'warm') { if (!egg) no('벌써 알에서 나왔어요.'); grow(1); return x; }
  if (egg) no('알을 먼저 따뜻하게 품어 주세요.');
  if (x.asleep && a !== 'sleep' && a !== 'heal') no('자고 있어요. 깨우거나 조금 기다려 주세요.');
  if (x.sick && (a === 'play' || a === 'sleep')) no('아파서 쉬고 싶어 해요. 먼저 약을 주세요.');
  if (a === 'feed') { if (x.food >= 90) no('배가 불러요.'); x.food = lim(x.food + 35); x.clean = lim(x.clean - 4); x.care.food++; grow(4); }
  if (a === 'snack') { if (x.snacks < 1) no('간식이 없어요. 습관 정원에서 오늘 습관을 지키면 간식이 생겨요.'); x.snacks--; x.mood = lim(x.mood + 18); x.food = lim(x.food + 8); x.care.food++; grow(6); }
  if (a === 'play') { if (x.energy < 15) no('너무 졸려서 놀 수 없어요. 재워 주세요.'); const s = Math.min(3, Math.max(0, Math.trunc(score))); x.mood = lim(x.mood + 10 + s * 8); x.energy = lim(x.energy - 12); x.food = lim(x.food - 6); x.clean = lim(x.clean - 5); x.care.play++; grow(3 + s); }
  if (a === 'wash') { if (x.clean >= 90) no('이미 깨끗해요.'); x.clean = 100; x.care.wash++; grow(4); }
  if (a === 'love') { x.mood = lim(x.mood + 3); if (now - x.loved >= 600_000) { x.loved = now; x.care.love++; grow(2); } }
  if (a === 'sleep') { if (!x.asleep && x.energy >= 90) no('아직 졸리지 않아요.'); x.asleep = !x.asleep; }
  if (a === 'heal') { if (!x.sick) no('아프지 않아요.'); x.sick = false; x.bad = 0; x.food = Math.max(x.food, 30); x.clean = Math.max(x.clean, 30); grow(2); }
  return x;
}
/** 오늘 지킨 습관 하나에 간식 하나(하루 다섯 개까지). 이미 받은 만큼은 빼고, 껐다 켜도 늘지 않는다 */
export function giveSnacks(p: Pet, done: number): { pet: Pet; n: number } { const top = Math.min(5, done), n = Math.max(0, top - p.got); return n ? { pet: { ...p, snacks: Math.min(20, p.snacks + n), got: top }, n } : { pet: p, n: 0 }; }

export type Need = 'egg' | 'sick' | 'asleep' | 'food' | 'clean' | 'energy' | 'mood' | 'fine';
export function needOf(p: Pet): Need { return stageOf(p) === 0 ? 'egg' : p.sick ? 'sick' : p.asleep ? 'asleep' : p.food < 30 ? 'food' : p.clean < 30 ? 'clean' : p.energy < 25 ? 'energy' : p.mood < 40 ? 'mood' : 'fine'; }
/** 다 자란 펫은 앨범에 남기고 새 알을 받을 수 있다 */
export const canLeave = (p: Pet) => p.xp >= GRADUATE;
export const leave = (s: Save, now: number): Save => !s.pet || !canLeave(s.pet) ? s : { pet: null, album: [{ name: s.pet.name, kind: s.pet.kind, type: typeOf(s.pet), born: s.pet.born, left: now }, ...s.album].slice(0, 100) };

const n = (v: unknown, lo: number, hi: number, or: number) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or;
/** 저장된 값이 깨졌거나 손댄 값이어도 화면이 멈추지 않게 */
export function readSave(v: unknown): Save {
  const s = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, q = s.pet as Record<string, unknown> | null, kind = (k: unknown): k is PetKind => typeof k === 'string' && Object.hasOwn(PETS, k), T = 8e15;
  const pet = q && kind(q.kind) && typeof q.name === 'string' && q.name.trim() ? (() => { const c = (q.care ?? {}) as Record<string, unknown>, z = newPet(q.kind as PetKind, (q.name as string).slice(0, 12), n(q.born, 0, T, 0), typeof q.day === 'string' ? q.day.slice(0, 10) : '');
    return { ...z, at: n(q.at, 0, T, 0), food: n(q.food, 0, 100, 50), mood: n(q.mood, 0, 100, 50), clean: n(q.clean, 0, 100, 50), energy: n(q.energy, 0, 100, 50), asleep: q.asleep === true, sick: q.sick === true, bad: n(q.bad, 0, 1e4, 0), xp: n(q.xp, 0, 1e6, 0), today: n(q.today, 0, DAY_CAP, 0), snacks: n(q.snacks, 0, 20, 0), got: n(q.got, 0, 5, 0), loved: n(q.loved, 0, T, 0), care: { food: n(c.food, 0, 1e6, 0), play: n(c.play, 0, 1e6, 0), wash: n(c.wash, 0, 1e6, 0), love: n(c.love, 0, 1e6, 0) } }; })() : null;
  const album = (Array.isArray(s.album) ? s.album as Record<string, unknown>[] : []).flatMap((x): Past[] => x && kind(x.kind) && typeof x.name === 'string' && typeof x.type === 'string' && Object.hasOwn(CARES, x.type) ? [{ name: x.name.slice(0, 12), kind: x.kind, type: x.type as Care, born: n(x.born, 0, T, 0), left: n(x.left, 0, T, 0) }] : []).slice(0, 100);
  return { pet, album };
}
