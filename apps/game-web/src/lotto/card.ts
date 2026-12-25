/** 뽑은 번호를 그림 한 장으로 만들어 보낸다. 공유 창이 없으면 그림을 저장한다. 색은 지금 테마 값을 그대로 쓴다. */
import { APP_FONT } from '../ui/font.ts';
import { tr } from '../ui/dom.ts';

const W = 1080, PAD = 72, ROW = 168;

function drawCard(lines: readonly (readonly number[])[], ballColor: (n: number) => string): HTMLCanvasElement {
  const css = getComputedStyle(document.documentElement), color = (k: string) => css.getPropertyValue(k).trim();
  const c = document.createElement('canvas'); c.width = W; c.height = 300 + lines.length * ROW + 130;
  const g = c.getContext('2d')!, font = (px: number, w = 700) => { g.font = `${w} ${px}px ${APP_FONT}`; };
  g.fillStyle = color('--surface'); g.fillRect(0, 0, W, c.height);
  g.fillStyle = color('--lime'); g.fillRect(0, 0, W, 210);
  g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillStyle = color('--on-lime'); font(72, 800); g.fillText(tr('로또 행운 번호'), PAD, 108, W - PAD * 2);
  lines.forEach((l, i) => {
    const y = 210 + 45 + ROW * i + ROW / 2;
    g.fillStyle = color('--ink'); g.textAlign = 'left'; font(48, 800); g.fillText('ABCDE'[i]!, PAD, y);
    l.forEach((n, j) => {
      const x = 232 + j * 146;
      g.fillStyle = ballColor(n); g.beginPath(); g.arc(x, y, 60, 0, Math.PI * 2); g.fill();
      g.fillStyle = color('--on-lime'); g.textAlign = 'center'; font(52, 800); g.fillText(String(n), x, y + 3);
    });
  });
  g.fillStyle = color('--ink-3'); g.textAlign = 'left'; font(34, 400);
  g.fillText(tr('재미로 뽑은 번호예요. 당첨을 보장하지 않아요.'), PAD, c.height - 84, W - PAD * 2);
  return c;
}

/** 'shared' 보냄 · 'saved' 그림 저장 · 'closed' 사람이 공유 창을 닫음 */
export async function shareCard(lines: readonly (readonly number[])[], ballColor: (n: number) => string): Promise<'shared' | 'saved' | 'closed'> {
  await document.fonts?.ready;
  const blob = await new Promise<Blob>((ok, no) => drawCard(lines, ballColor).toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/png'));
  const file = new File([blob], 'lotto-numbers.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'shared'; }
    catch (e) { if ((e as { name?: string }).name === 'AbortError') return 'closed'; }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
