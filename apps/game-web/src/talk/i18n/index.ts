/**
 * 톡 화면 언어. 한국어는 바로, 다른 언어는 고를 때 불러온다(첫 화면 용량 아낌).
 * - 처음엔 기기 언어를 따르고, 설정에서 고르면 그 언어를 기억한다(localStorage).
 * - 아랍어는 오른쪽에서 왼쪽(dir=rtl).
 * - 날짜·시각·숫자는 Intl로 나라에 맞게, 시간대는 기기 시간대.
 */
import { ko, type Dict, type Key } from './ko.ts';
import { KitError } from '../kit/errors.ts';
import { setTr } from '../../ui/dom.ts';

export const LANGS = [
  { code: 'ko', name: '한국어' }, { code: 'en', name: 'English' }, { code: 'ja', name: '日本語' },
  { code: 'zh', name: '简体中文' }, { code: 'zhTW', name: '繁體中文' }, { code: 'fil', name: 'Filipino' },
  { code: 'th', name: 'ไทย' }, { code: 'vi', name: 'Tiếng Việt' }, { code: 'id', name: 'Bahasa Indonesia' },
  { code: 'ms', name: 'Bahasa Melayu' }, { code: 'es', name: 'Español' }, { code: 'fr', name: 'Français' },
  { code: 'pt', name: 'Português' }, { code: 'ru', name: 'Русский' }, { code: 'hi', name: 'हिन्दी' }, { code: 'ar', name: 'العربية', rtl: true },
  { code: 'mn', name: 'Монгол' }, { code: 'uz', name: 'O‘zbekcha' }, { code: 'tr', name: 'Türkçe' }, { code: 'de', name: 'Deutsch' },
] as const;
export type Lang = (typeof LANGS)[number]['code'];
/** Intl·html lang에 쓰는 BCP 47 태그 */
export const TAG: Record<Lang, string> = { ko: 'ko-KR', en: 'en', ja: 'ja-JP', zh: 'zh-CN', zhTW: 'zh-TW', fil: 'fil-PH', th: 'th-TH', vi: 'vi-VN',
  id: 'id-ID', ms: 'ms-MY', es: 'es', fr: 'fr', pt: 'pt-BR', ru: 'ru-RU', hi: 'hi-IN', ar: 'ar', mn: 'mn-MN', uz: 'uz-Latn-UZ', tr: 'tr-TR', de: 'de-DE' };

const LOAD: Record<Exclude<Lang, 'ko'>, () => Promise<Dict>> = {
  en: () => import('./en.ts').then((m) => m.en), ja: () => import('./ja.ts').then((m) => m.ja), zh: () => import('./zh.ts').then((m) => m.zh),
  zhTW: () => import('./zhTW.ts').then((m) => m.zhTW), fil: () => import('./fil.ts').then((m) => m.fil), th: () => import('./th.ts').then((m) => m.th),
  vi: () => import('./vi.ts').then((m) => m.vi), id: () => import('./id.ts').then((m) => m.id), ms: () => import('./ms.ts').then((m) => m.ms),
  es: () => import('./es.ts').then((m) => m.es), fr: () => import('./fr.ts').then((m) => m.fr), pt: () => import('./pt.ts').then((m) => m.pt),
  ru: () => import('./ru.ts').then((m) => m.ru), hi: () => import('./hi.ts').then((m) => m.hi), ar: () => import('./ar.ts').then((m) => m.ar),
  mn: () => import('./mn.ts').then((m) => m.mn), uz: () => import('./uz.ts').then((m) => m.uz), tr: () => import('./tr.ts').then((m) => m.tr), de: () => import('./de.ts').then((m) => m.de),
};

/** 쇼핑·게임·톡 화면 글. 회사 홈페이지와 같은 다섯 언어가 있고, 나머지 언어는 영어로 보인다 */
const english = () => Promise.all([import('./screens-en.ts'), import('./shop-en.ts')]).then(([a, b]) => ({ ...b.shopEn, ...a.screensEn }));
const SCREENS: Partial<Record<Lang, () => Promise<Record<string, string>>>> = {
  ja: () => import('./shop-ja.ts').then((m) => m.shopJa), zh: () => import('./shop-zh.ts').then((m) => m.shopZh),
  vi: () => import('./shop-vi.ts').then((m) => m.shopVi), fil: () => import('./shop-fil.ts').then((m) => m.shopFil),
};

/** 기기 언어 목록 → 지원 언어 (zh-TW·zh-HK·zh-Hant는 번체, tl은 필리핀어) */
export function pickLang(prefs: readonly string[]): Lang {
  for (const p of prefs) {
    const l = p.toLowerCase();
    if (/^zh-(tw|hk|mo)|^zh-hant/.test(l)) return 'zhTW';
    const base = l.split('-')[0]!;
    if (base === 'tl') return 'fil';
    if (base === 'in') return 'id';
    const hit = LANGS.find((x) => x.code.toLowerCase() === base);
    if (hit) return hit.code;
  }
  return prefs.length ? 'en' : 'ko'; // 지원하지 않는 기기 언어는 영어로
}
export const isLang = (x: unknown): x is Lang => LANGS.some((l) => l.code === x);

