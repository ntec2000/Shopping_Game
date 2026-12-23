/** 그림 같은 부드러운 음영과, 옷 무늬를 그리는 붓 */
import * as THREE from 'three';
import { DIR } from './model.ts';

const maps = new Map<string, THREE.Texture>();
/** 한 번 받은 그림은 다시 받지 않는다 */
export function texture(name: string): Promise<THREE.Texture> {
  const old = maps.get(name); if (old) return Promise.resolve(old);
  return new THREE.TextureLoader().loadAsync(`${DIR}${name}.webp`).then((t) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; maps.set(name, t); return t; });
}
export interface Look { map?: THREE.Texture | null; tint?: string; shade?: string; /** 흑백 그림을 두 색 사이로 물들인다 */ dark?: string; rim?: number; cut?: number; clear?: boolean; skin?: boolean; both?: boolean; gloss?: string; face?: { lip: string; lipAmount: number; blush: number; stubble?: number }; cloth?: THREE.Texture; metal?: number }
const VERT = `#include <skinning_pars_vertex>
#include <morphtarget_pars_vertex>
varying vec2 vU; varying vec3 vN; varying vec3 vP; varying vec4 vC;
#ifdef CLOTH
attribute vec3 rest;
#endif
void main(){ vU=uv; vec3 objectNormal=normal; vec3 transformed=position;
#include <morphinstance_vertex>
#include <morphtarget_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
#include <skinning_vertex>
vC=vec4(0.);
#ifdef CLOTH
vC=vec4(rest,rest.z-.004);
#endif
vN=normalize(normalMatrix*objectNormal); vec4 m=modelViewMatrix*vec4(transformed,1.); vP=-m.xyz; gl_Position=projectionMatrix*m; }`;
const FRAG = `uniform sampler2D map, cloth; uniform vec3 tint, shade, dark, gloss, lip; uniform vec4 makeup; uniform float rim, cut, metal;
varying vec2 vU; varying vec3 vN; varying vec3 vP; varying vec4 vC;
float el(vec2 c, vec2 r){ vec2 d=(vU-c)/r; return exp(-dot(d,d)); }
void main(){ vec4 t=vec4(1.);
#ifdef MAP
t=texture2D(map,vU);
#endif
if(t.a<cut) discard; vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 V=normalize(vP), L=normalize(vec3(-.42,.62,.85));
vec3 c=t.rgb;
#ifdef DYE
float lum=dot(c,vec3(.3,.6,.1)); c=mix(dark,tint,clamp(lum*1.25,0.,1.));
#else
c*=tint;
#endif
#ifdef SKIN
c=min(c*1.09+.015,1.);
#endif
#ifdef CLOTH
{ vec2 q=vec2(clamp(vC.x/1.32+.5,.004,.996)*.5+(vC.w<0.?.5:0.),clamp((.12-vC.y)/.66,.004,.996)); vec4 k=texture2D(cloth,q); if(k.a<.5) discard; float f=dot(t.rgb,vec3(.33)); c=k.rgb*mix(.5,1.05,smoothstep(.15,.85,f)); }
#endif
#ifdef FACE
c=mix(c,c*vec3(1.,.74,.71),makeup.y*(el(vec2(.25,.655),vec2(.095,.05))+el(vec2(.75,.655),vec2(.095,.05))));
c=mix(c,lip,makeup.x*smoothstep(.2,.8,el(vec2(.5,.767),vec2(.058,.02))));
c=mix(c,c*vec3(.72,.72,.75),makeup.z*smoothstep(.3,.9,el(vec2(.5,.8),vec2(.2,.075)))*(1.-smoothstep(.2,.7,el(vec2(.5,.767),vec2(.06,.02)))));
#endif
float l=dot(N,L)*.5+.5, k=smoothstep(.3,.72,l); c*=mix(shade,vec3(1.),k);
#ifdef HAIR
float n=fract(sin(floor(vU.x*64.)*12.98)*43758.5), n2=fract(sin(floor(vU.x*23.)*78.2)*3758.5);
float b=exp(-pow((N.y*.9+.12*n-.5)/.15,2.))*(.3+.7*n)+.35*exp(-pow((N.y+.15*n2+.05)/.12,2.))*n2;
c*=.9+.2*n2; c+=gloss*b*.5*(.35+.65*k); c*=mix(.6,1.,smoothstep(-.5,.45,N.z+.25)); if(!gl_FrontFacing) c*=.55;
#endif
c+=metal*pow(max(dot(reflect(-L,N),V),0.),24.);
c+=rim*pow(1.-max(dot(N,V),0.),3.2)*mix(tint,vec3(1.),.5)*smoothstep(0.,.6,N.y*.5+.5);
gl_FragColor=vec4(c,t.a);
#include <colorspace_fragment>
}`;
const col = (c: string | undefined, d: string) => ({ value: new THREE.Color(c ?? d) });
export function material(o: Look): THREE.ShaderMaterial {
  const f = o.face, defines: Record<string, number> = {}; if (o.map) defines.MAP = 1; if (o.dark) defines.DYE = 1; if (o.gloss) defines.HAIR = 1; if (f) defines.FACE = 1; if (f || o.skin) defines.SKIN = 1; if (o.cloth) defines.CLOTH = 1;
  return new THREE.ShaderMaterial({ defines, vertexShader: VERT, fragmentShader: FRAG, side: o.both ? THREE.DoubleSide : THREE.FrontSide, transparent: !!o.clear, depthWrite: !o.clear,
    uniforms: { map: { value: o.map ?? null }, cloth: { value: o.cloth ?? null }, tint: col(o.tint, '#ffffff'), shade: col(o.shade, '#ffffff'), dark: col(o.dark, '#000000'), gloss: col(o.gloss, '#000000'), lip: col(f?.lip, '#000000'), makeup: { value: new THREE.Vector4(f?.lipAmount ?? 0, f?.blush ?? 0, f?.stubble ?? 0, 0) }, rim: { value: o.rim ?? 0 }, cut: { value: o.cut ?? .02 }, metal: { value: o.metal ?? 0 } } });
}

