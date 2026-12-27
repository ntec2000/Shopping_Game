/**
 * 종합 앱 안전 제한 (모든 기능이 함께 쓴다).
 * - 나이: 만 14세 미만은 법정대리인 동의 없이는 가입 불가(개인정보 보호법 제22조의2),
 *   만 19세 미만(청소년)은 중고 거래 글쓰기·라이브 경매 입찰·성인 오픈채팅 불가, 모르는 어른의 1:1 대화 요청은 막음.
 * - 신고: Matrix 신고 API 모양 + 사유. 도배: 10초 20개, 같은 글 반복, 친구 아닌 사람의 첫 메시지 링크 막기.
 * - 공개 글의 개인정보(전화·주민·계좌·이메일)는 가려서 올린다. 금지 품목·사행성 낱말은 올리지 못한다.
 */
import { kitError } from '../kit/errors.ts';

/* ── 나이 ── */
export function ageOn(birth: { y: number; m: number; d: number }, now: Date): number {
  let a = now.getFullYear() - birth.y;
  if (now.getMonth() + 1 < birth.m || (now.getMonth() + 1 === birth.m && now.getDate() < birth.d)) a--;
  return a;
}
export type AgeBand = 'child' | 'teen' | 'adult';
export const ageBand = (age: number): AgeBand => (age < 14 ? 'child' : age < 19 ? 'teen' : 'adult');
export type Action = 'signup' | 'marketPost' | 'liveBid' | 'adultRoom' | 'dmFromStranger' | 'groupBuy' | 'chat' | 'game' | 'review';
/** 할 수 있는지. guardianOk: 14세 미만 법정대리인 동의 확인됨 */
export function allowed(band: AgeBand, action: Action, guardianOk = false): boolean {
  if (band === 'child' && !guardianOk) return false;
  if (band === 'adult') return true;
  return !['marketPost', 'liveBid', 'adultRoom', 'dmFromStranger', 'groupBuy'].includes(action);
}

/* ── 신고 ── */
export const REPORT_REASONS = ['spam', 'abuse', 'sexual', 'scam', 'illegal', 'minor', 'privacy', 'other'] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
/** POST /_matrix/client/v3/rooms/{roomId}/report/{eventId} 본문 (서버 관리자에게 감) */
export function reportBody(reason: ReportReason, detail = '') {
  if (!REPORT_REASONS.includes(reason)) throw kitError('invalid', '신고 사유가 맞지 않아요');
  return { reason: `[${reason}] ${detail.replace(/\s+/g, ' ').trim().slice(0, 300)}`.trim(), score: -100 };
}
/** 같은 사람이 3명 이상에게 신고되면 임시 숨김 표시 (최종 판단은 관리자) */
export const hideByReports = (reporters: readonly string[]) => new Set(reporters).size >= 3;

/* ── 도배 막기 ── */
export interface SendLog { at: number; text: string }
export function spamCheck(log: readonly SendLog[], text: string, now: number): { ok: boolean; waitMs: number; why?: 'burst' | 'repeat' } {
  const recent = log.filter((l) => now - l.at < 10_000);
  if (recent.length >= 20) return { ok: false, waitMs: 10_000 - (now - recent[0]!.at), why: 'burst' };
  const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();
  const same = log.filter((l) => now - l.at < 60_000 && norm(l.text) === norm(text) && norm(text).length > 0).length;
  if (same >= 3) return { ok: false, waitMs: 60_000, why: 'repeat' };
  return { ok: true, waitMs: 0 };
}
const LINK = /\bhttps?:\/\/|\bwww\.|[a-z0-9-]+\.(com|net|kr|io|me|ly|xyz|top|shop)\b/i;
/** 친구 아닌 사람의 첫 메시지 3개에 링크가 있으면 링크를 누를 수 없게(가림) */
export const strangerLinkBlocked = (isFriend: boolean, theirMsgCount: number, text: string) => !isFriend && theirMsgCount < 3 && LINK.test(text);