const STORE = 'kkb-talk-lang';
let cur: Lang = 'ko';
let dict: Dict = ko;

/** 고른 언어(없으면 'auto') */
export function savedLang(): Lang | 'auto' {
  try { const v = localStorage.getItem(STORE); return isLang(v) ? v : 'auto'; } catch { return 'auto'; }
}
/** 언어 바꾸기. 'auto'면 기기 언어. 문서의 lang·dir도 바꾼다 */
export async function setLang(choice: Lang | 'auto'): Promise<Lang> {
  const lang = choice === 'auto' ? pickLang(typeof navigator === 'undefined' ? [] : navigator.languages ?? [navigator.language]) : choice;
  dict = lang === 'ko' ? ko : await LOAD[lang]();
  cur = lang;
  if (lang === 'ko') setTr((s) => s);
  else { const [{ screenText }, table, { gamesEn }, { lifeEn }, { layEn }, { subsEn }] = await Promise.all([import('./screens.ts'), SCREENS[lang]?.() ?? english(), import('./games-en.ts'), import('./life-en.ts'), import('./lay-en.ts'), import('./subs-en.ts')]); setTr(screenText(dict, { ...subsEn, ...layEn, ...gamesEn, ...lifeEn, ...table })); }
  try { choice === 'auto' ? localStorage.removeItem(STORE) : localStorage.setItem(STORE, choice); } catch { /* 사생활 모드 */ }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = TAG[lang];
    document.documentElement.dir = LANGS.find((l) => l.code === lang && 'rtl' in l) ? 'rtl' : 'ltr';
  }
  return lang;
}
export const lang = () => cur;

/** 문구 꺼내기. {n}·{a} 자리를 채운다. 빠진 문구는 한국어로 */
export function t(key: Key, vars: Record<string, string | number> = {}): string {
  const s = dict[key] ?? ko[key];
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? (typeof vars[k] === 'number' ? num(vars[k] as number) : String(vars[k])) : m));
}

/** 부품 오류를 화면 언어로. 한국어는 부품의 자세한 문구 그대로 */
export function errorText(e: unknown): string {
  if (e instanceof KitError) return cur === 'ko' ? e.message : t(`err.${e.code}` as Key, e.vars);
  if (e instanceof Error) {
    const m: Record<string, Key> = { NO_TURN: 'err.noRelay', P2P_REJECTED: 'err.p2pRejected', P2P_TIMEOUT: 'err.p2pTimeout' };
    if (m[e.message]) return t(m[e.message]!);
  }
  return t('common.error');
}

/* ── 날짜·시각·숫자 (기기 시간대) ── */
const cache = new Map<string, Intl.DateTimeFormat>();
const fmt = (o: Intl.DateTimeFormatOptions) => {
  const k = cur + JSON.stringify(o);
  return cache.get(k) ?? cache.set(k, new Intl.DateTimeFormat(TAG[cur], o)).get(k)!;
};
export const num = (n: number) => new Intl.NumberFormat(TAG[cur]).format(n);
/** 말풍선 옆 시각: 오후 3:05 / 3:05 PM */
export const timeOf = (ms: number) => fmt({ hour: 'numeric', minute: '2-digit' }).format(ms);
/** 날짜 구분선: 2026년 12월 18일 금요일 / Friday, December 18, 2026 */
export const dayDivider = (ms: number) => fmt({ year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }).format(ms);
const dayKey = (ms: number) => fmt({ year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
/** 채팅방 목록 시각: 1분 안 방금 / 오늘 시각 / 어제 / 올해 월·일 / 그 전 연·월·일 */
export function listTime(ms: number, now = Date.now()): string {
  if (now - ms < 60_000 && now >= ms) return t('time.now');
  if (dayKey(ms) === dayKey(now)) return timeOf(ms);
  if (dayKey(ms) === dayKey(now - 86_400_000)) return t('time.yesterday');
  const sameYear = fmt({ year: 'numeric' }).format(ms) === fmt({ year: 'numeric' }).format(now);
  return fmt(sameYear ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' }).format(ms);
}
/** 입력 중 표시 */
export function typing(names: readonly string[]): string {
  if (!names.length) return '';
  if (names.length === 1) return t('msg.typing1', { a: names[0]! });
  if (names.length === 2) return t('msg.typing2', { a: names[0]!, b: names[1]! });
  return t('msg.typingN', { a: names[0]!, n: names.length - 1 });
}
export type { Key };
