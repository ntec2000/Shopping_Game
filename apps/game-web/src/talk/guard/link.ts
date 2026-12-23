/** 대화 속 링크가 수상한지 이 기기에서 살핀다 (주소를 어디에도 보내지 않는다) */
export interface LinkCheck { level: 'ok' | 'warn' | 'block'; host: string; why: string[] }
/** 자주 흉내 내는 곳의 진짜 주소 */
const REAL: Record<string, string[]> = {
  kakao: ['kakao.com', 'kakaocorp.com', 'kakaobank.com', 'kakaopay.com', 'kakaocdn.net'], naver: ['naver.com', 'naver.me', 'navercorp.com', 'naver.net'], toss: ['toss.im', 'tossbank.com', 'tosspayments.com'], google: ['google.com', 'google.co.kr', 'googleapis.com', 'withgoogle.com'],
  coupang: ['coupang.com'], kbstar: ['kbstar.com'], shinhan: ['shinhan.com', 'shinhancard.com'], wooribank: ['wooribank.com'], hanabank: ['hanabank.com', 'kebhana.com'], nonghyup: ['nonghyup.com'], epost: ['epost.go.kr'], cjlogistics: ['cjlogistics.com'], hometax: ['hometax.go.kr'],
  paypal: ['paypal.com'], apple: ['apple.com', 'icloud.com'], samsung: ['samsung.com'], facebook: ['facebook.com', 'fb.com'], instagram: ['instagram.com'], kkakkaba: ['kkakkaba.com', 'kkakkabatalk.com'],
};
const SHORT = /^(bit\.ly|tinyurl\.com|t\.co|goo\.gl|is\.gd|cutt\.ly|rebrand\.ly|shorturl\.at|han\.gl|vo\.la|url\.kr|c11\.kr|buly\.kr|me2\.kr|zrr\.kr|ow\.ly|rb\.gy)$/;
const plain = (s: string) => s.replace(/0/g, 'o').replace(/[1!|]/g, 'l').replace(/3/g, 'e').replace(/5/g, 's').replace(/rn/g, 'm').replace(/vv/g, 'w');
const under = (host: string, real: string) => host === real || host.endsWith(`.${real}`);
const last = (u: string) => { try { return decodeURIComponent(u); } catch { return u; } };
export function checkLink(href: string, shown = ''): LinkCheck {
  let u: URL; try { u = new URL(href); } catch { return { level: 'block', host: '', why: ['주소 모양이 잘못됐어요.'] }; }
  const host = u.hostname.toLowerCase().replace(/\.$/, ''), why: string[] = []; let level: LinkCheck['level'] = 'ok';
  const warn = (t: string) => { why.push(t); if (level === 'ok') level = 'warn'; }, block = (t: string) => { why.unshift(t); level = 'block'; };
  if (!/^https?:$/.test(u.protocol)) block('웹 주소가 아니에요.');
  if (u.username || u.password) block('진짜 주소를 숨기려고 앞에 다른 이름을 붙였어요.');
  if (host.split('.').some((x) => x.startsWith('xn--'))) warn('비슷하게 생긴 다른 글자를 섞은 주소일 수 있어요.');
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host) || host.startsWith('[')) warn('이름 없이 숫자로만 된 주소예요.');
  if (!Object.values(REAL).flat().some((r) => under(host, r))) for (const [k, r] of Object.entries(REAL)) if (host.split(/[.-]/).some((x) => x === k || plain(x) === plain(k)) || (k.length > 5 && plain(host).includes(plain(k)))) { block(`${r[0]}인 척하는 주소일 수 있어요.`); break; }
  if (SHORT.test(host)) warn('줄인 주소라서 어디로 가는지 알 수 없어요.');
  if (u.protocol === 'http:') warn('암호로 보호되지 않는 주소예요.');
  if (u.port && !['80', '443'].includes(u.port)) warn('흔히 쓰지 않는 통로로 연결해요.');
  if (/\.(apk|xapk|exe|msi|scr|bat|cmd|vbs|js|jar|hta|iso|lnk|dmg)$/i.test(last(u.pathname))) block('누르면 실행 파일을 내려받아요.');
  const s = /^\s*(?:https?:\/\/)?([a-z0-9.-]+\.[a-z]{2,})/i.exec(shown)?.[1]?.toLowerCase(); if (s && s !== host && !host.endsWith(`.${s}`)) block('보이는 주소와 실제 주소가 달라요.');
  return { level, host, why };
}
const squash = (s: string) => plain(s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}\p{Cf}]/gu, ''));
/** 친구 이름이나 운영자 이름을 흉내 낸 낯선 사람인지 */
export function impostor(name: string, isFriend: boolean, friendNames: readonly string[]): string {
  if (isFriend) return ''; const n = squash(name); if (!n) return '';
  if (/(운영자|운영팀|관리자|고객센터|고객지원|까까바톡|까까바공식|admin|official|support)/.test(name.normalize('NFKC').toLowerCase().replace(/\s/g, ''))) return '운영자처럼 보이는 이름이에요. 까까바톡은 대화로 비밀번호나 인증 번호를 묻지 않아요.';
  return n.length > 1 && friendNames.some((f) => squash(f) === n) ? '친구와 이름이 같지만 친구로 등록된 사람이 아니에요. 전화로 확인해 보세요.' : '';
}
/** 사기 글에 자주 나오는 부탁 */
export const scamWords = (t: string) => /(인증\s*번호|비밀\s*번호|보안\s*카드|OTP).{0,20}(알려|보내|불러|찍어)|(엄마|아빠|딸|아들).{0,30}(폰|핸드폰|휴대폰).{0,20}(고장|깨|액정)|(원격|팀뷰어|애니데스크).{0,20}(깔|설치)|상품권.{0,20}(사|핀|번호)|(수익|원금).{0,6}보장/i.test(t);

/** 이 앱 안의 화면 링크면 열 주소와 물어볼 말. 앱 링크가 아니면 null, 풀리지 않는 주소는 hash가 빈 값.
 *  글자를 바꿔 적은 주소(%61tt)도 풀어서 보고, 추천 코드(r=, kkb_ref=, ?·&·&amp; 뒤)는 모두 뗀다 */
export function appLink(href: string, here: string): { hash: string; ask: string } | null {
  let u: URL; try { u = new URL(href, here); } catch { return null; }
  const at = new URL(here); if (u.origin !== at.origin || u.pathname !== at.pathname || !u.hash.startsWith('#/') || u.search) return null;
  // 검사는 한 번 푼 글자로, 여는 것은 원래 주소로(푼 주소를 열면 검색어 속 %26이 & 로 갈라진다)
  const parts = u.hash.replace(/&amp;/g, '&').replace('?', '&').split('&'), raw = parts[0]!, dec = (x: string) => { try { return decodeURIComponent(x); } catch { return null; } };
  const path = dec(raw); if (path === null || path.includes('%')) return { hash: '', ask: '' }; // 두 번 바꿔 적은 주소(%2561tt)는 열지 않는다
  const rest = parts.slice(1).filter((x) => { const d = x && dec(x); return d !== null && !!d && !/^(r|kkb_ref)=/.test(d); }).join('&');
  return { hash: rest ? `${raw}?${rest}` : raw, ask: /^#\/club\/[^/]+\/att\./.test(path) ? '출석할까요?' : /^#\/flea\b/.test(path) ? '광장에 들어갈까요?' : '' };
}
