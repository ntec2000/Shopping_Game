/** 영상 꾸미기에서 고른 값. 이 기기에만 둔다 (그리는 일은 video-fx.ts) */
import { isAvatar, isScene, type AvatarId, type SceneId } from './avatar-art.ts';

export const BEAUTY = { '': '보정 안 함', soft: '자연스럽게', pretty: '예쁘게', young: '젊게' } as const;
export const TONES = { '': '원래 색', bright: '화사하게', warm: '따뜻하게', cool: '시원하게', film: '필름', mono: '흑백' } as const;
export const STICKERS = { '': '없음', '👑': '왕관', '🎀': '리본', '🌸': '꽃', '🕶️': '선글라스', '🎩': '모자', '💕': '하트' } as const;
export const EMOTES = ['❤️', '👍', '👏', '😂', '🎉', '😮'] as const;
type Beauty = keyof typeof BEAUTY; type Tone = keyof typeof TONES; type Sticker = keyof typeof STICKERS;
export interface VideoLook { who: 'me' | 'avatar'; beauty: Beauty; power: number; tone: Tone; bg: '' | 'blur' | SceneId; sticker: Sticker; text: string; avatar: AvatarId; scene: SceneId; follow: boolean }
export const PLAIN: VideoLook = { who: 'me', beauty: '', power: 60, tone: '', bg: '', sticker: '', text: '', avatar: 'rabbit', scene: 'sky', follow: false };

const has = <T extends object>(o: T, v: unknown): v is keyof T => typeof v === 'string' && Object.hasOwn(o, v);
export function readVideoLook(v: unknown): VideoLook {
  const x = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return { who: x.who === 'avatar' ? 'avatar' : 'me', beauty: has(BEAUTY, x.beauty) ? x.beauty : '', power: typeof x.power === 'number' && x.power >= 0 && x.power <= 100 ? Math.round(x.power) : 60, tone: has(TONES, x.tone) ? x.tone : '',
    bg: x.bg === 'blur' || isScene(x.bg) ? x.bg : '', sticker: has(STICKERS, x.sticker) ? x.sticker : '', text: typeof x.text === 'string' ? x.text.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').slice(0, 30) : '',
    avatar: isAvatar(x.avatar) ? x.avatar : 'rabbit', scene: isScene(x.scene) ? x.scene : 'sky', follow: x.follow === true };
}
/** 고른 것이 없으면 카메라 그대로 보낸다 */
export const isPlain = (l: VideoLook) => l.who === 'me' && !l.beauty && !l.tone && !l.bg && !l.sticker && !l.text;
/** 카메라를 켜야 하는가. 표정을 따라 하지 않는 캐릭터는 카메라를 아예 켜지 않는다 */
export const needsCamera = (l: VideoLook) => l.who === 'me' || l.follow;
export const needsFace = (l: VideoLook) => l.who === 'avatar' ? l.follow : !!l.beauty || !!l.sticker;

const KEY = 'kkb-video-look';
export function videoLook(): VideoLook { try { return readVideoLook(JSON.parse(localStorage.getItem(KEY) ?? 'null')); } catch { return { ...PLAIN }; } }
export function saveVideoLook(l: VideoLook) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* 이번에만 쓴다 */ } }

/** 보정 세기: 피부 결, 밝기, 눈, 턱, 입술, 볼, 눈 밑 */
export function strength(l: VideoLook): [skin: number, light: number, eye: number, jaw: number, lip: number, cheek: number, under: number] {
  const k = l.power / 100, t = { '': [0, 0, 0, 0, 0, 0, 0], soft: [.55, .12, .04, .02, .12, .08, .15], pretty: [.8, .2, .14, .08, .34, .26, .3], young: [.95, .24, .12, .06, .2, .2, .6] }[l.beauty];
  return t.map((x) => x * k) as ReturnType<typeof strength>;
}
/** 밝기, 대비, 색 진하기, 따뜻함 */
export const toneOf = (t: Tone): [number, number, number, number] => ({ '': [0, 1, 1, 0], bright: [.05, 1.04, 1.12, .01], warm: [.02, 1, 1.05, .05], cool: [.02, 1.02, .96, -.05], film: [.03, .9, .82, .03], mono: [0, 1.06, 0, 0] } as const)[t].slice() as [number, number, number, number];
