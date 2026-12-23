/** 영상 꾸미기에서 고른 값. 이 기기에만 둔다 (그리는 일은 video-fx.ts) */
import { myBeauty, NONE, PRESETS, scaleBeauty, type Beauty as Values } from '../ui/beauty.ts';
import type { Tone as Grade } from '../ui/beauty-gl.ts';
import { isAvatar, isScene, type AvatarId, type SceneId } from './avatar-art.ts';

export const BEAUTY = { '': '보정 안 함', soft: '자연스럽게', young: '젊게', pretty: '예쁘게', fresh: '환하게', mine: '내 값' } as const;
export const TONES = { '': '원래 색', bright: '화사하게', warm: '따뜻하게', cool: '시원하게', rosy: '장밋빛', film: '필름', movie: '영화', mono: '흑백' } as const;
export const STICKERS = { '': '없음', '👑': '왕관', '🎀': '리본', '🌸': '꽃', '🕶️': '선글라스', '🎩': '모자', '💕': '하트' } as const;
export const EMOTES = ['❤️', '👍', '👏', '😂', '🎉', '😮'] as const;
type Beauty = keyof typeof BEAUTY; type Tone = keyof typeof TONES; type Sticker = keyof typeof STICKERS;
export interface VideoLook { who: 'me' | 'avatar' | 'own'; beauty: Beauty; power: number; tone: Tone; bg: '' | 'blur' | SceneId; sticker: Sticker; text: string; avatar: AvatarId; scene: SceneId; follow: boolean }
export const PLAIN: VideoLook = { who: 'me', beauty: '', power: 60, tone: '', bg: '', sticker: '', text: '', avatar: 'rabbit', scene: 'sky', follow: false };

const has = <T extends object>(o: T, v: unknown): v is keyof T => typeof v === 'string' && Object.hasOwn(o, v);
export function readVideoLook(v: unknown): VideoLook {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { who: x.who === 'avatar' || x.who === 'own' ? x.who : 'me', beauty: has(BEAUTY, x.beauty) ? x.beauty : '', power: typeof x.power === 'number' && x.power >= 0 && x.power <= 100 ? Math.round(x.power) : 60, tone: has(TONES, x.tone) ? x.tone : '',
    bg: x.bg === 'blur' || isScene(x.bg) ? x.bg : '', sticker: has(STICKERS, x.sticker) ? x.sticker : '', text: typeof x.text === 'string' ? x.text.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, 30) : '',
    avatar: isAvatar(x.avatar) ? x.avatar : 'rabbit', scene: isScene(x.scene) ? x.scene : 'sky', follow: x.follow === true };
}
/** 고른 것이 없으면 카메라 그대로 보낸다 */
export const isPlain = (l: VideoLook) => l.who === 'me' && !l.beauty && !l.tone && !l.bg && !l.sticker && !l.text;
/** 카메라를 켜야 하는가. 표정을 따라 하지 않는 캐릭터는 카메라를 아예 켜지 않는다 */
export const needsCamera = (l: VideoLook) => l.who === 'me' || l.follow;
export const needsFace = (l: VideoLook) => l.who !== 'me' ? l.follow : !!l.beauty || !!l.sticker;

const KEY = 'kkb-video-look';
export function videoLook(): VideoLook { try { return readVideoLook(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return { ...PLAIN }; } }
export function saveVideoLook(l: VideoLook) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* 이번에만 쓴다 */ } }

/** 고른 종류와 세기로 정한 보정 값. '내 값'은 사진 보정에서 저장한 값을 함께 쓴다 */
export const strength = (l: VideoLook): Values => l.beauty === '' ? NONE : l.beauty === 'mine' ? myBeauty() ?? PRESETS.soft[1] : scaleBeauty(PRESETS[l.beauty][1], l.power / 100);
/** 밝기, 대비, 색 진하기, 따뜻함, [어두운 곳과 밝은 곳에 더하는 색] */
export const toneOf = (t: Tone): Grade => ({ '': [0, 1, 1, 0], bright: [.05, 1.04, 1.12, .01], warm: [.02, 1, 1.05, .05], cool: [.02, 1.02, .96, -.05], rosy: [.03, .98, 1.02, .01, [.03, 0, .02, .03, -.01, .01]], film: [.03, .9, .82, .03, [.02, .02, .05, .03, .02, -.03]], movie: [0, 1.08, .92, 0, [-.02, .02, .05, .05, .02, -.04]], mono: [0, 1.06, 0, 0] } as const satisfies Record<Tone, Grade>)[t];