/* ── 개인정보 가리기 (공개 글·중고 거래 글) ── */
const PII: [RegExp, string][] = [
  [/\b\d{6}[- ]?[1-4]\d{6}\b/g, '******-*******'],                  // 주민등록번호
  [/\b01[016789][- .]?\d{3,4}[- .]?\d{4}\b/g, '010-****-****'],      // 휴대전화
  [/\b0\d{1,2}[- .]\d{3,4}[- .]\d{4}\b/g, '0**-****-****'],          // 일반 전화
  [/\b\d{2,6}-\d{2,6}-\d{2,8}(-\d{1,4})?\b/g, '***-***-****'],      // 계좌번호 모양
  [/[\w.+-]+@[\w-]+\.[\w.]+/g, '***@***'],                          // 이메일
];
/** 2026-12-23처럼 실제로 있는 날짜(1900~2099년)는 계좌번호로 보지 않는다 */
const isDate = (m: string) => { const x = /^(19|20)(\d{2})-(\d{2})-(\d{2})$/.exec(m); if (!x) return false; const y = Number(x[1]! + x[2]), mo = Number(x[3]), d = Number(x[4]); return mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(y, mo, 0)).getUTCDate(); };
const INVISIBLE = /[\u200b-\u200d\ufeff]/g;
export function maskPii(text: string): { text: string; found: boolean } {
  let found = false, t = text.replace(INVISIBLE, '');
  for (const [re, rep] of PII) t = t.replace(re, (m) => { if (isDate(m)) return m; found = true; return rep; });
  return { text: t, found };
}

/** 꾸민 글(문단·글 조각)도 가린다. 번호가 여러 조각에 나뉘어 있어도 문단을 이어 붙여 찾고,
 *  같은 길이의 *로 바꿔 조각마다 모양(굵게·색 등)은 그대로 둔다. 보낼 때와 보여 줄 때(이미 올라간 글) 모두 쓴다 */
export function maskRich<P extends { runs: { text: string }[] }>(ps: readonly P[]): P[] {
  // 1) 문단마다 가린다(앞 문단 끝 글자 때문에 \b가 어긋나지 않게). 2) 이어 붙여 한 번 더 가린다(예전 글은 굵게 한 낱말마다 문단이 나뉘어 번호가 쪼개져 있다).
  // 같은 길이의 *로 바꾸므로 조각 위치가 그대로다. 보이지 않는 글자는 지운다
  const hide = (t: string) => { for (const [re] of PII) t = t.replace(re, (m) => isDate(m) ? m : m.replace(/[^-@ .]/g, '*')); return t; };
  const clean = ps.map((p) => ({ ...p, runs: p.runs.map((r) => ({ ...r, text: r.text.replace(INVISIBLE, '') })).filter((r) => r.text) })).filter((p) => p.runs.length);
  const one = clean.map((p) => hide(p.runs.map((r) => r.text).join('')));
  // 이어 붙일 때: 날짜·시각·다섯 자리 넘는 수만 있는 줄은 따로 떼고(줄 넘는 날짜·가격을 번호로 잘못 보지 않게),
  // '-'로 이어지는 줄은 늘 붙이고(3333-01-/1234567), 글자 뒤에 수가 끝난 줄과 수로 시작하는 줄 사이에는 띄어쓰기를 넣는다("가격 35000"/"010-1234-5678"의 번호를 찾게)
  // shortcut: 숫자만 있는 다섯 자리 넘는 두 줄로 나눈 주민번호는 가리지 않는다. 그런 옛 글이 나오면 이 규칙을 좁힌다
  const whole = (x: string) => { const v = x.trim(); return isDate(v) || /^\d{1,2}:\d{2}$/.test(v) || (/^[\d,]+$/.test(v) && v.replace(/,/g, '').length >= 5); };
  let joined = ''; const starts = one.map((x, i) => { const prev = one[i - 1];
    if (prev !== undefined) joined += /-$/.test(prev) || /^-/.test(x) ? '' : whole(prev) || whole(x) ? '\n' : /\d$/.test(prev) && /^\d/.test(x) && /\D/.test(prev) ? ' ' : '';
    const at = joined.length; joined += x; return at; });
  const t = hide(joined);
  return clean.map((p, i) => { let at = starts[i]!; return { ...p, runs: p.runs.map((r) => { const x = { ...r, text: t.slice(at, at + r.text.length) }; at += r.text.length; return x; }) }; });
}

