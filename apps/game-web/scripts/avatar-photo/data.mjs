// 눈·코·입 자리와 얼굴 비율을 src/talk/face-mix-data.ts에 적는다. 쓰기: node scripts/avatar-photo/data.mjs WORK
// cut.py에 시작 번호를 줬으면 그 번호부터만 바꾸거나 뒤에 더하고 옛 줄은 그대로 둔다
import { readFileSync, writeFileSync } from 'node:fs';
import { shapeOf } from '../../src/talk/app/look-alike.ts';
import * as old from '../../src/talk/face-mix-data.ts';
const work = process.argv[2];
const {F,HAIR_AT:at}=JSON.parse(readFileSync(`${work}/faces.json`)),part=F.w[0]?.n!==1,HAIR_AT=part?old.HAIR_AT:at,LM=JSON.parse(readFileSync(`${work}/marks.json`));
const fmt=o=>'{ '+Object.entries(o).map(([k,v])=>`${k}: ${Array.isArray(v)?'['+v.join(', ')+']':typeof v==='object'?fmt(v):v}`).join(', ')+' }';
const rows=k=>{const all=part?[...old.FACES[k]]:[];for(const {n,...f} of F[k])all[n-1]={...f,shape:shapeOf(LM[k+n])};if(Object.keys(all).length!==all.length)throw new Error(`${k}: 빠진 번호가 있다`);return all.map(f=>'    '+fmt(f)+',').join('\n');};
writeFileSync(new URL('../../src/talk/face-mix-data.ts', import.meta.url), `/** 몽타주 그림(public/avatar-mix)마다 눈·눈썹·코·입이 있는 자리와 얼굴 비율. scripts/avatar-photo/data.mjs가 만든 값이니 손으로 고치지 않는다 */
import type { Ratio } from './app/look-alike.ts';
/** 가운데 가로, 가운데 세로, 너비의 반, 높이의 반 */
export type Box = readonly [number, number, number, number];
export type Part = 'eyeR' | 'eyeL' | 'browR' | 'browL' | 'nose' | 'mouth';
export interface Face extends Record<Part, Box> { mid: number; chin: number; half: number; top: number; brow: number; /** 눈꺼풀 선: 바깥에서 안쪽으로 9점(가로, 세로) */ upR: readonly number[]; upL: readonly number[]; lowR: readonly number[]; lowL: readonly number[]; shape: Record<Ratio, number> }
/** 그림의 가로와 세로 */
export const SIZE = 720;
export const FACES: Record<'w' | 'm', readonly Face[]> = {\n  w: [\n${rows('w')}\n  ],\n  m: [\n${rows('m')}\n  ],\n};
/** 머리와 모자 그림을 만든 얼굴의 이마 끝과 눈썹 높이 */
export const HAIR_AT = ${fmt(HAIR_AT)};
`);
