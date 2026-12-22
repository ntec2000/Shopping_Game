/** 보내기 전에 내 영상을 꾸민다: 얼굴 보정, 색, 배경, 스티커, 글자, 캐릭터. 모두 이 기기 안에서 그리고, 그린 결과만 보낸다 */
import { APP_FONT } from '../ui/font.ts';
import { drawAvatar, drawScene, STILL, type Pose } from './avatar-art.ts';
import { needsCamera, needsFace, strength, toneOf, type VideoLook } from './video-look.ts';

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

let last = 0; // 얼굴 도구는 함께 쓰므로 시각도 함께 센다
/** 영상 한 장면의 표정 값(웃음·눈 감기 등 0~1). 얼굴이 없으면 null. 표정 놀이방이 쓴다 */
export async function faceScores(v: HTMLVideoElement): Promise<Record<string, number> | null> {
  const f = await getFace(), t = Math.max(last + 1, performance.now()); last = t;
  const c = f.detectForVideo(v, t).faceBlendshapes?.[0]?.categories; return c ? Object.fromEntries(c.map((x) => [x.categoryName, x.score])) : null;
}

const VS = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
// 눈은 조금 키우고 턱은 안으로 당긴 뒤, 피부색인 곳만 결을 고르게 하고 색을 맞춘다
const FS = `precision mediump float;varying vec2 v;uniform sampler2D t;uniform vec2 px;uniform float asp,skin,light;uniform vec4 tone;uniform vec4 eyes;uniform vec4 jaws;uniform vec2 mid;uniform float eyeR,eyeK,jawR,jawK;
vec2 q(vec2 p){return vec2(p.x*asp,p.y);}
vec2 grow(vec2 p,vec2 c){float d=distance(q(p),q(c))/eyeR;return d<1.?c+(p-c)*(1.-eyeK*(1.-d)*(1.-d)*(1.+2.*d)):p;}
vec2 pull(vec2 p,vec2 c){float d=distance(q(p),q(c))/jawR;return d<1.?p-(mid-c)*jawK*(1.-d)*(1.-d)*(1.+2.*d):p;}
float isSkin(vec3 c){float cb=.5-.169*c.r-.331*c.g+.5*c.b,cr=.5+.5*c.r-.419*c.g-.081*c.b;return smoothstep(.07,.03,abs(cb-.42))*smoothstep(.09,.04,abs(cr-.59))*smoothstep(.12,.3,c.g);}
void main(){vec2 p=v;if(eyeK>0.){p=grow(p,eyes.xy);p=grow(p,eyes.zw);}if(jawK>0.){p=pull(p,jaws.xy);p=pull(p,jaws.zw);}
vec3 c=texture2D(t,p).rgb;float s=skin>0.?isSkin(c):0.;
if(s*skin>0.){vec3 sum=c;float w=1.;for(int i=0;i<16;i++){float a=float(i)*2.4,r=1.5+float(i)*.55;vec3 n=texture2D(t,p+vec2(cos(a),sin(a))*r*px).rgb;float k=exp(-dot(n-c,n-c)*55.);sum+=n*k;w+=k;}c=mix(c,sum/w,s*skin);}
c=mix(c,pow(c,vec3(1.-.55*light)),.35+.65*s);
c=(c-.5)*tone.y+.5+tone.x;float g=dot(c,vec3(.299,.587,.114));c=mix(vec3(g),c,tone.z);c.r+=tone.w;c.b-=tone.w;gl_FragColor=vec4(clamp(c,0.,1.),1.);}`;

