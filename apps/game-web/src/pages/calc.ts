/** 계산기 (#/calc) */
import { calcPad } from '../ui/calc-pad.ts';
import type { Page } from '../ui/shell.ts';
export const calcPage = (): Page => ({ el: calcPad().el, title: '계산기' });
