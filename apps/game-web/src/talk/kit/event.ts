/** 채팅 부품이 쓰는 Matrix 이벤트 모양 (matrix-js-sdk의 MatrixEvent에서 꺼내 넘긴다) */
export interface TEvent {
  event_id: string; sender: string; type: string; origin_server_ts: number;
  content: Record<string, unknown>;
  /** 지워진(redact) 이벤트 */
  redacted?: boolean;
}

export interface RelatesTo { rel_type?: string; event_id?: string; key?: string }
export const relOf = (e: TEvent): RelatesTo => (e.content['m.relates_to'] ?? {}) as RelatesTo;
export const bodyOf = (e: TEvent): string => typeof e.content.body === 'string' ? e.content.body : '';
