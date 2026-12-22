from synapse.api.room_versions import RoomVersions
from synapse.api.errors import AuthError
from synapse.events import make_event_from_dict
from synapse.event_auth import check_state_dependent_auth_rules
from synapse.config.room_directory import RoomDirectoryConfig

room = "!public:example.test"
owner, guest = "@host:example.test", "@guest:example.test"
cfg = RoomDirectoryConfig(None)
cfg.read_config({})
assert not cfg.is_publishing_room_allowed(owner, room, [])
cfg.read_config({'room_list_publication_rules':[{'action':'allow'}]})
assert cfg.is_publishing_room_allowed(owner, room, [])
state = {}
def event(t, key, content, sender=owner):
    return make_event_from_dict(dict(type=t, sender=sender, room_id=room,
        content=content, state_key=key, origin_server_ts=1, depth=1,
        auth_events=[], prev_events=[], hashes={}, signatures={}), RoomVersions.V10)

def seed(t, key, data):
    state[t,key] = event(t,key,data)
seed("m.room.create","",dict(creator=owner,room_version="10"))
seed("m.room.member",owner,dict(membership="join"))
seed("m.room.power_levels","",dict(users={owner:100},ban=50,kick=50,invite=50))

def step(actor, action, expected=200):
    e = event("m.room.member", guest, dict(membership=action), actor)
    try:
        check_state_dependent_auth_rules(e, state.values())
    except AuthError as err:
        assert err.code == expected == 403, err
        print(action, err.code)
    else:
        assert expected == 200, action
        state[e.type,guest] = e
        print(action, "allowed")

seed("m.room.join_rules","",dict(join_rule="public"))
step(guest,"join")
step(owner,"ban")
step(guest,"join",403)
step(owner,"invite",403)
step(owner,"leave")
step(guest,"join")
step(guest,"leave")
step(owner,"invite")
step(guest,"join")
step(guest,"leave")
seed("m.room.join_rules","",dict(join_rule="knock"))
step(guest,"join",403)
step(guest,"knock")
step(owner,"leave")
step(guest,"knock")
step(owner,"invite")
step(guest,"join")
step(owner,"ban")
step(guest,"knock",403)
step(owner,"invite",403)
step(owner,"leave")
step(guest,"knock")

# 실제 목록 쿼리를 가상 통계 표에서 실행한다. 대화와 회원 표는 아예 제공하지 않는다.
import asyncio, sqlite3
from synapse.storage.databases.main.room import RoomWorkerStore
db = sqlite3.connect(":memory:")
db.executescript("""
CREATE TABLE rooms(room_id, is_public);
CREATE TABLE appservice_room_list(room_id);
CREATE TABLE room_stats_current(room_id, joined_members);
CREATE TABLE room_stats_state(room_id,name,topic,canonical_alias,avatar,history_visibility,
    guest_access,join_rules,room_type,is_federatable);
""")
for rid,visible,kind in [(room,1,None),("secret",0,None),("space",1,"m.space")]:
    db.execute("INSERT INTO rooms VALUES (?,?)",(rid,visible))
    db.execute("INSERT INTO room_stats_current VALUES (?,2)",(rid,))
    db.execute("INSERT INTO room_stats_state VALUES (?,'Room',NULL,NULL,NULL,'shared','forbidden','knock',?,0)",(rid,kind))
class Pool:
    async def runInteraction(self,name,callback):
        return callback(db.cursor())
class Fixture(RoomWorkerStore):
    def __init__(self):
        from synapse.storage.engines.sqlite import Sqlite3Engine
        self.database_engine=Sqlite3Engine({})
        self.db_pool=Pool()
rows=asyncio.run(Fixture().get_largest_public_rooms(None,{"room_types":[None]},10,None,True))
assert [r.room_id for r in rows]==[room]
assert rows[0].join_rules=="knock" and guest not in str(rows) and owner not in str(rows)
print("directory OK")
