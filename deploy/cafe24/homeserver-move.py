"""옮겨 온 homeserver.yaml에서 듣는 주소와 DB 칸만 새 서버에 맞춘다. 서버 이름, 열쇠, 로그인 설정은 그대로 둔다.
python homeserver-move.py /data/homeserver.yaml <PostgreSQL 비밀번호 파일> <서버 주소>   (열쇠와 비밀번호는 화면에 내보내지 않는다)"""
import ipaddress, os, re, shutil, sys
import yaml

path, pwfile, ip = sys.argv[1:4]
with open(path, encoding="utf-8") as f:
    c = yaml.safe_load(f)
if c["database"]["name"] != "sqlite3":
    sys.exit("지금 톡 서버의 DB가 SQLite가 아닙니다. 멈춥니다")
old = "/data/homeserver.sqlite.yaml"
if not os.path.exists(old):
    shutil.copy2(path, old)
for need in ("server_name", "macaroon_secret_key", "form_secret", "signing_key_path", "media_store_path"):
    if not c.get(need):
        print(f"확인 필요: homeserver.yaml에 {need} 가 없습니다")
key = c.get("signing_key_path", "")
if not os.path.isfile(key):
    sys.exit("서명 열쇠 파일이 없습니다. 이 열쇠 없이 켜면 안 되므로 멈춥니다")
# 기록은 Docker에 맡긴다(크기 제한 있음). 옛 설정은 옛 컨테이너 안의 자리에 파일로 적어서 새 서버에서는 켜지지 않을 수 있다
c["log_config"] = "/data/log.yaml"
with open("/data/log.yaml", "w") as f:
    f.write("""version: 1
formatters: {precise: {format: '%(asctime)s %(name)s %(lineno)d %(levelname)s %(request)s %(message)s'}}
handlers: {console: {class: logging.StreamHandler, formatter: precise}}
loggers: {synapse.storage.SQL: {level: WARNING}, synapse.access.http: {level: WARNING}}
root: {level: WARNING, handlers: [console]}
disable_existing_loggers: false
""")
for k in ("signing_key_path", "media_store_path", "log_config", "pid_file"):
    if c.get(k) and not str(c[k]).startswith("/data/"):
        print(f"확인 필요: {k} 가 /data 밖을 가리킵니다")
names = sorted({n for l in c.get("listeners", []) for r in l.get("resources", []) for n in r.get("names", [])} - {"federation", "metrics"} | {"client", "openid"})   # openid: 쇼핑 서버가 톡 로그인을 확인하는 길. 옛 서버에서는 federation에 들어 있었다
c["listeners"] = [{"port": 18008, "bind_addresses": ["127.0.0.1"], "type": "http", "tls": False, "x_forwarded": True, "resources": [{"names": names, "compress": False}]}]
with open(pwfile) as f:
    pw = f.read().strip()
c["database"] = {"name": "psycopg2", "args": {"user": "synapse", "password": pw, "dbname": "synapse", "host": "127.0.0.1", "port": 5432, "cp_min": 5, "cp_max": 20}}
# 옛 서버는 자기 안쪽 주소 하나를 허용해 두었다. 새 서버는 바깥 주소를 바로 쓰면 필요 없고, 안쪽 주소를 쓰는 상품이면 그 주소 하나만 연다
c.pop("ip_range_whitelist", None)
if not ipaddress.ip_address(ip).is_global:
    c["ip_range_whitelist"] = [f"{ip}/32"]
with open(path + ".new", "w", encoding="utf-8") as f:
    yaml.safe_dump(c, f, allow_unicode=True, sort_keys=False, width=1000)
os.replace(path + ".new", path)
for f in (path, old):
    os.chmod(f, 0o600)
print("톡 서버 설정: 서버 이름", c["server_name"], "그대로, DB는 PostgreSQL, 듣는 자리는 127.0.0.1:18008")