function painter() {
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true }); if (!gl) return null;
  const pr = gl.createProgram()!; for (const [k, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) { const x = gl.createShader(k)!; gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(pr, x); }
  gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null; gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a'); const at = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const [k, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, x);
  const u = (n: string) => gl.getUniformLocation(pr, n), U = { px: u('px'), asp: u('asp'), skin: u('skin'), light: u('light'), tone: u('tone'), eyes: u('eyes'), jaws: u('jaws'), mid: u('mid'), eyeR: u('eyeR'), eyeK: u('eyeK'), jawR: u('jawR'), jawK: u('jawK') };
  return { cv, draw(src: TexImageSource, w: number, h: number, l: VideoLook, f: Pt[] | null) {
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
    const [skin, light, eye, jaw] = strength(l), asp = w / h, wide = f ? Math.hypot((f[454]!.x - f[234]!.x) * asp, f[454]!.y - f[234]!.y) : 0;
    gl.uniform2f(U.px, 1 / w * Math.max(1, w / 480), 1 / h * Math.max(1, w / 480)); gl.uniform1f(U.asp, asp); gl.uniform1f(U.skin, skin); gl.uniform1f(U.light, light); gl.uniform4f(U.tone, ...toneOf(l.tone));
    gl.uniform1f(U.eyeK, f ? eye : 0); gl.uniform1f(U.jawK, f ? jaw : 0);
    if (f) { const a = f[468] ?? f[159]!, b = f[473] ?? f[386]!; gl.uniform4f(U.eyes, a.x, a.y, b.x, b.y); gl.uniform4f(U.jaws, f[172]!.x, f[172]!.y, f[397]!.x, f[397]!.y); gl.uniform2f(U.mid, f[2]!.x, f[2]!.y); gl.uniform1f(U.eyeR, wide * .26); gl.uniform1f(U.jawR, wide * .42); }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }, close() { gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
}

const LIPS = [[61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185], [78, 95, 88, 178, 87, 14, 317, 402, 318, 324, 308, 415, 310, 311, 312, 13, 82, 81, 80, 191]];
function makeup(g: CanvasRenderingContext2D, f: Pt[], w: number, h: number, l: VideoLook) {
  const [, , , , lip, cheek, under] = strength(l), wide = Math.hypot((f[454]!.x - f[234]!.x) * w, (f[454]!.y - f[234]!.y) * h);
  g.save();
  if (lip) { g.globalCompositeOperation = 'soft-light'; g.fillStyle = `rgb(222 40 84 / ${lip * 1.6})`; g.beginPath(); for (const ring of LIPS) { ring.forEach((i, n) => g[n ? 'lineTo' : 'moveTo'](f[i]!.x * w, f[i]!.y * h)); g.closePath(); } g.fill('evenodd'); }
  const glow = (i: number, r: number, color: string, a: number) => { const x = f[i]!.x * w, y = f[i]!.y * h, s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, `rgb(${color} / ${a})`); s.addColorStop(1, `rgb(${color} / 0)`); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); };
  if (cheek) { g.globalCompositeOperation = 'soft-light'; for (const i of [205, 425]) glow(i, wide * .2, '255 96 128', cheek * 1.8); }
  if (under) { g.globalCompositeOperation = 'soft-light'; for (const i of [230, 450]) glow(i, wide * .11, '255 244 232', under); }
  g.restore();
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
  let look = first, cam: MediaStreamTrack | null = null, gl: ReturnType<typeof painter> = null, face: Pt[] | null = null, pose: Pose = STILL, cut = false, dead = false, n = 0, turn = 0;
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
    if (want && !cam) { const t = await open(); if (dead || my !== turn) { t.stop(); return; } cam = t; video.srcObject = new MediaStream([t]); await video.play(); }
    if (dead || my !== turn) return;
    if (l.who === 'me' && (l.beauty || l.tone)) { gl ??= painter(); if (!gl) throw new Error('이 기기에서는 얼굴 보정을 쓸 수 없어요.'); }
    faceGo = f; cutGo = s; face = f ? face : null; cut = s ? cut : false; look = l; if (!want) shutCam();
  };

  const see = (now: number) => {
    if (!video.videoWidth) return; const k = Math.min(1, 384 / Math.max(video.videoWidth, video.videoHeight)), w = Math.round(video.videoWidth * k), h = Math.round(video.videoHeight * k);
    if (tiny.width !== w || tiny.height !== h) { tiny.width = w; tiny.height = h; } tg.drawImage(video, 0, 0, w, h);
    if (faceGo && (n % 2 === 0 || !cutGo)) {
      const r = faceGo.detectForVideo(tiny, now), f = r.faceLandmarks[0], old = face;
      face = f ? f.map((p, i) => old?.[i] ? { x: old[i]!.x * .4 + p.x * .6, y: old[i]!.y * .4 + p.y * .6 } : { x: p.x, y: p.y }) : null; // 떨림을 줄인다
      if (face) { const c = r.faceBlendshapes?.[0]?.categories ?? []; pose = poseOf(face, w, h, (s) => c.find((x) => x.categoryName === s)?.score ?? 0); }
    }
    if (cutGo && (n % 2 === 1 || !cut)) {
      const r = cutGo.segmentForVideo(tiny, now), m = r.confidenceMasks?.at(-1);
      if (m) { const a = m.getAsFloat32Array(), d = mg.createImageData(m.width, m.height); for (let i = 0; i < a.length; i++) d.data[i * 4 + 3] = Math.max(0, Math.min(1, (a[i]! - .25) / .5)) * 255; if (mask.width !== m.width || mask.height !== m.height) { mask.width = m.width; mask.height = m.height; } mg.putImageData(d, 0, 0); cut = true; }
      r.close();
    }
  };
  const paint = (now: number) => {
    if (look.who === 'avatar') {
      const w = 540, h = 720; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const t = now / 1000, blink = t % 3.7 < .14 ? 1 : 0, p: Pose = look.follow && face ? { ...pose, mouth: Math.max(pose.mouth, loud() * .5) } : { mouth: Math.max(.08, loud()), blink, tilt: Math.sin(t * .9) * .05 };
      drawScene(g, look.scene, w, h); drawAvatar(g, look.avatar, w / 2, h * .5 + Math.sin(t * 1.6) * 4, w * .3, p);
    } else {
      const vw = video.videoWidth, vh = video.videoHeight; if (!vw) { g.fillStyle = '#17151f'; g.fillRect(0, 0, cv.width, cv.height); return; }
      const k = Math.min(1, 960 / Math.max(vw, vh)), w = Math.round(vw * k), h = Math.round(vh * k); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      let pic: CanvasImageSource = video; if (gl && (look.beauty || look.tone)) { gl.draw(video, w, h, look, face); pic = gl.cv; }
      if (look.bg) { // 사람을 다 떼어 내기 전에는 뒤를 보여 주지 않는다
        if (look.bg === 'blur') { const s = 28; tg.save(); tg.drawImage(pic, 0, 0, s, s); g.imageSmoothingQuality = 'high'; g.drawImage(tiny, 0, 0, s, s, 0, 0, w, h); tg.restore(); } else drawScene(g, look.bg, w, h);
        if (cut) { if (person.width !== w || person.height !== h) { person.width = w; person.height = h; } pg.globalCompositeOperation = 'copy'; pg.imageSmoothingQuality = 'high'; pg.drawImage(mask, 0, 0, w, h); pg.globalCompositeOperation = 'source-in'; pg.drawImage(pic, 0, 0, w, h); if (face && look.beauty) { pg.globalCompositeOperation = 'source-atop'; makeup(pg, face, w, h, look); } g.drawImage(person, 0, 0); }
      } else { g.drawImage(pic, 0, 0, w, h); if (face && look.beauty) makeup(g, face, w, h, look); }
      if (face && look.sticker) {
        const p = (i: number) => ({ x: face![i]!.x * w, y: face![i]!.y * h }), l = p(234), r = p(454), wide = Math.hypot(r.x - l.x, r.y - l.y), top = p(10), a = p(33), b = p(263), eye = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const [at, size, up, side] = look.sticker === '🕶️' ? [eye, .95, 0, 0] : look.sticker === '🌸' ? [top, .42, -.02, .32] : look.sticker === '💕' ? [top, .5, .2, .42] : [top, .8, .28, 0];
        g.save(); g.translate(at.x, at.y); g.rotate(Math.atan2(b.y - a.y, b.x - a.x)); g.font = `${wide * size}px ${APP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#000'; g.fillText(look.sticker, side * wide, -up * wide); g.restore();
      }
    }
    const { width: w, height: h } = cv, u = Math.min(w, h);
    for (let i = flying.length; i--;) { const f = flying[i]!, t = (now - f.at) / 2600; if (t >= 1) { flying.splice(i, 1); continue; } g.save(); g.globalAlpha = 1 - t ** 3; g.font = `${u * (.1 + .05 * Math.sin(t * 9))}px ${APP_FONT}`; g.textAlign = 'center'; g.fillStyle = '#000'; g.fillText(f.e, w * (f.x + .04 * Math.sin(t * 7 + f.x * 9)), h * (.95 - t * .8)); g.restore(); }
    if (look.text) { const s = u * .055; g.font = `700 ${s}px ${APP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; const wide = Math.min(w * .92, g.measureText(look.text).width + s * 1.6); g.fillStyle = 'rgb(0 0 0 / .62)'; g.beginPath(); g.roundRect(w / 2 - wide / 2, h * .9 - s, wide, s * 2, s * .5); g.fill(); g.fillStyle = '#fff'; g.fillText(look.text, w / 2, h * .9, w * .86); }
  };
  let timer = 0;
  const loop = () => {
    if (dead) return; const began = performance.now(), now = Math.max(last + 1, Math.round(began)); last = now; n++;
    try { if (cam) see(now); paint(now); } catch (e) { console.error(e); } // 한 장을 못 그려도 다음 장은 그린다
    timer = window.setTimeout(loop, Math.max(4, 42 - (performance.now() - began)));
  };
  const stop = () => { if (dead) return; dead = true; clearTimeout(timer); shutCam(); gl?.close(); void sound?.close().catch(() => {}); };
  try { await ready(first); } catch (e) { stop(); throw e; }
  paint(performance.now()); loop();
  const track = cv.captureStream(24).getVideoTracks()[0]!, end = track.stop.bind(track); track.stop = () => { end(); stop(); }; // 통화가 영상을 끄면 카메라도 꺼진다
  return { track, canvas: cv, get look() { return look; }, set: ready, emote: (e) => { if (flying.length < 24) flying.push({ e, at: performance.now(), x: .2 + Math.random() * .6 }); }, stop: () => track.stop() };
}
