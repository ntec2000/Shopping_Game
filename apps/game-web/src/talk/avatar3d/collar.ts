/** 옷깃: 옷 겉면을 따라 도는 띠. 정장 깃, 청재킷 깃, 한복 깃과 동정을 만든다. 자리는 목 뼈가 가운데이고 y는 위가 + */
import * as THREE from 'three';
import type { Part } from './model.ts';

/** [방향(도, 앞이 0이고 왼쪽이 +), 높이, 바깥쪽 폭]. 띠의 안쪽 가장자리가 이 점들을 지난다 */
type Spot = readonly [number, number, number];
export interface Band { path: readonly Spot[]; tint: string; off: number }
/** 가까운 옷 점들의 가운데와 바깥 방향을 섞어, 자리를 옷 겉면에서 off만큼 띄운다. 겉면에서 멀면(목 뒤의 선 깃) 그대로 둔다 */
function surface(p: Part, neck: readonly number[]) {
  const near: number[][] = [], g = p.groups.find((x) => x[0] === 'cloth')!;
  for (const i of new Set(p.idx.slice(g[1], g[1] + g[2]))) { const q = [0, 1, 2].map((k) => p.pos[i * 3 + k]! - neck[k]!); if (q[1]! > -.36 && Math.abs(q[0]!) < .17) near.push([...q, p.nor[i * 3]!, p.nor[i * 3 + 1]!, p.nor[i * 3 + 2]!]); }
  return (v: THREE.Vector3, off: number) => { const c = new THREE.Vector3(), n = new THREE.Vector3(); let s = 1e-12; for (const q of near) { const d = (v.x - q[0]!) ** 2 + (v.y - q[1]!) ** 2 + (v.z - q[2]!) ** 2; if (d > .006) continue; const w = Math.exp(-d / .0005); s += w; c.x += w * q[0]!; c.y += w * q[1]!; c.z += w * q[2]!; n.x += w * q[3]!; n.y += w * q[4]!; n.z += w * q[5]!; } if (s < .02) return v; n.normalize(); const far = v.clone().sub(c.divideScalar(s)).dot(n); if (far < off || (v.y < -.015 && far < .05)) v.addScaledVector(n, off - far); return v; };
}
let edge: THREE.CanvasTexture | null = null;
/** 가장자리가 살짝 짙은 바탕 */
export function edgeMap(): THREE.Texture {
  if (edge) return edge; const c = document.createElement('canvas'); c.width = 4; c.height = 64; const g = c.getContext('2d')!, l = g.createLinearGradient(0, 0, 0, 64); for (const [k, v] of [[0, 128], [.05, 150], [.09, 246], [.9, 252], [.95, 178], [1, 120]] as const) l.addColorStop(k, `rgb(${v} ${v} ${v})`); g.fillStyle = l; g.fillRect(0, 0, 4, 64); edge = new THREE.CanvasTexture(c); edge.colorSpace = THREE.SRGBColorSpace; return edge;
}
/** 띠 하나의 그물. bone은 [목, 가슴] 뼈 번호 */
export function band(b: Band, p: Part, neck: readonly number[], bone: readonly [number, number]): THREE.BufferGeometry {
  const r = surface(p, neck), N = 56, M = 7, curve = new THREE.CatmullRomCurve3(b.path.map(([a, y, w]) => new THREE.Vector3(a / 60, y * 10, w * 10)), false, 'centripetal'), pos: number[] = [], uv: number[] = [], id: number[] = [], j: number[] = [], w: number[] = [], at = (a: number, y: number) => { const d = .06 + b.off * .5 + Math.max(0, -y) * .5; return r(new THREE.Vector3(Math.sin(a) * d, y, Math.cos(a) * d), gap(y)); }, gap = (y: number) => b.off + .007 * Math.min(1, Math.max(0, (y + .06) / .04)); // 어깨 위에서는 조금 더 띄운다
  const mid = curve.getPoints(N).map((q) => [q.x, q.y / 10, Math.max(0, q.z / 10)] as const);
  for (let i = 0; i <= N; i++) {
    const [a, y, wide] = mid[i]!, o = at(a, y), t = at(...(mid[Math.min(N, i + 1)]!.slice(0, 2) as [number, number])).sub(at(...(mid[Math.max(0, i - 1)]!.slice(0, 2) as [number, number]))).normalize(), out = new THREE.Vector3(Math.sin(a), y > -.02 ? .7 : .15, Math.cos(a)).normalize(), s = t.clone().cross(out).normalize(); if (s.y > 0) s.negate();
    for (let k = 0; k <= M; k++) { const f = k / M, v = o.clone().addScaledVector(s, wide * f); r(v, gap(v.y) * (1 - f * .3)); const up = Math.min(1, Math.max(0, (v.y + .01) / .05)) * .6; pos.push(v.x + neck[0]!, v.y + neck[1]!, v.z + neck[2]!); uv.push(.5, f); j.push(bone[0], bone[1], 0, 0); w.push(up, 1 - up, 0, 0); if (i < N && k < M) { const c = i * (M + 1) + k; id.push(c, c + 1, c + M + 1, c + 1, c + M + 2, c + M + 1); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(j, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(w, 4)); g.setIndex(id); g.computeVertexNormals();
  const n = g.attributes.normal!; for (let i = 0; i < n.count; i++) if (n.getX(i) * (pos[i * 3]! - neck[0]!) + n.getZ(i) * (pos[i * 3 + 2]! - neck[2]!) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); return g;
}
const both = (path: readonly Spot[]): Spot[][] => [[...path], path.map(([a, y, w]) => [-a, y, w] as const)];
/** 옷마다의 띠. tint는 (밝게·어둡게) => 색 */
export const COLLAR = {
  jacket: (c: (k: number) => string): Band[] => [...both([[180, .026, .03], [120, .02, .03], [80, .004, .032], [52, -.022, .036], [40, -.055, .03]]).map((path) => ({ path, tint: c(.09), off: .009 })), ...both([[41, -.052, .012], [37, -.07, .058], [27, -.12, .052], [14, -.19, .03], [3, -.265, .002]]).map((path) => ({ path, tint: c(.09), off: .007 }))],
  denim: (c: (k: number) => string): Band[] => both([[180, .03, .034], [120, .024, .034], [80, .008, .038], [48, -.016, .046], [26, -.04, .05]]).map((path) => ({ path, tint: c(.1), off: .009 })),
  /** 오른쪽 깃 위로 왼쪽 깃이 덮이고, 안쪽에 흰 동정을 단다 */
  hanbok: (c: (k: number) => string): Band[] => { const L: Spot[] = [[180, .034, .034], [120, .03, .034], [80, .016, .034], [50, -.008, .035], [22, -.04, .036], [-6, -.075, .036], [-30, -.105, .034], [-44, -.125, .03]], R: Spot[] = [[-180, .034, .034], [-120, .03, .034], [-80, .016, .034], [-50, -.008, .035], [-22, -.04, .036], [4, -.072, .034]], thin = (p: Spot[]): Spot[] => p.map(([a, y]) => [a, y + .004, .013]); return [{ path: R, tint: c(0), off: .006 }, { path: thin(R), tint: '#ffffff', off: .0085 }, { path: L, tint: c(0), off: .01 }, { path: thin(L.slice(0, 6)), tint: '#ffffff', off: .0125 }]; },
};
