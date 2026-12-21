/** 통화 녹음: 모두 좋다고 한 뒤에만 부른다(p2p/call.ts). 소리는 이 기기 안에서만 합쳐 파일로 만든다 */
export const recKind = () => typeof MediaRecorder === 'undefined' ? undefined : ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
export const REC_MAX = 3 * 3_600_000;
export interface Tape { at: number; stop(): Promise<File> }
/** 여러 소리를 하나로 합쳐 녹음한다. stop은 한 번만 부른다 */
export function tape(tracks: readonly MediaStreamTrack[], name: string): Tape {
  const type = recKind(); if (!type) throw new Error('이 기기에서는 음성을 녹음할 수 없어요.');
  const cx = new AudioContext(), out = cx.createMediaStreamDestination(); for (const t of tracks) cx.createMediaStreamSource(new MediaStream([t])).connect(out);
  const rec = new MediaRecorder(out.stream, { mimeType: type, audioBitsPerSecond: 32_000 }), chunks: Blob[] = [];
  const done = new Promise<File>((ok, bad) => {
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => { void cx.close(); if (chunks.length) ok(new File(chunks, `${name}.${type.includes('mp4') ? 'm4a' : type.includes('ogg') ? 'ogg' : 'webm'}`, { type })); else bad(new Error('녹음된 소리가 없어요.')); };
  }); done.catch(() => {});
  rec.start(1000); return { at: Date.now(), stop: () => { if (rec.state !== 'inactive') rec.stop(); return done; } };
}
