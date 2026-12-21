# 라이브 계약 2220

`POST /talk-api/live.php` (톡 로그인 토큰, Origin 확인, 다른 talk-api와 같은 방식. 이 파일은 코덱스가 씁니다)

| action | 누가 | 하는 일 |
|---|---|---|
| `info` | 회원 | `{"on":true,"max":50}` |
| `start` `{room,kind,wait}` | 방에 들어와 있는 사람. `seminar`와 `broadcast`는 방 권한 50 이상 | 라이브를 만들고 `{live}`를 줌. 방마다 하나 |
| `join` `{live}` | 그 방에 들어와 있는 사람 | `{url,token,role,waiting}` |
| `end`, `lock`, `kick`, `mute`, `admit`, `role`, `share` | 진행자 | 아래 권한 |
| `list` | 진행자 | 대기실과 들어온 사람 |

- `kind`: `meeting`(모두 말함), `seminar`(발표자만 말함), `broadcast`(방송). 진행자는 연 사람과 방 권한 50 이상. 모든 권한은 **서버가 방 상태를 읽어** 확인하고, 앱이 보낸 역할은 믿지 않음.
- 입장권은 10분짜리. 보는 사람은 `canPublish:false`, `canPublishData:false`. 말하는 사람은 `canPublishSources`로 카메라, 마이크, 화면 공유를 따로 줌. 화면 공유는 진행자가 허락한 사람만. 손들기는 `canUpdateOwnMetadata`.
- 방에서 나갔거나 내보낸 사람은 다시 들어올 수 없음. 내보내면 그 자리에서 끊기고 입장권도 못 쓰게 함.
- `mute`는 끄기만. 켜기는 본인만.
- 비밀 대화방에서는 만들지 않음(서버가 영상을 나눠 주므로 끝에서 끝까지 잠그지 못함).
- 시험: 남의 방, 나간 사람, 역할을 속인 요청, 진행자가 아닌 사람의 내보내기, 끝난 라이브 입장, 동시에 두 개 열기.

채팅은 원래 톡방을 그대로 씁니다. 녹화는 진행자 기기에서 하고, 시작할 때 모두에게 알립니다. 서버 녹화, 유튜브로 동시에 내보내기, 바깥 방송 앱에서 받기는 프로그램이 더 필요해 나중 단계입니다.

### 3. 라이브 경매 (`features.liveauction` 기본 0, 계약은 `docs/API-LIVE.md`)

- `POST /v1/live-auctions` `{title,image,startPrice,step,seconds}`: 승인된 가게 주인만. 30초~10분. 응답에 짐작할 수 없는 `key`. 앱이 이 값을 방송하는 톡방에만 알림.
- `GET /v1/live-auctions/{id}?key=` → `{state,price,next,endsAt,serverNow,bidders,last:[{nick,price,at}],mine}`. 1초마다 물어도 가볍게.
- `POST /v1/live-auctions/{id}/bids` `{key,price}`: 행을 잠그고 판정. `price`는 지금 값 + 단위 이상. 자기 물건 입찰 금지, 이미 1등이면 거절, 끝난 뒤 거절. 끝나기 10초 안에 들어오면 10초 늘림(열 번까지).
- `POST …/close`, `…/cancel`(입찰이 없을 때만). 시간이 지나면 다음 읽기에서 저절로 끝냄.
- 낙찰되면 그 가게의 주문을 '결제 대기'로 만듦. 결제는 결제 회사 계약 전까지 만나서 함.
- **입찰에 포인트나 돈을 받지 않음.** 유료 입찰권과 한 번에 1원씩 오르는 방식은 만들지 않음. 닉네임은 가운데를 가림.
- 시험: 같은 순간 두 입찰, 같은 요청 두 번, 마감 직전 연장, 남의 key, 내 물건 입찰.


관리 동작은 live, 대상이 필요하면 user, lock과 share는 enabled(boolean), role은 speaker 또는 viewer를 받는다. 대기 중에는 token이 빈 문자열이다. list는 waiting과 participants 배열을 반환한다.
경매 변경은 기존 로그인과 Idempotency-Key가 필요하다. 만들면 id와 key를 반환한다. close와 cancel도 본문에 key가 필요하다. mine은 현재 선두 여부다. state는 open, closed, canceled이며 시간은 밀리초다.
