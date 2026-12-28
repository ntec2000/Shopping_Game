/** 가입을 마치기 전이면 locked (main.ts가 바꾼다). 화면을 가리는 용도이고, 포인트와 회원 정보는 서버가 따로 확인한다 */
export const gate = { locked: false };
/** 누른 초대 링크의 코드. 간편 로그인으로 화면이 바뀌어도 남게 기기에 하루 적어 둔다 */
const INVITE = 'kkb-invite';
export const inviteIn = (hash: string) => /^#\/join\?c=([A-Za-z0-9-]{8,12})(?:&r=[A-Z0-9]{8})?$/.exec(hash)?.[1] ?? '';
/** 초대 링크에 실린 추천 코드(쇼핑 서버의 내 초대 코드, r=). 가입을 마치면 서버에 넣어 두 사람이 포인트를 받는다. 이레만 */
const REF = 'kkb-ref';
export const refIn = (s: string) => /[?&](?:r|kkb_ref)=([A-Z0-9]{8})(?:&|$)/.exec(s)?.[1] ?? '';
/** 가입할 때 가지고 있던 추천 코드. 연결이 끊겨 실패하면 이 코드로만 다시 한다(그 뒤 링크로 들어온 코드는 쓰지 않는다) */
const JOIN_REF = 'kkb-ref-join';
/** 가입한 계정과 함께 적는다. 같은 휴대폰에서 다른 계정으로 바꿔 로그인하면 쓰지 않는다 */
export const markJoinRef = (code: string, who = '') => { try { if (code && who) localStorage.setItem(JOIN_REF, JSON.stringify([code, Date.now(), who])); else localStorage.removeItem(JOIN_REF); } catch { /* 코드를 직접 넣으면 된다 */ } };
export const joinRef = (who: string): string => { try { const [code, at, by] = JSON.parse(localStorage.getItem(JOIN_REF) ?? '[]') as [string?, number?, string?]; return typeof code === 'string' && !!who && by === who && Date.now() - Number(at) < 7 * 86_400_000 ? code : ''; } catch { return ''; } };
export const holdRef = (code: string) => { try { if (code) localStorage.setItem(REF, JSON.stringify([code, Date.now()])); else localStorage.removeItem(REF); } catch { /* 코드를 직접 넣으면 된다 */ } };
export const heldRef = (): string => { try { const [code, at] = JSON.parse(localStorage.getItem(REF) ?? '[]') as [string?, number?]; return typeof code === 'string' && Date.now() - Number(at) < 7 * 86_400_000 ? code : ''; } catch { return ''; } };
export const holdInvite = (code: string) => { try { if (code) localStorage.setItem(INVITE, JSON.stringify([code, Date.now()])); else localStorage.removeItem(INVITE); } catch { /* 코드를 직접 적으면 된다 */ } };
/** 친구가 보낸 '친구해요' 링크(#/friends?add=아이디)로 와서 가입하면, 가입을 마친 뒤 그 친구를 추가한다. 하루만 */
const ADD = 'kkb-add';
export const holdAdd = (hash: string) => { const id = /[?&]add=([^&]{3,255})/.exec(hash)?.[1]; if (!id) return; try { localStorage.setItem(ADD, JSON.stringify([decodeURIComponent(id), Date.now()])); } catch { /* 링크를 다시 누르면 된다 */ } };
export const takeAdd = (): string => { try { const [id, at] = JSON.parse(localStorage.getItem(ADD) ?? '[]') as [string?, number?]; localStorage.removeItem(ADD); return typeof id === 'string' && /^@[^:\s]+:[^\s]+$/.test(id) && Date.now() - Number(at) < 86_400_000 ? id : ''; } catch { return ''; } };
export const heldInvite = (): string => { try { const [code, at] = JSON.parse(localStorage.getItem(INVITE) ?? '[]') as [string?, number?]; return typeof code === 'string' && Date.now() - Number(at) < 86_400_000 ? code : ''; } catch { return ''; } };
/** 약관 동의 기록(내 계정 설정). 약관 글(talk/legal.ts)을 바꾸면 판을 올린다: 다음에 열 때 모두 다시 동의한다 */
export const CONSENT = 'com.kkakkabatalk.consent', TERMS_V = 'v7-20261228'; // v7: 통화 중계를 회사 서버에서 직접(국외 이전 없음). v6: 프로필 이력, 사람 찾기. v5: 통화 녹음은 모두 동의·내 기기에만. v4: 사업자등록증 보관(가게 확인), 이용 통계·맞춤 광고·생일 할인권·월정액. v3: 통화 중계 국외 이전. 올리면 회원은 약관만 다시 동의한다
export const agreedTo = (raw: Record<string, unknown> | undefined) => raw?.v === TERMS_V && raw.age14 === true;
/** 선택 동의. 동의한 시각을 적고, 동의하지 않으면 0: 위치 보내기, 마케팅 개인정보 이용, 광고 받기, 밤 광고 받기 */
export type OptKey = 'loc' | 'mkt' | 'ads' | 'night';
export const opted = (raw: Record<string, unknown> | undefined, k: OptKey) => agreedTo(raw) && Number(raw![k]) > 0;
/** 광고 받기에 동의한 지, 또는 마지막으로 확인한 지 2년이 지났는지 (정보통신망법 제50조제8항) */
export const adCheckDue = (raw: Record<string, unknown> | undefined, now: number) => opted(raw, 'ads') && now - Math.max(Number(raw!.ads), Number(raw!.adsAsked) || 0) >= 730 * 86_400_000;
/** 첫 안내를 끝까지 봤는지 */
export const welcomed = (raw: Record<string, unknown> | undefined) => agreedTo(raw) && raw?.done === true;
/** 간편 로그인으로 만든 계정 */
export const social = (userId: string) => /^@(kakao|naver|google)_/.test(userId);
/** 간편 로그인이 붙인 이름 모양이거나 빈 이름 */
export const autoName = (name: string) => /^\s*(@?(kakao|naver|google)_.*)?$/i.test(name);
/** 이름을 아직 정하지 않았는지: 자동으로 붙은 이름, 빈 이름, 가입할 때 아이디가 그대로 들어간 이름 */
export const noName = (userId: string, name: string) => autoName(name) || name.trim().toLowerCase() === userId.slice(1).split(':')[0]!.toLowerCase();
export const NO_NAME = '이름을 정하지 않은 회원';
/** 아이디와 이름을 정한 것을 확인한 계정(이 기기). 없으면 열 때 서버에 확인한다 */
const NAMED = 'kkb-named';
export const named = (userId: string) => { try { return localStorage.getItem(NAMED) === userId; } catch { return false; } };
export const markNamed = (userId: string) => { try { localStorage.setItem(NAMED, userId); } catch { /* 열 때마다 확인한다 */ } };
/** 지금 열 수 있는 것: 로그인 화면, 계정 기록을 받는 동안의 빈 화면, 첫 안내, 메뉴가 있는 앱. joined: 이 기기에서 이 계정으로 가입을 마친 적이 있다 (연결이 끊겨도 앱을 연다) */
export type Stage = 'login' | 'wait' | 'welcome' | 'rename' | 'open';
export const stageOf = (c: { ready: boolean; account: Map<string, Record<string, unknown>> } | null | undefined, joined: boolean): Stage =>
  !c ? 'login' : c.ready ? welcomed(c.account.get(CONSENT)) ? 'open' : 'welcome' : joined ? 'open' : 'wait';
