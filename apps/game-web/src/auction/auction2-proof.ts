import type { Auction2Room } from '../api/types.ts';

export const auction2Hash = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

/** 공개 원문·시각 범위·약속값의 일치를 확인한다. */
export async function verifyCandy(r: Auction2Room): Promise<boolean> {
  const v = r.reveal;
  return (r.mode === 'candy' || r.mode === 'reverse') && r.status === 'ended' && !!v && Number.isSafeInteger(v.endMs)
    && v.endMs >= Date.parse(r.windowAt) && v.endMs < Date.parse(r.latestAt)
    && Date.parse(r.endsAt ?? '') === v.endMs && /^[a-f0-9]{64}$/.test(v.nonce)
    && await auction2Hash(`${r.id}:${v.endMs}:${v.nonce}`) === r.commitment;
}