/** 옷 무늬. 자리는 목 뼈가 (0,0)이고 미터 단위, y는 아래가 +. 왼쪽 반은 앞, 오른쪽 반은 뒤 */
type Pen = CanvasRenderingContext2D;
interface Design { (g: Pen, front: boolean, a: string, b: string): void }
const mix = (c: string, k: number) => { const x = new THREE.Color(c); x.lerp(new THREE.Color(k < 0 ? '#000000' : '#ffffff'), Math.abs(k)); return `#${x.getHexString(THREE.SRGBColorSpace)}`; };
const path = (g: Pen, p: readonly (readonly number[])[]) => { g.beginPath(); p.forEach((q, i) => (i === 0 ? g.moveTo(q[0]!, q[1]!) : q.length === 4 ? g.quadraticCurveTo(q[0]!, q[1]!, q[2]!, q[3]!) : g.lineTo(q[0]!, q[1]!))); };
const fill = (g: Pen, c: string) => { g.fillStyle = c; g.fillRect(-.66, -.12, 1.32, .66); };
const cutOut = (g: Pen, p: readonly (readonly number[])[]) => { g.save(); g.globalCompositeOperation = 'destination-out'; path(g, p); g.closePath(); g.fill(); g.restore(); };
const line = (g: Pen, c: string, w: number, p: readonly (readonly number[])[]) => { g.strokeStyle = c; g.lineWidth = w; path(g, p); g.stroke(); };
const crew = (g: Pen, d: number, w = .06) => cutOut(g, [[-w, -.12], [-w, -.01], [-w * .9, d, 0, d], [w * .9, d, w, -.01], [w, -.12]]);
const rib = (g: Pen, c: string, d: number, w = .06) => { line(g, mix(c, -.14), .017, [[-w, -.02], [-w * .9, d, 0, d], [w * .9, d, w, -.02]]); line(g, mix(c, .1), .0025, [[-w - .009, -.02], [-w, d + .011, 0, d + .011], [w, d + .011, w + .009, -.02]]); };
const vee = (g: Pen, w: number, d: number) => cutOut(g, [[-w, -.12], [-w, -.03], [-w * .55, d * .5, 0, d], [w * .55, d * .5, w, -.03], [w, -.12]]);
const button = (g: Pen, c: string, x: number, y: number, r = .006) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const DESIGN = {
  tee: (g, f, a) => { fill(g, a); g.clearRect(-.66, -.12, .32, .66); g.clearRect(.34, -.12, .32, .66); line(g, mix(a, -.12), .004, [[-.33, -.12], [-.33, .3]]); line(g, mix(a, -.12), .004, [[.33, -.12], [.33, .3]]); const d = f ? .055 : .012; rib(g, a, d); crew(g, d); },
  sweat: (g, f, a) => { fill(g, a); const d = f ? .045 : .01; rib(g, a, d); crew(g, d); },
  knit: (g, f, a) => { fill(g, a); g.globalAlpha = .55; for (let x = -.66; x < .66; x += .012) line(g, mix(a, -.13), .0035, [[x, -.12], [x, .54]]); g.globalAlpha = 1; const d = f ? .045 : .01; rib(g, a, d); crew(g, d); },
  stripe: (g, f, a, b) => { fill(g, a); g.fillStyle = b; for (let y = -.1; y < .54; y += .034) g.fillRect(-.66, y, 1.32, .014); const d = f ? .05 : .012; rib(g, a, d); crew(g, d); },
  half: (g, f, a, b) => { fill(g, a); g.fillStyle = b; g.fillRect(-.66, .14, 1.32, .09); g.fillStyle = mix(b, .5); g.fillRect(-.66, .15, 1.32, .006); const d = f ? .045 : .01; rib(g, a, d); crew(g, d); },
  cardigan: (g, f, a, b) => { fill(g, a); g.globalAlpha = .4; for (let x = -.66; x < .66; x += .009) line(g, mix(a, -.12), .0025, [[x, -.12], [x, .54]]); g.globalAlpha = 1; if (f) { const w = .078; line(g, mix(a, -.1), .03, [[-w, -.04], [-w * .6, .1, -.008, .19], [-.008, .54]]); line(g, mix(a, -.1), .03, [[w, -.04], [w * .6, .1, .008, .19], [.008, .54]]); line(g, mix(a, -.3), .002, [[.012, .2], [.012, .54]]); for (let y = .22; y < .5; y += .06) button(g, b, 0, y, .0075); vee(g, w, .19); } else { rib(g, a, .01); crew(g, .008); } },
  jacket: (g, f, a, b) => { fill(g, a); if (f) { const n = mix(a, .03), e = mix(a, -.35); for (const s of [-1, 1]) { const lapel = [[s * .055, -.06], [s * .092, .02], [s * .112, .092], [s * .084, .098], [s * .122, .128], [s * .07, .21], [s * .004, .29], [s * .045, .12]]; path(g, lapel); g.closePath(); g.fillStyle = n; g.fill(); line(g, e, .0022, [...lapel, lapel[0]!]); line(g, e, .0022, [[s * .1, .4], [s * .19, .39]]); } line(g, e, .0025, [[.004, .27], [.012, .54]]); button(g, b, 0, .29, .008); button(g, b, .002, .38, .008); line(g, mix(a, .16), .004, [[.09, .165], [.14, .158]]); vee(g, .068, .262); } else { line(g, mix(a, -.3), .002, [[0, .1], [0, .54]]); crew(g, .004, .07); } },
  shirt: (g, f, a, b) => { fill(g, a); if (f) { line(g, mix(a, -.16), .0018, [[-.014, .02], [-.014, .54]]); line(g, mix(a, -.16), .0018, [[.014, .02], [.014, .54]]); for (let y = .09; y < .5; y += .07) button(g, b, 0, y, .0048); path(g, [[.075, .13], [.155, .13], [.155, .2], [.115, .215], [.075, .2]]); g.closePath(); line(g, mix(a, -.14), .0018, [[.075, .13], [.155, .13], [.155, .2], [.115, .215], [.075, .2], [.075, .13]]); vee(g, .06, .012); } else crew(g, 0, .06); },
  zip: (g, f, a, b) => { fill(g, a); g.fillStyle = b; g.fillRect(-.66, -.12, 1.32, .055); for (const y of [-.005, .012]) { g.fillStyle = b; g.fillRect(-.66, y - .06, .46, .009); g.fillRect(.2, y - .06, .46, .009); } if (f) { line(g, mix(b, -.12), .008, [[0, -.1], [0, .54]]); line(g, '#c9ced2', .003, [[0, .02], [0, .54]]); g.fillStyle = '#dfe3e6'; g.fillRect(-.004, .05, .008, .02); vee(g, .06, .07); } else crew(g, 0, .06); },
  denim: (g, f, a, b) => { fill(g, a); const s = '#d9b27c'; g.globalAlpha = .12; for (let i = 0; i < 260; i++) { g.fillStyle = i % 2 ? '#fff' : '#000'; g.fillRect(Math.sin(i * 91.7) * .6, .21 + Math.sin(i * 37.3) * .33, .002, .03); } g.globalAlpha = 1; line(g, s, .002, [[-.3, .11], [.3, .11]]); if (f) { for (const k of [-1, 1]) { line(g, s, .002, [[k * .07, .12], [k * .05, .54]]); path(g, [[k * .075, .12], [k * .17, .12], [k * .17, .15], [k * .1225, .165], [k * .075, .15]]); g.closePath(); g.fillStyle = mix(a, -.1); g.fill(); line(g, s, .0018, [[k * .075, .12], [k * .075, .15], [k * .1225, .165], [k * .17, .15], [k * .17, .12]]); button(g, b, k * .1225, .15, .005); path(g, [[k * .03, -.06], [k * .11, .02], [k * .075, .075], [k * .01, .05]]); g.closePath(); g.fillStyle = mix(a, .1); g.fill(); line(g, s, .0018, [[k * .11, .02], [k * .075, .075], [k * .01, .05]]); } line(g, mix(a, -.3), .0025, [[.016, .05], [.016, .54]]); for (let y = .1; y < .5; y += .08) button(g, b, 0, y); vee(g, .055, .05); } else crew(g, 0, .06); },
  hanbok: (g, f, a, b) => { fill(g, a); g.fillStyle = b; g.fillRect(-.66, -.12, .1, .66); g.fillRect(.56, -.12, .1, .66); if (f) { const w = .07; line(g, b, .034, [[w, -.04], [.055, .05, -.045, .2]]); line(g, b, .034, [[-w, -.04], [-.05, .03, 0, .115]]); line(g, '#ffffff', .012, [[w - .012, -.04], [.045, .045, -.052, .185]]); line(g, '#ffffff', .012, [[-w + .012, -.04], [-.04, .03, .004, .1]]); cutOut(g, [[-w + .016, -.12], [-w + .016, -.035], [-.034, .03, .001, .098], [.034, .04, w - .018, -.035], [w - .018, -.12]]); for (const [x, y, l] of [[-.035, .21, .3], [-.012, .2, .24]] as const) { path(g, [[x - .012, y], [x + .012, y], [x + .02, y + l], [x - .012, y + l]]); g.closePath(); g.fillStyle = b; g.fill(); line(g, mix(b, -.2), .0015, [[x + .012, y], [x + .02, y + l]]); } path(g, [[-.045, .195], [-.1, .165, -.105, .205], [-.09, .225, -.045, .212]]); g.closePath(); g.fillStyle = mix(b, .08); g.fill(); line(g, mix(b, -.25), .002, [[-.045, .195], [-.1, .165, -.105, .205], [-.09, .225, -.045, .212]]); } else { line(g, '#ffffff', .012, [[-.07, -.02], [0, .012, .07, -.02]]); crew(g, -.004, .066); } },
} satisfies Record<string, Design>;
export type DesignKey = keyof typeof DESIGN;
export function clothMap(k: DesignKey, a: string, b: string): THREE.Texture {
  const c = document.createElement('canvas'), W = 2048, H = 1024, u = W / 2 / 1.32; c.width = W; c.height = H; const g = c.getContext('2d')!;
  for (const front of [true, false]) { g.save(); g.beginPath(); g.rect(front ? 0 : W / 2, 0, W / 2, H); g.clip(); g.translate(front ? W / 4 : W * .75, .12 / .66 * H); g.scale(u, H / .66); g.lineCap = g.lineJoin = 'round'; (DESIGN[k] as Design)(g, front, a, b); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; // 앞뒤가 만나는 자리에 점이 생기지 않게 작은 그림은 쓰지 않는다
}
/** 셔츠(흰 부분)와 조끼(짙은 부분)를 다른 색으로. 넥타이도 여기에 그린다 */
export function shirtMap(src: THREE.Texture, shirt: string, vest: string): THREE.Texture {
  const im = src.image as HTMLImageElement, c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(im, 0, 0, 1024, 1024); const d = g.getImageData(0, 0, 1024, 1024), p = d.data;
  const s = new THREE.Color(shirt).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace), v = new THREE.Color(vest).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  for (let i = 0; i < p.length; i += 4) { const y = (i >> 2) >> 10, x = (i >> 2) & 1023, body = y > 360 && x > 40 && x < 984, l = (p[i]! * .3 + p[i + 1]! * .5 + p[i + 2]! * .2) / 255, dark = body ? Math.min(1, Math.max(0, (.42 - l) / .14)) : 0, a = .72 + .34 * Math.min(1, l * 1.1), b = .72 + Math.min(.42, l * 2.2); p[i] = 255 * Math.min(1, s.r * a * (1 - dark) + v.r * b * dark); p[i + 1] = 255 * Math.min(1, s.g * a * (1 - dark) + v.g * b * dark); p[i + 2] = 255 * Math.min(1, s.b * a * (1 - dark) + v.b * b * dark); }
  g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; return t;
}
