const SENSITIVE = /도박|카지노|까지노|바카라|토토|파워볼|슬롯|배팅|베팅|대출|사채|급전|대부|성인용품|성인영상|성인사이트|성인방송|성인만화|성인물|야동|마약|대마|담배|술|주류|불법|환전|카드깡|casino|gambl|betting|baccarat|slot|loan|porn|viagra/;
const ALLOW = /미술|기술|예술|수술|마술|학술|무술|술래|상술|전술|화술|요술|검술|의술|저술|서술|논술|진술|시술|입술|대부분|대부도|대마도|토토로/g;
/** 서버(Campaigns::sensitive)와 같은 규칙: 전각→반각, 기호 빼고, 숫자를 끼운 말도 본다. 안내용일 뿐 최종 판단은 서버 */
export const risky = (text: string) => { const t = text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); return /19금|19세/.test(t) || [t, t.replace(/\p{N}+/gu, '')].some((v) => SENSITIVE.test(v.replace(ALLOW, ''))); };
