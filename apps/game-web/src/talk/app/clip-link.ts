/** 영상 주소 풀기(순수 함수, 시험: test/clip-link.test.ts) */

/** 공식 플레이어로 앱 안에서 틀 수 있는 SNS 영상. 아니면 null이고 링크로만 연다 */
export function embedOf(url: string): { src: string; id: string; tall: boolean; from: string } | null {
  let u: URL; try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.replace(/^(www|m)\./, ''), path = u.pathname;
  if (host === 'youtube.com' || host === 'youtu.be') {
    const id = host === 'youtu.be' ? path.slice(1) : path.startsWith('/shorts/') ? path.slice(8).split('/')[0]! : path === '/watch' ? u.searchParams.get('v') ?? '' : '';
    return /^[\w-]{11}$/.test(id) ? { src: `https://www.youtube-nocookie.com/embed/${id}?playsinline=1&rel=0`, id, tall: path.startsWith('/shorts/'), from: '유튜브' } : null;
  }
  const tk = host === 'tiktok.com' ? /^\/@[\w.-]+\/video\/(\d{8,25})\/?$/.exec(path)?.[1] : undefined;
  return tk ? { src: `https://www.tiktok.com/player/v1/${tk}?rel=0`, id: tk, tall: true, from: '틱톡' } : null;
}
export function snsName(url: string): string {
  const h = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  return /youtu/.test(h) ? '유튜브' : /tiktok/.test(h) ? '틱톡' : /instagram/.test(h) ? '인스타그램' : /threads/.test(h) ? '스레드' : /naver/.test(h) ? '네이버 블로그' : '링크';
}
/** 서버에 올린 영상은 쇼핑 서버가 내보낸다(톡 서버에는 /video_clips 웹 폴더가 없다) */
export const clipSrc = (src: string, talk: boolean) => talk && src.startsWith('/video_clips/') ? `/api/v1/videos/file/${encodeURIComponent(src.slice(13))}` : src;
/** 타이머: 남은 초와 찬 정도. 끝나기 직전까지 0을 보이지 않는다 */
export const ringOf = (posMs: number, durationMs: number) => ({ left: Math.max(0, Math.ceil((durationMs - posMs) / 1000)), k: durationMs > 0 ? Math.min(1, Math.max(0, posMs / durationMs)) : 0 });

/** 유튜브 주소나 퍼가기 코드(iframe)에서 영상 번호 11자만 꺼낸다. 다른 사이트의 삽입 코드는 빈 값 */
export function ytIdOf(text: string): string {
  const t = text.trim(), src = /^<iframe\s[^>]*?\bsrc\s*=\s*["']?([^"'\s>]+)/i.exec(t)?.[1]?.replace(/&amp;/g, '&') ?? t; if (/\s/.test(src)) return '';
  let u: URL; try { u = new URL(src.startsWith('//') ? `https:${src}` : src); } catch { return ''; }
  const host = u.hostname.replace(/^(www|m|music)\./, ''), id = host === 'youtu.be' ? u.pathname.slice(1) : host === 'youtube.com' || host === 'youtube-nocookie.com' ? u.pathname === '/watch' ? u.searchParams.get('v') ?? '' : /^\/(?:embed|shorts|live|v)\/([^/]+)\/?$/.exec(u.pathname)?.[1] ?? '' : '';
  return /^https?:$/.test(u.protocol) && !u.username && /^[\w-]{11}$/.test(id) && id !== 'videoseries' ? id : '';
}
/** 글쓰기 도구로 넣은 유튜브 영상(한 줄에 그 주소만)은 링크 금지 규칙에서 뺀다 */
export const noVideoLines = (text: string) => text.replace(/^https:\/\/youtu\.be\/[\w-]{11}$/gm, '');
