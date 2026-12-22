import subprocess as sp, pathlib as pl, time, uuid
name='trial-'+uuid.uuid4().hex[:12]
def run(*cmd,data=None):
    return sp.run(['docker',*cmd],input=data,stdout=sp.PIPE,check=True).stdout
run('run','-d','--rm','--network','none','--name',name,'--tmpfs','/var/lib/mysql','-e','MARIADB_ALLOW_EMPTY_ROOT_PASSWORD=1','mariadb:10.4.34')
try:
 def query(sql):
    return run('exec','-i',name,'mysql','--default-character-set=utf8mb4','-N','-uroot',data=sql).decode().strip()
 for _ in range(100):
    if sp.run(['docker','exec',name,'mysql','-h127.0.0.1','-uroot','-e','SELECT 1'],capture_output=True).returncode==0:
        break
    time.sleep(1)
 sql=[p for p in sorted(pl.Path('db/mariadb').glob('[0-9]*.sql')) if not p.name.startswith('0002_')]
 def batch(files):
    return b'\n'.join(p.read_bytes() for p in files)
 query(b'CREATE DATABASE rehearsal CHARACTER SET utf8mb4; USE rehearsal;\n'+batch([p for p in sql if int(p.name[:4])<=35]))
 dump=run('exec',name,'mysqldump','--single-transaction','-uroot','rehearsal')
 query(b'CREATE DATABASE restored CHARACTER SET utf8mb4; USE restored;\n'+dump)
 def stats():
    return query(b"USE restored;select count(*) from information_schema.tables where table_schema=database();select count(*) from kg_mall_shops;select count(*) from kg_mall_items;select count(*) from kg_mall_orders;")
 print('baseline',stats())
 t=time.monotonic()
 for p in sql:
    if int(p.name[:4])>35:query(b'USE restored;\n'+p.read_bytes())
 print(sql[-1].name,round(time.monotonic()-t,2),stats())
 assert query(b"""USE restored;select coalesce(json_extract(config_value,'$.features.pay'),0) from kg_app_config where config_key='policy';""") == "0"
 print('pay off')
 assert [int(p.name[:4]) for p in sql if int(p.name[:4])>35]==list(range(36,57))
 rollback=list(reversed(sorted(pl.Path('db/rollback').glob('*.sql'))))
 t=time.monotonic()
 for p in rollback:
    if 36<=int(p.name[:4])<=56: query(b'USE restored;\n'+p.read_bytes())
 print('rollback',round(time.monotonic()-t,2),stats())
 def schema(base):
    return query(("select table_name,column_name,column_type,is_nullable from information_schema.columns where table_schema='"+base+"' order by table_name,ordinal_position").encode())
 assert schema('restored')==schema('rehearsal')
 t=time.monotonic()
 query(b'CREATE DATABASE recovery CHARACTER SET utf8mb4; USE recovery;\n'+dump)
 assert schema('recovery')==schema('rehearsal')
 print('restore verified',round(time.monotonic()-t,2))
finally:
 run('stop','-t','3',name)
