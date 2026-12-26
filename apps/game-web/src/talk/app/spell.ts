/**
 * 자주 틀리는 맞춤법 찾기. 기기 안에서만 돈다(글을 밖으로 보내지 않는다).
 * shortcut: 정해 둔 규칙만 찾는다. 문맥을 읽는 검사가 필요하면 외부 검사기의 이용 조건을 확인한 뒤 붙인다.
 */
export interface Miss { at: number; wrong: string; right: string; why: string }
const W = (list: string): [RegExp, string, string][] => list.split(' ').map((x) => { const [a, b] = x.split('>') as [string, string]; return [new RegExp(a.replace(/_/g, ' '), 'g'), b.replace(/_/g, ' '), '자주 틀리는 말']; });
const RULES: [RegExp, string | ((m: string) => string), string][] = [
  [/됬/g, '됐', "'되었'을 줄이면 '됐'"], [/되(?=[요서](?![가-힣])|서[^가-힣])/g, '돼', "'되어'를 줄이면 '돼'"], [/뵈요/g, '봬요', "'뵈어요'를 줄이면 '봬요'"],
  [/않되/g, '안 되', "'아니'를 줄이면 '안'"], [/않돼/g, '안 돼', "'아니'를 줄이면 '안'"], [/몇\s?일(?![요가-힣])/g, '며칠', "날짜는 '며칠'"], [/거에요/g, '거예요', "'것이에요'를 줄이면 '거예요'"], [/아니예요/g, '아니에요', "'아니에요'만 맞아요"],
  [/[가-힣]께(?=요|[\s.,!?~]|$)/g, (m) => (m.charCodeAt(0) - 0xac00) % 28 === 8 ? `${m[0]}게` : m, "약속하는 말은 '-ㄹ게'"], [/할수(?=\s?(있|없))/g, '할 수', "'수'는 띄어 써요"],
  ...W('어떻해>어떡해 어의없>어이없 왠만>웬만 왠일>웬일 금새>금세 오랫만>오랜만 설겆이>설거지 역활>역할 희안하>희한하 희안한>희한한 어짜피>어차피 찌게>찌개 떡볶기>떡볶이 육계장>육개장 베게>베개 깨끗히>깨끗이 일일히>일일이 곰곰히>곰곰이 틈틈히>틈틈이 더우기>더욱이 통채로>통째로 요컨데>요컨대 예컨데>예컨대 단언컨데>단언컨대 눈쌀>눈살 뒷풀이>뒤풀이 짜집기>짜깁기 댓가>대가 갯수>개수 촛점>초점 연애인>연예인 폭팔>폭발 도데체>도대체 잠궈>잠가 담궈>담가 챙피>창피 뇌졸증>뇌졸중 내노라>내로라 삼가하>삼가 움추>움츠 궂이>굳이 할려고>하려고 바램>바람 계시판>게시판'),
];
/** 앞에서부터, 겹치지 않게 */
export function findMisses(text: string): Miss[] {
  const out: Miss[] = [];
  for (const [re, to, why] of RULES) for (const m of text.matchAll(re)) { const right = typeof to === 'string' ? to : to(m[0]); if (right !== m[0]) out.push({ at: m.index, wrong: m[0], right, why }); }
  out.sort((a, b) => a.at - b.at); return out.filter((x, i) => !i || x.at >= out[i - 1]!.at + out[i - 1]!.wrong.length);
}
