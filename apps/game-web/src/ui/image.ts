/** 사진을 정사각형 512px JPEG data URL로 줄인다 (원본은 올리지 않음, 위치 정보 등 메타데이터도 사라짐) */
export async function shrink(file: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('JPG·PNG·WEBP 사진만 올릴 수 있어요');
  if (file.size > 15_000_000) throw new Error('사진이 너무 커요 (15MB까지)');
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height), out = Math.min(512, side);
  const c = document.createElement('canvas'); c.width = out; c.height = out;
  c.getContext('2d')!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
  bmp.close();
  return c.toDataURL('image/jpeg', 0.82);
}

/** 비율을 지키며 긴 변 max px JPEG data URL로 줄인다 (경매 상품 사진용, 메타데이터 제거) */
export async function shrinkKeep(file: File, max = 1280): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('JPG·PNG·WEBP 사진만 올릴 수 있어요');
  if (file.size > 15_000_000) throw new Error('사진이 너무 커요 (15MB까지)');
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), hh = Math.round(bmp.height * k);
  const c = document.createElement('canvas'); c.width = w; c.height = hh;
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, w, hh); g.drawImage(bmp, 0, 0, w, hh);
  bmp.close();
  let q = 0.85, url = c.toDataURL('image/jpeg', q);
  while (url.length > 3_600_000 && q > 0.4) { q -= 0.15; url = c.toDataURL('image/jpeg', q); } // 서버 한도 3MB
  return url;
}
