/**
 * 개발용 프로필·등급·꾸미기·포인트 선물 (서버 Services/Social.php와 같은 규칙).
 * 꾸미기는 포인트로 사고, 선물은 1회 100~1,000P(100P 단위)·하루 3,000P·한 달 10,000P.
 * mock에는 다른 회원이 없어서, 아무 닉네임에게나 보낸 것으로 기록만 한다.
 */
export interface Grade { name: string; emoji: string; earned?: number; next: { name: string; emoji: string; at: number } | null }
export interface DecorItem { id: string; name: string; emoji: string; points: number }
export interface Profile {
  nickname: string | null; bio: string | null; avatar: string; theme: string; shown: { id: string; name: string; emoji: string }[]; grade: Grade; since: string | null;
}
export interface MyProfile extends Profile {
  points: number; owned: string[]; verified: boolean;
  catalog: { themes: string[]; avatars: string[]; decor: DecorItem[] };
  giftRules: { min: number; max: number; day: number; month: number; receiveDay: number; ageDays: number };
}
export interface GiftEntry { id: string; dir: 'in' | 'out'; who: string; amount: number; memo: string | null; at: string }
export interface GiftResult { id: string; to: string; amount: number; balance: number; sentToday: number }

export const GRADES: [number, string, string][] = [[0, '새싹', '🌱'], [3_000, '떡잎', '🌿'], [20_000, '꽃봉오리', '🌷'], [100_000, '꽃', '🌸'], [300_000, '열매', '🍎'], [1_000_000, '큰나무', '🌳']];
export function grade(earned: number): Grade {
  let i = 0; GRADES.forEach((g, k) => { if (earned >= g[0]) i = k; });
  const n = GRADES[i + 1];
  return { name: GRADES[i]![1], emoji: GRADES[i]![2], earned, next: n ? { name: n[1], emoji: n[2], at: n[0] } : null };
}
export const THEMES = ['plain', 'mint', 'sky', 'peach', 'night', 'forest'];
export const AVATARS = ['🙂', '😎', '🐻', '🐰', '🦊', '🐱', '🐶', '🐼', '🐯', '🦄', '🐸', '🐧'];
export const DECOR: DecorItem[] = [
  ['flower', '꽃 화분', '🪴', 300], ['star', '반짝 별', '⭐', 300], ['cake', '조각 케이크', '🍰', 500], ['music', '음표', '🎵', 500], ['cat', '고양이 인형', '🐈', 800],
  ['balloon', '풍선', '🎈', 800], ['crown', '왕관', '👑', 2000], ['rainbow', '무지개', '🌈', 2000], ['castle', '성', '🏰', 5000], ['rocket', '로켓', '🚀', 5000],
].map(([id, name, emoji, points]) => ({ id: id as string, name: name as string, emoji: emoji as string, points: points as number }));
export const RULES = { min: 100, max: 1000, day: 3000, month: 10000, receiveDay: 5000, ageDays: 7 };

export interface SocialStore { bio?: string | null; avatar?: string; theme?: string; shown?: string[]; owned?: string[]; gifts?: GiftEntry[] }
export interface SocialCtx {
  st: SocialStore; nick: string | null; points: () => number; earned: () => number;
  credit: (amount: number, reason: string, key: string) => number; save: () => void; now: () => number;
}

const err = (status: number, code: string, message: string) => Object.assign(new Error(message), { status, code });
const kst = (ms: number) => new Date(ms + 9 * 3600_000).toISOString();

function view(c: SocialCtx): MyProfile {
  const s = c.st;
  return { nickname: c.nick, bio: s.bio ?? null, avatar: s.avatar ?? '🙂', theme: s.theme ?? 'plain',
    shown: (s.shown ?? []).map((id) => DECOR.find((d) => d.id === id)!).filter(Boolean).map(({ id, name, emoji }) => ({ id, name, emoji })),
    grade: grade(c.earned()), since: null, points: c.points(), owned: [...(s.owned ?? [])], verified: true,
    catalog: { themes: THEMES, avatars: AVATARS, decor: DECOR }, giftRules: RULES };
}

