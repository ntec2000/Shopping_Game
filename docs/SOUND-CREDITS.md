# 게임 효과음 출처

게임 효과음은 두 가지를 겹쳐서 냅니다. 게임 뒤의 장단과 엔진 소리(`src/ui/sfx-beat.ts`)도 앱이 직접 만드는 소리라 음원 파일이 없습니다.

1. 앱이 직접 만드는 소리(`src/ui/sfx-game.ts`, 음원 파일 없음).
2. 녹음한 효과음 30개(`apps/game-web/public/sfx/*.mp3`, 모두 142KB). 만든 사람은 Kenney(https://kenney.nl), 라이선스는 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)입니다. 상업적으로 써도 되고 출처 표시 의무는 없지만, 앱의 '그림·음악 출처'에도 적었습니다.

2026-12-30에 npm 패키지 `game-sound-effects@0.2.6`(코드 MIT, 앞뒤 빈 소리를 자르고 크기를 맞춘 것)에서 받았습니다. 이 패키지의 opengameart, freesound 폴더는 쓰지 않았고 아래 Kenney 폴더만 썼습니다.

| 우리 파일 | 원본 |
|---|---|
| punch1, punch2 | impact-sounds/impactPunch_heavy_000, 002 |
| boom1, boom2 | sci-fi-sounds/explosionCrunch_000, lowFrequency_explosion_000 |
| wood1, wood2 | impact-sounds/impactWood_heavy_000, 001 |
| metal1, metal2 | impact-sounds/impactMetal_heavy_001, 003 |
| glass1, glass2 | impact-sounds/impactGlass_heavy_000, 002 |
| plank1, plank2 | impact-sounds/impactPlank_medium_000, 002 |
| bell, soft | impact-sounds/impactBell_heavy_001, impactSoft_heavy_000 |
| step1, step2 | impact-sounds/footstep_concrete_000, 001 |
| card1, card2, slide1, slide2 | casino-audio/card-place-1, 2, card-slide-1, 4 |
| dice1, dice2 | casino-audio/dice-throw-2, 3 |
| chip1, chip2, chips | casino-audio/chips-stack-1, chip-lay-1, chips-handle-4 |
| coins | rpg-audio/handleCoins2 |
| laser1, laser2 | sci-fi-sounds/laserSmall_000, laserRetro_001 |
| jump, power | digital-audio/phaseJump1, powerUp7 |

## 공개 게임(og…)의 소리

- 게임마다 원작의 소리를 그대로 쓰고, 작게 만든 게임은 `scripts/open-games/shim.js`가 들릴 만큼 키우고 너무 큰 소리는 누릅니다.
- 원작에 소리가 없는 7종은 `games.json`의 `cue`에 적은 때(점수, 목숨, 끝 화면)에 앱이 위 효과음을 냅니다.
- 소리 부분만 고쳤을 때: `node scripts/open-games/sound.mjs && node scripts/open-games/list.mjs`
