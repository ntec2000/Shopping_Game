/** 추천(초대) 포인트: 초대 링크에 내 초대 코드를 싣고, 그 링크로 가입한 사람은 가입을 마친 뒤 자동으로 넣는다. 확인은 쇼핑 서버가 한다(자기 코드·두 번·30명 넘음은 서버가 막는다) */
import { api } from '../api/index.ts';
import { joinRef, markJoinRef } from './access-gate.ts';
import { toast, fmtNum, tr } from './dom.ts';
import { modalOpen } from './modal.ts';
import { featureOn, loadFeatures } from './features.ts';

let view: Promise<{ code: string; points: number }> | null = null;
/** 내 초대 코드와 포인트. 초대 포인트를 쓸 수 없으면(스위치 꺼짐·옛 서버 실패) code '' */
const myInvite = () => view ??= api.invite().then((v) => ({ code: v.open === false ? '' : v.code, points: v.points }), () => { view = null; return { code: '', points: 0 }; });
/** 내 초대 코드(링크에 붙인다). 못 받으면 '' */
export const myRef = () => myInvite().then((v) => v.code);
/**
 * 스토리·글 공유: 친구 초대하기와 같은 초대 코드를 링크에 싣는다(?kkb_ref=). 받은 사람이 가입하면 초대 규칙대로 두 사람이 받고,
 * 이미 회원이면 그 화면만 열린다. 초대 포인트가 꺼져 있으면 코드와 포인트 안내를 넣지 않는다
 */
export async function shareWithRef(title: string, route: string, text = '') {
  const { code, points } = await myInvite();
  const url = `${location.origin}${location.pathname}${code ? `?kkb_ref=${code}` : ''}${route}`;
  const say = [text, code && points ? tr('이 링크로 친구가 가입하면 둘 다 {0}P를 받아요.').replace('{0}', fmtNum(points)) : ''].filter(Boolean).join('\n');
  if (navigator.share) { try { await navigator.share({ title, ...(say && { text: say }), url }); } catch (x) { if (!(x instanceof DOMException && x.name === 'AbortError')) throw x; } return; }
  await navigator.clipboard.writeText(say ? `${say}\n${url}` : url); toast(code && points ? '링크를 복사했어요. 친구가 이 링크로 가입하면 둘 다 포인트를 받아요.' : '링크를 복사했어요.');
}
/** 링크에 내 추천 코드를 붙인다 */
export const withRef = (url: string, ref: string) => ref ? `${url}${url.includes('?') ? '&' : '?'}r=${ref}` : url;

/** 웰컴 게임: 스위치가 켜져 있고 서버가 받을 수 있다고 한 회원에게. 저절로는 이 기기에서 한 번만 열고, 그 뒤에는 리워드의 웰컴 게임에서 한다 */
export async function welcomeGame(): Promise<number> { await loadFeatures(); if (!featureOn('welcome')) return 0; const r = await api.raw<{ points: number; open?: boolean }>('GET', '/v1/welcome'); return r.open ? r.points : 0; }
let offered = false;
export async function offerWelcome(me: string) {
  const key = `kkb-welgame:${me}`; if (offered || localStorage.getItem(key)) return; offered = true;
  try {
    const points = await welcomeGame(); if (!points) return; const g = await import('./welcome-game.ts');
    while (modalOpen()) await new Promise((go) => setTimeout(go, 1000)); // 프로필 사진 안내 같은 다른 창이 닫힌 뒤에
    localStorage.setItem(key, '1'); g.openWelcomeGame(points);
  } catch { offered = false; }
}

let claiming = false;
export async function claimRef(me: string) {
  const code = joinRef(me); if (!code || claiming) return; claiming = true;
  try { const r = await api.inviteRedeem(code); markJoinRef(''); if (r.credited > 0) toast(`초대 보상 ${fmtNum(r.credited)}P`); }
  catch (e) { const c = (e as { code?: string }).code ?? ''; if (/SELF_INVITE|ALREADY_REDEEMED|INVITE_FULL|MUTUAL_INVITE|TOO_LATE|RETURNING|NOT_FOUND|BAD_CODE|INVALID/.test(c)) markJoinRef(''); } // 다시 해도 안 되는 것은 지운다. 연결이 끊긴 것은 다음에 다시
  finally { claiming = false; }
}
