# 무료·공개 게임과 그림: 출처·라이선스 표

2026-12-18 확인. 상업적으로 쓸 수 있는 것만 앱에 넣었습니다. 라이선스는 각 저장소·파일을 직접 열어 확인했습니다.

## 앱에 넣은 것

| 무엇 | 어디에 | 원작·출처 | 라이선스 | 상업 사용 | 비고 |
|---|---|---|---|---|---|
| Phaser 4.3.0 (2D 엔진) | `apps/game-web/src/games/mini/engine.ts` | phaserjs/phaser | MIT | 가능 | 포인트 미니게임 5종. 캔버스 부품만 골라 쓰고, 미니게임을 열 때만 내려받음. 허락 글: `public/licenses/phaser-MIT.txt` |
| 종이학 편대·골목 식당·너구리 도둑 잡기 | `src/games/arc/`, 그림 `public/arcade/` | 직접 제작. 그림은 Microsoft Fluent Emoji 3D | 우리 코드, 그림 MIT | 가능 | 게임을 열 때만 받음. 참고한 저장소의 확인 결과는 `게임_장르_설계.md` |
| 방파제 낚시 대회·한 그릇 라면집·지도 탐험 퀴즈 | `src/games/arc/`, 문제·지도 `public/quizpack/` | 직접 제작. 땅 모양은 Natural Earth, 도시 좌표는 Wikidata, 손님 얼굴은 Fluent Emoji 3D | 우리 코드, 지도 공용(퍼블릭 도메인), 좌표 CC0, 그림 MIT | 가능 | 게임을 열 때만 받음. 참고한 저장소의 확인 결과는 `게임_장르_설계_2.md` |
| three.js 0.187 (3D 엔진) | `apps/game-web` 의존성 | mrdoob/three.js | MIT | 가능 | 3D 게임을 열 때만 내려받음(첫 화면 묶음에 안 들어감) |
| cannon-es 0.20 (볼링 물리) | `apps/game-web` 의존성, `src/games/3d/bowl-sim.ts` | pmndrs/cannon-es | MIT | 가능 | 볼링을 열 때만 받음. 원문 `public/licenses/cannon-es.txt` |
| 3D 자동차·건물·나무·아치·깃발 | `src/games/3d/models/*.glb` | KenneyNL/Starter-Kit-Racing·City-Builder·3D-Platformer | 모델 CC0 1.0 | 가능 | 묶는 도구 `scripts/games3d/pack.py`. 출처 `public/licenses/kenney-3d.txt` |
| 트럼프 카드 56장 | `public/cards/` | Adrian Kennard 카드 (npm `@letele/playing-cards`) | CC0 1.0 | 가능 | 블랙잭·바카라·비디오 포커·하이로우·홀덤·솔리테어·프리셀 |
| 화투 48장 | `public/hwatu/` | 위키미디어 공용 Hwatu SVG (Louie Mantia Jr., Spenĉjo) | CC BY-SA 4.0 | 가능 (출처 표시) | 맞고, 고스톱, 코이코이. 게임 화면 아래에 출처 표시. 그림을 고치면 같은 라이선스 |
| 3D 미로 굴리기 | `src/games/3d/maze.ts` | Astray (wwwtyro) 놀이 방식 참고 | 원작 Unlicense(공공 도메인) | 가능 | 코드는 새로 작성(원작 Box2D·그림 안 씀) |
| 2048 | `src/games/world.ts` | Gabriele Cirulli 2048 규칙 참고 | 원작 MIT | 가능 | 코드는 새로 작성 |
| 네온 레이싱·볼링·다트·미니 골프 | `src/games/3d/` | 직접 제작 | 우리 코드 | 가능 | 볼링·다트는 기본 도형과 캔버스 무늬, 레이싱·골프는 위 Kenney 모델 |
| 3D 그림 145개 (메뉴·게임·퀴즈·운세·홈 아이콘) | `apps/game-web/public/3d/` | Microsoft Fluent Emoji 3D (microsoft/fluentui-emoji) | MIT | 가능 | 128px WebP로 줄임. 저작권 표시 `public/3d/LICENSE.txt`, 받기 스크립트 `apps/game-web/scripts/emoji3d.py` |
| 솔리테어·프리셀·요트 주사위·해전·네모 로직 | `src/games/world.ts` | 전통·공공 규칙, 직접 제작 | 우리 코드 | 가능 | 다른 회사 상표 이름(Yahtzee·Battleship 등)은 쓰지 않음 |
| 카드 대전 (부하·마법 그림, 움직임) | `public/duel/`, 규칙·화면은 `src/games/duel/` | [OpenDuelyst](https://github.com/open-duelyst/duelyst) (Counterplay Games) | **CC0 1.0** | 가능 | 그림 40종과 아이콘 12개만 받아 줄여 씀(`scripts/duel/art.py`). 규칙·카드 이름·코드는 우리가 새로 만듦. 원작 이름은 출처에만 적고, 다른 회사 캐릭터(Penny Arcade)는 뺌 |

## 넣지 않은 것과 이유

| 후보 | 확인한 내용 | 결정 |
|---|---|---|
| HexGL | README는 "MIT"라고 하지만, 게임 핵심 파일(HexGL.js·Gameplay.js·ShipControls.js·트랙 등 9개)마다 **CC BY-NC 3.0(비상업)** 표시가 남아 있음. 소리 일부는 CC BY 3.0 | **제외.** 같은 장르의 "네온 레이싱"을 새로 만듦 |
| BrowserQuest | 코드 MPL 2.0, 그림 CC BY-SA 3.0 → 상업 가능. 하지만 여러 명이 함께하는 Node.js 서버가 필요 | **보류.** 톡 서버 PC에 Node 서버를 둘 수 있을 때 다시 검토 |
| Godot 데모 게임 | 저장소 MIT. 웹으로 내보내면 게임마다 20~40MB, Godot 편집기·내보내기 도구 필요 | **보류.** 휴대폰 용량·속도 때문에 이번엔 three.js로 직접 만듦 |
| PlayCanvas·Babylon.js 예제 | 엔진은 MIT·Apache-2.0. 엔진이 하나 더 늘어나 용량이 커짐 | **보류.** three.js 하나로 통일. 크기 비교는 `3D_게임_엔진_검토.md` |
| Quaternius 3D 그림 (CC0) | 라이선스는 상업 가능. 이 작업 환경에서 사이트 접속이 막혀 받지 못함 | 보류. Kenney 모델로 충분 |
| Vector Playing Cards (Byron Knoll, 공공 도메인)·Kenney 카드 | 라이선스는 문제없음 | 같은 품질의 CC0 카드(Adrian Kennard)를 대신 씀 |
| SVG-cards (David Bellot) | LGPL 2.1 — 그림에 적용하기 애매함 | 제외 (CC0 카드로 충분) |
| cardsJS·deck-of-cards | 코드 MIT. cardsJS 안의 카드 그림은 Chris Aguilar 카드(LGPL 3.0) | 제외. 카드 움직임은 우리 CSS로 처리 |
| Godot Card Game Framework | AGPL 3.0 | 제외 (앱 코드 전체 공개 의무) |
| Nexus TCG·TCGEngine·The Deck | 코드 MIT. 각각 Phaser, Node·MySQL, Flutter가 필요 | 제외. 규칙을 표(JSON)로 적는 생각만 참고하고 새 부품 없이 만듦 |
| Colyseus 카드 예제 | 코드 MIT. 실시간 대전용 Node.js 서버가 필요 | **보류.** 사람끼리 하는 대전을 만들 때 다시 검토 |
| Poki·CrazyGames·GameDistribution·GamePix | 약관상 그대로 넣기 불가, 광고 붙음, 포인트 연결은 따로 허락 필요 | 제외 |
| Mistplay·Freecash·Swagbucks | 다른 회사 앱 설치형 | 제외 |
| Hextris 등 GPL 게임 | GPL 3.0은 우리 앱 코드 전체 공개 의무가 생길 수 있음 | 제외 |

## 지켜야 할 것
- 화투 그림(CC BY-SA 4.0): 맞고 화면 아래 출처 문구와 `public/hwatu/LICENSE.txt`를 지우지 않습니다. 그림을 고쳐 쓰면 고친 그림도 CC BY-SA 4.0으로 둡니다.
- 새 게임·그림을 넣을 때는 이 표에 한 줄 추가하고, 코드·그림·소리 라이선스를 따로 확인합니다(HexGL처럼 README와 파일 표시가 다를 수 있음).
- 라운지 게임은 포인트·할인권과 연결하지 않습니다(기록만 기기에 저장). 카지노식은 재미 칩만.

## 공개 게임 묶음 (12-23부터)

그래픽 좋은 공개 게임은 `public/open-games/<id>.html` 한 파일씩입니다. 출처 표는 [OPEN-GAMES-LIST.md](OPEN-GAMES-LIST.md), 라이선스 전문은 `<id>.txt`.

- **안전**: 남이 만든 코드라 `sandbox="allow-scripts"` iframe에서만 돌립니다(`allow-same-origin`은 절대 넣지 않습니다). 앱의 저장소와 로그인에 닿지 못하고, 파일 안의 CSP가 바깥 연결을 모두 막습니다. 게임이 보내는 기록은 글자 값만 200KB까지 받습니다(`src/games/open-save.ts`).
- **더하는 법**: `scripts/open-games/games.json`에 한 줄 → `node scripts/open-games/pack.mjs <저장소를 받은 폴더> <id>` → 목록 그림 `<id>.webp` → `node scripts/open-games/list.mjs` → `node --test test/open-games.test.ts`. 게임이 가진 빌드 설정과 설치 스크립트는 실행하지 않습니다.
- **빼는 기준**: 상업 사용이 안 되는 라이선스나 출처 모르는 자료, 유명 게임의 이름·캐릭터, 광고·방문 추적, 돈이나 칩을 거는 모양.
- **포인트**: 1분 넘게 놀고 닫으면 `earn('game', undefined, id)`를 한 번 부릅니다. 받는 점수와 한도는 서버가 정합니다.
- **배포**: 폴더가 커서 앱 묶음과 따로 올리는 것을 권합니다. 파일 주소에 내용 번호(`?v=`)가 붙어, 바뀐 게임만 새로 받습니다.

## 공개 게임 폴더(open-games) 보호 규칙 — 서버를 옮겨도 꼭 함께 (2026-12-23)
- `web/open-games/` 안의 게임은 바깥에서 온 코드예요. 앱 안에서는 sandbox 칸(allow-scripts만, 같은 출처 아님)에서 돌아서 로그인 정보에 닿지 못해요.
- 그런데 게임 주소를 브라우저에서 바로 열면 앱과 같은 사이트로 열려요. 그래서 `open-games/.htaccess`로 이 폴더의 응답을 바로 열어도 다른 출처로 다뤄지게 해야 해요(아래 .htaccess). 이 파일은 설치할 때 서버 쪽에서 넣고, 앱 묶음에는 들어 있지 않아요.
- 새 서버(카페24 등)로 옮길 때 이 규칙이 빠지면 게임 코드가 톡 로그인 저장소에 닿을 수 있어요. Apache가 아니면 같은 머리글을 웹 서버 설정에 넣어 주세요.
- 게임 파일을 바꿀 때는 `apps/game-web/src/games/open-list.ts`도 함께 새로 만들어요(판 번호 ?v=가 맞아야 해요). 서비스 워커는 이 폴더의 html을 미리 받지 않아요.

### open-games/.htaccess 내용 (서버 쪽에서 넣음, 앱 묶음에는 없음)
```apache
<IfModule mod_headers.c>
<FilesMatch "\.html$">
Header always set Content-Security-Policy "sandbox allow-scripts; frame-ancestors 'self'"
Header set Cache-Control "no-cache"
</FilesMatch>
</IfModule>
AddCharset utf-8 .txt
```
- 로그인 쿠키를 `SameSite=None`으로 만들면 이 보호를 지나갈 수 있으니 만들지 않아요.
- mod_headers가 꺼진 서버에서는 이 규칙이 조용히 빠져요. 옮긴 뒤 `curl -I https://주소/open-games/아무게임.html`로 `Content-Security-Policy: sandbox allow-scripts…` 머리글이 실제로 오는지 꼭 확인해요.

## 화투 공개 저장소 확인 (12-25)

규칙과 컴퓨터 상대는 모두 직접 만들었고, 아래 저장소의 코드와 그림은 하나도 넣지 않았습니다.

| 저장소 | 라이선스 | 쓴 곳 |
|---|---|---|
| itsent-lab/hwatu | MIT (그림은 따로) | 전적에 무엇을 셀지 참고. 그림은 우리가 이미 쓰는 위키미디어 Hwatu와 같은 원작 |
| reidlindsay/gostop | MIT | 고스톱 차례 진행 참고 |
| fudapop/hanafuda-js | MIT | 코이코이 차례 진행 참고 |
| guansanghai/KoiKoi-AI | MIT | 안 씀. 학습 모델이라 휴대폰에 무거움 |
| cocoburger/hwatu | 확인하지 않음 | 안 씀 |
| domin200/Fioretro | README는 MIT, package.json은 ISC, 라이선스 파일 없음 | 안 씀 |
| nightsky30/koikoi | GPL-2.0 | 안 씀. 섞으면 우리 코드도 공개해야 함 |

화투는 재미로만 합니다. 활동 포인트, 할인권, 돈과 연결하지 않습니다.
## 전략 보드게임 5종 (12-25)

사용자가 준 공개 프로젝트 목록을 보고 다섯 갈래에서 하나씩 **직접 만들었습니다.** 다른 저장소의 코드, 그림, 카드 문구, 판 모양은 하나도 넣지 않았습니다. 판과 말은 우리 SVG이고, 유명 게임의 이름도 쓰지 않습니다.

| 갈래 | 게임 | 폴더 |
|---|---|---|
| 전략 | 영토 넓히기 | `src/games/strat/land.ts` |
| 유로(경제) | 시장 골목 | `market.ts` |
| 워게임 | 고지 점령 | `war.ts` |
| 비대칭 정보 | 그림자 추적 | `shadow.ts` |
| 자원 교역 | 섬 개척 | `isle.ts` |

라이선스는 12-25에 각 저장소의 LICENSE 파일을 열어 확인했습니다.

| 후보 | 라이선스 | 결정 |
|---|---|---|
| boardgame.io | MIT | 코드는 넣지 않음. 여럿이 두려면 Node 서버가 필요한데 우리 서버는 PHP다. 상태를 순수한 값으로 두고 상대에게 숨길 것을 가리는 생각(`hide`)만 따름 |
| Viral-Doshi/catan | MIT | 살펴볼 후보였지만 코드를 넣지 않음. React와 Socket.io 서버에 묶여 있음 |
| VASSAL | LGPL-2.1 | 자바 데스크톱 프로그램이라 넣지 않음 |
| Ludii | CC BY-NC-ND 4.0 | 제외. 상업 사용과 고치기가 안 됨 |
| lila, FreeBoardGames.org, imperial | AGPL-3.0 | 제외. 서버 소스 공개 의무 |
| TripleA, Rails 18xx, catanatron | GPL | 제외. 앱 코드 공개 의무가 생길 수 있음 |
| 18xx (tobymao) | 틀은 MIT, 게임마다 작가·출판사 허가 | 제외 |
| JSettlers2 | 파일을 열지 못해 확인하지 못함 | 쓰지 않음 |
