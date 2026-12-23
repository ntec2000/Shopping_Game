/**
 * 사진·영상·음성 파일 이름 규칙: 까까바톡_20261223_093351.mp4 (한국 시각, 한 글에 여러 개면 _2, _3).
 * 올릴 때 원래 이름(기기·다른 앱이 붙인 이름)은 서버로 보내지 않는다. 문서 같은 일반 파일은 받는 사람이 알아보게 원래 이름을 둔다.
 */
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/heic': 'heic', 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/webm': 'webm', 'audio/wav': 'wav' };
/** 이 표시가 있는 사진은 내 아바타 스티커: 대화방에서 바탕 없이 작게 보인다 */
export const STICKER = 'com.kkakkabatalk.sticker';
export const isMedia = (type: string) => /^(image|video|audio)\//i.test(type.split(';')[0]!.trim());
/** 규칙 이름. n은 한 글 안에서 몇 번째(1이면 번호 없음) */
export function mediaName(type: string, at: number = Date.now(), n = 1): string {
  const t = type.split(';')[0]!.trim().toLowerCase(), ext = EXT[t] ?? ((t.split('/')[1] ?? '').replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin');
  const k = new Date(at + 9 * 3_600_000).toISOString(); // 한국 시각
  return `까까바톡_${k.slice(0, 10).replace(/-/g, '')}_${k.slice(11, 19).replace(/:/g, '')}${n > 1 ? `_${n}` : ''}.${ext}`;
}
/** 보여 주고 저장할 이름: 사진·영상·음성은 규칙 이름(이미 올라간 글도), 나머지는 원래 이름 */
export const shownName = (f: { name: string; type: string }, at?: number, n = 1) => isMedia(f.type) && at ? mediaName(f.type, at, n) : f.name;
