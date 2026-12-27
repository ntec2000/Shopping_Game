/** 굿즈 상품에 붙는 것: 상태, 판매자가 적은 근거, 신고 */
import { api } from '../api/index.ts';
import { h, raw, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { Product } from './product.ts';
import { btn } from './ui.ts';

/** 서버 ReportSanctions::GOODS_REASONS와 같다 */
export const GOODS_REASONS = [['fake', '가짜 같아요'], ['brand', '상표나 로고를 허락 없이 썼어요'], ['likeness', '연예인 사진을 허락 없이 썼어요'], ['unofficial', '직접 만든 비공식 상품을 공식처럼 팔아요'], ['scam', '사기 같아요']] as const;

function report(p: Product) {
  const m = openModal(h('div', { class: 'sheet' }, h('h2', {}, '상품 신고'), h('p', { class: 'muted' }, '서로 다른 회원 3명이 신고하면 먼저 숨기고 관리자가 확인해요. 판매자에게 신고한 사람을 알리지 않아요.'),
    h('div', { class: 'gd-why' }, ...GOODS_REASONS.map(([reason, label]) => btn(label, 'btn--ghost btn--block', async () => {
      const r = await api.raw<{ accepted: number }>('POST', '/v1/reports', { kind: 'goods', targetId: p.id, reason, detail: '' });
      m.close(); toast(r.accepted ? '신고했어요. 관리자가 확인해요.' : '이미 신고한 상품이에요.');
    })))), { label: '상품 신고' });
}

export const goodsNote = (p: Product) => h('section', { class: 'gd-note' }, h('div', { class: 'ml-h' }, h('h2', {}, '굿즈 정보'), btn('신고', 'btn--ghost btn--sm', () => report(p))),
  h('dl', { class: 'ml-law' }, h('dt', {}, '상태'), h('dd', {}, p.goods?.used ? '중고' : '새것'), ...(p.goods?.proof ? [h('dt', {}, '정품 근거'), h('dd', {}, raw(p.goods.proof))] : [])),
  h('p', { class: 'muted' }, p.goods?.proof ? '정품 근거는 판매자의 설명이며 까까바톡이 보증하지 않아요.' : '정품인지는 까까바톡이 보증하지 않아요. 사기 전에 판매자에게 물어보세요.'));
