"""까까바톡: 새 계정은 초대 확인이 끝날 때까지 이용을 멈춰 둔다 (Synapse 모듈).

푸는 일은 talk-api/invite.php가 한다. 초대가 필요 없게 정해 두었으면 앱을 처음 열 때 바로 풀린다.
homeserver.yaml:
  modules:
    - module: kkb_gate.Gate
      config: { exempt: ["kkb-system-"] }
"""


class Gate:
    def __init__(self, config, api):
        self.api, self.exempt = api, tuple("@" + x for x in config["exempt"])
        api.register_account_validity_callbacks(on_user_registration=self.stop)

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
