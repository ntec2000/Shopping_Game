"""Isolated DB rehearsal with synthetic fixtures only. No published target ports."""
import os, re, secrets, subprocess, time

src = 'kkb-qa-dec22'
db = 'kg_test_design2330'
def docker(*args, data=None, env=None):
    r = subprocess.run(['docker', *args], input=data, env=env, capture_output=True, timeout=120)
    if r.returncode:
        err = re.search(rb'ERROR [0-9]+', r.stderr)
        raise RuntimeError(err.group().decode() if err else 'docker operation failed')
    return r.stdout

if docker('inspect','-f','{{.Config.Image}}',src).strip()!=b'mariadb:10.4.34':
    raise RuntimeError('unexpected test source')
password = secrets.token_hex(24)
def run(host, *args, data=None):
    pw = os.environ['KG_DB_PASS'] if host == src else password
    return docker('exec','-i','-e','MYSQL_PWD',host,*args,data=data,env=dict(os.environ,MYSQL_PWD=pw))
def query(host,sql,base=db):
    user = os.environ['KG_DB_USER'] if host==src else 'root'
    return run(host,'mysql','-u',user,'--batch','--skip-column-names','--default-character-set=utf8mb4',base,
               data=sql if isinstance(sql,bytes) else sql.encode())
def dump(host):
    user = os.environ['KG_DB_USER'] if host==src else 'root'
    return run(host,'mysqldump','-u',user,'--single-transaction','--quick','--hex-blob','--triggers','--no-tablespaces',db)
def compare(host):
    names=query(host,'SHOW TABLES').decode().splitlines()
    if not names or not all(re.fullmatch('[a-zA-Z0-9_]+',t) for t in names): raise ValueError('table list')
    statements=["SET time_zone='+00:00'"]
    for t in sorted(names):
        statements.extend([f"SELECT '{t}',COUNT(*) FROM `{t}`",f"SELECT * FROM `{t}` ORDER BY 1"])
    statements.append("SELECT trigger_name,event_manipulation,event_object_table,action_timing,action_statement FROM information_schema.triggers WHERE trigger_schema=DATABASE() ORDER BY trigger_name")
    return len(names), query(host,';'.join(statements)), int(query(host,'SELECT COUNT(*) FROM information_schema.triggers WHERE trigger_schema=DATABASE()'))
def mark(label):
    global start
    print(label,round(time.monotonic()-start,3),flush=True)
    start=time.monotonic()
start=time.monotonic()
target=docker('run','--rm','-d','--network=none','--tmpfs','/var/lib/mysql:rw,size=768m','-e','MARIADB_ROOT_PASSWORD','mariadb:10.11.19',
              env=dict(os.environ,MARIADB_ROOT_PASSWORD=password)).decode().strip()
try:
    for _ in range(60):
        try:
            if query(target,'SELECT 1','mysql').strip()==b'1': break
        except RuntimeError: pass
        time.sleep(1)
    else: raise RuntimeError('startup')
    create=f'CREATE DATABASE {db} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'
    query(target,create,'mysql')
    query(target,'CREATE TABLE marker(v INT);INSERT INTO marker VALUES(1)')
    prior=dump(target)
    mark('prepare')
    copy=dump(src)
    mark('backup')
    def restore(payload):
        query(target,f'DROP DATABASE {db};'+create,'mysql')
        query(target,payload)
    restore(copy)
    mark('restore')
    expected=compare(src)
    if expected!=compare(target): raise RuntimeError('check mismatch')
    print('tables',expected[0],'triggers',expected[2])
    mark('verify')
    restore(prior)
    if query(target,'SHOW TABLES; SELECT v FROM marker').strip()!=b'marker\n1' or expected!=compare(src):
        raise RuntimeError('rollback mismatch')
    mark('rollback and recheck')
finally:
    docker('stop','-t','10',target)
