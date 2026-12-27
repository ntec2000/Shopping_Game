/** 보내기 전에 내 영상을 꾸민다: 얼굴 보정, 색, 배경, 스티커, 글자, 캐릭터. 모두 이 기기 안에서 그리고, 그린 결과만 보낸다 */
import { APP_FONT } from '../ui/font.ts';
import { beautyPainter } from '../ui/beauty-gl.ts';
import { drawAvatar, drawScene, STILL, type Pose } from './avatar-art.ts';
import { CARDS, drawBack, drawBuddy, drawCard, drawFloat, drawLight, drawProp } from './live-art.ts';
import { tr } from '../ui/dom.ts';
import type { Stage } from './avatar3d/stage.ts';
import { needsCamera, needsFace, propsOf, strength, toneOf, type VideoLook, stickerSpots } from './video-look.ts';

type Pt = { x: number; y: number };
interface FaceTool { detectForVideo(v: TexImageSource, t: number): { faceLandmarks: Pt[][]; faceBlendshapes?: { categories: { categoryName: string; score: number }[] }[] }; close(): void }
interface CutTool { segmentForVideo(v: TexImageSource, t: number): { confidenceMasks?: { width: number; height: number; getAsFloat32Array(): Float32Array }[]; close(): void }; close(): void }
interface Kit { FilesetResolver: { forVisionTasks(p: string): Promise<unknown> }; FaceLandmarker: { createFromOptions(f: unknown, o: object): Promise<FaceTool> }; ImageSegmenter: { createFromOptions(f: unknown, o: object): Promise<CutTool> } }
export interface Fx { track: MediaStreamTrack; canvas: HTMLCanvasElement; look: VideoLook; set(l: VideoLook): Promise<void>; emote(e: string): void; stop(): void; }

// 얼굴 도구(약 5MB)는 처음 쓸 때 한 번만 받는다
const HOME = new URL('./vision/', document.baseURI).href; let kit: Promise<{ k: Kit; files: unknown }> | null = null, faceTool: Promise<FaceTool> | null = null, cutTool: Promise<CutTool> | null = null;
const tools = () => kit ??= (import(/* @vite-ignore */ `${HOME}vision_bundle.js`) as Promise<Kit>).then(async (k) => ({ k, files: await k.FilesetResolver.forVisionTasks(HOME.slice(0, -1)) })).catch((e) => { kit = null; throw e; });
/** 그래픽 장치로 먼저, 안 되면 느리지만 어디서나 되는 방식으로 */
const either = async <T>(make: (delegate: 'GPU' | 'CPU') => Promise<T>) => make('GPU').catch(() => make('CPU'));
const getFace = () => faceTool ??= tools().then(({ k, files }) => either((delegate) => k.FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: `${HOME}face_landmarker.task`, delegate }, runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: true }))).catch((e) => { faceTool = null; throw e; });
const getCut = () => cutTool ??= tools().then(({ k, files }) => either((delegate) => k.ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: `${HOME}selfie_segmenter.tflite`, delegate }, runningMode: 'VIDEO', outputCategoryMask: false, outputConfidenceMasks: true }))).catch((e) => { cutTool = null; throw e; });

