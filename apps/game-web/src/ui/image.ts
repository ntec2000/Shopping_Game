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
