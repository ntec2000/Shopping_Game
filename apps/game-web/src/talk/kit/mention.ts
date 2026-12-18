/**
 * @멘션: 글을 보낼 때 "@이름"을 방 사람으로 찾아 Matrix 내용(m.mentions, 링크 HTML)을 만든다.
 * HTML은 이스케이프한 글자와 matrix.to 링크만 넣는다 (화면에 보일 때는 기존 안전한 표시 코드를 쓴다).
 */
export interface Member { userId: string; name: string }
export interface MentionContent {
  msgtype: 'm.text'; body: string;
  format?: 'org.matrix.custom.html'; formatted_body?: string;
  'm.mentions': { user_ids: string[] };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** 입력 중인 "@이" 같은 마지막 조각에 맞는 사람 (자동 완성, 최대 5명) */
export function suggest(text: string, caret: number, members: readonly Member[], me: string): { start: number; list: Member[] } | null {
  const m = /(^|\s)@([^\s@]{0,20})$/.exec(text.slice(0, caret));
  if (!m) return null;
  const q = m[2].toLowerCase();
  const list = members.filter((x) => x.userId !== me && x.name.toLowerCase().includes(q)).slice(0, 5);
  return list.length ? { start: caret - m[2].length - 1, list } : null;
}

/** 보낼 내용 만들기: 긴 이름부터 맞춰 "@민수"와 "@민수진"이 섞이지 않게 한다 */
export function toContent(text: string, members: readonly Member[], me: string): MentionContent {
  const sorted = members.filter((x) => x.userId !== me && x.name).sort((a, b) => b.name.length - a.name.length);
  const ids: string[] = [];
  let html = '', i = 0, plain = '';
  while (i < text.length) {
    const at = text[i] === '@' && (i === 0 || /\s/.test(text[i - 1]));
    const hit = at ? sorted.find((x) => text.startsWith(x.name, i + 1)) : undefined;
    if (hit) {
      if (!ids.includes(hit.userId)) ids.push(hit.userId);
      html += `<a href="https://matrix.to/#/${encodeURIComponent(hit.userId)}">${esc(hit.name)}</a>`;
      plain += hit.name;
      i += hit.name.length + 1;
    } else {
      html += esc(text[i]); plain += text[i]; i++;
    }
  }
  const c: MentionContent = { msgtype: 'm.text', body: plain, 'm.mentions': { user_ids: ids } };
  if (ids.length) { c.format = 'org.matrix.custom.html'; c.formatted_body = html.replace(/\n/g, '<br>'); }
  return c;
}

/** 이 메시지가 나를 불렀는지 (알림 강조용). m.mentions만 믿는다 (본문 글자 검색은 하지 않음) */
export function mentionsMe(content: unknown, me: string): boolean {
  const ids = (content as { 'm.mentions'?: { user_ids?: unknown } } | null)?.['m.mentions']?.user_ids;
  return Array.isArray(ids) && ids.includes(me);
}
