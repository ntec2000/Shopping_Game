"""Local throwaway Docker networks only. The peer exception is test-only."""
import subprocess as sp,uuid,secrets,time,re
tag="kkb"+uuid.uuid4().hex[:10]
image='coturn/coturn:4.7.0'
nets=[]
boxes=[]
def run(*args,data=None,timeout=20):
 r=sp.run(['docker',*args],input=data.encode() if data else None,capture_output=True,timeout=timeout)
 r.stdout=r.stdout.decode(errors='replace');r.stderr=r.stderr.decode(errors='replace')
 if r.returncode and 'turnutils_uclient' in str(args): return r.stdout+r.stderr
 if r.returncode: raise RuntimeError(args[0],'docker command failed')
 return r.stdout.strip()
def box(name,net,cmd,*args):
 name=tag+name
 run('run','-d','--network',net,'--name',name,'--entrypoint',cmd,image,*args)
 boxes.append(name)
 return name
def ip(name,net):
 return run('inspect','-f','{{(index .NetworkSettings.Networks "'+net+'").IPAddress}}',name)
try:
 for k in 'ab':
  run('network','create','--internal',tag+k)
  nets.append(tag+k)
 a,b=nets
 srv=box('relay',a,'sleep','240')
 run('network','connect',b,srv)
 peer=box('peer',b,'turnutils_peer','-p','3480')
 host,relay,dest=ip(srv,a),ip(srv,b),ip(peer,b)
 client=box('client',a,'sleep','240')
 assert run('inspect','-f','{{len .NetworkSettings.Networks}}',client)==run('inspect','-f','{{len .NetworkSettings.Networks}}',peer)=='1'
 key=secrets.token_hex(32)
 cfg=f"""listening-ip={host}
relay-ip={relay}
realm=test.invalid
no-cli
no-tls
no-dtls
no-tcp-relay
no-multicast-peers
min-port=49160
max-port=49200
use-auth-secret
static-auth-secret={key}
denied-peer-ip=10.0.0.0-10.255.255.255
denied-peer-ip=172.16.0.0-172.31.255.255
denied-peer-ip=192.168.0.0-192.168.255.255
allowed-peer-ip={dest}
"""
 run('exec','-i',srv,'sh','-c','umask 077; cat >/tmp/relay.conf',data=cfg)
 run('exec','-d',srv,'sh','-c','turnserver -v -c /tmp/relay.conf --log-file=stdout >/tmp/status 2>&1')
 time.sleep(2)
 for mode in [[],['-t']]:
  out=run('exec','-i',client,'sh','-c','read -r k; exec turnutils_uclient -c -n 10 -u demo -W "$k" "$@"','sh',*mode,'-e',dest,'-r','3480',host,data=key+'\n')
  print(mode or 'UDP', '10 received' if 'tot_recv_msgs=10' in out else 'failed')
  assert re.search(r'tot_recv_msgs=10\b',out) and 'Total lost packets 0' in out
 denied=run('exec','-i',client,'sh','-c','read -r k; exec turnutils_uclient -c -n 1 -u demo -W "$k" -e "$1" "$2"','sh',relay,host,data=key+'\n')
 assert '403' in denied, 'private peer should be denied'
 print('private peer 403')
finally:
 for c in boxes[::-1]:run('rm','-f',c)
 for n in nets[::-1]:run('network','rm',n)
