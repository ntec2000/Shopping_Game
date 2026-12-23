/** 추천(초대) 포인트: 초대 링크에 내 초대 코드를 싣고, 그 링크로 가입한 사람은 가입을 마친 뒤 자동으로 넣는다. 확인은 쇼핑 서버가 한다(자기 코드·두 번·30명 넘음은 서버가 막는다) */
import { api } from '../api/index.ts';
import { heldRef, holdRef } from './access-gate.ts';
import { toast, fmtNum } from './dom.ts';
import { featureOn, loadFeatures } from './features.ts';
import { refreshPoints } from './shell.ts';

let mine: Promise<string> | null = null;
/** 내 초대 코드(링크에 붙인다). 못 받으면 '' */
export const myRef = () => mine ??= api.invite().then((v) => v.open === false ? '' : v.code, () => { mine = null; return ''; }); // 초대 포인트를 못 쓰면 링크에 싣지 않는다
/** 링크에 내 추천 코드를 붙인다 */
export const withRef = (url: string, ref: string) => ref ? `${url}${url.includes('?') ? '&' : '?'}r=${ref}` : url;

/** 가입 환영 포인트: 스위치가 켜져 있을 때 한 번. 받을 자격은 서버가 본다(가입 30일 안, 한 사람 한 번) */
let welcomed = false;
export async function claimWelcome() {
  if (welcomed) return; welcomed = true;
  await loadFeatures(); if (!featureOn('welcome')) return;
  try { const r = await api.raw<{ credited: number; balance?: number }>('POST', '/v1/welcome', {}); if (r.credited > 0) { toast(`가입을 환영해요. ${fmtNum(r.credited)}P를 드렸어요.`); void refreshPoints(r.balance); } } catch { welcomed = false; }
}

let claiming = false;
export async function claimRef() {
  const code = heldRef(); if (!code || claiming) return; claiming = true;
  try { const r = await api.inviteRedeem(code); holdRef(''); if (r.credited > 0) toast(`초대 보상 ${fmtNum(r.credited)}P`); }
  catch (e) { const c = (e as { code?: string }).code ?? ''; if (/SELF_INVITE|ALREADY_REDEEMED|INVITE_FULL|MUTUAL_INVITE|TOO_LATE|RETURNING|NOT_FOUND|BAD_CODE|INVALID/.test(c)) holdRef(''); } // 다시 해도 안 되는 것은 지운다. 연결이 끊긴 것은 다음에 다시
  finally { claiming = false; }
}