/* ── 금지 품목·사행성 ── */
export const BANNED_CATEGORIES = ['alcohol', 'tobacco', 'medicine', 'weapon', 'live-animal', 'adult', 'counterfeit', 'gift-card', 'account', 'personal-data'] as const;
/** 어디서나 막는 낱말(도박·불법 환전·계정 거래) */
const BANNED_WORDS = ['도박', '토토', '사설토토', '배팅', '베팅', '카지노 머니', '환전', '현금화', '대리 입금', '계정 판매', '아이디 판매', '대포통장', '대포폰'];
/** 중고 거래 글에서만 막는 품목(주류·담배·의약품·무기·동물 판매·가품·상품권 현금) — 리뷰·소식 글의 "맥주 맛있어요"는 괜찮다 */
const BANNED_SALE_WORDS = [...BANNED_WORDS, '담배', '전자담배', '니코틴', '소주', '맥주', '양주', '위스키', '막걸리', '와인 팝니다', '술 팝니다', '의약품', '처방약', '다이어트약', '비아그라',
  '총포', '도검', '석궁', '가스총', '강아지 분양', '고양이 분양', '강아지 판매', '고양이 판매', '짝퉁', '레플리카', '가품', '상품권 현금'];
const squash = (s: string) => s.replace(/[\s\p{P}\p{S}_]/gu, '').toLowerCase();
const find = (list: readonly string[], text: string) => { const t = squash(text); return list.find((w) => t.includes(squash(w))) ?? null; };
/** 금지 낱말이 있으면 그 낱말을 돌려준다 (띄어쓰기·기호로 피해 가는 것도 잡음). sale=true면 거래 금지 품목까지 */
export const bannedWord = (text: string, sale = false): string | null => find(sale ? BANNED_SALE_WORDS : BANNED_WORDS, text);
/** 찾기에서 막는 성인·음란·도박 낱말. 짧은 말은 다른 낱말 속에 우연히 들 수 있어(분야 동향) 낱말 첫머리만 본다 */
const ADULT = /포르노|음란물|성인\s*(?:영상|동영상|방송|사이트|만화|웹툰|용품|게임)|조건\s*만남|성매매|원조\s*교제|몰래\s*카메라|불법\s*촬영|누드\s*(?:사진|영상)|자위|섹스|에로\s*(?:영화|영상|배우)|유흥\s*업소|오피\s*걸|(?:^|\s)(?:야동|야설|야사|19금|몰카|떡방)|\b(?:porno?|xxx|sex|hentai|nude|nsfw|av\s*배우)\b/i;
export const blockedSearch = (q: string): boolean => { const t = q.replace(INVISIBLE, '').replace(/[#._*~!-]+/g, ' ').trim(); const w = bannedWord(t); return ADULT.test(t) || !!w && w !== '환전'; }; // 환전은 환율을 찾는 말이기도 하다
/** 돈·포인트를 거는 내기(챌린지·대결)는 막는다 */
export const WAGER = /(내기|걸고|판돈|배팅|베팅|돈\s*걸|포인트\s*걸)/;
/** 대화에 계좌번호 모양이나 송금 부탁이 보이면 주의 문구를 띄운다 (막지는 않는다) */
export const moneyCaution = (text: string) => (text.match(/\d[\d-]{8,}\d/g) ?? []).some((x) => {
  const n = x.replace(/-/g, ''); return n.length >= 10 && !/^0(1[016789]|2|[3-7]\d)\d{7,8}$/.test(n) && (x.split('-').length > 2 || /(계좌|입금|송금|이체|은행|국민|신한|우리|하나|농협|기업|카카오뱅크|토스)/.test(text));
});
