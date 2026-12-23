/** 얼굴 보정 엔진(WebGL). 사진, 영상 통화, 라이브가 함께 쓴다. 모두 이 기기의 그래픽 장치에서 그린다.
 *  차례: ① 작게 줄여 경계는 남기고 결만 고르게(가로, 세로) ② 피부·눈 밑·볼·입술·색 ③ 눈과 턱선.
 *  처리 순서는 GPUPixel(Apache-2.0) 같은 공개 엔진의 방식을 참고했고 코드는 직접 썼다 */
import { FACE } from './face-data.ts';
import type { Beauty } from './beauty.ts';

/** 0~1로 나타낸 얼굴 점 */
export type FacePt = { x: number; y: number };
/** 밝기, 대비, 색 진하기, 따뜻함. 뒤의 여섯은 어두운 곳과 밝은 곳에 더하는 색 */
export type Tone = readonly [number, number, number, number, (readonly [number, number, number, number, number, number])?];

const VS = 'attribute vec2 a;varying vec2 v;uniform float flip;void main(){v=vec2(a.x*.5+.5,.5+a.y*.5*flip);gl_Position=vec4(a,0.,1.);}';
const HEAD = 'precision highp float;varying vec2 v;uniform sampler2D t;';
// 색이 비슷한 이웃만 섞는다
const BLUR = `${HEAD}uniform vec2 step1;void main(){vec3 c=texture2D(t,v).rgb,sum=c;float w=1.;for(int i=1;i<7;i++){float r=float(i);for(int s=-1;s<2;s+=2){vec3 n=texture2D(t,v+step1*r*float(s)).rgb,d=n-c;float k=exp(-r*r*.045-dot(d,d)*70.);sum+=n*k;w+=k;}}gl_FragColor=vec4(sum/w,1.);}`;
const SKIN = `${HEAD}uniform sampler2D low,mask;uniform vec4 box;uniform float has,asp,wide,smooth1,bright,warm,blush,under,lip;uniform vec3 lipC;uniform vec4 tone,cheeks,bags;uniform vec3 dark,lite;
const vec3 L=vec3(.299,.587,.114);
float near(vec2 c,float r){vec2 d=(v-c)*vec2(asp,1.)/(wide*r);return exp(-dot(d,d)*2.2);}
float byColor(vec3 c){float cb=.5-.169*c.r-.331*c.g+.5*c.b,cr=.5+.5*c.r-.419*c.g-.081*c.b;return smoothstep(.08,.03,abs(cb-.42))*smoothstep(.09,.04,abs(cr-.59));}
void main(){vec3 c=texture2D(t,v).rgb,b=texture2D(low,v).rgb;float skin=byColor(b)*.55,lips=0.,eye=0.;
if(has>0.){vec2 m=(v-box.xy)/box.zw;vec3 k=vec3(0.);if(m.x>0.&&m.y>0.&&m.x<1.&&m.y<1.)k=texture2D(mask,m).rgb;
vec3 ref=(texture2D(low,cheeks.xy).rgb+texture2D(low,cheeks.zw).rgb)*.5,d=b-ref;float y=dot(d,L);vec3 q=d-y;
float same=smoothstep(.2,.07,length(q))*smoothstep(.5,.3,abs(y));skin=max(k.r*same,skin*same*.7);lips=k.g;eye=k.b;
float bag=max(near(bags.xy,.13),near(bags.zw,.13))*k.r;vec3 lift=max(ref-b,0.)*bag*under*.8;c+=lift;b+=lift;}
vec3 fine=c-b;float edge=smoothstep(.035,.13,length(fine));c=b+fine*mix(1.-.86*smooth1*skin,1.,edge);
c=mix(c,1.-pow(1.-clamp(c,0.,1.),vec3(1.+bright*.62)),.4+.6*skin);
c+=vec3(.045,.008,-.04)*warm*(.5+.5*skin);
if(has>0.){float g=(near(cheeks.xy,.2)+near(cheeks.zw,.2))*skin*blush;c=mix(c,c*vec3(1.06,.80,.84),clamp(g*.95,0.,.8));
float y=dot(c,L);vec3 tint=lipC*(.5+y*1.05)+max(y-.72,0.)*.7;c=mix(c,tint,lips*lip*.95);
c=mix(c,(c-.45)*1.12+.47,eye*bright*1.3);}
c=(c-.5)*tone.y+.5+tone.x;float g=dot(c,L);c=mix(vec3(g),c,tone.z);c.r+=tone.w;c.b-=tone.w;c+=dark*(1.-smoothstep(0.,.55,g))+lite*smoothstep(.4,1.,g);gl_FragColor=vec4(clamp(c,0.,1.),1.);}`;
const WARP = `${HEAD}uniform float asp,eyeR,eyeK,jawR,jawK;uniform vec4 eyes;uniform vec2 mid,jaw[6];
vec2 grow(vec2 p,vec2 c){float d=length((p-c)*vec2(asp,1.))/eyeR;if(d>=1.)return p;float s=1.-d;return c+(p-c)*(1.-eyeK*s*s*(1.+2.*d));}
void main(){vec2 p=v;if(eyeK>0.){p=grow(p,eyes.xy);p=grow(p,eyes.zw);}if(jawK>0.){vec2 o=vec2(0.);for(int i=0;i<6;i++){float d=length((p-jaw[i])*vec2(asp,1.))/jawR;if(d<1.){float s=1.-d;o-=(mid-jaw[i])*jawK*s*s*(1.+2.*d)*.5;}}p+=o;}gl_FragColor=texture2D(t,p);}`;

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number];
/** 이 기기에서 쓸 수 없으면 null */
export function beautyPainter() {
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl', { alpha: false, preserveDrawingBuffer: true }); if (!gl) return null;
  const make = (fs: string) => { const p = gl.createProgram()!; for (const [k, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as const) { const x = gl.createShader(k)!; gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); } gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null; const at = new Map<string, WebGLUniformLocation | null>(); return { p, u: (n: string) => { if (!at.has(n)) at.set(n, gl.getUniformLocation(p, n)); return at.get(n)!; } }; };
  const blur = make(BLUR), skin = make(SKIN), warp = make(WARP); if (!blur || !skin || !warp) { gl.getExtension('WEBGL_lose_context')?.loseContext(); return null; }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const tex = () => { const x = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, x); for (const [k, y] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, y); return x; };
  const src = tex(), maskT = tex(), room = () => ({ t: tex(), f: gl.createFramebuffer()!, w: 0, h: 0 }), a = room(), b = room(), full = room();
  const fit = (r: typeof a, w: number, h: number) => { if (r.w === w && r.h === h) return; r.w = w; r.h = h; gl.bindTexture(gl.TEXTURE_2D, r.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.bindFramebuffer(gl.FRAMEBUFFER, r.f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, r.t, 0); };
  const run = (p: NonNullable<typeof blur>, from: WebGLTexture, to: typeof a | null, set: () => void) => { gl.useProgram(p.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, from); gl.uniform1i(p.u('t'), 0); gl.uniform1f(p.u('flip'), to ? 1 : -1); set(); gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : cv.width, to ? to.h : cv.height); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
  // 얼굴 자리 그림: 빨강 피부, 초록 입술, 파랑 눈
  const mk = document.createElement('canvas'), mg = mk.getContext('2d')!; mk.width = mk.height = 160;
  const drawMask = (f: FacePt[]): [number, number, number, number] => {
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0; for (const i of FACE.oval) { const p = f[i]!; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); } const px = (x1 - x0) * .08, py = (y1 - y0) * .08; x0 -= px; y0 -= py; const w = Math.max(.001, x1 + px - x0), h = Math.max(.001, y1 + py - y0), S = 160;
    const path = (...rings: (readonly number[])[]) => { mg.beginPath(); for (const ids of rings) { ids.forEach((i, k) => mg[k ? 'lineTo' : 'moveTo']((f[i]!.x - x0) / w * S, (f[i]!.y - y0) / h * S)); mg.closePath(); } };
    mg.globalCompositeOperation = 'source-over'; mg.lineJoin = 'round'; mg.fillStyle = '#000'; mg.fillRect(0, 0, S, S); mg.fillStyle = '#f00'; path(FACE.oval); mg.fill(); mg.strokeStyle = mg.fillStyle = '#000'; mg.lineWidth = 5; for (const r of [FACE.eyeL, FACE.eyeR, FACE.browL, FACE.browR, FACE.lips]) { path(r); mg.fill(); mg.stroke(); }
    mg.globalCompositeOperation = 'lighter'; mg.fillStyle = '#0f0'; path(FACE.lips, FACE.lipsIn); mg.fill('evenodd'); mg.fillStyle = '#00f'; for (const r of [FACE.eyeL, FACE.eyeR]) { path(r); mg.fill(); }
    // 가장자리를 부드럽게: 작게 줄였다 늘린다
    mg.globalCompositeOperation = 'copy'; mg.imageSmoothingQuality = 'high'; mg.drawImage(mk, 0, 0, S, S, 0, 0, S / 2, S / 2); mg.drawImage(mk, 0, 0, S / 2, S / 2, 0, 0, S, S); return [x0, y0, w, h];
  };
  const dot = new Uint8Array(4);
  return {
    cv, get lost() { return gl.isContextLost(); },
    draw(pic: TexImageSource, w: number, h: number, o: Beauty, tone: Tone, f: FacePt[] | null) {
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      const asp = w / h, P = (i: number) => f![i]!, wide = f ? Math.hypot((P(454).x - P(234).x) * asp, P(454).y - P(234).y) : .4, k = Math.min(1, 480 / Math.max(w, h)), lw = Math.max(2, Math.round(w * k)), lh = Math.max(2, Math.round(h * k)), bent = !!f && (o.eyes > 0 || o.slim > 0);
      const box: [number, number, number, number] = f ? drawMask(f) : [0, 0, 1, 1]; gl.activeTexture(gl.TEXTURE0); if (f) { gl.bindTexture(gl.TEXTURE_2D, maskT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, mk); }
      gl.bindTexture(gl.TEXTURE_2D, src); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, pic); fit(a, lw, lh); fit(b, lw, lh); if (bent) fit(full, w, h);
      const r = Math.min(2.2, Math.max(.7, wide * lh / 150)); // 얼굴이 클수록 넓게 고른다
      run(blur, src, a, () => gl.uniform2f(blur.u('step1'), r / lw, 0)); run(blur, a.t, b, () => gl.uniform2f(blur.u('step1'), 0, r / lh));
      run(skin, src, bent ? full : null, () => {
        const u = skin.u; gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b.t); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, maskT); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u('low'), 1); gl.uniform1i(u('mask'), 2); gl.uniform4f(u('box'), ...box); gl.uniform1f(u('has'), f ? 1 : 0); gl.uniform1f(u('asp'), asp); gl.uniform1f(u('wide'), wide);
        for (const [n, x] of [['smooth1', o.smooth], ['bright', o.bright], ['warm', o.warm], ['blush', o.blush], ['under', o.under], ['lip', o.lip]] as const) gl.uniform1f(u(n), x); gl.uniform3f(u('lipC'), ...rgb(o.lipColor)); gl.uniform4f(u('tone'), tone[0], tone[1], tone[2], tone[3]); const s = tone[4] ?? [0, 0, 0, 0, 0, 0]; gl.uniform3f(u('dark'), s[0], s[1], s[2]); gl.uniform3f(u('lite'), s[3], s[4], s[5]);
        if (f) { gl.uniform4f(u('cheeks'), P(205).x, P(205).y, P(425).x, P(425).y); gl.uniform4f(u('bags'), P(230).x, P(230).y, P(450).x, P(450).y); }
      });
      if (bent) run(warp, full.t, null, () => { const u = warp.u, l = f!.length > 473 ? P(468) : P(159), q = f!.length > 473 ? P(473) : P(386); gl.uniform1f(u('asp'), asp); gl.uniform4f(u('eyes'), l.x, l.y, q.x, q.y); gl.uniform1f(u('eyeR'), wide * .24); gl.uniform1f(u('eyeK'), o.eyes * .42); gl.uniform1f(u('jawR'), wide * .36); gl.uniform1f(u('jawK'), o.slim * .2); gl.uniform2f(u('mid'), P(2).x, P(2).y); gl.uniform2fv(u('jaw[0]'), FACE.jaw.flatMap((i) => [P(i).x, P(i).y])); });
    },
    /** 그리기가 정말 끝날 때까지 기다린다 */
    settle() { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot); },
    close() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