export function socialMock(c: SocialCtx, method: string, path: string, body: Record<string, unknown>): unknown {
  const [p, q = ''] = path.split('?');
  const s = c.st;
  if (method === 'GET' && p === '/v1/profile/me') return view(c);
  if (method === 'GET' && p === '/v1/profile/user') {
    const nick = new URLSearchParams(q).get('nick') ?? '';
    if (nick === c.nick) { const v = view(c); return { nickname: v.nickname, bio: v.bio, avatar: v.avatar, theme: v.theme, shown: v.shown, grade: { ...v.grade, earned: undefined }, since: null }; }
    if (!nick) throw err(404, 'NOT_FOUND', '없는 닉네임이에요');
    return { nickname: nick, bio: '예시 프로필이에요', avatar: '🐻', theme: 'sky', shown: [{ id: 'flower', name: '꽃 화분', emoji: '🪴' }], grade: { name: '떡잎', emoji: '🌿', next: { name: '꽃봉오리', emoji: '🌷', at: 20000 } }, since: '2026-12' };
  }
  if (method === 'POST' && p === '/v1/profile') {
    if (typeof body.bio === 'string') {
      const bio = body.bio.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').trim();
      if ([...bio].length > 60) throw err(422, 'BIO_TOO_LONG', '소개는 60자까지 쓸 수 있어요');
      if (/https?:\/\/|www\.|\.(com|net|kr|io|me)\b|open\.kakao/i.test(bio)) throw err(422, 'NO_LINKS', '소개에는 링크를 넣을 수 없어요');
      s.bio = bio || null;
    }
    if (body.avatar !== undefined) { if (!AVATARS.includes(body.avatar as string)) throw err(422, 'BAD_AVATAR', '고를 수 없는 그림이에요'); s.avatar = body.avatar as string; }
    if (body.theme !== undefined) { if (!THEMES.includes(body.theme as string)) throw err(422, 'BAD_THEME', '고를 수 없는 배경이에요'); s.theme = body.theme as string; }
    if (body.shown !== undefined) {
      const list = [...new Set((Array.isArray(body.shown) ? body.shown : []).filter((x): x is string => typeof x === 'string'))];
      if (list.length > 6 || list.some((x) => !(s.owned ?? []).includes(x))) throw err(422, 'BAD_SHOWN', '가진 꾸미기를 6개까지 붙일 수 있어요');
      s.shown = list;
    }
    c.save(); return view(c);
  }
  const m = /^\/v1\/profile\/decor\/([a-z]{1,20})$/.exec(p!);
  if (method === 'POST' && m) {
    const d = DECOR.find((x) => x.id === m[1]) ?? (() => { throw err(404, 'NOT_FOUND', '없는 꾸미기예요'); })();
    if ((s.owned ?? []).includes(d.id)) throw err(409, 'ALREADY_OWNED', '이미 가진 꾸미기예요');
    if (c.points() < d.points) throw err(422, 'INSUFFICIENT_POINTS', '포인트가 부족해요');
    c.credit(-d.points, `꾸미기 구매: ${d.name}`, `decor:${d.id}`);
    (s.owned ??= []).push(d.id); c.save(); return view(c);
  }
  if (method === 'GET' && p === '/v1/gifts') return [...(s.gifts ?? [])];
  if (method === 'POST' && p === '/v1/gifts') {
    const amount = Number(body.amount), to = String(body.to ?? '').trim(), memo = String(body.memo ?? '').trim().slice(0, 40);
    if (!Number.isInteger(amount) || amount < RULES.min || amount > RULES.max || amount % 100) throw err(422, 'BAD_AMOUNT', '한 번에 100~1,000P, 100P 단위로 보낼 수 있어요');
    if (!to) throw err(404, 'NOT_FOUND', '받는 사람 닉네임을 찾지 못했어요');
    if (to === c.nick) throw err(422, 'SELF_GIFT', '나에게는 보낼 수 없어요');
    const now = c.now(), day = kst(now).slice(0, 10), month = day.slice(0, 7);
    const out = (s.gifts ?? []).filter((g) => g.dir === 'out');
    const sum = (pre: string) => out.filter((g) => kst(Date.parse(g.at)).startsWith(pre)).reduce((a, g) => a + g.amount, 0);
    if (sum(day) + amount > RULES.day) throw err(409, 'GIFT_DAY_LIMIT', '오늘 보낼 수 있는 선물을 다 썼어요 (하루 3,000P)');
    if (sum(month) + amount > RULES.month) throw err(409, 'GIFT_MONTH_LIMIT', '이번 달 보낼 수 있는 선물을 다 썼어요 (한 달 10,000P)');
    if (c.points() < amount) throw err(422, 'INSUFFICIENT_POINTS', '포인트가 부족해요');
    const id = crypto.randomUUID().replace(/-/g, '');
    c.credit(-amount, `선물 보냄: ${to}`, `pgift:out:${id}`);
    (s.gifts ??= []).unshift({ id, dir: 'out', who: to, amount, memo: memo || null, at: new Date(now).toISOString() });
    c.save();
    return { id, to, amount, balance: c.points(), sentToday: sum(day) } satisfies GiftResult;
  }
  throw err(404, 'NOT_FOUND', '없는 주소예요');
}
