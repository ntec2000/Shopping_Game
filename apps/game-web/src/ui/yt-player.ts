/**
 * 유튜브 공식 플레이어(iframe). 영상을 받거나 저장하지 않고, 플레이어 위에 아무것도 올리지 않는다.
 * 바깥 스크립트를 앱에 넣지 않으려고 공식 iframe이 주고받는 알림(postMessage)만 쓴다. 알림이 안 오는 기기에서는 화면의 '다음 곡' 단추로 넘긴다.
 */
import { h } from './dom.ts';
import { outsideGate, outsideOk } from './outside.ts';

const HOST = 'https://www.youtube-nocookie.com';
export type YtEvent = { kind: 'end' | 'play' | 'pause' } | { kind: 'error'; code: number } | { kind: 'list'; ids: string[] };
/** 유튜브가 알려 주는 까닭을 쉬운 말로 */
export const ytWhy = (code: number) => code === 101 || code === 150 ? '영상 주인이 다른 앱에서 트는 것을 막아 둔 영상이에요.' : code === 100 ? '지워졌거나 비공개인 영상이에요.' : code === 153 ? '유튜브가 이 앱의 주소를 확인하지 못했어요. 앱을 새로 고쳐 주세요.' : code === 2 ? '영상 주소가 맞지 않아요.' : '이 기기에서 틀 수 없는 영상이에요.';

export function ytPlayer(on: (e: YtEvent) => void) {
  const el = h('div', { class: 'yt' }); let frame: HTMLIFrameElement | null = null, said = false, at = 0, atWhen = 0, playing = false, hello = 0, heard = false, listing = false, was = -2, rate = 1, loud = 100;
  const say = (func: string, args: unknown[] = []) => frame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args, id: 1, channel: 'widget' }), HOST);
  const got = (m: MessageEvent) => {
    if (m.origin !== HOST || !frame || m.source !== frame.contentWindow || typeof m.data !== 'string') return;
    let d: { event?: string; info?: unknown }; try { d = JSON.parse(m.data) as typeof d; } catch { return; }
    if (!heard) { heard = true; clearInterval(hello); for (const e of ['onStateChange', 'onError']) say('addEventListener', [e]); }
    if (d.event === 'onError') { playing = false; on({ kind: 'error', code: Number(d.info) }); }
    else if (d.event === 'onStateChange') state(Number(d.info));
    else if ((d.event === 'infoDelivery' || d.event === 'initialDelivery') && d.info && typeof d.info === 'object') { const { currentTime: t, playlist: l, playerState: ps } = d.info as { currentTime?: unknown; playlist?: unknown; playerState?: unknown }; if (typeof ps === 'number') state(ps); if (typeof t === 'number') { at = t; atWhen = performance.now(); } if (listing && Array.isArray(l) && l.length) { listing = false; on({ kind: 'list', ids: l.filter((x): x is string => typeof x === 'string') }); } }
  };
  /** 같은 상태가 두 길(onStateChange, infoDelivery)로 올 수 있어 바뀔 때만 알린다 */
  const state = (s: number) => { if (s === was) return; was = s; if (s === 1) { playing = true; atWhen = performance.now(); if (rate !== 1) say('setPlaybackRate', [rate]); if (loud !== 100) say('setVolume', [loud]); /* 새 영상은 처음 값으로 돌아간다 */ on({ kind: 'play' }); } else if (s === 2) { at = time(); playing = false; on({ kind: 'pause' }); } else if (s === 0) { playing = false; on({ kind: 'end' }); } else if (s === 3) { at = time(); playing = false; } };
  /** 지금 자리(초). 알림 사이는 시계로 잇는다 */
  const time = () => at + (playing ? (performance.now() - atWhen) / 1000 * rate : 0);
  function open(path: string, title: string, auto: boolean) {
    clearInterval(hello); heard = false;
    if (!said && !outsideOk()) { el.replaceChildren(outsideGate(() => { said = true; open(path, title, auto); return frame!; })); return; } // 한 번 허락하면 이 화면에서는 다음 곡부터 묻지 않는다
    frame = h('iframe', { title, src: `${HOST}/embed/${path}${new URLSearchParams({ enablejsapi: '1', origin: location.origin, ...(auto ? { autoplay: '1' } : {}), playsinline: '1', rel: '0' })}`, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin' }) as HTMLIFrameElement;
    frame.addEventListener('load', () => { let n = 0; hello = window.setInterval(() => { if (++n > 40) clearInterval(hello); frame?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), HOST); }, 250); });
    el.replaceChildren(frame);
  }
  addEventListener('message', got);
  return {
    el, time,
    /** 빠르기: 유튜브가 모든 영상에 주는 세 가지만 쓴다 */
    speed(r: number) { at = time(); atWhen = performance.now(); rate = r; say('setPlaybackRate', [r]); },
    /** 소리 0~100. 아이폰은 기기 단추로만 바뀐다 */
    volume(v: number) { loud = v; say('setVolume', [v]); },
    /** 화면에 보이는 플레이어에 공식 재생목록을 올려 두고(틀지는 않는다) 담긴 영상 번호를 받는다 */
    list(id: string, title: string) { this.clear(); listing = true; open(`videoseries?${new URLSearchParams({ list: id })}&`, title, false); },
    load(id: string, title: string) {
      at = 0; playing = false; listing = false; was = -2;
      if (frame && heard) { frame.title = title; say('loadVideoById', [id]); return; }
      open(`${id}?`, title, true);
    },
    clear() { clearInterval(hello); listing = false; frame = null; heard = false; playing = false; el.replaceChildren(); },
    dispose() { this.clear(); removeEventListener('message', got); },
  };
}
