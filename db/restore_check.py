"""Read a daily backup locally. Only a new, network-isolated test container receives SQL."""
import hashlib, json, os, secrets, subprocess, sys, time
from pathlib import Path

root = Path(__file__).resolve().parent
backup = Path(sys.argv[1])
dump = backup / 'mall.sql'
def require(ok):
    if not ok:
        raise ValueError('check failed')
require(hashlib.sha256(dump.read_bytes()).hexdigest() ==
        json.loads((backup / 'checksums.json').read_text())['mall.sql'].lower())
name = 'restore-check-' + secrets.token_hex(8)
password = secrets.token_hex(32)
env = dict(os.environ, MARIADB_ROOT_PASSWORD=password, MYSQL_PWD=password)
def run(*args, source=None):
    return subprocess.run(['docker', *args], stdin=source, env=env, check=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout.decode().strip()
def sql(statement):
    return run('exec','-i','-e','MYSQL_PWD',name,'mariadb','--protocol=socket','-uroot','-BN','trial','-e',statement)
def apply(path):
    with path.open('rb') as f:
        run('exec','-i','-e','MYSQL_PWD',name,'mariadb','--binary-mode','--protocol=socket','-uroot','trial',source=f)
def snapshot():
    return sql('SELECT (SELECT COUNT(*) FROM kg_mall_shops),(SELECT COUNT(*) FROM kg_mall_items),(SELECT COUNT(*) FROM kg_mall_orders)')
def schema():
    return sql("SELECT table_name,column_name,column_type,is_nullable FROM information_schema.columns WHERE table_schema='trial' ORDER BY table_name,ordinal_position")
start = time.monotonic()
run('run','--rm','--network','none','--name',name,'-d','--tmpfs','/var/lib/mysql:rw,nosuid,size=2g',
    '-e','MARIADB_ROOT_PASSWORD','-e','MARIADB_DATABASE=trial','mariadb:10.11','--event-scheduler=OFF')
try:
    for _ in range(90):
        try:
            run('exec',name,'healthcheck.sh','--connect','--innodb_initialized')
            break
        except subprocess.CalledProcessError:
            time.sleep(2)
    else:
        raise TimeoutError()
    apply(dump)
    before, original = snapshot(), schema()
    print('restore',round(time.monotonic()-start,2),before,flush=True)
    require(not any(x in original for x in ['kg_talk_shops','kg_mall_showcase','kg_shop_orders','kg_reward_blocks','kg_hidden_gifts','kg_mall_orders\tshipping_json','kg_mall_orders\tpricing_json','kg_mall_reviews\tphotos_json']))
    for folder, numbers in [('mariadb',range(36,42)),('rollback',range(41,35,-1))]:
        t = time.monotonic()
        for n in numbers:
            path, = (root / folder).glob(f'{n:04d}_*.sql')
            tick = time.monotonic()
            print(folder,n,flush=True)
            apply(path)
            require(snapshot()==before)
            print(round(time.monotonic()-tick,3),flush=True)
        print('total',round(time.monotonic()-t,2),snapshot(),flush=True)
    require(schema()==original)
    print('SCHEMA AND COUNTS PASS')
finally:
    run('stop','-t','10',name)
