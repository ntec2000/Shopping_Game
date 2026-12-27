"""까까바톡 문지기 (Synapse 모듈).

1. 새 계정은 초대 확인이 끝날 때까지 이용을 멈춰 둔다.

푸는 일은 talk-api/invite.php가 한다. 초대가 필요 없게 정해 두었으면 앱을 처음 열 때 바로 풀린다.
2. 콕 찌르기: 같은 방에 있는 사람만, 받지 않겠다고 한 사람에게는 못 보내고, 답이 없으면 한 시간에 한 번, 하루 100번까지.
homeserver.yaml:
  modules:
    - module: kkb_gate.Gate
      config: { exempt: ["kkb-system-"] }
"""

import time
from collections.abc import Mapping

from synapse.api.errors import Codes
from synapse.module_api import NOT_SPAM

POKE = "com.kkakkabatalk.nudge"
GAP, DAY, MANY = 3600, 86400, 100


class Gate:
    def __init__(self, config, api):
        self.api, self.exempt = api, tuple("@" + x for x in config["exempt"])
        api.register_account_validity_callbacks(on_user_registration=self.stop)
        api.register_spam_checker_callbacks(check_event_for_spam=self.poke)
        # shortcut: 메모리에만 둔다. Synapse를 다시 켜면 세던 것이 처음부터다. 작업자를 여러 개 띄우면 DB로 옮긴다
        self.last, self.count, self.now = {}, {}, time.time

    @staticmethod
    def parse_config(config):
        exempt = (config or {}).get("exempt", ["kkb-system-"])
        if not isinstance(exempt, list) or not all(isinstance(x, str) and x for x in exempt):
            raise ValueError("kkb_gate: exempt는 비어 있지 않은 글자의 목록이어야 합니다")
        return {"exempt": exempt}

    async def stop(self, user):
        if not user.startswith(self.exempt):
            # shortcut: 공개 모듈 API에 정지가 없어 안쪽 저장소를 쓴다(1.167에서 확인). Synapse를 올릴 때 다시 시험한다
            await self.api._store.set_user_suspended_status(user, True)

    async def poke(self, event):
        fresh = event.content.get("m.new_content")
        if isinstance(fresh, Mapping) and isinstance(fresh.get(POKE), Mapping):
            return Codes.FORBIDDEN  # 고친 글로 몰래 찌르기
        poke = event.content.get(POKE)
        if not isinstance(poke, Mapping):
            return NOT_SPAM
        me, to, now = event.sender, poke.get("to"), self.now()
        if event.type != "m.room.message" or not isinstance(to, str) or to == me or not self.api.is_mine(to):
            return Codes.FORBIDDEN
        seat = (await self.api.get_room_state(event.room_id, [("m.room.member", to)])).get(("m.room.member", to))
        if seat is None or seat.content.get("membership") not in ("join", "invite"):
            return Codes.FORBIDDEN
        data = self.api.account_data_manager
        wish = await data.get_global(to, POKE) or {}
        ignored = (await data.get_global(to, "m.ignored_user_list") or {}).get("ignored_users")
        off = wish.get("off")
        if wish.get("all") is True or (isinstance(off, (list, tuple)) and me in off) or (isinstance(ignored, Mapping) and me in ignored):
            return Codes.FORBIDDEN
        mine, back = self.last.get((me, to), 0), self.last.get((to, me), 0)
        since, n = self.count.get(me, (now, 0))
        if now - since >= DAY:
            since, n = now, 0
        if (now - mine < GAP and back <= mine) or n >= MANY:
            return Codes.LIMIT_EXCEEDED
        if len(self.last) > 50_000:
            self.last = {k: t for k, t in self.last.items() if now - t < GAP}
            self.count = {k: v for k, v in self.count.items() if now - v[0] < DAY}
        self.last[(me, to)], self.count[me] = now, (since, n + 1)
        return NOT_SPAM