/** 사진에서 사람만 남긴다. 기기 안에서만 돈다. 사람이 거의 없으면 null */
export async function cutPerson(src: HTMLCanvasElement): Promise<HTMLCanvasElement | null> {
  const tool = await getCut(), r = tool.segmentForVideo(src, last = Math.max(last + 1, Math.round(performance.now()))), m = r.confidenceMasks?.at(-1); if (!m) { r.close(); return null; }
  const a = m.getAsFloat32Array(), W = m.width, H = m.height, mask = document.createElement('canvas'); mask.width = W; mask.height = H; const mg = mask.getContext('2d')!, d = mg.createImageData(W, H); let x0 = W, y0 = H, x1 = 0, y1 = 0, n = 0;
  for (let i = 0; i < a.length; i++) { const v = Math.max(0, Math.min(1, (a[i]! - .35) / .4)); d.data[i * 4 + 3] = v * 255; if (v > .5) { const x = i % W, y = Math.floor(i / W); n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  r.close(); if (n < a.length * .02) return null; mg.putImageData(d, 0, 0);
  const kx = src.width / W, ky = src.height / H, out = document.createElement('canvas'); out.width = Math.round((x1 - x0 + 1) * kx); out.height = Math.round((y1 - y0 + 1) * ky); const g = out.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.filter = `blur(${Math.max(1, kx * .9).toFixed(1)}px)`;
  g.drawImage(mask, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, out.width, out.height); g.filter = 'none'; g.globalCompositeOperation = 'source-in'; g.drawImage(src, -x0 * kx, -y0 * ky); return out;
}

let last = 0; // 얼굴 도구는 함께 쓰므로 시각도 함께 센다
/** 영상 한 장면의 표정 값(웃음·눈 감기 등 0~1). 얼굴이 없으면 null. 표정 놀이방이 쓴다 */
export async function faceScores(v: HTMLVideoElement): Promise<Record<string, number> | null> {
  const f = await getFace(), t = Math.max(last + 1, performance.now()); last = t;
  const c = f.detectForVideo(v, t).faceBlendshapes?.[0]?.categories; return c ? Object.fromEntries(c.map((x) => [x.categoryName, x.score])) : null;
}

/** 얼굴 위치에서 고개와 표정을 읽는다 */
function poseOf(f: Pt[], w: number, h: number, shape: (n: string) => number): Pose {
  const a = f[33]!, b = f[263]!, l = f[234]!, r = f[454]!, wide = r.x - l.x || 1, clamp = (v: number) => Math.max(-1, Math.min(1, v));
  return { mouth: clamp(shape('jawOpen') * 1.5), blink: Math.min(1, (shape('eyeBlinkLeft') + shape('eyeBlinkRight')) * .9), tilt: Math.atan2((b.y - a.y) * h, (b.x - a.x) * w), yaw: clamp(((f[1]!.x - l.x) / wide - .5) * 3), pitch: clamp(((f[1]!.y - f[10]!.y) / (f[152]!.y - f[10]!.y) - .52) * 4) };
}

/** 꾸민 영상을 연다. 카메라가 필요 없으면 켜지 않는다 */
export async function openFx(first: VideoLook, o: { voice?: MediaStreamTrack | null; facing?: 'user' | 'environment'; camera?: () => Promise<MediaStreamTrack> } = {}): Promise<Fx> {
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!, video = document.createElement('video'); video.muted = true; video.playsInline = true;
  const person = document.createElement('canvas'), pg = person.getContext('2d')!, mask = document.createElement('canvas'), mg = mask.getContext('2d')!, tiny = document.createElement('canvas'), tg = tiny.getContext('2d')!;
  let look = first, cam: MediaStreamTrack | null = null, gl: ReturnType<typeof beautyPainter> = null, face: Pt[] | null = null, pose: Pose = STILL, cut = false, dead = false, n = 0, turn = 0;
  let own: Stage | null = null, scores: Record<string, number> = {}; // 내 3D 아바타와 지금 표정
  let faceGo: FaceTool | null = null, cutGo: CutTool | null = null; const flying: { e: string; at: number; x: number }[] = [];
  cv.width = 540; cv.height = 720;
  // 목소리 크기로 입을 움직인다
  let ear: AnalyserNode | null = null, sound: AudioContext | null = null; const wave = new Uint8Array(256);
  if (o.voice) try { sound = new AudioContext(); ear = sound.createAnalyser(); ear.fftSize = 256; sound.createMediaStreamSource(new MediaStream([o.voice])).connect(ear); void sound.resume(); } catch { /* 입은 가만히 있는다 */ }
  const loud = () => { if (!ear) return 0; ear.getByteTimeDomainData(wave); let s = 0; for (const x of wave) s += (x - 128) ** 2; return Math.min(1, Math.sqrt(s / wave.length) / 22); };

  const open = async () => o.camera ? o.camera() : (await navigator.mediaDevices.getUserMedia({ video: { facingMode: o.facing ?? 'user', width: { ideal: 960 }, height: { ideal: 720 }, frameRate: { ideal: 24, max: 30 } } })).getVideoTracks()[0]!;
  const shutCam = () => { cam?.stop(); cam = null; video.srcObject = null; face = null; cut = false; };
  /** 고른 것에 필요한 것만 켠다. 준비가 안 되면 던지고, 그 전 모습은 그대로 둔다 */
  const ready = async (l: VideoLook) => {
    const my = ++turn, want = needsCamera(l), [f, s] = await Promise.all([needsFace(l) ? getFace() : null, l.who === 'me' && l.bg ? getCut() : null]);
    if (l.who === 'own' && !own) { const [{ Stage }, { loadMine, safe }] = await Promise.all([import('./avatar3d/stage.ts'), import('./avatar-mine.ts')]); const st = new Stage(480, true); try { await st.set((loadMine() ?? safe({})).a); } catch (e) { st.dispose(); throw e; } if (dead || my !== turn) { st.dispose(); return; } st.frame('bust'); own = st; }
    if (want && !cam) { const t = await open(); if (dead || my !== turn) { t.stop(); return; } cam = t; video.srcObject = new MediaStream([t]); await video.play(); }
    if (dead || my !== turn) return;
    if (l.who === 'me' && (l.beauty || l.tone)) { if (gl?.lost) gl = null; gl ??= beautyPainter(); if (!gl) throw new Error('이 기기에서는 얼굴 보정을 쓸 수 없어요.'); }
    faceGo = f; cutGo = s; face = f ? face : null; cut = s ? cut : false; look = l; if (!want) shutCam();
  };

  const see = (now: number) => {
    if (!video.videoWidth) return; const k = Math.min(1, 384 / Math.max(video.videoWidth, video.videoHeight)), w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k);
    if (tiny.width !== w || tiny.height !== h) { tiny.width = w; tiny.height = h; } tg.drawImage(video, 0, 0, w, h);
    if (faceGo && (n % 2 === 0 || !cutGo || !face)) {
      const r = faceGo.detectForVideo(tiny, now), f = r.faceLandmarks[0], old = face;
      face = f ? f.map((p, i) => old?.[i] ? { x: old[i]!.x * .4 + p.x * .6, y: old[i]!.y * .4 + p.y * .6 } : { x: p.x, y: p.y }) : null; // 떨림을 줄인다
      if (face) { const c = r.faceBlendshapes?.[0]?.categories ?? []; scores = Object.fromEntries(c.map((x) => [x.categoryName, x.score])); pose = poseOf(face, w, h, (s) => c.find((x) => x.categoryName === s)?.score ?? 0); }
    }
    if (cutGo) { // 배경을 바꿀 때는 장마다 떼어 낸다. 앞 장의 모양으로 자르면 움직일 때 뒤가 비친다
      const r = cutGo.segmentForVideo(tiny, now), m = r.confidenceMasks?.at(-1);
      if (m) { const a = m.getAsFloat32Array(), d = mg.createImageData(m.width, m.height); for (let i = 0; i < a.length; i++) d.data[i * 4 + 3] = Math.max(0, Math.min(1, (a[i]! - .4) / .35)) * 255; if (mask.width !== m.width || mask.height !== m.height) { mask.width = m.width; mask.height = m.height; } mg.putImageData(d, 0, 0); cut = true; }
      r.close();
    }
  };
  const paint = (now: number) => {
    if (look.who === 'own' && own) {
      const w = 540, h = 720; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const t = now / 1000, live = look.follow && face, sway = Math.sin(t * .9) * .03;
      const mouth = Math.max(live ? scores.jawOpen ?? 0 : 0, loud() * .55), base = live ? { ...scores } : { mouthSmileLeft: .5, mouthSmileRight: .5, browInnerUp: .2, eyeBlinkLeft: t % 3.7 < .14 ? 1 : 0, eyeBlinkRight: t % 3.7 < .14 ? 1 : 0 };
      own.pose({ face: { ...base, jawOpen: mouth }, bones: live ? { head: [(pose.pitch ?? 0) * .3, (pose.yaw ?? 0) * .6, -pose.tilt * .8], spine_02: [0, 0, -pose.tilt * .15] } : { head: [0, sway, sway * .7], spine_02: [Math.sin(t * 1.6) * .008, 0, 0] } }, false); own.draw();
      drawScene(g, look.scene, w, h); g.drawImage(own.renderer.domElement, -90, 0, 720, 720);
    } else if (look.who !== 'me') {
      const w = 540, h = 720; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const t = now / 1000, blink = t % 3.7 < .14 ? 1 : 0, p: Pose = look.follow && face ? { ...pose, mouth: Math.max(pose.mouth, loud() * .5) } : { mouth: Math.max(.08, loud()), blink, tilt: Math.sin(t * .9) * .05 };
      drawScene(g, look.scene, w, h); drawAvatar(g, look.avatar, w / 2, h * .5 + Math.sin(t * 1.6) * 4, w * .3, p);
    } else {
      const vw = video.videoWidth, vh = video.videoHeight; if (!vw) { g.fillStyle = '#17151f'; g.fillRect(0, 0, cv.width, cv.height); return; }
      const k = Math.min(1, side / Math.max(vw, vh)), w = Math.round(vw * k), h = Math.round(vh * k); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      let pic: CanvasImageSource = video; if (gl && (look.beauty || look.tone)) { gl.draw(video, w, h, strength(look), toneOf(look.tone), look.beauty ? face : null); pic = gl.cv; }
      if (look.bg) { // 사람을 다 떼어 내기 전에는 뒤를 보여 주지 않는다
        if (look.bg === 'blur' || !drawBack(g, look.bg, w, h)) { const s = 28; tg.save(); tg.drawImage(pic, 0, 0, s, s); g.imageSmoothingQuality = 'high'; g.drawImage(tiny, 0, 0, s, s, 0, 0, w, h); tg.restore(); }
        if (cut) { if (person.width !== w || person.height !== h) { person.width = w; person.height = h; } pg.globalCompositeOperation = 'copy'; pg.imageSmoothingQuality = 'high'; pg.drawImage(mask, 0, 0, w, h); pg.globalCompositeOperation = 'source-in'; pg.drawImage(pic, 0, 0, w, h); g.drawImage(person, 0, 0); }
      } else { g.drawImage(pic, 0, 0, w, h); }
      if (face && look.stickers.length) {
        const p = (i: number) => ({ x: face![i]!.x * w, y: face![i]!.y * h }), l = p(234), r = p(454), wide = Math.hypot(r.x - l.x, r.y - l.y), top = p(10), a = p(33), b = p(263), eye = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        for (const { e, on, size, up, side } of stickerSpots(look.stickers)) { const at = on === 'eye' ? eye : top; g.save(); g.translate(at.x, at.y); g.rotate(Math.atan2(b.y - a.y, b.x - a.x)); g.font = `${wide * size}px ${APP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#000'; g.fillText(e, side * wide, -up * wide); g.restore(); }
        for (const id of propsOf(look)) { g.save(); g.translate(top.x, top.y); g.rotate(Math.atan2(b.y - a.y, b.x - a.x)); drawProp(g, id, wide); g.restore(); }
      }
    }
    const { width: w, height: h } = cv, u = Math.min(w, h), t = now / 1000; drawLight(g, look.light, w, h); drawFloat(g, look.float, w, h, t);
    if (look.buddy) drawBuddy(g, look.buddy, look.scene, w, h, { mouth: Math.max(.08, loud()), blink: t % 4.1 < .14 ? 1 : 0, tilt: Math.sin(t * 1.1) * .08 });
    if (look.card) { drawCard(g, look.card, w, h, t, tr(CARDS[look.card]), look.text); return; }
    for (let i = flying.length; i--;) { const f = flying[i]!, t = (now - f.at) / 2600; if (t >= 1) { flying.splice(i, 1); continue; } g.save(); g.globalAlpha = 1 - t ** 3; g.font = `${u * (.1 + .05 * Math.sin(t * 9))}px ${APP_FONT}`; g.textAlign = 'center'; g.fillStyle = '#000'; g.fillText(f.e, w * (f.x + .04 * Math.sin(t * 7 + f.x * 9)), h * (.95 - t * .8)); g.restore(); }
    if (look.text) { const s = u * .055; g.font = `700 ${s}px ${APP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const wide = Math.min(w * .92, g.measureText(look.text).width + s * 1.6); g.fillStyle = 'rgb(0 0 0 / .62)'; g.beginPath(); g.roundRect(w / 2 - wide / 2, h * .11 - s, wide, s * 2, s * .5); g.fill(); g.fillStyle = '#fff'; g.fillText(look.text, w / 2, h * .11, w * .86); }
  };
  // 느린 휴대폰에서는 그림 크기를 줄인다. 여덟 장마다 그래픽 장치가 끝낼 때까지 기다려 실제 걸린 시간을 재고, 오래 걸리면 쉬는 틈을 늘려 화면이 멈추지 않게 한다
  let side = 960, slow = 0, cost = 0; const settle = (began: number) => { if (n % 8) return; if (look.who === 'own') own?.settle(); else gl?.settle(); cost = performance.now() - began; slow = cost > 45 ? slow + 1 : 0; if (slow > 3 && side > 480) { side = side > 720 ? 720 : 480; slow = 0; } };
  let timer = 0;
  const loop = () => {
    if (dead) return; const began = performance.now(), now = Math.max(last + 1, Math.round(began)); last = now; n++;
    try { if (cam) see(now); paint(now); } catch (e) { console.error(e); } // 한 장을 못 그려도 다음 장은 그린다
    settle(began); timer = window.setTimeout(loop, Math.max(4, 42 - (performance.now() - began), cost > 30 ? cost : 0));
  };
  const stop = () => { if (dead) return; dead = true; clearTimeout(timer); shutCam(); gl?.close(); own?.dispose(); void sound?.close().catch(() => {}); };
  try { await ready(first); } catch (e) { stop(); throw e; }
  paint(performance.now()); loop();
  const track = cv.captureStream(24).getVideoTracks()[0]!, end = track.stop.bind(track); track.stop = () => { end(); stop(); }; // 통화가 영상을 끄면 카메라도 꺼진다
  return { track, canvas: cv, get look() { return look; }, set: ready, emote: (e) => { if (flying.length < 24) flying.push({ e, at: performance.now(), x: .2 + Math.random() * .6 }); }, stop: () => track.stop() };
}
