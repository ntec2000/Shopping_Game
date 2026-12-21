/** 고른 말풍선을 사진 한 장으로 그린다. 불러온 글과 사진만 쓰고 서버로 보내지 않는다 */
import { tr } from '../ui/dom.ts';
import { saveFile } from '../ui/app-shell.ts';

export interface Shot { who: string; mine: boolean; text: string; img?: HTMLImageElement; time: string }
const W = 720, PAD = 28, MAXW = 470, LINE = 34, FONT = '24px system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';

/** 줄바꿈: 글자 단위로 재서 MAXW를 넘기 전에 끊는다 (한글은 띄어쓰기가 적어 글자 단위) */
export function wrap(text: string, fits: (s: string) => boolean): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) { let cur = ''; for (const ch of para) { if (cur && !fits(cur + ch)) { out.push(cur); cur = ''; } cur += ch; } out.push(cur); }
  return out.slice(0, 60);
}

export async function captureChat(title: string, list: Shot[]) {
  const pen = document.createElement('canvas').getContext('2d')!; pen.font = FONT;
  const fits = (s: string) => pen.measureText(s).width <= MAXW - 32;
  const rows = list.map((x) => { const ok = !!x.img?.complete && x.img.naturalWidth > 0, k = ok ? Math.min(1, MAXW / x.img!.naturalWidth, 360 / x.img!.naturalHeight) : 0, iw = Math.round(k * (x.img?.naturalWidth ?? 0)), ih = Math.round(k * (x.img?.naturalHeight ?? 0)), lines = ok ? [] : wrap(x.text || tr('(사진·파일)'), fits);
    return { ...x, ok, iw, ih, lines, h: (x.mine ? 0 : 30) + (ok ? ih : lines.length * LINE + 24) + 18 }; });
  const H = Math.min(16000, 90 + rows.reduce((s, r) => s + r.h, 0) + 50), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!; g.fillStyle = '#eef1f7'; g.fillRect(0, 0, W, H); g.fillStyle = '#1e3a8a'; g.fillRect(0, 0, W, 70);
  g.fillStyle = '#fff'; g.font = 'bold 26px system-ui, sans-serif'; g.fillText(title.slice(0, 30), PAD, 45); g.font = FONT;
  let y = 90;
  for (const r of rows) {
    if (y + r.h > H - 50) break;
    if (!r.mine) { g.fillStyle = '#4b5563'; g.font = '20px system-ui, sans-serif'; g.fillText(r.who.slice(0, 30), PAD, y + 20); g.font = FONT; y += 30; }
    const bw = r.ok ? r.iw : Math.max(...r.lines.map((l) => pen.measureText(l).width)) + 32, bh = r.ok ? r.ih : r.lines.length * LINE + 24, x = r.mine ? W - PAD - bw : PAD;
    if (r.ok) { g.save(); g.beginPath(); g.roundRect(x, y, bw, bh, 18); g.clip(); g.drawImage(r.img!, x, y, bw, bh); g.restore(); }
    else { g.fillStyle = r.mine ? '#fde68a' : '#fff'; g.beginPath(); g.roundRect(x, y, bw, bh, 18); g.fill(); g.fillStyle = '#111827'; r.lines.forEach((l, i) => g.fillText(l, x + 16, y + 36 + i * LINE)); }
    g.fillStyle = '#6b7280'; g.font = '16px system-ui, sans-serif'; const tw = g.measureText(r.time).width; g.fillText(r.time, r.mine ? x - tw - 8 : x + bw + 8, y + bh - 4); g.font = FONT;
    y += bh + 18;
  }
  g.fillStyle = '#6b7280'; g.font = '18px system-ui, sans-serif'; g.fillText(tr('까까바톡에서 저장한 대화'), PAD, H - 20);
  const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, 'image/png'));
  if (!blob) throw new Error(tr('사진을 만들지 못했어요.'));
  await saveFile(`talk-${Date.now()}.png`, blob);
}
