/**
 * 회원 닉네임: 경매 입찰·랭킹에 이름 대신 보인다.
 * 서버 POST /v1/me/nickname 이 중복·금칙어를 최종 확인하고, 서버가 없으면 이 기기에만 저장한다.
 */
import { api } from '../api/index.ts';
import { h, raw, tr } from './dom.ts';

const KEY = 'kkb-nick';
const BANNED = ['관리자', '운영자', '까까바', 'admin', '씨발', '시발', '병신', '개새', '좆', 'fuck', 'shit'];
export const NICK_RULE = '2~10자 한글·영문·숫자·밑줄(_)';

export function checkNick(v: string): string | null {
  const s = v.trim();
  if (!/^[가-힣A-Za-z0-9_]{2,10}$/.test(s)) return `${NICK_RULE}만 쓸 수 있어요`;
  if (BANNED.some((b) => s.toLowerCase().includes(b))) return '쓸 수 없는 낱말이 들어 있어요';
  return null;
}
export const myNick = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };

export async function saveNick(v: string): Promise<string> {
  const err = checkNick(v); if (err) throw new Error(err);
  const s = v.trim();
  try { const r = await api.raw<{ nickname: string }>('POST', '/v1/me/nickname', { nickname: s }); try { localStorage.setItem(KEY, r.nickname); } catch { /* 무시 */ } return r.nickname; }
  catch (e) { if ((e as { code?: string }).code === 'NICK_TAKEN') throw new Error('이미 쓰는 닉네임이에요'); try { localStorage.setItem(KEY, s); } catch { /* 무시 */ } return s; }
}

/** 닉네임 첫 글자 동그라미 (색은 닉네임으로 정함) */
export function avatar(nick: string, size = 32) {
  const hue = [...nick].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 11);
  const el = h('span', { class: 'nk-av', 'aria-hidden': 'true' }, raw(nick.slice(0, 1)));
  el.style.setProperty('--hue', String(hue)); el.style.setProperty('--sz', `${size}px`);
  return el;
}

/** 닉네임 정하기 카드 (내 정보·경매에서 같이 씀) */
export function nickCard(onDone?: (n: string) => void): HTMLElement {
  const cur = myNick();
  const input = h('input', { class: 'input', maxlength: '10', autocomplete: 'off', placeholder: '닉네임 (2~10자)', 'aria-label': '닉네임', value: cur ?? '' }) as HTMLInputElement;
  const msg = h('p', { class: 'muted', 'aria-live': 'polite' }, cur ? '경매·랭킹에 이 닉네임으로 보여요' : `${NICK_RULE}. 경매와 랭킹에 보여요`);
  const btn = h('button', { class: 'btn', type: 'button' }, cur ? '바꾸기' : '정하기');
  const face = h('span', {}, avatar(cur ?? '?', 44));
  input.addEventListener('input', () => { const e = checkNick(input.value); msg.textContent = tr(input.value ? e ?? '쓸 수 있는 닉네임이에요' : NICK_RULE); face.replaceChildren(avatar(input.value || '?', 44)); });
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try { const n = await saveNick(input.value); msg.textContent = tr(`"${n}"(으)로 정했어요`); onDone?.(n); }
    catch (e) { msg.textContent = (e as Error).message; }
    finally { btn.disabled = false; }
  });
  return h('section', { class: 'sheet nk', 'aria-label': '닉네임' }, h('div', { class: 'nk__row' }, face, h('div', { class: 'nk__in' }, h('b', {}, '내 닉네임'), h('div', { class: 'lx-search' }, input, btn))), msg);
}
